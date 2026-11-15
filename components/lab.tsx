'use client';
// Phòng thực hành CSDL: trình bày 5 yêu cầu của đồ án Hệ quản trị CSDL trên dữ liệu thật.
import {useState,useEffect,useCallback,useMemo,type ReactNode} from 'react';
import {ScrollText,Play,Copy,Check,CircleCheck,CircleX,CircleDashed,Minus,Maximize2,Minimize2,Plug,Search,Sparkles,Users,ShieldAlert,RefreshCw,LoaderCircle,Download,Info,Undo2,Plus,Trash2} from 'lucide-react';
import {api,money,date,statusName,type User} from '@/lib/toyjoy';
import './lab.css';

// Dữ liệu JSON từ API có nhiều dạng; dùng kiểu mở cho gọn.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any=any;
const num=(n:Any,d=0)=>Number(n).toLocaleString('vi-VN',{maximumFractionDigits:d,minimumFractionDigits:0});
const ms=(n:Any)=>{const v=Number(n);if(!Number.isFinite(v))return '—';return (v<1?num(v,3):v<100?num(v,2):num(v,1))+' ms';};
const bytes=(n:Any)=>{const v=Number(n);if(!v)return '—';return v>=1048576?num(v/1048576,1)+' MB':num(v/1024,0)+' KB';};
const code=(n:number)=>'TJ-'+String(n).padStart(5,'0');
const lit=(v:Any)=>v===null||v===undefined?'NULL':`'${String(v).replaceAll("'","''")}'`;
const randKey=()=>'lab-'+Math.random().toString(36).slice(2,10);

// ---------------------------------------------------------------- khối SQL có tô màu cú pháp
const KEYWORDS=new Set('SELECT FROM WHERE AND OR NOT IN IS NULL ORDER BY DESC ASC LIMIT INSERT INTO VALUES UPDATE SET DELETE CALL BEGIN COMMIT ROLLBACK SAVEPOINT CREATE REPLACE PROCEDURE FUNCTION TRIGGER INDEX ON USING RETURNS RETURN LANGUAGE DECLARE IF THEN ELSE ELSIF END LOOP FOR EACH ROW EXECUTE AS CASE WHEN RAISE EXCEPTION NOTICE PERFORM FOUND JOIN LEFT GROUP WITH TABLE BEFORE AFTER OUT INOUT DEFAULT EXPLAIN ANALYZE ILIKE LIKE BETWEEN DISTINCT EXISTS UNION ALL ANY ARRAY TRUE FALSE NEW OLD STABLE IMMUTABLE PLPGSQL SQL TO'.split(' '));
function highlight(sql:string){
  const out:ReactNode[]=[];const re=/(--[^\n]*)|('(?:[^']|'')*')|(\$\$)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z_0-9]*\b)/g;
  let last=0,m:RegExpExecArray|null,k=0;
  while((m=re.exec(sql))){
    if(m.index>last)out.push(sql.slice(last,m.index));
    const t=m[0];
    if(m[1])out.push(<span key={k++} className="sql-c">{t}</span>);
    else if(m[2])out.push(<span key={k++} className="sql-s">{t}</span>);
    else if(m[3])out.push(<span key={k++} className="sql-k">{t}</span>);
    else if(m[4])out.push(<span key={k++} className="sql-n">{t}</span>);
    else out.push(KEYWORDS.has(t.toUpperCase())?<span key={k++} className="sql-k">{t}</span>:t);
    last=m.index+t.length;
  }
  out.push(sql.slice(last));return out;
}
export function SqlBlock({sql,label,max}:{sql:string;label?:string;max?:number}){
  const [copied,setCopied]=useState(false);
  const copy=async()=>{try{await navigator.clipboard.writeText(sql);setCopied(true);setTimeout(()=>setCopied(false),1500);}catch{/* trình duyệt chặn clipboard */}};
  return <div className="sql-block">
    <div className="sql-head"><span>{label||'SQL'}</span><button type="button" onClick={copy} aria-label="Sao chép câu SQL">{copied?<Check size={15}/>:<Copy size={15}/>}{copied?'Đã chép':'Sao chép'}</button></div>
    <pre style={max?{maxHeight:max}:undefined}><code>{highlight(sql)}</code></pre>
  </div>;
}

function Section({no,id,title,goal,children,notes}:{no:string;id:string;title:string;goal:string;children:ReactNode;notes?:string[]}){
  return <section className="lab-section" id={id} aria-labelledby={id+'-h'}>
    <header className="lab-section-head"><span className="lab-no" aria-hidden="true">{no}</span><div><h2 id={id+'-h'}>{title}</h2><p>{goal}</p></div></header>
    {children}
    {notes&&<ul className="lab-notes">{notes.map(n=><li key={n}>{n}</li>)}</ul>}
  </section>;
}
function Card({title,children,aside,className}:{title?:ReactNode;children:ReactNode;aside?:ReactNode;className?:string}){
  return <div className={'lab-card '+(className||'')}>{(title||aside)&&<div className="lab-card-head">{title&&<h3>{title}</h3>}{aside}</div>}{children}</div>;
}
function ErrorBox({error}:{error:Any}){
  if(!error)return null;
  return <div className="lab-banner danger" role="alert"><CircleX size={20}/><div><b>{error.message||error.error||String(error)}</b>{error.hint&&<p>{error.hint}</p>}{(error.sqlstate||error.code)&&<small>SQLSTATE {error.sqlstate||error.code}{error.constraint?` · ràng buộc ${error.constraint}`:''}</small>}</div></div>;
}
function Banner({tone,icon,children}:{tone:'success'|'info'|'warning'|'danger';icon?:ReactNode;children:ReactNode}){
  return <div className={'lab-banner '+tone}>{icon||<Info size={20}/>}<div>{children}</div></div>;
}
function useRunner(){
  const [busy,setBusy]=useState(false),[error,setError]=useState<Any>(null);
  const run=useCallback(async(fn:()=>Promise<void>)=>{setBusy(true);setError(null);try{await fn();}catch(e){setError({message:(e as Error).message});}finally{setBusy(false);}},[]);
  return {busy,error,run,setError};
}
function RunButton({busy,onClick,children,disabled,tone='dark'}:{busy:boolean;onClick:()=>void;children:ReactNode;disabled?:boolean;tone?:'dark'|'outline'}){
  return <button type="button" className={'lab-btn '+tone} disabled={busy||disabled} onClick={onClick}>{busy?<LoaderCircle size={17} className="spin"/>:<Play size={16}/>}{children}</button>;
}
function EndChip({ended}:{ended?:string}){
  if(!ended)return null;
  return <span className={'lab-chip '+(ended==='COMMIT'?'success':'info')}>{ended==='COMMIT'?'Đã COMMIT – lưu thật':'Đã ROLLBACK – không lưu'}</span>;
}
function CommitToggle({commit,setCommit}:{commit:boolean;setCommit:(b:boolean)=>void}){
  return <div className="lab-seg" role="radiogroup" aria-label="Kết thúc giao dịch">
    <button type="button" role="radio" aria-checked={!commit} className={!commit?'on':''} onClick={()=>setCommit(false)}>ROLLBACK · chạy thử</button>
    <button type="button" role="radio" aria-checked={commit} className={commit?'on':''} onClick={()=>setCommit(true)}>COMMIT · lưu thật</button>
  </div>;
}
function ChangesTable({rows,showDuring}:{rows:Any[];showDuring?:boolean}){
  return <div className="lab-table-wrap"><table className="lab-table">
    <thead><tr><th scope="col">Dữ liệu</th><th scope="col" className="r">Trước</th>{showDuring&&<th scope="col" className="r">Trong giao dịch</th>}<th scope="col" className="r">Sau</th><th scope="col" className="r">Thay đổi</th></tr></thead>
    <tbody>{rows.map((r:Any)=>{const d=r.after-r.before;return <tr key={r.key} className={(r.delta??d)!==0?'changed':''}>
      <td>{r.label}</td><td className="r num">{num(r.before)}</td>
      {showDuring&&<td className={'r num '+(r.during!==null&&r.during!==r.before?'hl':'')}>{r.during===null?'—':num(r.during)}</td>}
      <td className="r num">{num(r.after)}</td>
      <td className="r num">{(r.delta??d)===0?<span className="muted">=</span>:<b>{(r.delta??d)>0?'+':''}{num(r.delta??d)}</b>}</td>
    </tr>;})}</tbody>
  </table></div>;
}

