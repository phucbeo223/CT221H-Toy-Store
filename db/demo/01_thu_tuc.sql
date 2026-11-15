-- 01 · THỦ TỤC LƯU: xem cách cài, tham số IN/OUT, gọi và xuất kết quả
-- pgAdmin (docker compose --profile lab up -d → http://localhost:5050): mở tệp này bằng File > Open > toyjoy-demo.
-- Bôi đen từng khối rồi bấm Execute (F5). Lưới Data Output hiện kết quả, tab Messages hiện RAISE NOTICE.
-- Lưu ý: PostgreSQL không cho dùng truy vấn con trong tham số của CALL, nên tham số được chuẩn bị trước
-- bằng biến phiên (set_config) rồi đọc lại bằng current_setting().

-- 1) Danh sách thủ tục và tham số IN/OUT
SELECT n.nspname AS schema, p.proname AS thu_tuc,
       pg_get_function_arguments(p.oid) AS tham_so,
       obj_description(p.oid, 'pg_proc') AS mo_ta
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'lab') AND p.prokind = 'p'
ORDER BY 1, 2;

-- 2) Mã nguồn đã cài (câu CREATE OR REPLACE PROCEDURE)
SELECT pg_get_functiondef('place_order'::regproc);

-- 3) Gọi place_order trong một giao dịch rồi ROLLBACK (không lưu). Chạy cả khối từ BEGIN đến ROLLBACK.
BEGIN;
-- Chuẩn bị tham số IN: khách hello@toyjoy.vn, giỏ 2 món rẻ nhất còn hàng
SELECT set_config('demo.khach', (SELECT id::text FROM users WHERE email = 'hello@toyjoy.vn'), true) AS p_user_id,
       set_config('demo.gio',   (SELECT jsonb_build_array(jsonb_build_object('product_id', id, 'quantity', 2))::text
                                 FROM products WHERE active AND stock > 1 ORDER BY price LIMIT 1), true) AS p_items;
-- Gọi thủ tục: kết quả là một dòng gồm hai tham số OUT p_order_id, p_total
CALL place_order(
  current_setting('demo.khach')::uuid,                                         -- IN  p_user_id
  current_setting('demo.gio')::jsonb,                                          -- IN  p_items
  'cod',                                                                       -- IN  p_method
  '{"name":"Minh Anh","phone":"0901234567","detail":"Demo pgAdmin"}'::jsonb,   -- IN  p_address
  'pgadmin-demo-1',                                                            -- IN  p_request_key
  NULL, NULL                                                                   -- OUT p_order_id, p_total
);
-- Đơn vừa tạo (chỉ thấy bên trong giao dịch này)
SELECT number, status, total, payment_method FROM orders ORDER BY created_at DESC LIMIT 1;
ROLLBACK;   -- đổi thành COMMIT nếu muốn lưu thật

-- 4) Gọi lặp cùng p_request_key: lần 2 trả lại đúng đơn cũ, không tạo đơn trùng (chạy cả khối)
BEGIN;
SELECT set_config('demo.khach', (SELECT id::text FROM users WHERE email = 'hello@toyjoy.vn'), true),
       set_config('demo.gio', (SELECT jsonb_build_array(jsonb_build_object('product_id', id, 'quantity', 1))::text
                               FROM products WHERE active AND stock > 0 ORDER BY price LIMIT 1), true);
CALL place_order(current_setting('demo.khach')::uuid, current_setting('demo.gio')::jsonb, 'cod',
                 '{"name":"Minh Anh","phone":"0901234567","detail":"Demo"}', 'pgadmin-demo-2', NULL, NULL);
CALL place_order(current_setting('demo.khach')::uuid, current_setting('demo.gio')::jsonb, 'cod',
                 '{"name":"Minh Anh","phone":"0901234567","detail":"Demo"}', 'pgadmin-demo-2', NULL, NULL);
SELECT count(*) AS so_don_voi_khoa_nay FROM orders WHERE request_key = 'pgadmin-demo-2';   -- = 1
ROLLBACK;

-- 5) Nhập thêm hàng: OUT trả tồn kho trước và sau (chạy cả khối)
BEGIN;
SELECT set_config('demo.sp', (SELECT id::text FROM products WHERE active ORDER BY id LIMIT 1), true) AS p_product_id;
CALL restock_product(current_setting('demo.sp')::int, 10, NULL, NULL);
ROLLBACK;

-- 6) Thủ tục từ chối dữ liệu sai: phương thức thanh toán không hợp lệ → lỗi P0001, không ghi gì (chạy cả khối)
BEGIN;
SELECT set_config('demo.khach', (SELECT id::text FROM users WHERE email = 'hello@toyjoy.vn'), true);
CALL place_order(current_setting('demo.khach')::uuid, '[{"product_id": 1, "quantity": 1}]', 'bitcoin', '{}',
                 'loi-demo', NULL, NULL);
ROLLBACK;
