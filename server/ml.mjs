import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {pool} from './db.mjs';
import {z} from 'zod';

const directory=new URL('../.local/ml/',import.meta.url);
const reportFile=new URL('report.json',directory);
let job={running:false,error:null,started_at:null,finished_at:null};
let report=null;

export async function salesSnapshot(db=pool){
  // One SQL statement gives a consistent snapshot and never exports customers/addresses.
  const {rows}=await db.query(`WITH bounds AS (
    SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS today,
      greatest((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date-180,
      coalesce((SELECT min((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) FROM orders
        WHERE status IN ('paid','shipping','completed')),(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date-180)) AS first_day
  ), days AS (
    SELECT day::date FROM bounds,generate_series(first_day,today-1,interval '1 day') day
  ), sales AS (
    SELECT i.product_id,(o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,sum(i.quantity)::int AS quantity,
      count(DISTINCT o.id)::int AS orders
    FROM orders o JOIN order_items i ON i.order_id=o.id CROSS JOIN bounds b
    WHERE o.status IN ('paid','shipping','completed')
      AND o.created_at>=(b.first_day::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND o.created_at<(b.today::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
    GROUP BY 1,2
  ) SELECT p.id,p.name,p.category,p.stock,
      json_agg(to_char(d.day,'YYYY-MM-DD') ORDER BY d.day) AS days,
      json_agg(coalesce(s.quantity,0) ORDER BY d.day) AS quantities,
      (SELECT count(*)::int FROM orders o CROSS JOIN bounds b
        WHERE o.status IN ('paid','shipping','completed')
          AND o.created_at>=(b.first_day::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AND o.created_at<(b.today::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AND EXISTS(SELECT 1 FROM order_items oi JOIN products pr ON pr.id=oi.product_id WHERE oi.order_id=o.id AND pr.active)) AS order_count,
      (SELECT count(*)::int FROM orders o CROSS JOIN bounds b
        WHERE o.status IN ('paid','shipping','completed')
          AND o.created_at>=(b.first_day::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AND o.created_at<(b.today::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AND EXISTS(SELECT 1 FROM order_items oi JOIN products pr ON pr.id=oi.product_id WHERE oi.order_id=o.id AND pr.active)
          AND (o.request_key LIKE 'history-%' OR o.address->>'detail' ILIKE '%giả lập%' OR o.request_key LIKE 'seed-%')) AS demo_orders
    FROM products p CROSS JOIN days d LEFT JOIN sales s ON s.product_id=p.id AND s.day=d.day
    WHERE p.active GROUP BY p.id HAVING sum(coalesce(s.quantity,0))>0 ORDER BY p.id`);
  const days=rows[0]?.days||[];
  if(days.length<70||!rows.length){
    const e=new Error('Chưa đủ dữ liệu: cần ít nhất 70 ngày lịch và sản phẩm có đơn đã thanh toán/đang giao/hoàn tất. Không dùng đơn chờ hoặc đã hủy.');e.status=409;throw e;
  }
  return {days,products:rows.map(({id,name,category,stock,quantities})=>({id,name,category,stock,quantities})),
    metadata:{source:'PostgreSQL orders + order_items',order_count:rows[0].order_count,demo_orders:rows[0].demo_orders,
      note:'Dữ liệu cửa hàng có thể chứa đơn demo/giả lập. Kết quả chỉ phản ánh tập dữ liệu này.',
      statuses:['paid','shipping','completed'],timezone:'Asia/Ho_Chi_Minh',exported_at:new Date().toISOString()}};
}

export function runPython(input,output){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.env.PYTHON_BIN||'python',[fileURLToPath(new URL('../ml/forecast.py',import.meta.url)),
      '--input',fileURLToPath(input),'--output',fileURLToPath(output)],{windowsHide:true,stdio:['ignore','ignore','pipe']});
    let stderr='';
    child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-6000);});
    const timer=setTimeout(()=>{child.kill();reject(new Error('Huấn luyện quá 10 phút. Hãy kiểm tra Python và dữ liệu.'));},600000);
    child.once('error',()=>{clearTimeout(timer);reject(new Error('Không chạy được Python. Cài Python và chạy python -m pip install -r ml/requirements.txt; cấu hình PYTHON_BIN nếu cần.'));});
    child.once('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(new Error(stderr.includes('ModuleNotFoundError')?
      'Thiếu thư viện Python. Chạy python -m pip install -r ml/requirements.txt.':
      stderr.trim().split('\n').at(-1)||`Huấn luyện thất bại (mã ${code}).`));});
  });
}

async function train(metric){
  const id=randomUUID();
  const input=new URL(`input-${id}.json`,directory),output=new URL(`report-${id}.json`,directory);
  try{
    await mkdir(directory,{recursive:true});
    const snapshot=await salesSnapshot();
    snapshot.selection_metric=metric;
    await writeFile(input,JSON.stringify(snapshot));
    await runPython(input,output);
    const result=JSON.parse(await readFile(output,'utf8'));
    result.trained_at=new Date().toISOString();
    await writeFile(output,JSON.stringify(result));
    await rename(input,new URL('training-input.json',directory));
    await rename(output,reportFile);
    report=result;
  }catch(e){job.error=e.message;}
  finally{job.running=false;job.finished_at=new Date().toISOString();await Promise.all([input,output].map(file=>rm(file,{force:true}).catch(()=>{})));}
}

async function loadReport(){
  if(report)return report;
  try{report=JSON.parse(await readFile(reportFile,'utf8'));return report;}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
}

export function mlRoutes(app){
  // Mounted after /api/admin's requireAdmin middleware in index.mjs.
  app.get('/api/admin/ml',async(req,res)=>{
    const saved=await loadReport();
    const products=(await pool.query('SELECT id,name,category,stock FROM products WHERE active')).rows;
    const current=new Map(products.map(p=>[p.id,p]));
    const rows=saved?.rows.filter(r=>current.has(r.product_id)).map(r=>{
      const p=current.get(r.product_id);return {...r,name:p.name,category:p.category,stock:p.stock,restock:Math.max(0,2*r.forecast-p.stock)};
    })||[];
    res.json({job,report:saved?{...saved,rows}:null});
  });
  app.post('/api/admin/ml/train',(req,res)=>{
    const {metric}=z.object({metric:z.enum(['rmse','mae']).default('rmse')}).parse(req.body||{});
    if(job.running)return res.status(409).json({error:'Đang huấn luyện. Vui lòng chờ kết quả.'});
    job={running:true,error:null,started_at:new Date().toISOString(),finished_at:null};
    void train(metric);res.status(202).json({job});
  });
  app.get('/api/admin/ml/report',async(req,res)=>{
    const saved=await loadReport();
    if(!saved)return res.status(404).json({error:'Chưa có kết quả huấn luyện.'});
    res.setHeader('Content-Disposition','attachment; filename="toyjoy-ml-report.json"');res.json(saved);
  });
}
