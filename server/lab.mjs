// API cho "Phòng thực hành CSDL": mỗi nhóm route ứng với một yêu cầu của đồ án.
//   01 Thủ tục lưu   – xem mã nguồn, tham số IN/OUT, gọi thử (COMMIT hoặc ROLLBACK)
//   02 Giao dịch     – các kịch bản thành công / lỗi nghiệp vụ / lỗi hệ thống, mua đồng thời
//   03 Trigger       – chạy UPDATE và xem nhật ký OLD/NEW, thông báo, đồng bộ; thử vi phạm ràng buộc
//   04 Index         – sinh dữ liệu lớn, đo trước/sau khi tạo index
//   05 AI & phân tích – so sánh LIKE với tìm theo ngữ nghĩa, dự báo nhu cầu, phân loại khách RFM
// Mọi route nằm sau /api/admin nên đã yêu cầu đăng nhập quản trị.
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {pool} from './db.mjs';
import {embed,model} from './gemini.mjs';

const lit=v=>v===null||v===undefined?'NULL':`'${String(v).replaceAll("'","''")}'`;
const uuid=z.string().uuid();
const httpError=(status,message)=>Object.assign(new Error(message),{status});

// Chạy fn trong một giao dịch trên kết nối riêng; thu NOTICE của PostgreSQL.
async function withClient(actor,fn){
  const c=await pool.connect();
  const notices=[];const onNotice=m=>notices.push(m.message);
  c.on('notice',onNotice);
  try{
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.actor',$1,true)",[actor]);
    return await fn(c,notices);
  }finally{
    c.off('notice',onNotice);
    await c.query('ROLLBACK').catch(()=>{}); // phòng khi fn lỗi giữa chừng; không ảnh hưởng nếu đã COMMIT
    c.release();
  }
}

// Ảnh chụp các con số chính, dùng để so sánh trước/sau.
const SNAPSHOT_SQL=`SELECT
  (SELECT count(*) FROM orders)::int AS orders,
  (SELECT count(*) FROM order_items)::int AS order_items,
  (SELECT count(*) FROM payments)::int AS payments,
  (SELECT COALESCE(sum(stock),0) FROM products WHERE active)::bigint AS total_stock,
  (SELECT COALESCE(sum(sold_count),0) FROM products)::bigint AS total_sold,
  (SELECT COALESCE(sum(wallet_balance),0) FROM users)::bigint AS total_wallet,
  (SELECT count(*) FROM audit_logs)::int AS audit_logs,
  (SELECT count(*) FROM notifications)::int AS notifications`;
const snapshot=async c=>(await c.query(SNAPSHOT_SQL)).rows[0];
const SNAPSHOT_LABELS={orders:'Số đơn hàng',order_items:'Số dòng order_items',payments:'Số thanh toán',total_stock:'Tổng tồn kho',total_sold:'Tổng đã bán (sold_count)',total_wallet:'Tổng số dư ví',audit_logs:'Số dòng nhật ký',notifications:'Số thông báo'};
const diff=(a,b)=>Object.keys(SNAPSHOT_LABELS).map(k=>({key:k,label:SNAPSHOT_LABELS[k],before:Number(a[k]),after:Number(b[k]),delta:Number(b[k])-Number(a[k])}));

// ---------------------------------------------------------------- 01 THỦ TỤC LƯU
const PROCEDURES={
  place_order:{
    schema:z.object({p_user_id:uuid,p_items:z.array(z.object({product_id:z.number().int(),quantity:z.number().int()})).min(1).max(50),p_method:z.string().max(20),p_address:z.object({name:z.string().max(100),phone:z.string().max(20),detail:z.string().max(500)}),p_request_key:z.string().min(1).max(100)}),
    sql:'CALL place_order($1::uuid,$2::jsonb,$3::text,$4::jsonb,$5::text,NULL,NULL)',
    args:b=>[b.p_user_id,JSON.stringify(b.p_items),b.p_method,JSON.stringify(b.p_address),b.p_request_key],
    display:b=>`CALL place_order(\n  ${lit(b.p_user_id)}::uuid,                -- IN  p_user_id\n  ${lit(JSON.stringify(b.p_items))}::jsonb,  -- IN  p_items\n  ${lit(b.p_method)},                       -- IN  p_method\n  ${lit(JSON.stringify(b.p_address))}::jsonb, -- IN  p_address\n  ${lit(b.p_request_key)},                  -- IN  p_request_key\n  NULL, NULL                                -- OUT p_order_id, p_total\n);`
  },
  cancel_order:{
    schema:z.object({p_user_id:uuid,p_order_id:uuid}),
    sql:'CALL cancel_order($1::uuid,$2::uuid,NULL)',
    args:b=>[b.p_user_id,b.p_order_id],
    display:b=>`CALL cancel_order(\n  ${lit(b.p_user_id)}::uuid,  -- IN  p_user_id\n  ${lit(b.p_order_id)}::uuid, -- IN  p_order_id\n  NULL                        -- OUT p_status\n);`
  },
  update_order_status:{
    schema:z.object({p_order_id:uuid,p_status:z.string().max(20)}),
    sql:'CALL update_order_status($1::uuid,$2::text,NULL,NULL)',
    args:b=>[b.p_order_id,b.p_status],
    display:b=>`CALL update_order_status(\n  ${lit(b.p_order_id)}::uuid, -- IN  p_order_id\n  ${lit(b.p_status)},          -- IN  p_status\n  NULL, NULL                   -- OUT p_old_status, p_new_status\n);`
  },
  restock_product:{
    schema:z.object({p_product_id:z.number().int(),p_quantity:z.number().int()}),
    sql:'CALL restock_product($1::int,$2::int,NULL,NULL)',
    args:b=>[b.p_product_id,b.p_quantity],
    display:b=>`CALL restock_product(\n  ${b.p_product_id}, -- IN  p_product_id\n  ${b.p_quantity},  -- IN  p_quantity\n  NULL, NULL        -- OUT p_old_stock, p_new_stock\n);`
  }
};

