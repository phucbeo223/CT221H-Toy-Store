-- 006 · Index: áp dụng cho hệ thống thật + phòng thí nghiệm đo hiệu năng trên dữ liệu lớn.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- Index thật của cửa hàng: tìm từ khóa ILIKE '%...%' trên tên + mô tả dùng được GIN trigram
-- (B-tree thường không dùng được cho mẫu có % ở đầu).
CREATE INDEX IF NOT EXISTS idx_products_search_trgm ON products USING gin ((name||' '||description) public.gin_trgm_ops);
-- Lịch sử đơn và phân tích theo thời gian.
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at) WHERE status<>'cancelled';

-- =====================================================================
-- Phòng thí nghiệm: schema riêng "lab", không ảnh hưởng dữ liệu cửa hàng.
-- =====================================================================
CREATE SCHEMA IF NOT EXISTS lab;

CREATE TABLE IF NOT EXISTS lab.bench_orders(
  id bigint PRIMARY KEY,
  order_code text NOT NULL,
  customer_id integer NOT NULL,
  product_id integer NOT NULL,
  status text NOT NULL,
  total bigint NOT NULL,
  created_at timestamptz NOT NULL,
  note text NOT NULL
);

ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS scenario text;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS query_text text;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS index_def text;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS build_ms double precision;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS index_bytes bigint;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS table_bytes bigint;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS insert_before_ms double precision;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS insert_after_ms double precision;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS before_runs jsonb;
ALTER TABLE benchmark_results ADD COLUMN IF NOT EXISTS after_runs jsonb;

-- Sinh p_rows đơn hàng mẫu (10.000 – 2.000.000). Xóa các index thử nghiệm cũ trước khi nạp.
CREATE OR REPLACE PROCEDURE lab.generate_bench_data(IN p_rows integer, OUT p_rows_created bigint, OUT p_ms numeric)
LANGUAGE plpgsql AS $$
DECLARE t0 timestamptz:=clock_timestamp(); ix record;
BEGIN
  IF p_rows IS NULL OR p_rows<10000 OR p_rows>2000000 THEN
    RAISE EXCEPTION 'Số dòng phải từ 10.000 đến 2.000.000';
  END IF;
  FOR ix IN SELECT indexname FROM pg_indexes WHERE schemaname='lab' AND tablename='bench_orders' AND indexname LIKE 'lab\_ix\_%' LOOP
    EXECUTE format('DROP INDEX lab.%I',ix.indexname);
  END LOOP;
  TRUNCATE lab.bench_orders;
  INSERT INTO lab.bench_orders(id,order_code,customer_id,product_id,status,total,created_at,note)
  SELECT n,
    'TJ-'||lpad(n::text,8,'0'),
    1+(n*7919)%50000,
    1+(n*104729)%64,
    CASE WHEN n%50=0 THEN 'pending' WHEN n%50=1 THEN 'cancelled' WHEN n%50<10 THEN 'shipping' ELSE 'completed' END,
    (50+(n*31)%2000)*1000,
    -- Rải đều trong 2 năm theo thứ tự xáo trộn (7907 là số nguyên tố) để dữ liệu không xếp sẵn theo thời gian.
    timestamptz '2025-01-01 00:00+07'+((((n::bigint*7907)%p_rows)*(63072000.0/p_rows))::float8)*interval '1 second',
    'Đơn '||n||': '||(ARRAY['gói quà giúp mình nhé','giao giờ hành chính','gọi trước khi giao','không cần hóa đơn','giao cuối tuần','để ở phòng bảo vệ','cảm ơn shop nhiều'])[1+n%7]
      ||CASE WHEN n%997=0 THEN ' · quà sinh nhật bất ngờ cho bé' ELSE '' END
  FROM generate_series(1,p_rows::bigint) n; -- bigint: tránh tràn số khi nhân với số nguyên tố
  ANALYZE lab.bench_orders;
  p_rows_created:=p_rows;
  p_ms:=round((extract(epoch FROM clock_timestamp()-t0)*1000)::numeric,1);
  RAISE NOTICE 'lab.generate_bench_data: đã sinh % dòng trong % ms', p_rows, p_ms;
END $$;

-- Đo một kịch bản index: trung vị p_runs lần EXPLAIN ANALYZE khi CHƯA có và khi ĐÃ có index,
-- thời gian tạo index, dung lượng index và chi phí INSERT 5.000 dòng (thử trong savepoint rồi hoàn tác).
CREATE OR REPLACE FUNCTION lab.run_index_benchmark(p_scenario text, p_runs integer DEFAULT 7)
RETURNS benchmark_results LANGUAGE plpgsql AS $$
DECLARE
  q text; idx_name text; idx_sql text; lbl text; probe text; ix record;
  before_runs numeric[]:='{}'; after_runs numeric[]:='{}';
  plan json; before_plan json; after_plan json;
  t0 timestamptz; build numeric; ins_before numeric; ins_after numeric;
  total_rows bigint; max_id bigint; k integer; result benchmark_results;
