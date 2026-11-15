// Kiểm thử ràng buộc dịch vụ, đồng bộ dữ liệu, thủ tục quản trị và hàm phân tích (db/004, db/005)
// trên một schema tạm riêng, không đụng dữ liệu cửa hàng.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const schema='test_'+randomUUID().replaceAll('-','');
const root=new pg.Pool({connectionString:process.env.DATABASE_URL});
const db=new pg.Pool({connectionString:process.env.DATABASE_URL,options:`-c search_path=${schema},public`});
const sql=name=>readFile(new URL('../db/'+name,import.meta.url),'utf8');
before(async()=>{
  await root.query(`CREATE SCHEMA ${schema}`);
  for(const f of ['001_schema.sql','002_product_photos.sql','004_business_rules.sql','005_analytics.sql'])await db.query(await sql(f));
});
after(async()=>{await db.end();await root.query(`DROP SCHEMA ${schema} CASCADE`);await root.end();});

async function fixture(stock=10,wallet=1000000){
  const user=(await db.query("INSERT INTO users(name,email,password_hash,wallet_balance) VALUES('Test',$1,'unused',$2) RETURNING *",[randomUUID()+'@test.invalid',wallet])).rows[0];
  const product=(await db.query("INSERT INTO products(sku,name,description,category,price,stock) VALUES($1,'Test toy','Disposable test product','Lắp ráp',100000,$2) RETURNING *",[randomUUID(),stock])).rows[0];
  return {user,product};
}
const order=async(user,product,method='cod',qty=1)=>(await db.query('CALL place_order($1,$2::jsonb,$3,$4::jsonb,$5,NULL,NULL)',
  [user.id,JSON.stringify([{product_id:product.id,quantity:qty}]),method,JSON.stringify({name:'Test',phone:'0900000000',detail:'Test address'}),randomUUID()])).rows[0];
const one=async(q,args)=>(await db.query(q,args)).rows[0];

test('order lifecycle guard blocks invalid transitions and immutable fields',async()=>{
  const {user,product}=await fixture();const o=await order(user,product);
  await assert.rejects(db.query("CALL update_order_status($1,'completed',NULL,NULL)",[o.p_order_id]),/Không thể chuyển/);
  const step=await one("CALL update_order_status($1,'shipping',NULL,NULL)",[o.p_order_id]);
  assert.deepEqual(step,{p_old_status:'pending',p_new_status:'shipping'});
  await assert.rejects(db.query("CALL update_order_status($1,'shipping',NULL,NULL)",[o.p_order_id]),/đã ở trạng thái/);
  await db.query("CALL update_order_status($1,'completed',NULL,NULL)",[o.p_order_id]);
  assert.equal((await one('SELECT status FROM payments WHERE order_id=$1',[o.p_order_id])).status,'paid');
  await assert.rejects(db.query("UPDATE orders SET status='pending' WHERE id=$1",[o.p_order_id]),/Không thể chuyển/);
  await assert.rejects(db.query('UPDATE orders SET total=total+1 WHERE id=$1',[o.p_order_id]),/Không được sửa/);
  await assert.rejects(db.query("CALL cancel_order($1,$2,NULL)",[user.id,o.p_order_id]),/không thể hủy/);
});

test('payment must match its order amount and method',async()=>{
  const {user,product}=await fixture();const o=await order(user,product);
  await assert.rejects(db.query('UPDATE payments SET amount=amount+1000 WHERE order_id=$1',[o.p_order_id]),/không khớp/);
  await assert.rejects(db.query("UPDATE payments SET status='refunded' WHERE order_id=$1",[o.p_order_id]),/Chỉ hoàn tiền/);
  assert.equal(Number((await one('SELECT amount FROM payments WHERE order_id=$1',[o.p_order_id])).amount),100000);
});

test('sold_count is synchronised by triggers on order and cancellation',async()=>{
  const {user,product}=await fixture(10);const o=await order(user,product,'wallet',3);
  assert.equal((await one('SELECT sold_count,stock FROM products WHERE id=$1',[product.id])).sold_count,3);
  await db.query('CALL cancel_order($1,$2,NULL)',[user.id,o.p_order_id]);
  const p=await one('SELECT sold_count,stock FROM products WHERE id=$1',[product.id]);
  assert.equal(p.sold_count,0);assert.equal(p.stock,10);
});

test('restock procedure returns OUT values and announces the product is back',async()=>{
  const {product}=await fixture(0);
  const r=await one('CALL restock_product($1,5,NULL,NULL)',[product.id]);
  assert.deepEqual(r,{p_old_stock:0,p_new_stock:5});
  assert.ok((await db.query("SELECT 1 FROM notifications WHERE audience='all' AND title='Hàng về rồi!' AND body LIKE '%Test toy%'")).rowCount>0);
  await assert.rejects(db.query('CALL restock_product($1,0,NULL,NULL)',[product.id]),/Số lượng nhập/);
});

test('wallet and payment changes are audited without password hashes',async()=>{
  const {user,product}=await fixture(5,500000);await order(user,product,'wallet');
  const log=await one("SELECT * FROM audit_logs WHERE table_name='users' AND record_id=$1 ORDER BY id DESC LIMIT 1",[user.id]);
  assert.equal(Number(log.old_data.wallet_balance),500000);assert.equal(Number(log.new_data.wallet_balance),400000);
  assert.equal('password_hash' in log.new_data,false);
  assert.ok((await db.query("SELECT 1 FROM audit_logs WHERE table_name='payments' AND operation='INSERT'")).rowCount>0);
});

test('history generator feeds data-driven forecast and RFM segments',async()=>{
  for(let i=0;i<4;i++)await fixture(50);
  const first=await one('CALL generate_sales_history(30,10,NULL,NULL)');
  assert.ok(first.p_orders>300);assert.equal(first.p_new_customers,10);
  const again=await one('CALL generate_sales_history(30,10,NULL,NULL)');
  assert.equal(again.p_new_customers,0);assert.equal(again.p_orders,first.p_orders);
  const fc=(await db.query('SELECT * FROM forecast_product_demand(7,21)')).rows;
  assert.ok(fc.length>0);
  for(const r of fc){assert.ok(['Trung bình trượt','Hồi quy tuyến tính'].includes(r.method));assert.ok(r.forecast>=0);}
  const seg=(await db.query('SELECT * FROM customer_segments(180)')).rows.filter(r=>r.frequency>0);
  assert.ok(seg.length>=10);
  for(const r of seg)for(const k of ['r_score','f_score','m_score'])assert.ok(r[k]>=1&&r[k]<=5);
  const series=(await db.query('SELECT * FROM product_daily_sales($1,30)',[fc[0].product_id])).rows;
  assert.equal(series.length,30);
});
