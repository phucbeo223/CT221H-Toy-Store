-- 02 · GIAO DỊCH: thành công thì COMMIT, sự cố thì ROLLBACK về nguyên hiện trạng
-- Chạy lần lượt TỪNG CÂU (bôi đen một câu → F5) để quan sát số liệu trước / trong / sau giao dịch.

-- Ảnh chụp số liệu: chạy câu này trước, giữa và sau mỗi kịch bản để so sánh
SELECT (SELECT count(*) FROM orders)                                   AS so_don,
       (SELECT sum(stock) FROM products WHERE active)                  AS tong_ton_kho,
       (SELECT wallet_balance FROM users WHERE email = 'hello@toyjoy.vn') AS vi_hello,
       (SELECT count(*) FROM audit_logs)                               AS nhat_ky,
       (SELECT count(*) FROM notifications)                            AS thong_bao;

-- ===== Kịch bản A · lỗi hệ thống sau khi đã ghi đơn, trừ kho, trừ ví =====
BEGIN;
SELECT set_config('demo.khach', (SELECT id::text FROM users WHERE email = 'hello@toyjoy.vn'), true),
       set_config('demo.gio', (SELECT jsonb_build_array(jsonb_build_object('product_id', id, 'quantity', 1))::text
                               FROM products WHERE active AND stock > 0 ORDER BY price LIMIT 1), true);
CALL place_order(current_setting('demo.khach')::uuid, current_setting('demo.gio')::jsonb, 'wallet',
                 '{"name":"Demo","phone":"0900000000","detail":"Giao dịch thử"}', 'tx-demo-a', NULL, NULL);
-- → chạy lại câu "Ảnh chụp số liệu": số đơn +1, kho −1, ví giảm, nhật ký và thông báo tăng
SELECT 1/0;   -- sự cố: giao dịch chuyển sang trạng thái lỗi (mọi câu sau đều bị từ chối)
ROLLBACK;     -- PostgreSQL hoàn tác tất cả, kể cả dữ liệu do trigger ghi
-- → chạy lại câu "Ảnh chụp số liệu": mọi con số trở về như ban đầu

-- ===== Kịch bản B · lỗi nghiệp vụ: món thứ hai vượt tồn kho → RAISE EXCEPTION, không ghi món nào =====
BEGIN;
SELECT set_config('demo.khach', (SELECT id::text FROM users WHERE email = 'hello@toyjoy.vn'), true),
       set_config('demo.gio', (SELECT jsonb_build_array(
                    (SELECT jsonb_build_object('product_id', id, 'quantity', 1) FROM products WHERE active AND stock > 0 ORDER BY price LIMIT 1),
                    (SELECT jsonb_build_object('product_id', id, 'quantity', least(20, stock + 1)) FROM products WHERE active AND stock BETWEEN 1 AND 19 ORDER BY stock LIMIT 1)
                  )::text), true) AS gio_hang;
CALL place_order(current_setting('demo.khach')::uuid, current_setting('demo.gio')::jsonb, 'cod',
                 '{"name":"Demo","phone":"0900000000","detail":"Giao dịch thử"}', 'tx-demo-b', NULL, NULL);
-- → ERROR: Không đủ tồn kho cho ...
ROLLBACK;

-- ===== Kịch bản C · ví không đủ tiền =====
BEGIN;
SELECT set_config('demo.khach', (SELECT id::text FROM users WHERE email = 'hello@toyjoy.vn'), true),
       set_config('demo.gio', (SELECT jsonb_build_array(jsonb_build_object('product_id', id, 'quantity', 1))::text
                               FROM products WHERE active AND stock > 0 ORDER BY price DESC LIMIT 1), true);
CALL place_order(current_setting('demo.khach')::uuid, current_setting('demo.gio')::jsonb, 'wallet',
                 '{"name":"Demo","phone":"0900000000","detail":"Giao dịch thử"}', 'tx-demo-c', NULL, NULL);
-- → ERROR: Số dư ví demo không đủ
ROLLBACK;

-- ===== Kịch bản D · SAVEPOINT: hoàn tác một phần, phần còn lại vẫn COMMIT được =====
BEGIN;
SELECT set_config('demo.sp', (SELECT id::text FROM products WHERE active ORDER BY id LIMIT 1), true);
CALL restock_product(current_setting('demo.sp')::int, 5, NULL, NULL);
SAVEPOINT truoc_khi_sai;
UPDATE products SET stock = -1 WHERE id = current_setting('demo.sp')::int;   -- CHECK (stock >= 0) chặn
ROLLBACK TO SAVEPOINT truoc_khi_sai;   -- chỉ hủy câu lỗi, giữ lại lần nhập hàng
SELECT id, name, stock FROM products WHERE id = current_setting('demo.sp')::int;
ROLLBACK;                              -- (dùng COMMIT nếu muốn giữ lần nhập hàng)

-- ===== Kịch bản E · hai người mua cùng món cuối (cần HAI cửa sổ Query Tool) =====
-- Cửa sổ 1:  BEGIN;
--            UPDATE products SET stock = 1 WHERE id = <id>;  COMMIT;   -- chuẩn bị: còn đúng 1 món
--            BEGIN;  CALL place_order('<uuid khách A>', '[{"product_id": <id>, "quantity": 1}]', 'cod', '{}', 'race-a', NULL, NULL);
--            (CHƯA COMMIT)
-- Cửa sổ 2:  BEGIN;  CALL place_order('<uuid khách B>', '[{"product_id": <id>, "quantity": 1}]', 'cod', '{}', 'race-b', NULL, NULL);
--            → câu lệnh bị TREO vì dòng sản phẩm đang bị cửa sổ 1 khóa (SELECT … FOR UPDATE)
-- Cửa sổ 1:  COMMIT;
-- Cửa sổ 2:  → ngay lập tức báo "Không đủ tồn kho" vì đọc lại tồn kho mới = 0;  ROLLBACK;
-- Lấy uuid và id: SELECT id, email FROM users WHERE role = 'customer' LIMIT 2;  SELECT id, name, stock FROM products WHERE active LIMIT 5;