const PROCEDURE_INFO_SQL=`SELECT p.proname AS name, n.nspname AS schema, p.prokind AS kind, obj_description(p.oid,'pg_proc') AS comment,
  pg_get_functiondef(p.oid) AS source,
  COALESCE((SELECT json_agg(json_build_object('name',a.name,'mode',CASE a.mode WHEN 'o' THEN 'OUT' WHEN 'b' THEN 'INOUT' ELSE 'IN' END,'type',format_type(a.type,NULL)) ORDER BY a.ord)
    FROM unnest(COALESCE(p.proallargtypes,p.proargtypes::oid[]),p.proargmodes,p.proargnames) WITH ORDINALITY AS a(type,mode,name,ord)),'[]') AS params
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','lab') AND (p.prokind='p' OR p.proname IN ('forecast_product_demand','customer_segments','product_daily_sales','cosine_similarity'))
ORDER BY p.prokind DESC, n.nspname, p.proname`;

const TRIGGER_INFO={
  trg_products_audit:'Ghi nhật ký giá trị cũ (OLD) và mới (NEW) khi thêm, sửa, xóa sản phẩm.',
  trg_product_events:'Giảm giá → thông báo mọi khách; hàng về → thông báo mọi khách; tồn kho ≤ 5 → báo admin; đổi mô tả → xóa embedding cũ (đồng bộ AI).',
  trg_orders_audit:'Ghi nhật ký OLD/NEW của đơn hàng.',
  trg_order_events:'Báo cho khách mỗi khi đơn đổi trạng thái.',
  trg_orders_guard:'Ràng buộc dịch vụ: chặn chuyển trạng thái sai vòng đời, chặn sửa khách/tổng tiền/phương thức.',
  trg_orders_sold_cancel:'Đồng bộ: hủy đơn → trừ sold_count của sản phẩm.',
  trg_order_items_sold:'Đồng bộ: thêm dòng đơn → cộng sold_count của sản phẩm.',
  trg_payments_guard:'Ràng buộc dịch vụ: số tiền và phương thức thanh toán phải khớp đơn hàng.',
  trg_payments_audit:'Ghi nhật ký thanh toán.',
  trg_wallet_audit:'Ghi nhật ký mỗi lần số dư ví thay đổi (không lưu mật khẩu).'
};
const TRIGGER_SQL=`SELECT t.tgname AS name, c.relname AS table_name,
  CASE WHEN t.tgtype&2=2 THEN 'BEFORE' WHEN t.tgtype&64=64 THEN 'INSTEAD OF' ELSE 'AFTER' END AS timing,
  array_remove(ARRAY[CASE WHEN t.tgtype&4=4 THEN 'INSERT' END,CASE WHEN t.tgtype&16=16 THEN 'UPDATE' END,CASE WHEN t.tgtype&8=8 THEN 'DELETE' END],NULL) AS events,
  p.proname AS function_name, pg_get_triggerdef(t.oid) AS definition, pg_get_functiondef(p.oid) AS source
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid
WHERE NOT t.tgisinternal AND n.nspname='public' ORDER BY c.relname,t.tgname`;

function connectionInfo(){
  if(process.env.DB_PUBLIC_PORT)return {host:'127.0.0.1',port:Number(process.env.DB_PUBLIC_PORT),database:process.env.PGDATABASE||'toyjoy',user:process.env.PGUSER||'toyjoy',password_hint:'POSTGRES_PASSWORD trong .env (mặc định toyjoy-local-demo)'};
  try{const u=new URL(process.env.DATABASE_URL);return {host:u.hostname,port:Number(u.port||5432),database:u.pathname.slice(1),user:decodeURIComponent(u.username),password_hint:'Mật khẩu trong DATABASE_URL của file .env'};}
  catch{return null;}
}

