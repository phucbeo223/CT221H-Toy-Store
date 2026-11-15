// Kiểm chứng nhanh các API quản trị và Phòng thực hành CSDL trên database đang chạy.
// Chạy khi API đang hoạt động: node scripts/check-api.mjs  (TEST_API_URL để đổi địa chỉ, Docker: http://localhost:5173)
// Phần Phòng thực hành chỉ được kiểm tra khi máy chủ bật DB_LAB_ENABLED=1.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.TEST_API_URL||'http://127.0.0.1:3001';
const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@toyjoy.vn',password:'Admin@12345'})});
assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0],results={};
async function request(path,body){
  const r=await fetch(base+'/api'+path,{method:body?'POST':'GET',headers:{cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json();assert.equal(r.status,200,`${path}: ${JSON.stringify(data)}`);return data;
}
try{
  for(const path of ['dashboard','products','orders','audit','ai','features','analytics/forecast','analytics/segments']){
    const data=await request('/admin/'+path);results[path]=Object.keys(data);
  }
  const features=await request('/admin/features');
  if(features.db_lab){
  const overview=await request('/admin/lab/overview');
  for(const name of ['place_order','cancel_order','update_order_status','restock_product'])assert.ok(overview.procedures.some(p=>p.name===name),name);
  for(const name of ['trg_orders_guard','trg_payments_guard','trg_order_items_sold','trg_wallet_audit'])assert.ok(overview.triggers.some(t=>t.name===name),name);

  // 01 · gọi thủ tục rồi ROLLBACK: có ghi trong giao dịch nhưng không lưu
  const lookups=await request('/admin/lab/lookups');
  const product=lookups.products.find(p=>p.stock>0);
  const call=await request('/admin/lab/procedures/call',{name:'place_order',commit:false,params:{p_user_id:lookups.customers[0].id,p_items:[{product_id:product.id,quantity:1}],p_method:'cod',p_address:{name:'Kiểm chứng',phone:'0900000000',detail:'check-api'},p_request_key:'check-'+Date.now()}});
  assert.equal(call.ok,true);assert.equal(call.ended,'ROLLBACK');assert.equal(call.changes.find(c=>c.key==='orders').delta,1);
  results.procedure={ms:call.ms,out:call.out,notices:call.notices};

  // 02 · ba kịch bản lỗi đều khôi phục nguyên hiện trạng
  for(const scenario of ['system_error','out_of_stock','insufficient_wallet']){
    const r=await request('/admin/lab/transactions',{scenario});
    assert.equal(r.ended,'ROLLBACK',scenario);assert.equal(r.restored,true,scenario);results[scenario]=r.error;
  }

  // 03 · trigger chặn vi phạm, dữ liệu giữ nguyên
  for(const kind of ['order_status','payment_amount','negative_stock']){
    const r=await request('/admin/lab/triggers/violation',{kind});
    assert.equal(r.blocked,true,kind);assert.deepEqual(r.before,r.after);results['violation_'+kind]=r.error.message;
  }

  // 04 · index tìm chính xác trên 100.000 dòng phải nhanh hơn và dùng index
  await request('/admin/lab/index/generate',{rows:100000});
  const bench=await request('/admin/lab/index/run',{scenario:'equality',runs:5});
  assert.ok(bench.after_ms<bench.before_ms);assert.match(JSON.stringify(bench.after_plan),/Index/);
  results.index={before_ms:bench.before_ms,after_ms:bench.after_ms,speedup:(bench.before_ms/Math.max(bench.after_ms,.001)).toFixed(1)};

  }else console.log('Phòng thực hành đang tắt (DB_LAB_ENABLED≠1): bỏ qua phần 01–04, chỉ kiểm tra phân tích.');

  // 05 · hàm phân tích trả kết quả (luôn bật)
  const fc=await request('/admin/analytics/forecast');assert.ok(fc.rows.length>0);
  const seg=await request('/admin/analytics/segments');assert.ok(seg.groups.length>0);
  results.analytics={products:fc.rows.length,mae:fc.mae,segments:seg.groups.map(g=>`${g.segment}: ${g.customers}`)};

  await mkdir('outputs',{recursive:true});await writeFile('outputs/verification.json',JSON.stringify(results,null,2));
  console.log(JSON.stringify(features.db_lab?{procedure:results.procedure.out,transactions:'3/3 khôi phục',violations:'3/3 bị chặn',index:results.index,analytics:results.analytics}:{db_lab:false,analytics:results.analytics},null,2));
}finally{await fetch(base+'/api/auth/logout',{method:'POST',headers:{cookie}});}
