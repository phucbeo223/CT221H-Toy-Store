'use client';
import {useCallback,useEffect,useState} from 'react';
import {BrainCircuit,Download,LoaderCircle,Play,RefreshCw} from 'lucide-react';
import {api,date} from '@/lib/toyjoy';
import './ml.css';

type Metrics={mae:number;rmse:number};
type Candidate=Metrics&{id:string;name:string;lab:string;parameters:Record<string,unknown>;seconds:number;warnings:string[];folds:(Metrics&{train_end:string;validation_start:string;validation_end:string})[]};
type Forecast={product_id:number;name:string;category:string;stock:number;forecast:number;restock:number;test_mae:number;history:{day:string;quantity:number}[];predictions:{day:string;quantity:number}[];test_predictions:number[]};
type Report={trained_at:string;horizon:number;sklearn_version:string;selection:string;selection_metric:'mae'|'rmse';features:string[];comparison:Candidate[];winner:Candidate;
  dataset:{start:string;end:string;days:number;products:number;samples:number;nonzero_days:number;order_count:number;demo_orders:number;note:string};
  test:Metrics&{start:string;end:string;baseline:Metrics;actual_total:number;predicted_total:number;bias:number};rows:Forecast[]};
type State={job:{running:boolean;error:string|null;started_at:string|null};report:Report|null};
const num=(n:number,d=3)=>n.toLocaleString('vi-VN',{maximumFractionDigits:d});
const shortDate=(s:string)=>new Date(s+'T00:00:00').toLocaleDateString('vi-VN');

function PredictionChart({row}:{row:Forecast}){
  const values=[...row.history,...row.predictions],max=Math.max(1,...values.map(v=>v.quantity));
  const W=760,H=210,L=36,T=18,B=34,pw=W-L-16,ph=H-T-B;
  const x=(i:number)=>L+(i+.5)*pw/values.length,y=(q:number)=>T+ph-q/max*ph;
  const path=(start:number,end:number)=>values.slice(start,end).map((v,i)=>`${i?'L':'M'}${x(i+start)},${y(v.quantity)}`).join(' ');
  return <><div className="ml-chart-legend"><span>● Bán thực tế · 28 ngày</span><span>● Dự báo · 7 ngày</span></div><svg className="ml-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Lượng bán và dự báo 7 ngày của ${row.name}`}>
    {[0,max/2,max].map(v=><g key={v}><line x1={L} x2={W-16} y1={y(v)} y2={y(v)} stroke="#e2e5dc"/><text x={L-6} y={y(v)+4} textAnchor="end">{num(v,1)}</text></g>)}
    <rect x={L+row.history.length*pw/values.length} y={T} width={7*pw/values.length} height={ph} fill="#f9edda"/>
    <path d={path(0,row.history.length)} fill="none" stroke="#28664c" strokeWidth="2.5"/>
    <path d={path(row.history.length-1,values.length)} fill="none" stroke="#b65326" strokeWidth="2.5" strokeDasharray="5 4"/>
    {[0,13,27,values.length-1].map(i=><text key={i} x={x(i)} y={H-8} textAnchor="middle">{shortDate(values[i].day)}</text>)}
  </svg><details><summary>Xem số lượng dự báo từng ngày</summary><div className="table-wrap"><table><thead><tr><th>Ngày</th><th>Số lượng dự báo</th></tr></thead><tbody>{row.predictions.map(p=><tr key={p.day}><td>{shortDate(p.day)}</td><td>{num(p.quantity)}</td></tr>)}</tbody></table></div></details></>;
}

