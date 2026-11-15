// Sinh dữ liệu lịch sử bán hàng 90 ngày cho phần dự báo và phân loại khách hàng.
// Gọi thủ tục generate_sales_history trong PostgreSQL; chạy lại sẽ tự bỏ qua.
import {pool} from '../server/db.mjs';

const days=Number(process.env.HISTORY_DAYS||90),customers=Number(process.env.HISTORY_CUSTOMERS||400);
const c=await pool.connect();
c.on('notice',m=>console.log(m.message));
try{
  await c.query("SET statement_timeout='300s'");
  const r=(await c.query('CALL generate_sales_history($1,$2,NULL,NULL)',[days,customers])).rows[0];
  console.log(`Dữ liệu lịch sử: ${r.p_orders} đơn, ${r.p_new_customers} khách mới tạo.`);
}finally{c.release();await pool.end();}