// ================================================================ 01 THỦ TỤC LƯU
const CALLABLE=['place_order','cancel_order','update_order_status','restock_product'];
function ProcedureSection({overview,lookups,refresh}:{overview:Any;lookups:Any;refresh:()=>void}){
  const procs=overview.procedures.filter((p:Any)=>p.kind==='p');
  const [name,setName]=useState('place_order'),[view,setView]=useState<'call'|'source'>('call'),[commit,setCommit]=useState(false),[result,setResult]=useState<Any>(null);
  const customers=lookups.customers,products=lookups.products,orders=lookups.orders;
  const [customer,setCustomer]=useState(customers[0]?.id||''),[items,setItems]=useState([{product_id:products[0]?.id||0,quantity:1}]);
  const [method,setMethod]=useState('cod'),[address,setAddress]=useState({name:'Minh Anh',phone:'0901234567',detail:'12 Đường 3/2, Ninh Kiều, Cần Thơ'}),[key,setKey]=useState(randKey());
  const [order,setOrder]=useState(orders[0]?.id||''),[status,setStatus]=useState('shipping'),[product,setProduct]=useState(products[0]?.id||0),[qty,setQty]=useState(10);
  const {busy,error,run}=useRunner();
  const proc=procs.find((p:Any)=>p.name===name)||procs[0];
  const pickOrder=(id:string)=>{setOrder(id);const o=orders.find((x:Any)=>x.id===id);if(o)setCustomer(o.user_id);};
  const params:Any=useMemo(()=>({
    place_order:{p_user_id:customer,p_items:items,p_method:method,p_address:address,p_request_key:key},
    cancel_order:{p_user_id:customer,p_order_id:order},
    update_order_status:{p_order_id:order,p_status:status},
    restock_product:{p_product_id:Number(product),p_quantity:Number(qty)}
  })[name],[name,customer,items,method,address,key,order,status,product,qty]);
  const preview=name==='place_order'?`CALL place_order(\n  ${lit(customer)}::uuid,\n  ${lit(JSON.stringify(items))}::jsonb,\n  ${lit(method)},\n  ${lit(JSON.stringify(address))}::jsonb,\n  ${lit(key)},\n  NULL, NULL\n);`
    :name==='cancel_order'?`CALL cancel_order(${lit(customer)}::uuid, ${lit(order)}::uuid, NULL);`
    :name==='update_order_status'?`CALL update_order_status(${lit(order)}::uuid, ${lit(status)}, NULL, NULL);`
    :`CALL restock_product(${product}, ${qty}, NULL, NULL);`;
  const call=()=>run(async()=>{const r=await api('/admin/lab/procedures/call',{method:'POST',body:JSON.stringify({name,params,commit})});setResult(r);if(r.ok&&commit)refresh();});
  const custName=(id:string)=>customers.find((c:Any)=>c.id===id)?.name||'—';
  return <Section no="01" id="lab-procedures" title="Thủ tục lưu" goal="Cài thủ tục trong PostgreSQL, truyền tham số IN, nhận kết quả qua tham số OUT; gọi được từ ứng dụng và từ pgAdmin."
    notes={['Ứng dụng không tự tính tổng tiền hay trừ kho: mọi bước nằm trong thủ tục, chạy trên một giao dịch.','Chọn ROLLBACK để chạy thử mà không lưu; con số "Thay đổi" vẫn cho thấy thủ tục đã ghi gì trước khi hoàn tác.','NOTICE là thông điệp RAISE NOTICE bên trong thủ tục – trong pgAdmin xem ở tab Messages.']}>
    <div className="lab-split">
      <nav className="lab-list" aria-label="Thủ tục trong CSDL">
        {procs.map((p:Any)=><button type="button" key={p.schema+p.name} className={p.name===name?'on':''} onClick={()=>{setName(p.name);setResult(null);if(!CALLABLE.includes(p.name))setView('source');}}>
          <b>{p.schema!=='public'&&<span className="muted">{p.schema}.</span>}{p.name}</b>
          <small>{p.params.filter((a:Any)=>a.mode==='IN').length} IN · {p.params.filter((a:Any)=>a.mode!=='IN').length} OUT</small>
        </button>)}
      </nav>
      <div className="lab-split-main">
        {proc&&<>
          <p className="lab-lead">{proc.comment}</p>
          <div className="lab-table-wrap"><table className="lab-table">
            <thead><tr><th scope="col">Tham số</th><th scope="col">Chiều</th><th scope="col">Kiểu</th></tr></thead>
            <tbody>{proc.params.map((a:Any)=><tr key={a.name}><td className="mono">{a.name}</td><td><span className={'lab-chip '+(a.mode==='IN'?'info':'success')}>{a.mode}</span></td><td className="mono">{a.type}</td></tr>)}</tbody>
          </table></div>
          <div className="lab-tabs" role="tablist">
            {CALLABLE.includes(proc.name)&&<button type="button" role="tab" aria-selected={view==='call'} className={view==='call'?'on':''} onClick={()=>setView('call')}>Gọi thử</button>}
            <button type="button" role="tab" aria-selected={view==='source'} className={view==='source'?'on':''} onClick={()=>setView('source')}>Mã nguồn (cài đặt)</button>
          </div>
          {view==='source'||!CALLABLE.includes(proc.name)?<SqlBlock sql={proc.source} label={`pg_get_functiondef('${proc.schema==='public'?'':proc.schema+'.'}${proc.name}')`} max={460}/>:<>
            <div className="lab-form">
              {(name==='place_order'||name==='cancel_order')&&<label>p_user_id · khách hàng<select value={customer} onChange={e=>setCustomer(e.target.value)}>{customers.map((c:Any)=><option key={c.id} value={c.id}>{c.name} · {c.email} · ví {money(c.wallet_balance)}</option>)}</select></label>}
              {name==='place_order'&&<>
                <fieldset><legend>p_items · giỏ hàng (jsonb)</legend>
                  {items.map((it,i)=><div className="lab-row" key={i}>
                    <select aria-label={`Sản phẩm dòng ${i+1}`} value={it.product_id} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,product_id:Number(e.target.value)}:x))}>{products.map((p:Any)=><option key={p.id} value={p.id}>#{p.id} {p.name} · {money(p.price)} · còn {p.stock}</option>)}</select>
                    <input aria-label={`Số lượng dòng ${i+1}`} type="number" value={it.quantity} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,quantity:Number(e.target.value)}:x))}/>
                    <button type="button" className="lab-icon" aria-label={`Xóa dòng ${i+1}`} disabled={items.length===1} onClick={()=>setItems(items.filter((_,j)=>j!==i))}><Trash2 size={16}/></button>
                  </div>)}
                  <button type="button" className="lab-text-btn" onClick={()=>setItems([...items,{product_id:products[1]?.id||products[0]?.id,quantity:1}])}><Plus size={15}/> Thêm món</button>
                </fieldset>
                <div className="lab-row">
                  <label>p_method<select value={method} onChange={e=>setMethod(e.target.value)}><option value="cod">cod · trả khi nhận hàng</option><option value="wallet">wallet · ví demo</option><option value="bitcoin">bitcoin · (không hợp lệ, để thấy lỗi)</option></select></label>
                  <label>p_request_key<span className="lab-row tight"><input value={key} onChange={e=>setKey(e.target.value)}/><button type="button" className="lab-icon" aria-label="Tạo khóa mới" onClick={()=>setKey(randKey())}><RefreshCw size={15}/></button></span></label>
                </div>
                <div className="lab-row">
                  <label>Người nhận<input value={address.name} onChange={e=>setAddress({...address,name:e.target.value})}/></label>
                  <label>Điện thoại<input value={address.phone} onChange={e=>setAddress({...address,phone:e.target.value})}/></label>
                  <label className="grow">Địa chỉ<input value={address.detail} onChange={e=>setAddress({...address,detail:e.target.value})}/></label>
                </div>
                <p className="lab-hint">Mẹo: gọi lại với cùng <code>p_request_key</code> và COMMIT để thấy thủ tục trả lại đơn cũ thay vì tạo đơn trùng.</p>
              </>}
              {(name==='cancel_order'||name==='update_order_status')&&<label>p_order_id · đơn hàng<select value={order} onChange={e=>pickOrder(e.target.value)}>{orders.map((o:Any)=><option key={o.id} value={o.id}>{code(o.number)} · {o.name} · {statusName[o.status]||o.status} · {money(o.total)}</option>)}</select></label>}
              {name==='cancel_order'&&<p className="lab-hint">Khách đang chọn: <b>{custName(customer)}</b>. Đổi sang khách khác để thấy thủ tục từ chối hủy đơn không thuộc về họ.</p>}
              {name==='update_order_status'&&<label>p_status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="shipping">shipping · Đang giao hàng</option><option value="completed">completed · Hoàn tất</option><option value="pending">pending · (không hợp lệ)</option></select></label>}
              {name==='restock_product'&&<div className="lab-row">
                <label className="grow">p_product_id<select value={product} onChange={e=>setProduct(Number(e.target.value))}>{products.map((p:Any)=><option key={p.id} value={p.id}>#{p.id} {p.name} · còn {p.stock}</option>)}</select></label>
                <label>p_quantity<input type="number" value={qty} onChange={e=>setQty(Number(e.target.value))}/></label>
              </div>}
            </div>
            <SqlBlock sql={preview} label="Câu lệnh sẽ chạy"/>
            <div className="lab-actions"><CommitToggle commit={commit} setCommit={setCommit}/><RunButton busy={busy} onClick={call}>Chạy thủ tục</RunButton></div>
            <ErrorBox error={error}/>
            {result&&<div className="lab-result" aria-live="polite">
              <div className="lab-result-head">{result.ok?<span className="lab-chip success"><CircleCheck size={15}/> Thành công</span>:<span className="lab-chip danger"><CircleX size={15}/> PostgreSQL từ chối</span>}<EndChip ended={result.ended}/><span className="lab-chip">{ms(result.ms)}</span></div>
              {!result.ok&&<ErrorBox error={result}/>}
              {result.ok&&<div className="lab-out">{Object.entries(result.out||{}).map(([k,v])=><div key={k}><small className="mono">OUT {k}</small><b className="mono">{k==='p_total'?money(v as Any):String(v)}</b></div>)}</div>}
              {result.notices?.length>0&&<div className="lab-notices"><b>NOTICE</b>{result.notices.map((n:string,i:number)=><code key={i}>{n}</code>)}</div>}
              <h4>Dữ liệu bị ảnh hưởng (đo trong cùng giao dịch)</h4>
              <ChangesTable rows={result.changes}/>
            </div>}
          </>}
        </>}
      </div>
    </div>
  </Section>;
}