export default function MachineLearning(){
  const [state,setState]=useState<State|null>(null),[error,setError]=useState(''),[sending,setSending]=useState(false),[pick,setPick]=useState<number|null>(null);
  const [metric,setMetric]=useState<'rmse'|'mae'>('rmse');
  const load=useCallback(async()=>{try{setState(await api<State>('/admin/ml'));setError('');}catch(e){setError((e as Error).message);}},[]);
  useEffect(()=>{let live=true;api<State>('/admin/ml').then(r=>{if(live)setState(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[]);
  useEffect(()=>{if(!state?.job.running)return;const timer=setInterval(()=>{void load();},2000);return()=>clearInterval(timer);},[state?.job.running,load]);
  const train=async()=>{setSending(true);setError('');try{await api('/admin/ml/train',{method:'POST',body:JSON.stringify({metric})});await load();}catch(e){setError((e as Error).message);}finally{setSending(false);}};
  const report=state?.report,busy=!!state?.job.running||sending;
  const selected=report?.rows.find(r=>r.product_id===pick)||report?.rows[0];
  const forecastEnd=report?.rows[0]?.predictions.at(-1)?.day;
  const expired=!!forecastEnd&&forecastEnd<new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
  return <div className="ml-panel">
    <div className="admin-card"><div className="card-heading"><div><span className="eyebrow">BÀI TẬP NHÓM · PHÂN TÍCH KINH DOANH</span><h3><BrainCircuit size={22}/> So sánh mô hình & dự báo lượng bán</h3></div><button className="icon-button" aria-label="Tải lại kết quả học máy" onClick={()=>void load()}><RefreshCw size={18}/></button></div>
      <p>Dự báo số món bán được mỗi ngày để lên kế hoạch nhập hàng. Linear Regression, Decision Tree, kNN, SVR và ANN được so sánh với trung bình 28 ngày trên cùng dữ liệu.</p>
      <label className="ml-objective">Tiêu chí chọn mô hình <select disabled={busy} value={metric} onChange={e=>setMetric(e.target.value as 'rmse'|'mae')}><option value="rmse">RMSE · hạn chế sai số lớn khi nhập hàng</option><option value="mae">MAE · giảm sai lệch tuyệt đối trung bình</option></select></label>
      <p className="admin-note">RMSE phạt nặng các lần dự báo lệch nhiều. MAE có thể ưu tiên dự báo thấp khi sản phẩm có nhiều ngày không bán. Tiêu chí được cố định trước mỗi lần so sánh.</p>
      <div className="ml-actions"><button className="button dark" disabled={busy||!state} onClick={()=>void train()}>{busy?<LoaderCircle size={17} className="spin"/>:<Play size={17}/>} {busy?'Đang huấn luyện và so sánh…':'Huấn luyện & chọn mô hình'}</button>{report&&<a className="button outline small" href="/api/admin/ml/report" download><Download size={16}/> Tải kết quả JSON</a>}</div>
      <p className="admin-note">Huấn luyện có thể mất vài phút. Bạn có thể chuyển tab và quay lại xem kết quả.</p>
      {(error||state?.job.error)&&<p className="form-error" role="alert">{error||state?.job.error}</p>}
      {!state&&!error&&<p role="status">Đang đọc kết quả…</p>}
      {state&&!report&&!busy&&<p className="ml-empty">Chưa có mô hình. Bấm huấn luyện để đánh giá dữ liệu đơn hàng. Cần tối thiểu 70 ngày lịch, trong đó ít nhất 28 ngày có bán hàng trong 56 ngày gần nhất.</p>}
    </div>
    {report&&<>
      <div className="admin-card"><div className="card-heading"><h3>Mô hình đã chọn: {report.winner.name}</h3><span className="status">{shortDate(report.dataset.start)} – {shortDate(report.dataset.end)}</span></div>
        <div className="ml-metrics"><div><small>{(report.selection_metric||'mae').toUpperCase()} kiểm định</small><strong>{num(report.winner[report.selection_metric||'mae'])}</strong><span>món / sản phẩm / ngày</span></div><div><small>MAE tuần kiểm tra riêng</small><strong>{num(report.test.mae)}</strong><span>{shortDate(report.test.start)} – {shortDate(report.test.end)}</span></div><div><small>RMSE tuần kiểm tra riêng</small><strong>{num(report.test.rmse)}</strong><span>món / sản phẩm / ngày</span></div></div>
        <p>{report.selection} Mô hình đã chọn được kiểm tra trên tuần cuối, sau đó huấn luyện lại trên toàn bộ lịch sử để dự báo 7 ngày tiếp theo.</p>
        <p className="admin-note">Tiêu chí đã dùng: {(report.selection_metric||'mae').toUpperCase()}. Mốc trung bình trên tuần kiểm tra: MAE {num(report.test.baseline.mae)} · RMSE {num(report.test.baseline.rmse)}. {report.winner.id==='mean28'?'Mốc trung bình có sai số kiểm định thấp nhất; hệ thống dùng kết quả đó.':''}</p>
        {report.test.actual_total!==undefined&&<p>Tuần kiểm tra: bán thực tế {num(report.test.actual_total,0)} món · tổng dự báo {num(report.test.predicted_total,1)} món · chênh lệch {report.test.bias>0?'+':''}{num(report.test.bias,1)} món.</p>}
        {expired&&<p className="form-error">Kỳ dự báo đã kết thúc. Hãy huấn luyện lại để có dự báo mới.</p>}
        <p className="admin-note">{num(report.dataset.products,0)} sản phẩm có lịch sử · {num(report.dataset.order_count,0)} đơn hợp lệ · {report.dataset.days} ngày lịch · {report.dataset.nonzero_days} ngày có bán · {num(report.dataset.samples,0)} mẫu sau khi tạo đặc trưng.</p>
        <p className="ml-disclosure">{report.dataset.note} Có {num(report.dataset.demo_orders,0)} đơn nhận diện là demo trong tập này. Không kết luận hiệu quả kinh doanh thực tế từ dữ liệu giả lập.</p>
        <p className="admin-note">Lần huấn luyện: {date(report.trained_at)} · scikit-learn {report.sklearn_version}. Dự báo chưa xét chương trình khuyến mãi và nhu cầu bị mất do hết hàng.</p>
      </div>
      <div className="admin-card"><h3>Kết quả so sánh trên 3 cửa sổ kiểm định thời gian</h3><p className="muted">MAE, RMSE càng thấp càng tốt. Cùng 7 ngày dự báo cho mọi cấu hình; chỉ sử dụng dữ liệu trước thời điểm dự báo.</p><div className="table-wrap"><table><thead><tr><th>Thuật toán</th><th>Cấu hình</th><th>MAE</th><th>RMSE</th><th>Thời gian</th></tr></thead><tbody>{report.comparison.map(r=><tr key={r.id} className={r.id===report.winner.id?'ml-winner':''}><td><b>{r.name}</b><small>{r.lab}{r.id===report.winner.id?' · Được chọn':''}</small>{r.warnings.map(w=><small key={w}>{w}</small>)}</td><td><code>{Object.entries(r.parameters).map(([k,v])=>`${k}=${JSON.stringify(v)}`).join(', ')||'Mặc định'}</code></td><td>{num(r.mae)}</td><td>{num(r.rmse)}</td><td>{num(r.seconds,1)} s</td></tr>)}</tbody></table></div>
        <details><summary>Cách chia dữ liệu và đặc trưng đầu vào</summary><p>Huấn luyện mở rộng theo thời gian, không xáo trộn ngày. Chuẩn hóa chỉ được học từ tập huấn luyện của từng cửa sổ. Khi dự báo nhiều ngày, giá trị dự báo trước đó được dùng cho các ngày sau; không nhìn số bán thực tế trong kỳ kiểm định.</p><p>Đặc trưng: chu kỳ ngày trong tuần, xu hướng thời gian, số bán ngày trước và tuần trước, trung bình 7/28 ngày, độ lệch chuẩn 7 ngày. Các sản phẩm dùng chung mô hình; không dùng mã đơn hoặc thông tin khách hàng.</p><ol>{report.winner.folds.map(f=><li key={f.train_end}>Huấn luyện đến {shortDate(f.train_end)} → kiểm định {shortDate(f.validation_start)} – {shortDate(f.validation_end)}: MAE {num(f.mae)}, RMSE {num(f.rmse)}.</li>)}</ol></details>
      </div>
      <div className="admin-card"><div className="card-heading"><h3>Dự báo 7 ngày & kế hoạch nhập hàng</h3><label>Sản phẩm <select value={selected?.product_id||''} onChange={e=>setPick(Number(e.target.value))}>{report.rows.map(r=><option key={r.product_id} value={r.product_id}>{r.name}</option>)}</select></label></div>
        {selected?<><h4>{selected.name} · dự kiến {selected.forecast} món / 7 ngày</h4><PredictionChart row={selected}/></>:<p>Không còn sản phẩm đang bán thuộc mô hình. Huấn luyện lại sau khi cập nhật danh mục.</p>}
        <div className="table-wrap"><table><thead><tr><th>Sản phẩm</th><th>Tồn hiện tại</th><th>Dự báo 7 ngày</th><th>MAE tuần kiểm tra</th><th>Gợi ý nhập</th></tr></thead><tbody>{report.rows.map(r=><tr key={r.product_id}><td><button className="text-button" onClick={()=>setPick(r.product_id)}>{r.name}</button><small>{r.category}</small></td><td>{r.stock}</td><td><b>{r.forecast}</b></td><td>{num(r.test_mae)}</td><td>{r.restock>0?`+${r.restock}`:'—'}</td></tr>)}</tbody></table></div><p className="admin-note">Làm tròn lên tổng dự báo 7 ngày. Gợi ý nhập = 2 × dự báo 7 ngày − tồn kho hiện tại, tối thiểu 0. Sản phẩm chưa có lịch sử chưa được dự báo; nhập hàng vẫn do quản trị viên quyết định.</p>
      </div>
    </>}
  </div>;
}
