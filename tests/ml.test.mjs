import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {salesSnapshot} from '../server/ml.mjs';
import {pool} from '../server/db.mjs';

after(async()=>{await pool.end();});

test('training snapshot excludes pending, cancelled, today and inactive products without exporting PII',async()=>{
  const client=new pg.Client({connectionString:process.env.DATABASE_URL});
  const schema='ml_'+randomUUID().replaceAll('-','');
  await client.connect();
  try{
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    // Simulate a Docker database using UTC: business days must still use Vietnam time.
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    await client.query(`CREATE TABLE products(id int PRIMARY KEY,name text,category text,stock int,active bool);
      CREATE TABLE orders(id int PRIMARY KEY,created_at timestamptz,status text,request_key text,address jsonb);
      CREATE TABLE order_items(order_id int,product_id int,quantity int);
      INSERT INTO products VALUES(1,'Active','Toy',10,true),(2,'Hidden','Toy',10,false),(3,'No history','Toy',10,true);
      INSERT INTO orders VALUES
        (1,now()-interval '100 days','completed','history-demo','{"phone":"secret","detail":"Dữ liệu giả lập"}'),
        (2,now()-interval '3 days','pending','pending','{}'),
        (3,now()-interval '3 days','cancelled','cancelled','{}'),
        (4,now()-interval '2 days','paid','real','{}'),
        (5,now(),'completed','today','{}'),
        (6,now()-interval '3 days','completed','history-hidden-only','{}');
      INSERT INTO order_items VALUES(1,1,3),(1,2,99),(2,1,99),(3,1,99),(4,1,2),(5,1,99),(6,2,99);`);
    const snapshot=await salesSnapshot(client);
    assert.equal(snapshot.products.length,1);
    assert.equal(snapshot.products[0].id,1);
    assert.equal(snapshot.products[0].quantities.reduce((s,n)=>s+n,0),5);
    assert.equal(snapshot.metadata.order_count,2);
    assert.equal(snapshot.metadata.demo_orders,1);
    assert.equal(snapshot.days.length,100);
    assert.equal(JSON.stringify(snapshot).includes('secret'),false);
    assert.equal(JSON.stringify(snapshot).includes('address'),false);
  }finally{await client.query('ROLLBACK');await client.end();}
});

test('ML training and results require an admin session',async()=>{
  const base=process.env.TEST_API_URL||'http://127.0.0.1:3001';
  for(const [path,method] of [['/api/admin/ml','GET'],['/api/admin/ml/report','GET'],['/api/admin/ml/train','POST']]){
    const response=await fetch(base+path,{method});assert.equal(response.status,401);
  }
});