BEGIN
  IF p_runs IS NULL OR p_runs<3 OR p_runs>15 THEN RAISE EXCEPTION 'Số lần đo phải từ 3 đến 15'; END IF;
  SELECT count(*),max(id) INTO total_rows,max_id FROM lab.bench_orders;
  IF total_rows=0 THEN
    RAISE EXCEPTION 'Chưa có dữ liệu mẫu. Chạy CALL lab.generate_bench_data(500000, NULL, NULL) trước.';
  END IF;

  CASE p_scenario
    WHEN 'equality' THEN
      lbl:='Tìm chính xác theo mã đơn (B-tree)';
      q:=format('SELECT * FROM lab.bench_orders WHERE order_code=%L','TJ-'||lpad((max_id*3/4)::text,8,'0'));
      idx_name:='lab_ix_code'; idx_sql:='CREATE INDEX lab_ix_code ON lab.bench_orders(order_code)';
    WHEN 'range' THEN
      lbl:='Đơn trong một giờ (B-tree, truy vấn khoảng)';
      q:='SELECT id,order_code,total FROM lab.bench_orders WHERE created_at>=timestamptz ''2026-03-15 09:00+07'' AND created_at<timestamptz ''2026-03-15 10:00+07''';
      idx_name:='lab_ix_created'; idx_sql:='CREATE INDEX lab_ix_created ON lab.bench_orders(created_at)';
    WHEN 'composite' THEN
      lbl:='20 đơn mới nhất của một khách (index nhiều cột)';
      q:='SELECT id,order_code,total,created_at FROM lab.bench_orders WHERE customer_id=4242 ORDER BY created_at DESC LIMIT 20';
      idx_name:='lab_ix_customer_date'; idx_sql:='CREATE INDEX lab_ix_customer_date ON lab.bench_orders(customer_id,created_at DESC)';
    WHEN 'partial' THEN
      lbl:='50 đơn chờ xác nhận mới nhất (index một phần)';
      q:='SELECT id,order_code,total,created_at FROM lab.bench_orders WHERE status=''pending'' ORDER BY created_at DESC LIMIT 50';
      idx_name:='lab_ix_pending'; idx_sql:='CREATE INDEX lab_ix_pending ON lab.bench_orders(created_at DESC) WHERE status=''pending''';
    WHEN 'trigram' THEN
      lbl:='Tìm chuỗi ILIKE ''%...%'' trong ghi chú (GIN trigram)';
      q:='SELECT id,order_code,note FROM lab.bench_orders WHERE note ILIKE ''%sinh nhật bất ngờ%''';
      idx_name:='lab_ix_note_trgm'; idx_sql:='CREATE INDEX lab_ix_note_trgm ON lab.bench_orders USING gin (note public.gin_trgm_ops)';
    ELSE RAISE EXCEPTION 'Kịch bản không hợp lệ: %', p_scenario;
  END CASE;

  -- Trạng thái "trước": bỏ mọi index thử nghiệm (chỉ còn khóa chính).
  FOR ix IN SELECT indexname FROM pg_indexes WHERE schemaname='lab' AND tablename='bench_orders' AND indexname LIKE 'lab\_ix\_%' LOOP
    EXECUTE format('DROP INDEX lab.%I',ix.indexname);
  END LOOP;
  probe:=format('INSERT INTO lab.bench_orders SELECT %s+n,''PROBE-''||n,1+n%%50000,1,''pending'',100000,now(),''probe'' FROM generate_series(1,5000) n',max_id);

  EXECUTE q; -- làm nóng bộ nhớ đệm
  FOR k IN 1..p_runs LOOP
    EXECUTE 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '||q INTO plan;
    before_runs:=before_runs||((plan->0->>'Execution Time')::numeric);
    before_plan:=plan->0;
  END LOOP;
  -- Chi phí ghi khi chưa có index: chèn thử trong savepoint rồi hoàn tác.
  BEGIN
    t0:=clock_timestamp(); EXECUTE probe; ins_before:=extract(epoch FROM clock_timestamp()-t0)*1000;
    RAISE EXCEPTION USING ERRCODE='LAB01';
  EXCEPTION WHEN SQLSTATE 'LAB01' THEN NULL;
  END;

  t0:=clock_timestamp(); EXECUTE idx_sql; build:=extract(epoch FROM clock_timestamp()-t0)*1000;
  ANALYZE lab.bench_orders;

  EXECUTE q;
  FOR k IN 1..p_runs LOOP
    EXECUTE 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '||q INTO plan;
    after_runs:=after_runs||((plan->0->>'Execution Time')::numeric);
    after_plan:=plan->0;
  END LOOP;
  BEGIN
    t0:=clock_timestamp(); EXECUTE probe; ins_after:=extract(epoch FROM clock_timestamp()-t0)*1000;
    RAISE EXCEPTION USING ERRCODE='LAB01';
  EXCEPTION WHEN SQLSTATE 'LAB01' THEN NULL;
  END;

  INSERT INTO benchmark_results(row_count,before_ms,after_ms,before_plan,after_plan,scenario,label,query_text,index_def,
    build_ms,index_bytes,table_bytes,insert_before_ms,insert_after_ms,before_runs,after_runs)
  VALUES(total_rows,
    (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM unnest(before_runs) x),
    (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM unnest(after_runs) x),
    before_plan::jsonb, after_plan::jsonb, p_scenario, lbl, q, idx_sql,
    build, pg_relation_size(('lab.'||idx_name)::regclass), pg_relation_size('lab.bench_orders'::regclass),
    ins_before, ins_after, to_jsonb(before_runs), to_jsonb(after_runs))
  RETURNING * INTO result;
  RAISE NOTICE 'lab.run_index_benchmark(%): % ms → % ms', p_scenario, round(result.before_ms::numeric,3), round(result.after_ms::numeric,3);
  RETURN result;
END $$;

COMMENT ON PROCEDURE lab.generate_bench_data IS 'Sinh dữ liệu lớn vào lab.bench_orders để đo index. OUT: số dòng, thời gian (ms).';
COMMENT ON FUNCTION lab.run_index_benchmark IS 'Đo một kịch bản index: trung vị EXPLAIN ANALYZE trước/sau, thời gian tạo, dung lượng, chi phí INSERT; lưu vào benchmark_results.';