// ================================================================ 02 GIAO DỊCH
const SCENARIOS=[
  {key:'success',title:'Thành công',desc:'Đặt 1 món rẻ nhất. Mọi bước chạy xong → COMMIT.'},
  {key:'out_of_stock',title:'Món thứ hai hết hàng',desc:'Món đầu đủ hàng, món sau vượt tồn kho → thủ tục RAISE EXCEPTION → ROLLBACK.'},
  {key:'insufficient_wallet',title:'Ví không đủ tiền',desc:'Trả bằng ví cho giỏ hàng đắt hơn số dư → ROLLBACK.'},
  {key:'system_error',title:'Lỗi hệ thống giữa chừng',desc:'Đơn đã ghi, kho đã trừ, trigger đã chạy, rồi SELECT 1/0 → ROLLBACK toàn bộ.'}
];
function StepIcon({s}:{s:string}){return s==='ok'?<CircleCheck size={18}/>:s==='error'?<CircleX size={18}/>:s==='skipped'?<Minus size={18}/>:<CircleDashed size={18}/>;}
function TransactionSection({lookups,refresh,notify}:{lookups:Any;refresh:()=>void;notify:(s:string)=>void}){
  const [scenario,setScenario]=useState('system_error'),[customer,setCustomer]=useState(lookups.customers[0]?.id||''),[result,setResult]=useState<Any>(null),[undo,setUndo]=useState<Any>(null),[race,setRace]=useState<Any>(null);
  const tx=useRunner(),rc=useRunner();
  const start=()=>tx.run(async()=>{setUndo(null);const r=await api('/admin/lab/transactions',{method:'POST',body:JSON.stringify({scenario,customer_id:customer||undefined})});setResult(r);if(r.ended==='COMMIT')refresh();});
  const compensate=()=>tx.run(async()=>{const r=await api('/admin/lab/transactions/undo',{method:'POST',body:JSON.stringify({order_id:result.output.p_order_id})});setUndo(r);notify('Đã hủy đơn bằng cancel_order – giao dịch bù trừ.');refresh();});
  const startRace=()=>rc.run(async()=>setRace(await api('/admin/lab/transactions/concurrency',{method:'POST',body:'{}'})));
  return <Section no="02" id="lab-transactions" title="Giao dịch & khôi phục" goal="Đặt hàng và trả tiền là một khối: thành công thì lưu tất cả, có sự cố thì PostgreSQL khôi phục nguyên hiện trạng."
    notes={['ROLLBACK hoàn tác cả dữ liệu do trigger ghi (nhật ký, thông báo, sold_count), vì trigger chạy trong cùng giao dịch.','Số thứ tự tự tăng (identity) không quay lại khi ROLLBACK, nên mã đơn có thể nhảy số.','Khi đã COMMIT, muốn đảo ngược phải chạy một giao dịch bù trừ (cancel_order) chứ không ROLLBACK được nữa.']}>
    <Card>
      <div className="lab-row">
        <label className="grow">Khách hàng chạy kịch bản<select value={customer} onChange={e=>setCustomer(e.target.value)}>{lookups.customers.map((c:Any)=><option key={c.id} value={c.id}>{c.name} · ví {money(c.wallet_balance)}</option>)}</select></label>
      </div>
      <div className="lab-choices" role="radiogroup" aria-label="Kịch bản giao dịch">
        {SCENARIOS.map(s=><button type="button" role="radio" aria-checked={scenario===s.key} key={s.key} className={scenario===s.key?'on':''} onClick={()=>setScenario(s.key)}><b>{s.title}</b><span>{s.desc}</span></button>)}
      </div>
      <div className="lab-actions"><span className="lab-hint">Mỗi lần chạy đọc dữ liệu thật trước, trong và sau giao dịch.</span><RunButton busy={tx.busy} onClick={start}>Chạy kịch bản</RunButton></div>
      <ErrorBox error={tx.error}/>
      {result&&<div className="lab-result" aria-live="polite">
        {result.ended==='COMMIT'?<Banner tone="success" icon={<CircleCheck size={20}/>}><b>Giao dịch đã COMMIT – thay đổi được lưu.</b><p>Đơn {result.output?.p_order_id} · tổng {money(result.output?.p_total)}</p></Banner>
          :<Banner tone={result.restored?'success':'warning'} icon={<Undo2 size={20}/>}><b>{result.restored?'ROLLBACK xong – dữ liệu đã trở về đúng trạng thái ban đầu.':'ROLLBACK xong – có thay đổi đồng thời từ nơi khác, xem bảng đối chiếu.'}</b>{result.error&&<p>Lỗi: {result.error.message} (SQLSTATE {result.error.sqlstate})</p>}</Banner>}
        <p className="lab-hint">{result.cart.note}</p>
        <ol className="lab-steps">{result.steps.map((s:Any,i:number)=><li key={i} className={s.status}><StepIcon s={s.status}/><div><b>{s.label}</b>{s.detail&&<small>{s.detail}</small>}{s.status==='skipped'&&<small>Không chạy</small>}</div></li>)}</ol>
        <h4>Đối chiếu trước – trong – sau giao dịch</h4>
        <ChangesTable rows={result.rows} showDuring/>
        {result.ended==='COMMIT'&&!undo&&<div className="lab-actions"><span className="lab-hint">Đơn này là dữ liệu thử. Có thể đảo ngược bằng giao dịch bù trừ.</span><button type="button" className="lab-btn outline" disabled={tx.busy} onClick={compensate}><Undo2 size={16}/> Hủy đơn bằng cancel_order</button></div>}
        {undo&&<Banner tone="info"><b>cancel_order trả về p_status = {undo.p_status}</b>{undo.notices?.map((n:string)=><p key={n}><code>{n}</code></p>)}</Banner>}
      </div>}
    </Card>
    <Card title="Hai khách mua cùng món cuối cùng" aside={<RunButton busy={rc.busy} onClick={startRace} tone="outline">Chạy song song</RunButton>}>
      <p className="lab-hint">Tạm đặt tồn kho của một món về 1, cho hai khách gọi <code>place_order</code> trên hai kết nối cùng lúc, sau đó tự dọn dữ liệu thử.</p>
      <ErrorBox error={rc.error}/>
      {race&&<>
        <div className="lab-lanes">{race.lanes.map((l:Any,i:number)=><div key={i} className={'lab-lane '+(l.ok?'ok':'fail')}>
          <div className="lab-lane-head"><b>Khách {i===0?'A':'B'} · {l.buyer}</b>{l.ok?<span className="lab-chip success"><CircleCheck size={14}/> Mua được</span>:<span className="lab-chip danger"><CircleX size={14}/> Bị từ chối</span>}</div>
          <ol>{l.events.map((e:Any,j:number)=><li key={j}><span className="mono">{num(e.at)} ms</span>{e.label}</li>)}</ol>
        </div>)}</div>
        <Banner tone="info"><b>{race.product.name}: tồn kho sau khi tranh mua = {race.stock_after}</b><p>{race.explanation}</p></Banner>
      </>}
    </Card>
  </Section>;
}