// ---------------------------------------------------------------- 02 GIAO DỊCH
const PLACE_ORDER_STEPS=['BEGIN','Khóa khách hàng và sản phẩm (SELECT … FOR UPDATE)','Kiểm tra số lượng, tồn kho và số dư ví','Ghi orders','Ghi order_items, trừ tồn kho (trigger cộng sold_count)','Trừ ví (nếu trả bằng ví)','Ghi payments (trigger kiểm tra khớp tổng tiền)'];
const SCENARIOS={
  success:{label:'Thành công → COMMIT'},
  out_of_stock:{label:'Món thứ hai không đủ hàng → ROLLBACK'},
  insufficient_wallet:{label:'Ví demo không đủ tiền → ROLLBACK'},
  system_error:{label:'Lỗi hệ thống sau khi đã ghi (SELECT 1/0) → ROLLBACK'}
};
const demoAddress={name:'Phòng thực hành CSDL',phone:'0900000000',detail:'Dữ liệu thử, không giao hàng'};

async function pickCustomer(c,id){
  const r=id?await c.query("SELECT id,name,email,wallet_balance FROM users WHERE id=$1 AND role='customer'",[id])
    :await c.query("SELECT id,name,email,wallet_balance FROM users WHERE role='customer' ORDER BY (email='hello@toyjoy.vn') DESC,created_at LIMIT 1");
  if(!r.rows[0])throw httpError(404,'Không tìm thấy khách hàng để chạy kịch bản.');
  return r.rows[0];
}

async function buildCart(c,scenario,customer){
  const cheapest=(await c.query('SELECT id,name,price,stock FROM products WHERE active AND stock>0 ORDER BY price,id LIMIT 1')).rows[0];
  if(!cheapest)throw httpError(409,'Cần ít nhất một sản phẩm còn hàng.');
  if(scenario==='out_of_stock'){
    const low=(await c.query('SELECT id,name,price,stock FROM products WHERE active AND stock>0 AND id<>$1 ORDER BY stock,id LIMIT 1',[cheapest.id])).rows[0];
    if(!low)throw httpError(409,'Cần ít nhất hai sản phẩm còn hàng.');
    const qty=Math.min(20,low.stock+1);
    const items=[{product_id:cheapest.id,quantity:1},{product_id:low.id,quantity:qty}];
    if(qty<=low.stock)items.push({product_id:low.id,quantity:20}); // tồn kho ≥ 20: dòng trùng được cộng dồn, vượt tồn kho
    return {items,method:'cod',note:`Giỏ: 1 × ${cheapest.name} (đủ hàng) và ${items.slice(1).reduce((s,i)=>s+i.quantity,0)} × ${low.name} (tồn kho ${low.stock}).`};
  }
  if(scenario==='insufficient_wallet'){
    const wallet=Number(customer.wallet_balance);
    const p=(await c.query('SELECT id,name,price,stock FROM products WHERE active AND stock>0 ORDER BY price DESC,id LIMIT 1')).rows[0];
    const qty=Math.min(20,p.stock,Math.floor(wallet/Number(p.price))+1);
    return {items:[{product_id:p.id,quantity:qty}],method:'wallet',note:`Giỏ: ${qty} × ${p.name} = ${(qty*Number(p.price)).toLocaleString('vi-VN')}đ, ví hiện có ${wallet.toLocaleString('vi-VN')}đ.`};
  }
  const method=Number(customer.wallet_balance)>=Number(cheapest.price)?'wallet':'cod';
  return {items:[{product_id:cheapest.id,quantity:1}],method,note:`Giỏ: 1 × ${cheapest.name}, thanh toán ${method==='wallet'?'ví demo':'COD'}.`};
}

// ---------------------------------------------------------------- 04 INDEX
const INDEX_SCENARIOS=[
  {key:'equality',label:'Tìm chính xác theo mã đơn',kind:'B-tree'},
  {key:'range',label:'Đơn trong một giờ',kind:'B-tree (khoảng)'},
  {key:'composite',label:'20 đơn mới nhất của một khách',kind:'Nhiều cột'},
  {key:'partial',label:'50 đơn chờ xác nhận mới nhất',kind:'Một phần (WHERE)'},
  {key:'trigram',label:"Tìm chuỗi ILIKE '%...%'",kind:'GIN trigram'}
];
let longJob=null;
async function exclusive(name,fn){
  if(longJob)throw httpError(409,`Đang chạy "${longJob}". Vui lòng chờ.`);
  longJob=name;try{return await fn();}finally{longJob=null;}
}

