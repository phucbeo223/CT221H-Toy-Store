-- 04 · INDEX: dữ liệu lớn, đo thời gian trước/sau, so sánh tốc độ
-- Dữ liệu thử nằm trong schema riêng "lab", không ảnh hưởng cửa hàng.

-- 1) Sinh 500.000 dòng (đổi số để thử 100.000 hoặc 1.000.000). OUT: số dòng, thời gian ms.
CALL lab.generate_bench_data(500000, NULL, NULL);
SELECT count(*), pg_size_pretty(pg_total_relation_size('lab.bench_orders')) FROM lab.bench_orders;

-- 2) Đo thủ công: CHƯA có index → Seq Scan
-- (psql: gõ \timing on để xem thời gian từng câu; pgAdmin hiện sẵn ở thanh trạng thái)
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM lab.bench_orders WHERE order_code = 'TJ-00375000';

CREATE INDEX lab_ix_code ON lab.bench_orders(order_code);
ANALYZE lab.bench_orders;

-- ĐÃ có index → Index Scan, thời gian giảm hàng trăm lần
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM lab.bench_orders WHERE order_code = 'TJ-00375000';
SELECT pg_size_pretty(pg_relation_size('lab.lab_ix_code')) AS dung_luong_index;
DROP INDEX lab.lab_ix_code;

-- 3) Đo tự động 5 loại index (trung vị 7 lần, thời gian tạo, dung lượng, chi phí INSERT), lưu vào benchmark_results
SELECT scenario, row_count, round(before_ms::numeric,3) AS truoc_ms, round(after_ms::numeric,3) AS sau_ms,
       round((before_ms / greatest(after_ms, 0.001))::numeric, 1) AS tang_toc,
       pg_size_pretty(index_bytes) AS dung_luong, round(build_ms::numeric,1) AS tao_index_ms,
       round(insert_before_ms::numeric,1) AS insert_truoc_ms, round(insert_after_ms::numeric,1) AS insert_sau_ms
FROM unnest(ARRAY['equality','range','composite','partial','trigram']) AS s,
     LATERAL lab.run_index_benchmark(s, 7) AS r;   -- LATERAL: gọi hàm đúng một lần cho mỗi kịch bản

-- 4) Index thật của cửa hàng
SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1,2;