// ================================================================ 03 TRIGGER
function TriggerSection({overview,lookups,refresh}:{overview:Any;lookups:Any;refresh:()=>void}){
  const products=lookups.products;
  const [pid,setPid]=useState(products[0]?.id||0),[commit,setCommit]=useState(false),[result,setResult]=useState<Any>(null),[violation,setViolation]=useState<Any>(null);
  const p=products.find((x:Any)=>x.id===Number(pid))||products[0];
  const [fields,setFields]=useState<Any>(()=>({price:{on:true,value:Math.max(1000,Number(p?.price||0)-10000)},sort_order:{on:true,value:0},stock:{on:false,value:p?.stock||0},description:{on:false,value:'Phiên bản mô tả mới để thử đồng bộ embedding.'}}));
  const choose=(id:number)=>{setPid(id);const q=products.find((x:Any)=>x.id===id);if(q)setFields((f:Any)=>({...f,price:{...f.price,value:Math.max(1000,Number(q.price)-10000)},stock:{...f.stock,value:q.stock}}));};
  const tr=useRunner(),vr=useRunner();
  const changes=Object.fromEntries(Object.entries(fields).filter(([,f]:Any)=>f.on).map(([k,f]:Any)=>[k,k==='description'?String(f.value):Number(f.value)]));
  const preview=Object.keys(changes).length?`UPDATE products\nSET ${Object.entries(changes).map(([k,v])=>`${k} = ${typeof v==='string'?lit(v):v}`).join(',\n    ')}\nWHERE id = ${pid};`:'-- Chọn ít nhất một trường để cập nhật';
  const fire=()=>tr.run(async()=>{const r=await api('/admin/lab/triggers/run',{method:'POST',body:JSON.stringify({product_id:Number(pid),changes,commit})});setResult(r);if(r.ok&&commit)refresh();});
  const violate=(kind:string)=>vr.run(async()=>setViolation(await api('/admin/lab/triggers/violation',{method:'POST',body:JSON.stringify({kind})})));
  const field=(k:string,label:string,type='number')=><label className={'lab-field-toggle '+(fields[k].on?'on':'')}>
    <span><input type="checkbox" checked={fields[k].on} onChange={e=>setFields({...fields,[k]:{...fields[k],on:e.target.checked}})}/> {label}</span>
    {type==='text'?<textarea rows={2} disabled={!fields[k].on} value={fields[k].value} onChange={e=>setFields({...fields,[k]:{...fields[k],value:e.target.value}})}/>
      :<input type="number" disabled={!fields[k].on} value={fields[k].value} onChange={e=>setFields({...fields,[k]:{...fields[k],value:e.target.value}})}/>}
  </label>;
  return <Section no="03" id="lab-triggers" title="Trigger & ràng buộc dịch vụ" goal="Bẫy thay đổi dữ liệu: ghi giá trị cũ/mới, báo admin, thông báo tới mọi khách, đồng bộ dữ liệu và chặn thao tác sai quy tắc."
    notes={['BEFORE trigger có thể sửa NEW (đặt lại embedding, updated_at) hoặc RAISE EXCEPTION để chặn; AFTER trigger dùng để ghi nhật ký và thông báo.','CHECK chỉ kiểm tra một dòng; quy tắc liên quan nhiều bảng hay trạng thái cũ/mới (vòng đời đơn, thanh toán khớp đơn) cần trigger.','Cập nhật không đổi gì (ví dụ sort_order = sort_order) không sinh nhật ký – trigger so sánh OLD và NEW.']}>
    <div className="lab-flow" aria-label="Luồng trigger khi cập nhật sản phẩm">
      <div><b>UPDATE products</b><small>lệnh của admin</small></div><span aria-hidden="true">→</span>
      <div className="before"><b>BEFORE · trg_product_events</b><small>đặt lại embedding, updated_at; tạo thông báo</small></div><span aria-hidden="true">→</span>
      <div><b>Ghi dòng mới</b><small>CHECK được kiểm tra</small></div><span aria-hidden="true">→</span>
      <div className="after"><b>AFTER · trg_products_audit</b><small>ghi OLD/NEW vào audit_logs</small></div>
    </div>
    <Card title="Thử UPDATE và xem trigger phản ứng">
      <div className="lab-row">
        <label className="grow">Sản phẩm<select value={pid} onChange={e=>choose(Number(e.target.value))}>{products.map((x:Any)=><option key={x.id} value={x.id}>#{x.id} {x.name}</option>)}</select></label>
      </div>
      {p&&<div className="lab-facts"><span>Giá <b>{money(p.price)}</b></span><span>Tồn kho <b>{p.stock}</b></span><span>sort_order <b>{p.sort_order}</b></span><span>Đã bán <b>{p.sold_count}</b></span><span>Embedding <b>{p.has_embedding?'có':'chưa có'}</b></span></div>}
      <div className="lab-grid-4">{field('price','Giá mới (giảm để báo khách)')}{field('sort_order','sort_order')}{field('stock','Tồn kho (≤ 5 báo admin, 0→ có hàng báo khách)')}{field('description','Mô tả (đồng bộ embedding)','text')}</div>
      <SqlBlock sql={preview} label="Câu lệnh sẽ chạy"/>
      <div className="lab-actions"><CommitToggle commit={commit} setCommit={setCommit}/><RunButton busy={tr.busy} disabled={!Object.keys(changes).length} onClick={fire}>Chạy UPDATE</RunButton></div>
      <ErrorBox error={tr.error}/>
      {result&&!result.ok&&<ErrorBox error={result}/>}
      {result?.ok&&<div className="lab-result" aria-live="polite">
        <div className="lab-result-head"><EndChip ended={result.ended}/><span className="lab-chip">{result.audit.length} dòng nhật ký</span><span className="lab-chip">{result.notifications.length} thông báo</span></div>
        <div className="lab-grid-3">
          <div className="lab-mini"><h4><ScrollText size={17}/> Nhật ký OLD → NEW</h4>{result.audit.length===0?<p className="muted">Không có thay đổi thực sự nên trigger không ghi.</p>:result.audit.map((l:Any)=><AuditDiff key={l.id} log={l}/>)}</div>
          <div className="lab-mini"><h4><Users size={17}/> Thông báo vừa sinh</h4>{result.notifications.length===0?<p className="muted">Không có thông báo (giá không giảm, tồn kho không vượt ngưỡng).</p>:result.notifications.map((n:Any)=><div key={n.id} className="lab-noti"><b>{n.title}</b><p>{n.body}</p><span className={'lab-chip '+(n.audience==='all'?'info':n.audience==='admin'?'warning':'')}>{n.audience==='all'?`Tất cả khách · ${n.recipients} người`:n.audience==='admin'?'Admin':'1 khách'}</span></div>)}</div>
          <div className="lab-mini"><h4><RefreshCw size={17}/> Đồng bộ dữ liệu</h4><ul className="lab-sync">
            <li className={result.sync.updated_at_changed?'yes':''}>updated_at {result.sync.updated_at_changed?'được trigger cập nhật':'không đổi'}</li>
            <li className={result.sync.embedding_cleared?'yes':''}>{result.sync.embedding_cleared?'Embedding cũ bị xóa → cần đồng bộ lại AI':result.before.has_embedding?'Embedding giữ nguyên (mô tả không đổi)':'Sản phẩm chưa có embedding'}</li>
            <li>sold_count = {result.after.sold_count} (cộng/trừ tự động khi có đơn mới hoặc hủy đơn)</li>
          </ul></div>
        </div>
        {result.notices?.length>0&&<div className="lab-notices"><b>NOTICE</b>{result.notices.map((n:string,i:number)=><code key={i}>{n}</code>)}</div>}
      </div>}
    </Card>
    <Card title={<><ShieldAlert size={19}/> Thử vi phạm ràng buộc dịch vụ</>}>
      <p className="lab-hint">Mỗi nút chạy một câu UPDATE sai quy tắc trong SAVEPOINT. PostgreSQL phải từ chối và dữ liệu giữ nguyên.</p>
      <div className="lab-row wrap">
        <button type="button" className="lab-btn outline" disabled={vr.busy} onClick={()=>violate('order_status')}>Đơn Hoàn tất → Chờ xác nhận</button>
        <button type="button" className="lab-btn outline" disabled={vr.busy} onClick={()=>violate('payment_amount')}>Sửa số tiền thanh toán</button>
        <button type="button" className="lab-btn outline" disabled={vr.busy} onClick={()=>violate('negative_stock')}>Đặt tồn kho = −1</button>
      </div>
      <ErrorBox error={vr.error}/>
      {violation&&<div className="lab-result" aria-live="polite">
        <SqlBlock sql={violation.sql} label={violation.target.label}/>
        {violation.blocked?<Banner tone="success" icon={<ShieldAlert size={20}/>}><b>Bị chặn bởi: {violation.guard}</b><p>{violation.error.message}</p>{violation.error.hint&&<p>{violation.error.hint}</p>}<small>SQLSTATE {violation.error.sqlstate}{violation.error.constraint?` · ${violation.error.constraint}`:''}</small></Banner>
          :<Banner tone="danger"><b>Không bị chặn – cần kiểm tra lại ràng buộc!</b></Banner>}
        <p className="lab-hint">Dữ liệu trước: <code>{JSON.stringify(violation.before)}</code> · sau: <code>{JSON.stringify(violation.after)}</code> → {JSON.stringify(violation.before)===JSON.stringify(violation.after)?'không đổi':'đã đổi'}.</p>
      </div>}
    </Card>
    <Card title={`${overview.triggers.length} trigger đang hoạt động`}>
      <div className="lab-table-wrap"><table className="lab-table">
        <thead><tr><th scope="col">Trigger</th><th scope="col">Bảng</th><th scope="col">Thời điểm</th><th scope="col">Sự kiện</th><th scope="col">Chức năng</th></tr></thead>
        <tbody>{overview.triggers.map((t:Any)=><tr key={t.name}><td className="mono">{t.name}</td><td className="mono">{t.table_name}</td><td><span className={'lab-chip '+(t.timing==='BEFORE'?'warning':'info')}>{t.timing}</span></td><td>{t.events.join(', ')}</td><td>{t.description}<details><summary>Mã nguồn hàm {t.function_name}()</summary><SqlBlock sql={t.definition+';\n\n'+t.source} max={320}/></details></td></tr>)}</tbody>
      </table></div>
    </Card>
  </Section>;
}
function AuditDiff({log}:{log:Any}){
  const keys=Array.from(new Set([...Object.keys(log.old_data||{}),...Object.keys(log.new_data||{})])).filter(k=>JSON.stringify(log.old_data?.[k])!==JSON.stringify(log.new_data?.[k]));
  return <div className="lab-audit"><small><span className="lab-chip">{log.operation}</span> {log.table_name} / {log.record_id} · {log.actor}</small>
    <table className="lab-table compact"><tbody>{keys.map(k=><tr key={k}><td className="mono">{k}</td><td className="old"><span aria-hidden="true">− </span>{JSON.stringify(log.old_data?.[k])??'—'}</td><td className="new"><span aria-hidden="true">+ </span>{JSON.stringify(log.new_data?.[k])??'—'}</td></tr>)}</tbody></table></div>;
}

// ================================================================ 04 INDEX
const scanNodes=(plan:Any)=>{const out:string[]=[];const walk=(n:Any)=>{if(!n)return;if(/Scan/.test(n['Node Type']))out.push(n['Node Type']+(n['Index Name']?` (${n['Index Name']})`:''));(n.Plans||[]).forEach(walk);};walk(plan?.Plan);return out.join(' + ')||plan?.Plan?.['Node Type']||'—';};
function IndexBars({r}:{r:Any}){
  const max=Math.max(Number(r.before_ms),Number(r.after_ms),0.001);
  const bars=[{label:'Chưa có index',v:Number(r.before_ms),cls:'s1',plan:scanNodes(r.before_plan)},{label:'Đã có index',v:Number(r.after_ms),cls:'s2',plan:scanNodes(r.after_plan)}];
  const [hover,setHover]=useState<number|null>(null);
  return <div className="lab-bars" role="img" aria-label={`${r.label}: ${ms(r.before_ms)} khi chưa có index, ${ms(r.after_ms)} khi có index`}>
    {bars.map((b,i)=><div key={b.label} className="lab-bar-row" onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)}>
      <span className="lab-bar-label"><i className={'key '+b.cls} aria-hidden="true"/>{b.label}</span>
      <span className="lab-bar-track"><span className={'lab-bar '+b.cls} style={{width:`max(3px, ${b.v/max*100}%)`}}/><b>{ms(b.v)}</b></span>
      {hover===i&&<span className="lab-tip" role="tooltip">{b.label}: {ms(b.v)} · {b.plan}</span>}
    </div>)}
  </div>;
}
function IndexSection(){
  const [state,setState]=useState<Any>(null),[selected,setSelected]=useState<string[]>(['equality','range','composite','partial','trigram']),[runs,setRuns]=useState(7),[results,setResults]=useState<Any>({}),[progress,setProgress]=useState<string|null>(null),[gen,setGen]=useState<Any>(null);
  const {busy,error,run}=useRunner();
  const load=useCallback(async()=>setState(await api('/admin/lab/index')),[]);
  useEffect(()=>{let live=true;api('/admin/lab/index').then(r=>{if(live)setState(r);}).catch(()=>{});return()=>{live=false;};},[]);
  const generate=(rows:number)=>run(async()=>{setProgress(`Đang sinh ${num(rows)} dòng…`);try{setGen(await api('/admin/lab/index/generate',{method:'POST',body:JSON.stringify({rows})}));setResults({});await load();}finally{setProgress(null);}});
  const measure=()=>run(async()=>{try{for(const key of selected){const s=state.scenarios.find((x:Any)=>x.key===key);setProgress(`Đang đo: ${s.label} (${s.kind})…`);const r=await api('/admin/lab/index/run',{method:'POST',body:JSON.stringify({scenario:key,runs})});setResults((old:Any)=>({...old,[key]:r}));}await load();}finally{setProgress(null);}});
  const csv=()=>{const rows=state.history.map((h:Any)=>[h.created_at,h.scenario,h.row_count,h.before_ms,h.after_ms,(h.before_ms/Math.max(h.after_ms,0.001)).toFixed(2),h.build_ms,h.index_bytes,h.insert_before_ms,h.insert_after_ms].join(','));
    const blob=new Blob(['﻿thoi_diem,kich_ban,so_dong,truoc_ms,sau_ms,tang_toc,tao_index_ms,dung_luong_index_byte,insert_truoc_ms,insert_sau_ms\n'+rows.join('\n')],{type:'text/csv;charset=utf-8;'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='toyjoy-index-benchmark.csv';a.click();URL.revokeObjectURL(a.href);};
  return <Section no="04" id="lab-index" title="Index & hiệu năng" goal="Sinh dữ liệu lớn, đo thời gian cùng một truy vấn khi chưa có và khi đã có index, so sánh tốc độ và cái giá phải trả."
    notes={['Mỗi kịch bản: bỏ hết index thử nghiệm → làm nóng bộ nhớ đệm → đo trung vị nhiều lần EXPLAIN ANALYZE → tạo index → đo lại.','Index tăng tốc đọc nhưng tốn dung lượng và làm INSERT chậm hơn; phép thử INSERT 5.000 dòng chạy trong savepoint rồi hoàn tác.','Index đã áp dụng vào cửa hàng: GIN trigram cho tìm từ khóa, B-tree cho lịch sử đơn của khách, index một phần cho sản phẩm đang bán.']}>
    {!state?<p className="muted"><LoaderCircle size={16} className="spin"/> Đang đọc trạng thái…</p>:<>
      <Card title="1 · Dữ liệu mẫu trong schema lab" aside={<span className="lab-chip">{num(state.rows)} dòng · {bytes(state.bytes)}</span>}>
        <div className="lab-row wrap">{[100000,500000,1000000].map(n=><button type="button" key={n} className="lab-btn outline" disabled={busy} onClick={()=>generate(n)}>Sinh {num(n)} dòng</button>)}</div>
        {gen&&<p className="lab-hint">Đã sinh {num(gen.p_rows_created)} dòng trong {ms(gen.p_ms)} bằng <code>{gen.sql}</code></p>}
      </Card>
      <Card title="2 · Chọn truy vấn cần đo">
        <div className="lab-checks">{state.scenarios.map((s:Any)=><label key={s.key}><input type="checkbox" checked={selected.includes(s.key)} onChange={e=>setSelected(e.target.checked?[...selected,s.key]:selected.filter(k=>k!==s.key))}/><span><b>{s.label}</b><small>{s.kind}</small></span></label>)}</div>
        <div className="lab-actions">
          <label className="inline">Số lần đo<select value={runs} onChange={e=>setRuns(Number(e.target.value))}>{[5,7,9].map(n=><option key={n} value={n}>{n} lần</option>)}</select></label>
          <RunButton busy={busy} disabled={!selected.length||!Number(state.rows)} onClick={measure}>Đo tốc độ thực tế</RunButton>
        </div>
        {!Number(state.rows)&&<Banner tone="warning">Chưa có dữ liệu mẫu – sinh dữ liệu ở bước 1 trước.</Banner>}
        {progress&&<p className="lab-progress" aria-live="polite"><LoaderCircle size={16} className="spin"/> {progress}</p>}
        <ErrorBox error={error}/>
      </Card>
      {Object.keys(results).length>0&&<Card title="3 · Kết quả" aside={<span className="lab-legend"><span><i className="key s1"/>Chưa có index</span><span><i className="key s2"/>Đã có index</span></span>}>
        <p className="lab-hint">Mỗi hàng có thang thời gian riêng (vạch dài nhất = 100%). Di chuột lên vạch để xem cách PostgreSQL đọc dữ liệu.</p>
        <div className="lab-bench-list">{state.scenarios.filter((s:Any)=>results[s.key]).map((s:Any)=>{const r=results[s.key];const speed=Number(r.before_ms)/Math.max(Number(r.after_ms),0.001);const insertPct=(Number(r.insert_after_ms)/Math.max(Number(r.insert_before_ms),0.001)-1)*100;
          return <article key={s.key} className="lab-bench">
            <header><div><b>{r.label}</b><small>{num(r.row_count)} dòng · trung vị {(r.before_runs||[]).length} lần đo</small></div><strong className="lab-speed">×{num(speed,speed<10?1:0)}</strong></header>
            <IndexBars r={r}/>
            <div className="lab-facts"><span>Đọc: <b>{scanNodes(r.before_plan)}</b> → <b>{scanNodes(r.after_plan)}</b></span><span>Tạo index <b>{ms(r.build_ms)}</b></span><span>Dung lượng index <b>{bytes(r.index_bytes)}</b></span><span>INSERT 5.000 dòng <b>{ms(r.insert_before_ms)} → {ms(r.insert_after_ms)}</b> ({insertPct>=0?'+':''}{num(insertPct,0)}%)</span></div>
            <details><summary>Câu truy vấn, index và các lần đo</summary><SqlBlock sql={r.query_text+';\n\n'+r.index_def+';'}/><p className="lab-hint">Trước: {(r.before_runs||[]).map((x:number)=>num(x,3)).join(' · ')} ms<br/>Sau: {(r.after_runs||[]).map((x:number)=>num(x,3)).join(' · ')} ms</p><details><summary>EXPLAIN ANALYZE (JSON)</summary><pre className="lab-json">{JSON.stringify({truoc:r.before_plan,sau:r.after_plan},null,2)}</pre></details></details>
          </article>;})}</div>
      </Card>}
      <Card title="Lịch sử các lần đo" aside={state.history.length>0&&<button type="button" className="lab-text-btn" onClick={csv}><Download size={15}/> Xuất CSV</button>}>
        {state.history.length===0?<p className="muted">Chưa có lần đo nào.</p>:<div className="lab-table-wrap"><table className="lab-table">
          <thead><tr><th scope="col">Thời điểm</th><th scope="col">Kịch bản</th><th scope="col" className="r">Số dòng</th><th scope="col" className="r">Trước</th><th scope="col" className="r">Sau</th><th scope="col" className="r">Tăng tốc</th><th scope="col" className="r">Dung lượng</th></tr></thead>
          <tbody>{state.history.map((h:Any)=><tr key={h.id}><td>{date(h.created_at)}</td><td>{h.label}</td><td className="r num">{num(h.row_count)}</td><td className="r num">{ms(h.before_ms)}</td><td className="r num">{ms(h.after_ms)}</td><td className="r num"><b>×{num(h.before_ms/Math.max(h.after_ms,0.001),1)}</b></td><td className="r num">{bytes(h.index_bytes)}</td></tr>)}</tbody>
        </table></div>}
        <details><summary>Index đang dùng trong cửa hàng ({state.app_indexes.length})</summary>{state.app_indexes.map((i:Any)=><SqlBlock key={i.indexname} sql={i.indexdef+';'} label={i.tablename}/>)}</details>
      </Card>
    </>}
  </Section>;
}

// ================================================================ 05 AI & PHÂN TÍCH
function SearchCompare(){
  const [query,setQuery]=useState('quà giúp bé tập trung'),[result,setResult]=useState<Any>(null);
  const {busy,error,run}=useRunner();
  const go=()=>run(async()=>setResult(await api('/admin/lab/search/compare',{method:'POST',body:JSON.stringify({query})})));
  return <Card title={<><Search size={19}/> Tìm theo ngữ nghĩa so với LIKE</>}>
    <div className="lab-pipeline" aria-label="Quy trình tìm theo ngữ nghĩa"><span>Mô tả sản phẩm</span>→<span>Gemini embedding 768 chiều</span>→<span>Cột vector trong PostgreSQL</span>→<span>Câu hỏi → vector</span>→<span>Xếp hạng cosine_similarity()</span></div>
    <form className="lab-row" onSubmit={e=>{e.preventDefault();go();}}><label className="grow">Câu hỏi tự nhiên<input value={query} onChange={e=>setQuery(e.target.value)} minLength={2} maxLength={300}/></label><RunButton busy={busy} onClick={go}>So sánh</RunButton></form>
    <ErrorBox error={error}/>
    {result&&<div className="lab-grid-2">
      <div className="lab-mini"><h4>LIKE / ILIKE · {result.like.rows.length} kết quả</h4><SqlBlock sql={result.like.sql}/>{result.like.rows.length===0?<p className="muted">Không có sản phẩm nào chứa nguyên cụm từ này.</p>:<ol className="lab-results">{result.like.rows.map((p:Any)=><li key={p.id}>{p.name}<small>{money(p.price)}</small></li>)}</ol>}</div>
      <div className="lab-mini"><h4>Ngữ nghĩa · Gemini {result.semantic?`· ${result.semantic.rows.length} kết quả`:''}</h4><SqlBlock sql={result.semantic_sql}/>{result.unavailable?<Banner tone="warning"><b>{result.unavailable}</b><p>Đã có {result.indexed} sản phẩm có embedding ({result.model}).</p></Banner>
        :<><p className="lab-hint">Tạo vector câu hỏi {ms(result.semantic.embed_ms)} · xếp hạng trong PostgreSQL {ms(result.semantic.query_ms)} · {result.semantic.dimensions} chiều</p><ol className="lab-results">{result.semantic.rows.map((p:Any)=><li key={p.id}><span className="lab-sim" aria-hidden="true"><i style={{width:`${Math.max(0,Number(p.similarity))*100}%`}}/></span>{p.name}<small>{num(Number(p.similarity),3)}</small></li>)}</ol></>}</div>
    </div>}
  </Card>;
}

function niceMax(v:number){if(v<=0)return 1;const p=10**Math.floor(Math.log10(v));const n=v/p;return (n<=1?1:n<=2?2:n<=5?5:10)*p;}
function ForecastChart({data}:{data:Any}){
  const {series,model,history,horizon}=data;
  const D=series.length,total=D+horizon,a=Number(model.lr_intercept),b=Number(model.lr_slope),avg=Number(model.avg_daily);
  const W=760,H=260,L=40,R=96,T=16,B=30,pw=W-L-R,ph=H-T-B;
  const lr=(t:number)=>Math.max(0,a+b*t); // t=1..history là cửa sổ huấn luyện
  const startIdx=D-history; // chỉ số ngày đầu của cửa sổ
  const vals=series.map((s:Any)=>s.quantity);
  const yMax=niceMax(Math.max(...vals,lr(history+horizon),lr(1),avg)*1.1);
  const x=(i:number)=>L+(i+0.5)*(pw/total),y=(v:number)=>T+ph-(v/yMax)*ph,bw=Math.min(24,Math.max(2,pw/total-2));
  const day=(i:number)=>{const d=new Date(series[0].day);d.setDate(d.getDate()+i);return d;};
  const fmt=(d:Date)=>d.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit'});
  const path=(f:(i:number)=>number,from:number,to:number)=>Array.from({length:to-from+1},(_,k)=>`${k?'L':'M'}${x(from+k).toFixed(1)},${y(f(from+k)).toFixed(1)}`).join('');
  const lrAt=(i:number)=>lr(i-startIdx+1);
  const [hover,setHover]=useState<number|null>(null);
  const ticks=[0,yMax/2,yMax];
  const move=(e:React.MouseEvent<SVGRectElement>)=>{const r=e.currentTarget.getBoundingClientRect();const px=(e.clientX-r.left)/r.width*pw;setHover(Math.min(total-1,Math.max(0,Math.floor(px/(pw/total)))));};
  return <div className="lab-chart">
    <div className="lab-legend"><span><i className="key s1"/>Bán thực tế (mỗi ngày)</span><span><i className="key line s2"/>Trung bình trượt</span><span><i className="key line s3"/>Hồi quy tuyến tính</span><span><i className="key dash"/>Nét đứt = dự báo</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bán hàng ${D} ngày và dự báo ${horizon} ngày tới của ${model.name}`}>
      {ticks.map(t=><g key={t}><line x1={L} x2={L+pw} y1={y(t)} y2={y(t)} className="grid"/><text x={L-6} y={y(t)+4} textAnchor="end" className="axis">{num(t,1)}</text></g>)}
      <rect x={x(D)-pw/total/2} y={T} width={pw/total*horizon} height={ph} className="future"/>
      <text x={x(D)-pw/total/2+4} y={T+12} className="axis">Dự báo</text>
      {vals.map((v:number,i:number)=>v>0&&<path key={i} className="col s1" d={`M${x(i)-bw/2},${y(0)}V${y(v)+Math.min(4,(y(0)-y(v))/2)}q0,-${Math.min(4,(y(0)-y(v))/2)} ${Math.min(4,bw/2)},-${Math.min(4,(y(0)-y(v))/2)}H${x(i)+bw/2-Math.min(4,bw/2)}q${Math.min(4,bw/2)},0 ${Math.min(4,bw/2)},${Math.min(4,(y(0)-y(v))/2)}V${y(0)}Z`}/>)}
      <path className="ln s2" d={path(()=>avg,startIdx,D-1)}/><path className="ln s2 dash" d={path(()=>avg,D-1,total-1)}/>
      <path className="ln s3" d={path(lrAt,startIdx,D-1)}/><path className="ln s3 dash" d={path(lrAt,D-1,total-1)}/>
      <circle cx={x(total-1)} cy={y(avg)} r={4} className="dot s2"/><circle cx={x(total-1)} cy={y(lrAt(total-1))} r={4} className="dot s3"/>
      <text x={x(total-1)+8} y={y(avg)+4} className="end">TB {num(avg,2)}/ngày</text>
      <text x={x(total-1)+8} y={y(lrAt(total-1))+(Math.abs(y(avg)-y(lrAt(total-1)))<14?(lrAt(total-1)>avg?-10:16):4)} className="end">HQ {num(lrAt(total-1),2)}/ngày</text>
      <line x1={L} x2={L+pw} y1={y(0)} y2={y(0)} className="base"/>
      {[0,Math.floor(D/2),D-1,total-1].map(i=><text key={i} x={x(i)} y={H-8} textAnchor="middle" className="axis">{fmt(day(i))}</text>)}
      {hover!==null&&<line x1={x(hover)} x2={x(hover)} y1={T} y2={T+ph} className="cross"/>}
      <rect x={L} y={T} width={pw} height={ph} fill="transparent" onMouseMove={move} onMouseLeave={()=>setHover(null)}/>
    </svg>
    {hover!==null&&<div className="lab-chart-tip" style={{left:`${x(hover)/W*100}%`}} role="tooltip"><b>{fmt(day(hover))}{hover>=D?' · dự báo':''}</b>{hover<D&&<span>Bán thực tế: {vals[hover]}</span>}{hover>=startIdx&&<><span>Trung bình trượt: {num(avg,2)}</span><span>Hồi quy: {num(lrAt(hover),2)}</span></>}</div>}
  </div>;
}
export function ForecastPanel(){
  const [opts,setOpts]=useState({horizon:7,history:28}),[data,setData]=useState<Any>(null),[pick,setPick]=useState<number|null>(null),[detail,setDetail]=useState<Any>(null);
  const {busy,error,run}=useRunner();
  useEffect(()=>{run(async()=>{const r=await api(`/admin/analytics/forecast?horizon=${opts.horizon}&history=${opts.history}`);setData(r);setPick(p=>p??r.rows[0]?.product_id??null);});},[opts,run]);
  useEffect(()=>{if(pick===null)return;let live=true;api(`/admin/analytics/forecast/${pick}?horizon=${opts.horizon}&history=${opts.history}&days=90`).then(r=>{if(live)setDetail(r);}).catch(()=>{});return()=>{live=false;};},[pick,opts]);
  const lrWins=data?data.rows.filter((r:Any)=>r.method==='Hồi quy tuyến tính').length:0;
  return <Card title={<><Sparkles size={19}/> Dự báo nhu cầu sản phẩm</>} aside={<div className="lab-row tight">
    <label className="inline">Dự báo<select value={opts.horizon} onChange={e=>setOpts({...opts,horizon:Number(e.target.value)})}>{[7,14].map(n=><option key={n} value={n}>{n} ngày</option>)}</select></label>
    <label className="inline">Dựa trên<select value={opts.history} onChange={e=>setOpts({...opts,history:Number(e.target.value)})}>{[28,42,60].map(n=><option key={n} value={n}>{n} ngày</option>)}</select></label></div>}>
    <ErrorBox error={error}/>
    {!data?<p className="muted"><LoaderCircle size={16} className="spin"/> Đang tính trong PostgreSQL…</p>:<>
      <div className="lab-stats">
        <div><small>Sai số MAE · trung bình trượt</small><strong>{num(data.mae.ma,3)}</strong><span>món/ngày</span></div>
        <div><small>Sai số MAE · hồi quy tuyến tính</small><strong>{num(data.mae.lr,3)}</strong><span>món/ngày</span></div>
        <div><small>Hồi quy thắng ở</small><strong>{lrWins}/{data.rows.length}</strong><span>sản phẩm</span></div>
      </div>
      {detail&&<><h4>{detail.model.name} · {detail.model.method} · dự báo {detail.model.forecast} món / {opts.horizon} ngày</h4><ForecastChart data={detail}/></>}
      <SqlBlock sql={data.sql+`\n-- Mỗi sản phẩm: huấn luyện trên ${opts.history-opts.horizon} ngày đầu, đo MAE trên ${opts.horizon} ngày cuối,\n-- chọn phương pháp sai số nhỏ hơn rồi dự báo ${opts.horizon} ngày tới.`}/>
      <div className="lab-table-wrap"><table className="lab-table">
        <thead><tr><th scope="col">Sản phẩm (bấm để xem biểu đồ)</th><th scope="col" className="r">Tồn kho</th><th scope="col" className="r">Bán {opts.history} ngày</th><th scope="col" className="r">MAE TB / HQ</th><th scope="col">Phương pháp</th><th scope="col" className="r">Dự báo</th><th scope="col" className="r">Đủ bán</th><th scope="col" className="r">Gợi ý nhập</th></tr></thead>
        <tbody>{data.rows.slice(0,15).map((r:Any)=><tr key={r.product_id} className={pick===r.product_id?'picked':''}>
          <td><button type="button" className="lab-link" onClick={()=>setPick(r.product_id)}>{r.name}</button></td>
          <td className="r num">{r.stock}</td><td className="r num">{r.sold_history}</td><td className="r num">{num(r.mae_ma,2)} / {num(r.mae_lr,2)}</td><td>{r.method}</td><td className="r num"><b>{r.forecast}</b></td>
          <td className="r num">{r.days_left===null?'—':<span className={'lab-chip '+(Number(r.days_left)<7?'danger':Number(r.days_left)<14?'warning':'')}>{num(r.days_left,1)} ngày</span>}</td>
          <td className="r num">{r.restock>0?<b>+{r.restock}</b>:'—'}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="lab-hint">Sắp xếp theo số ngày còn đủ hàng. Gợi ý nhập = đủ bán cho 2 kỳ dự báo trừ tồn kho hiện tại. {busy&&'Đang cập nhật…'}</p>
    </>}
  </Card>;
}

const RAMP=['#cde2fb','#9ec5f4','#6da7ec','#3987e5','#256abf','#184f95','#0d366b'];
export function SegmentsPanel(){
  const [data,setData]=useState<Any>(null),[hover,setHover]=useState<Any>(null);
  const {error,run}=useRunner();
  useEffect(()=>{run(async()=>setData(await api('/admin/analytics/segments')));},[run]);
  const maxCount=data?Math.max(1,...data.heat.map((h:Any)=>h.count)):1;
  const step=(c:number)=>c===0?null:Math.min(RAMP.length-1,Math.floor(c/maxCount*(RAMP.length-1)));
  const buyers=data?data.rows.filter((r:Any)=>r.frequency>0):[];
  return <Card title={<><Users size={19}/> Phân loại khách hàng RFM</>}>
    <p className="lab-hint">R = mua gần đây, F = số đơn, M = tổng chi (180 ngày). Mỗi chỉ số chấm 1–5 theo phân vị <code>cume_dist()</code> của chính dữ liệu, không đặt ngưỡng cố định.</p>
    <ErrorBox error={error}/>
    {!data?<p className="muted"><LoaderCircle size={16} className="spin"/> Đang tính…</p>:<div className="lab-grid-2 wide-left">
      <div>
        <div className="lab-heat-wrap">
          <span className="lab-heat-y">R · mua gần đây →</span>
          <div className="lab-heat" role="grid" aria-label="Số khách theo điểm R và F">
            {data.heat.map((h:Any)=>{const s=step(h.count);return <div role="gridcell" key={`${h.r}-${h.f}`} className="cell" style={{background:s===null?'var(--lab-surface-2)':RAMP[s],color:s!==null&&s>=3?'#fff':'var(--lab-ink)'}} onMouseEnter={()=>setHover(h)} onMouseLeave={()=>setHover(null)} aria-label={`R${h.r} F${h.f}: ${h.count} khách`}>{h.count||''}</div>;})}
          </div>
          <div className="lab-heat-x">{[1,2,3,4,5].map(f=><span key={f}>F{f}</span>)}</div>
          <div className="lab-heat-r">{[5,4,3,2,1].map(r=><span key={r}>R{r}</span>)}</div>
        </div>
        <p className="lab-hint" aria-live="polite">{hover?`R${hover.r} · F${hover.f}: ${hover.count} khách, chi trung bình ${money(Math.round(hover.avg_monetary))}`:'Di chuột lên ô để xem chi tiết. Màu đậm = nhiều khách.'}</p>
        <div className="lab-ramp" aria-hidden="true"><span>Ít</span>{RAMP.map(c=><i key={c} style={{background:c}}/>)}<span>Nhiều khách</span></div>
      </div>
      <div>
        <div className="lab-segs">{[...data.groups].sort((a:Any,b:Any)=>b.revenue-a.revenue).map((g:Any)=><div key={g.segment} className="lab-seg-row">
          <div><b>{g.segment}</b><small>{g.customers} khách · {money(g.revenue)}</small></div>
          <span className="lab-share"><i style={{width:`${g.share*100}%`}}/></span><b className="num">{num(g.share*100,1)}%</b>
        </div>)}</div>
        <p className="lab-hint">Thanh = tỉ lệ doanh thu của nhóm.</p>
      </div>
    </div>}
    {data&&<><SqlBlock sql={data.sql}/>
      <details><summary>Bảng khách hàng ({buyers.length} người có mua)</summary><div className="lab-table-wrap"><table className="lab-table">
        <thead><tr><th scope="col">Khách</th><th scope="col" className="r">Lần cuối</th><th scope="col" className="r">Số đơn</th><th scope="col" className="r">Tổng chi</th><th scope="col">R F M</th><th scope="col">Nhóm</th></tr></thead>
        <tbody>{buyers.slice(0,60).map((r:Any)=><tr key={r.user_id}><td>{r.name}<small className="muted"> {r.email}</small></td><td className="r num">{r.recency_days} ngày</td><td className="r num">{r.frequency}</td><td className="r num">{money(r.monetary)}</td><td className="mono">{r.r_score} {r.f_score} {r.m_score}</td><td><span className="lab-chip">{r.segment}</span></td></tr>)}</tbody>
      </table></div></details></>}
  </Card>;
}

function AiSection(){
  return <Section no="05" id="lab-ai" title="AI & phân tích dữ liệu" goal="Tìm kiếm theo ý nghĩa bằng Gemini embedding (không phải LIKE), dự báo nhu cầu và phân loại khách hàng bằng hàm SQL trên dữ liệu thật."
    notes={['Vector embedding lưu trong cột double precision[]; độ giống nhau tính bằng hàm SQL cosine_similarity() tự viết, không cần extension.','Dự báo và RFM là hàm PostgreSQL (forecast_product_demand, customer_segments) nên gọi được từ pgAdmin, chatbot admin và trang này.','Dữ liệu lịch sử 90 ngày do thủ tục generate_sales_history sinh ra, có khách thân thiết, khách mới, khách rời bỏ và sản phẩm tăng/giảm.']}>
    <SearchCompare/>
    <ForecastPanel/>
    <SegmentsPanel/>
  </Section>;
}

// ================================================================ Khung phòng thực hành
const TOC=[['lab-procedures','01','Thủ tục lưu'],['lab-transactions','02','Giao dịch & khôi phục'],['lab-triggers','03','Trigger'],['lab-index','04','Index & hiệu năng'],['lab-ai','05','AI & phân tích']];
export default function DatabaseLab({notify}:{user:User;notify:(s:string)=>void}){
  const [overview,setOverview]=useState<Any>(null),[lookups,setLookups]=useState<Any>(null),[error,setError]=useState(''),[present,setPresent]=useState(false);
  const refreshLookups=useCallback(()=>{api('/admin/lab/lookups').then(setLookups).catch(()=>{});},[]);
  const load=useCallback(async()=>{setError('');try{const [o,l]=await Promise.all([api('/admin/lab/overview'),api('/admin/lab/lookups')]);setOverview(o);setLookups(l);}catch(e){setError((e as Error).message);}},[]);
  useEffect(()=>{let live=true;Promise.all([api('/admin/lab/overview'),api('/admin/lab/lookups')]).then(([o,l])=>{if(live){setOverview(o);setLookups(l);}}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[]);
  useEffect(()=>{if(!present)return;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setPresent(false);};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[present]);
  if(error)return <div className="lab"><ErrorBox error={{message:error}}/><button type="button" className="lab-btn dark" onClick={load}><RefreshCw size={16}/> Thử lại</button></div>;
  if(!overview||!lookups)return <div className="lab"><p className="muted"><LoaderCircle size={18} className="spin"/> Đang đọc thủ tục, trigger và index từ PostgreSQL…</p></div>;
  const c=overview.connection;
  return <div className={'lab'+(present?' lab-present':'')}>
    <div className="lab-intro">
      <div>
        <p className="lab-eyebrow">PHÒNG THỰC HÀNH CSDL · {overview.version.split(' on ')[0].replace(/,.*$/,'')}</p>
        <h1>Hệ quản trị CSDL trong một cửa hàng thật</h1>
        <p>Mỗi phần ứng với một yêu cầu của đồ án: mục tiêu → cách làm trong PostgreSQL → chạy thử → kết quả thật. Dữ liệu: <b>{overview.database}</b> ({overview.size}).</p>
      </div>
      <div className="lab-intro-side">
        <button type="button" className="lab-btn outline" onClick={()=>setPresent(!present)}>{present?<Minimize2 size={16}/>:<Maximize2 size={16}/>}{present?'Thoát trình chiếu (Esc)':'Chế độ trình chiếu'}</button>
        {c&&<div className="lab-conn"><b><Plug size={16}/> Kết nối bằng pgAdmin / DBeaver</b>
          <dl><dt>Host</dt><dd className="mono">{c.host}</dd><dt>Port</dt><dd className="mono">{c.port}</dd><dt>Database</dt><dd className="mono">{c.database}</dd><dt>User</dt><dd className="mono">{c.user}</dd><dt>Mật khẩu</dt><dd>{c.password_hint}</dd></dl>
          <SqlBlock sql={`psql -h ${c.host} -p ${c.port} -U ${c.user} ${c.database}`} label="Dòng lệnh"/>
          <p className="lab-hint">pgAdmin chạy sẵn trong Docker: <code>docker compose --profile lab up -d</code> rồi mở <b>http://localhost:5050</b> (không cần đăng nhập, kết nối đã cấu hình sẵn; kịch bản ở File → Open → toyjoy-demo).</p>
        </div>}
      </div>
    </div>
    <div className="lab-layout">
      <nav className="lab-toc" aria-label="Các phần của phòng thực hành">{TOC.map(([id,no,label])=><a key={id} href={'#'+id}><span>{no}</span>{label}</a>)}</nav>
      <div className="lab-body">
        <ProcedureSection overview={overview} lookups={lookups} refresh={refreshLookups}/>
        <TransactionSection lookups={lookups} refresh={refreshLookups} notify={notify}/>
        <TriggerSection overview={overview} lookups={lookups} refresh={()=>{refreshLookups();}}/>
        <IndexSection/>
        <AiSection/>
      </div>
    </div>
  </div>;
}