export function labRoutes(app){
  // ------------------------------------------------------------ Tổng quan & danh mục chọn
  app.get('/api/admin/lab/overview',async(req,res)=>{
    const [info,procs,triggers]=await Promise.all([
      pool.query("SELECT version() AS version,current_database() AS database,current_user AS db_user,pg_size_pretty(pg_database_size(current_database())) AS size"),
      pool.query(PROCEDURE_INFO_SQL),
      pool.query(TRIGGER_SQL)
    ]);
    res.json({...info.rows[0],connection:connectionInfo(),procedures:procs.rows,
      triggers:triggers.rows.map(t=>({...t,description:TRIGGER_INFO[t.name]||''}))});
  });
  app.get('/api/admin/lab/lookups',async(req,res)=>{
    const [customers,products,orders]=await Promise.all([
      pool.query("SELECT id,name,email,wallet_balance FROM users WHERE role='customer' AND email NOT LIKE '%@lichsu.toyjoy.vn' ORDER BY (email='hello@toyjoy.vn') DESC,created_at LIMIT 50"),
      pool.query('SELECT id,name,price,stock,sort_order,sold_count,image_url,(embedding IS NOT NULL) AS has_embedding FROM products WHERE active ORDER BY sort_order,id LIMIT 300'),
      pool.query("SELECT o.id,o.number,o.status,o.total,o.payment_method,o.user_id,u.name FROM orders o JOIN users u ON u.id=o.user_id WHERE u.email NOT LIKE '%@lichsu.toyjoy.vn' ORDER BY o.created_at DESC LIMIT 30")
    ]);
    res.json({customers:customers.rows,products:products.rows,orders:orders.rows});
  });

  // ------------------------------------------------------------ 01 Gọi thủ tục
  app.post('/api/admin/lab/procedures/call',async(req,res)=>{
    const body=z.object({name:z.enum(Object.keys(PROCEDURES)),params:z.record(z.any()),commit:z.boolean().default(false)}).parse(req.body);
    const proc=PROCEDURES[body.name],params=proc.schema.parse(body.params);
    const sql=proc.display(params);
    const result=await withClient(req.user.email+' (phòng thực hành)',async(c,notices)=>{
      const before=await snapshot(c);
      const t0=performance.now();
      try{
        const out=(await c.query(proc.sql,proc.args(params))).rows[0];
        const ms=performance.now()-t0;
        const after=await snapshot(c);
        await c.query(body.commit?'COMMIT':'ROLLBACK');
        return {ok:true,out,ms,notices,changes:diff(before,after),ended:body.commit?'COMMIT':'ROLLBACK'};
      }catch(e){
        const ms=performance.now()-t0;
        await c.query('ROLLBACK');
        if(!e.code)throw e;
        return {ok:false,error:e.message,hint:e.hint||null,sqlstate:e.code,ms,notices,changes:diff(before,before),ended:'ROLLBACK'};
      }
    });
    res.json({sql,...result});
  });

  // ------------------------------------------------------------ 02 Giao dịch
  app.post('/api/admin/lab/transactions',async(req,res)=>{
    const body=z.object({scenario:z.enum(Object.keys(SCENARIOS)),customer_id:uuid.optional()}).parse(req.body);
    const out=await withClient(req.user.email+' (kịch bản giao dịch)',async c=>{
      // Ảnh "trước" đọc ngoài giao dịch đang mở để phản ánh đúng dữ liệu đã lưu.
      const customer=await pickCustomer(pool,body.customer_id);
      const cart=await buildCart(pool,body.scenario,customer);
      const before=await snapshot(pool);
      const steps=PLACE_ORDER_STEPS.map(label=>({label,status:'pending'}));
      steps[0].status='ok';
      let during=null,error=null,output=null,ended;
      try{
        output=(await c.query('CALL place_order($1,$2::jsonb,$3,$4::jsonb,$5,NULL,NULL)',[customer.id,JSON.stringify(cart.items),cart.method,JSON.stringify(demoAddress),'lab-'+randomUUID()])).rows[0];
        steps.forEach(s=>{s.status='ok';});
        if(cart.method!=='wallet')steps[5].status='skipped';
        during=await snapshot(c);
        if(body.scenario==='system_error'){
          steps.push({label:'SELECT 1/0 (lỗi hệ thống có chủ đích)',status:'pending'});
          await c.query('SELECT 1/0');
        }
        await c.query('COMMIT');ended='COMMIT';
        steps.push({label:'COMMIT – lưu toàn bộ thay đổi',status:'ok'});
      }catch(e){
        if(!e.code)throw e;
        error={message:e.message,sqlstate:e.code};
        await c.query('ROLLBACK');ended='ROLLBACK';
        // Xác định bước thất bại để vẽ dòng thời gian.
        const failAt=body.scenario==='system_error'?steps.length-1:/tồn kho|Số lượng|Số dư/.test(e.message)?2:1;
        steps.forEach((s,i)=>{if(i<failAt&&s.status==='pending')s.status='ok';else if(i===failAt)s.status='error';else if(i>failAt)s.status='skipped';});
        steps[failAt].detail=e.message;
        steps.push({label:'ROLLBACK – hoàn tác mọi thay đổi',status:'ok'});
      }
      const after=await snapshot(pool);
      const rows=Object.keys(SNAPSHOT_LABELS).map(k=>({key:k,label:SNAPSHOT_LABELS[k],before:Number(before[k]),during:during?Number(during[k]):null,after:Number(after[k])}));
      return {scenario:body.scenario,label:SCENARIOS[body.scenario].label,customer,cart,steps,rows,output,error,ended,
        restored:ended==='ROLLBACK'&&rows.every(r=>r.before===r.after)};
    });
    res.json(out);
  });

  // Giao dịch bù trừ: hủy đơn vừa tạo ở kịch bản thành công.
  app.post('/api/admin/lab/transactions/undo',async(req,res)=>{
    const body=z.object({order_id:uuid}).parse(req.body);
    const out=await withClient(req.user.email+' (hoàn tác kịch bản)',async(c,notices)=>{
      const o=(await c.query('SELECT user_id FROM orders WHERE id=$1',[body.order_id])).rows[0];
      if(!o)throw httpError(404,'Không tìm thấy đơn hàng.');
      const r=(await c.query('CALL cancel_order($1,$2,NULL)',[o.user_id,body.order_id])).rows[0];
      await c.query('COMMIT');return {...r,notices};
    });
    res.json(out);
  });

  // Hai khách mua cùng món cuối cùng trên hai kết nối song song.
  app.post('/api/admin/lab/transactions/concurrency',async(req,res)=>exclusive('demo mua đồng thời',async()=>{
    const setup=await pool.connect();
    let product,original,buyers;
    try{
      product=(await setup.query('SELECT id,name,price,stock FROM products WHERE active AND stock>0 ORDER BY price,id LIMIT 1')).rows[0];
      buyers=(await setup.query("SELECT id,name,email FROM users WHERE role='customer' AND email NOT LIKE '%@lichsu.toyjoy.vn' ORDER BY created_at LIMIT 2")).rows;
      if(!product||buyers.length<2)throw httpError(409,'Cần một sản phẩm còn hàng và hai khách hàng demo.');
      original=product.stock;
      // Chuẩn bị: chỉ còn đúng 1 sản phẩm (chế độ bulk_load để không gửi thông báo thử).
      await setup.query('BEGIN');await setup.query("SELECT set_config('app.bulk_load','on',true)");
      await setup.query('UPDATE products SET stock=1 WHERE id=$1',[product.id]);await setup.query('COMMIT');
    }finally{setup.release();}
    const t0=performance.now();
    const buy=async(buyer,hold)=>{
      const c=await pool.connect();const lane={buyer:buyer.name,events:[]};
      const mark=label=>lane.events.push({at:Math.round(performance.now()-t0),label});
      try{
        await c.query('BEGIN');await c.query("SELECT set_config('app.actor',$1,true)",['demo mua đồng thời']);
        await c.query("SELECT set_config('app.bulk_load','on',true)"); // không gửi thông báo cho đơn thử
        mark('BEGIN, gọi place_order');
        const out=(await c.query('CALL place_order($1,$2::jsonb,$3,$4::jsonb,$5,NULL,NULL)',[buyer.id,JSON.stringify([{product_id:product.id,quantity:1}]),'cod',JSON.stringify(demoAddress),'lab-race-'+randomUUID()])).rows[0];
        mark('Khóa được dòng sản phẩm, tạo đơn thành công');
        if(hold){await c.query('SELECT pg_sleep(0.6)');mark('Giữ khóa 0,6 giây trước khi COMMIT');}
        await c.query('COMMIT');mark('COMMIT');
        lane.ok=true;lane.order_id=out.p_order_id;
      }catch(e){
        await c.query('ROLLBACK').catch(()=>{});
        mark('Bị từ chối: '+e.message+' → ROLLBACK');lane.ok=false;lane.error=e.message;
      }finally{c.release();}
      return lane;
    };
    let lanes=[],stockAfter;
    try{
      const first=buy(buyers[0],true);
      await new Promise(r=>setTimeout(r,150)); // khách B bấm mua sau 0,15 giây, lúc khách A đang giữ khóa
      lanes=await Promise.all([first,buy(buyers[1],false)]);
      stockAfter=(await pool.query('SELECT stock FROM products WHERE id=$1',[product.id])).rows[0].stock;
    }finally{
      // Luôn dọn dữ liệu thử: hủy đơn thành công (hoàn kho) rồi trả lại tồn kho ban đầu.
      const clean=await pool.connect();
      try{
        await clean.query('BEGIN');await clean.query("SELECT set_config('app.bulk_load','on',true)");
        for(const l of lanes.filter(l=>l.ok)){const o=(await clean.query('SELECT user_id FROM orders WHERE id=$1',[l.order_id])).rows[0];await clean.query('CALL cancel_order($1,$2,NULL)',[o.user_id,l.order_id]);}
        await clean.query('UPDATE products SET stock=$1 WHERE id=$2',[original,product.id]);await clean.query('COMMIT');
      }catch(e){await clean.query('ROLLBACK');throw e;}finally{clean.release();}
    }
    res.json({product:{id:product.id,name:product.name,original_stock:original},lanes,stock_after:stockAfter,
      explanation:'Khách A khóa dòng sản phẩm bằng SELECT … FOR UPDATE. Khách B phải chờ tới khi A COMMIT, sau đó đọc tồn kho mới (0) nên bị từ chối. Tồn kho không bao giờ âm.'});
  }));

  // ------------------------------------------------------------ 03 Trigger
  app.post('/api/admin/lab/triggers/run',async(req,res)=>{
    const body=z.object({product_id:z.number().int().positive(),changes:z.object({
      price:z.number().int().optional(),sort_order:z.number().int().min(-100000).max(100000).optional(),
      stock:z.number().int().min(-1000).max(100000).optional(),description:z.string().min(1).max(3000).optional()
    }).refine(v=>Object.keys(v).length>0,'Chọn ít nhất một trường để cập nhật.'),commit:z.boolean().default(false)}).parse(req.body);
    const keys=Object.keys(body.changes);
    const sql=`UPDATE products\nSET ${keys.map(k=>`${k} = ${typeof body.changes[k]==='string'?lit(body.changes[k]):body.changes[k]}`).join(',\n    ')}\nWHERE id = ${body.product_id};`;
    const out=await withClient(req.user.email+' (thử trigger)',async(c,notices)=>{
      const marks=(await c.query('SELECT (SELECT COALESCE(max(id),0) FROM audit_logs) a,(SELECT COALESCE(max(id),0) FROM notifications) n')).rows[0];
      const beforeRow=(await c.query('SELECT id,name,price,stock,sort_order,sold_count,updated_at,(embedding IS NOT NULL) has_embedding FROM products WHERE id=$1 FOR UPDATE',[body.product_id])).rows[0];
      if(!beforeRow)throw httpError(404,'Không tìm thấy sản phẩm.');
      try{
        await c.query(`UPDATE products SET ${keys.map((k,i)=>`${k}=$${i+1}`).join(',')} WHERE id=$${keys.length+1}`,[...keys.map(k=>body.changes[k]),body.product_id]);
      }catch(e){
        if(!e.code)throw e;
        await c.query('ROLLBACK');
        return {ok:false,error:e.message,sqlstate:e.code,constraint:e.constraint||null,before:beforeRow,ended:'ROLLBACK'};
      }
      const afterRow=(await c.query('SELECT id,name,price,stock,sort_order,sold_count,updated_at,(embedding IS NOT NULL) has_embedding FROM products WHERE id=$1',[body.product_id])).rows[0];
      const audit=(await c.query('SELECT * FROM audit_logs WHERE id>$1 ORDER BY id',[marks.a])).rows;
      const notifications=(await c.query(`SELECT n.*,CASE n.audience WHEN 'all' THEN (SELECT count(*) FROM users WHERE role='customer') WHEN 'admin' THEN (SELECT count(*) FROM users WHERE role='admin') ELSE 1 END::int AS recipients FROM notifications n WHERE id>$1 ORDER BY id`,[marks.n])).rows;
      await c.query(body.commit?'COMMIT':'ROLLBACK');
      return {ok:true,before:beforeRow,after:afterRow,audit,notifications,notices,ended:body.commit?'COMMIT':'ROLLBACK',
        sync:{embedding_cleared:beforeRow.has_embedding&&!afterRow.has_embedding,updated_at_changed:String(beforeRow.updated_at)!==String(afterRow.updated_at)}};
    });
    res.json({sql,...out});
  });

  // Cố tình vi phạm ràng buộc: trigger hoặc CHECK phải chặn, dữ liệu không đổi.
  app.post('/api/admin/lab/triggers/violation',async(req,res)=>{
    const {kind}=z.object({kind:z.enum(['order_status','payment_amount','negative_stock'])}).parse(req.body);
    const out=await withClient(req.user.email+' (thử vi phạm)',async c=>{
      let target,sql,check,guard;
      if(kind==='order_status'){
        target=(await c.query("SELECT id,number,status FROM orders WHERE status='completed' ORDER BY created_at DESC LIMIT 1")).rows[0];
        if(!target)throw httpError(409,'Chưa có đơn hoàn tất để thử.');
        sql=`UPDATE orders SET status = 'pending' WHERE id = ${lit(target.id)}; -- TJ-${String(target.number).padStart(5,'0')}`;
        check=async()=>(await c.query('SELECT status FROM orders WHERE id=$1',[target.id])).rows[0];guard='Trigger trg_orders_guard (BEFORE UPDATE)';
        target={...target,label:`Đơn TJ-${String(target.number).padStart(5,'0')} đang "Hoàn tất"`};
      }else if(kind==='payment_amount'){
        target=(await c.query('SELECT p.id,p.amount,o.number FROM payments p JOIN orders o ON o.id=p.order_id ORDER BY p.updated_at DESC LIMIT 1')).rows[0];
        if(!target)throw httpError(409,'Chưa có thanh toán để thử.');
        sql=`UPDATE payments SET amount = amount + 1000 WHERE id = ${lit(target.id)};`;
        check=async()=>(await c.query('SELECT amount FROM payments WHERE id=$1',[target.id])).rows[0];guard='Trigger trg_payments_guard (BEFORE UPDATE)';
        target={...target,label:`Thanh toán của đơn TJ-${String(target.number).padStart(5,'0')}`};
      }else{
        target=(await c.query('SELECT id,name,stock FROM products WHERE active ORDER BY id LIMIT 1')).rows[0];
        sql=`UPDATE products SET stock = -1 WHERE id = ${target.id};`;
        check=async()=>(await c.query('SELECT stock FROM products WHERE id=$1',[target.id])).rows[0];guard='Ràng buộc CHECK (stock >= 0) của bảng';
        target={...target,label:target.name};
      }
      const before=await check();
      await c.query('SAVEPOINT thu_vi_pham');
      let error=null;
      try{await c.query(sql.split(';')[0]);}
      catch(e){if(!e.code)throw e;error={message:e.message,sqlstate:e.code,hint:e.hint||null,constraint:e.constraint||null};}
      await c.query('ROLLBACK TO SAVEPOINT thu_vi_pham');
      const after=await check();
      await c.query('ROLLBACK');
      return {kind,guard,target,sql,error,before,after,blocked:!!error};
    });
    res.json(out);
  });

  // ------------------------------------------------------------ 04 Index
  app.get('/api/admin/lab/index',async(req,res)=>{
    const [table,indexes,history]=await Promise.all([
      pool.query("SELECT (SELECT count(*) FROM lab.bench_orders)::bigint AS rows,pg_total_relation_size('lab.bench_orders') AS bytes"),
      pool.query("SELECT indexname,indexdef,pg_relation_size(('lab.'||indexname)::regclass) AS bytes FROM pg_indexes WHERE schemaname='lab' ORDER BY indexname"),
      pool.query('SELECT id,created_at,row_count,scenario,label,before_ms,after_ms,build_ms,index_bytes,insert_before_ms,insert_after_ms FROM benchmark_results WHERE scenario IS NOT NULL ORDER BY id DESC LIMIT 40')
    ]);
    const appIndexes=(await pool.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname")).rows;
    res.json({...table.rows[0],indexes:indexes.rows,scenarios:INDEX_SCENARIOS,history:history.rows,app_indexes:appIndexes,running:longJob});
  });
  app.post('/api/admin/lab/index/generate',async(req,res)=>{
    const {rows}=z.object({rows:z.union([z.literal(100000),z.literal(500000),z.literal(1000000)])}).parse(req.body);
    const out=await exclusive('sinh dữ liệu mẫu',()=>withClient(req.user.email,async(c,notices)=>{
      await c.query("SET LOCAL statement_timeout='170s'");
      const r=(await c.query('CALL lab.generate_bench_data($1,NULL,NULL)',[rows])).rows[0];
      await c.query('COMMIT');return {...r,notices,sql:`CALL lab.generate_bench_data(${rows}, NULL, NULL);`};
    }));
    res.json(out);
  });
  app.post('/api/admin/lab/index/run',async(req,res)=>{
    const body=z.object({scenario:z.enum(INDEX_SCENARIOS.map(s=>s.key)),runs:z.number().int().min(3).max(15).default(7)}).parse(req.body);
    const out=await exclusive('đo index',()=>withClient(req.user.email,async(c,notices)=>{
      await c.query("SET LOCAL statement_timeout='170s'");
      const r=(await c.query('SELECT * FROM lab.run_index_benchmark($1,$2)',[body.scenario,body.runs])).rows[0];
      await c.query('COMMIT');return {...r,notices,sql:`SELECT * FROM lab.run_index_benchmark('${body.scenario}', ${body.runs});`};
    }));
    res.json(out);
  });

  // ------------------------------------------------------------ 05 AI & phân tích
  app.post('/api/admin/lab/search/compare',async(req,res)=>{
    const {query}=z.object({query:z.string().trim().min(2).max(300)}).parse(req.body);
    const pattern='%'+query.replace(/[\\%_]/g,'\\$&')+'%';
    const likeSql=`SELECT id, name, price FROM products\nWHERE active AND (name || ' ' || description) ILIKE ${lit(pattern)}\nLIMIT 12;`;
    const like=(await pool.query("SELECT id,name,category,price,image_url FROM products WHERE active AND (name||' '||description) ILIKE $1 ORDER BY sort_order,id LIMIT 12",[pattern])).rows;
    const semanticSql=`-- $1 = vector 768 chiều Gemini tạo từ câu hỏi\nSELECT id, name, price,\n       cosine_similarity(embedding, $1) AS similarity\nFROM products\nWHERE active AND embedding IS NOT NULL\nORDER BY similarity DESC\nLIMIT 12;`;
    let semantic=null,unavailable=null;
    const indexed=Number((await pool.query('SELECT count(*) FROM products WHERE active AND embedding IS NOT NULL AND embedding_model=$1',[model()])).rows[0].count);
    if(!process.env.GEMINI_API_KEY)unavailable='Chưa cấu hình GEMINI_API_KEY nên chưa gọi được Gemini để tạo vector cho câu hỏi.';
    else if(!indexed)unavailable='Chưa có embedding sản phẩm. Vào tab AI & phân tích → Đồng bộ embedding.';
    else{
      const t0=performance.now();const vector=await embed(query,'RETRIEVAL_QUERY');const embedMs=performance.now()-t0;
      const t1=performance.now();
      semantic=(await pool.query('SELECT id,name,category,price,image_url,cosine_similarity(embedding,$1::double precision[]) AS similarity FROM products WHERE active AND embedding IS NOT NULL AND embedding_model=$2 ORDER BY similarity DESC NULLS LAST LIMIT 12',[vector,model()])).rows;
      semantic={rows:semantic,embed_ms:embedMs,query_ms:performance.now()-t1,dimensions:vector.length};
    }
    res.json({query,like:{rows:like,sql:likeSql},semantic,semantic_sql:semanticSql,unavailable,indexed,model:model()});
  });
}

// Dự báo nhu cầu và phân loại khách: chức năng phân tích của cửa hàng (tab AI & phân tích),
// luôn bật, không phụ thuộc Phòng thực hành.
export function analyticsRoutes(app){
  app.get('/api/admin/analytics/forecast',async(req,res)=>{
    const q=z.object({horizon:z.coerce.number().int().min(1).max(30).default(7),history:z.coerce.number().int().min(14).max(365).default(28)}).parse(req.query);
    const rows=(await pool.query('SELECT * FROM forecast_product_demand($1,$2)',[q.horizon,q.history])).rows;
    const totals=rows.reduce((s,r)=>{s.ma+=Number(r.mae_ma);s.lr+=Number(r.mae_lr);return s;},{ma:0,lr:0});
    res.json({...q,rows,mae:{ma:rows.length?totals.ma/rows.length:null,lr:rows.length?totals.lr/rows.length:null},
      sql:`SELECT * FROM forecast_product_demand(${q.horizon}, ${q.history});`});
  });
  app.get('/api/admin/analytics/forecast/:id',async(req,res)=>{
    const id=z.coerce.number().int().positive().parse(req.params.id);
    const q=z.object({horizon:z.coerce.number().int().min(1).max(30).default(7),history:z.coerce.number().int().min(14).max(365).default(28),days:z.coerce.number().int().min(14).max(365).default(90)}).parse(req.query);
    const [series,model_]=await Promise.all([
      pool.query('SELECT day,quantity FROM product_daily_sales($1,$2)',[id,q.days]),
      pool.query('SELECT * FROM forecast_product_demand($1,$2) WHERE product_id=$3',[q.horizon,q.history,id])
    ]);
    if(!model_.rows[0])throw httpError(404,'Không tìm thấy sản phẩm đang bán.');
    res.json({...q,series:series.rows,model:model_.rows[0]});
  });
  app.get('/api/admin/analytics/segments',async(req,res)=>{
    const rows=(await pool.query('SELECT * FROM customer_segments(180)')).rows;
    const revenue=rows.reduce((s,r)=>s+Number(r.monetary),0);
    const groups={};
    for(const r of rows){const g=groups[r.segment]??={segment:r.segment,customers:0,revenue:0};g.customers++;g.revenue+=Number(r.monetary);}
    const heat=[];for(let r=5;r>=1;r--)for(let f=1;f<=5;f++){const cell=rows.filter(x=>x.r_score===r&&x.f_score===f);heat.push({r,f,count:cell.length,avg_monetary:cell.length?cell.reduce((s,x)=>s+Number(x.monetary),0)/cell.length:0});}
    res.json({rows,groups:Object.values(groups).map(g=>({...g,share:revenue?g.revenue/revenue:0})),heat,revenue,sql:'SELECT * FROM customer_segments(180);'});
  });
}
