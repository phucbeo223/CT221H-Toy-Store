-- 03 · TRIGGER: giá trị cũ/mới, nhật ký, thông báo, đồng bộ dữ liệu, ràng buộc dịch vụ

-- Danh sách trigger: bảng, thời điểm BEFORE/AFTER, sự kiện
SELECT event_object_table AS bang, trigger_name, action_timing AS thoi_diem,
       string_agg(event_manipulation, ', ') AS su_kien
FROM information_schema.triggers WHERE trigger_schema = 'public'
GROUP BY 1,2,3 ORDER BY 1,2;

-- A) Sửa giá và sort_order → trigger ghi OLD/NEW và thông báo giảm giá cho mọi khách
BEGIN;
SELECT set_config('app.actor', 'demo pgAdmin', true);   -- tên người thực hiện ghi vào nhật ký
UPDATE products SET price = price - 10000, sort_order = sort_order + 1
WHERE id = (SELECT id FROM products WHERE active ORDER BY id LIMIT 1);
SELECT table_name, record_id, operation, actor,
       old_data->>'price' AS gia_cu, new_data->>'price' AS gia_moi,
       old_data->>'sort_order' AS sort_cu, new_data->>'sort_order' AS sort_moi
FROM audit_logs ORDER BY id DESC LIMIT 1;
SELECT audience, title, body FROM notifications ORDER BY id DESC LIMIT 1;
ROLLBACK;

-- B) Cập nhật không đổi gì → không sinh nhật ký (trigger so sánh OLD và NEW)
BEGIN;
SELECT count(*) AS truoc FROM audit_logs;
UPDATE products SET sort_order = sort_order WHERE id = (SELECT id FROM products WHERE active ORDER BY id LIMIT 1);
SELECT count(*) AS sau FROM audit_logs;
ROLLBACK;

-- C) Đồng bộ dữ liệu: đổi mô tả → embedding cũ bị xóa; đặt hàng → sold_count tự cộng
BEGIN;
UPDATE products SET description = description || ' (mô tả mới)' WHERE id = (SELECT id FROM products WHERE active ORDER BY id LIMIT 1);
SELECT id, name, embedding IS NULL AS can_dong_bo_lai, sold_count FROM products WHERE id = (SELECT id FROM products WHERE active ORDER BY id LIMIT 1);
ROLLBACK;

-- D) Ràng buộc dịch vụ: chuyển đơn đã hoàn tất về "chờ xác nhận" → trigger trg_orders_guard chặn
BEGIN;
UPDATE orders SET status = 'pending' WHERE id = (SELECT id FROM orders WHERE status = 'completed' LIMIT 1);
ROLLBACK;

-- E) Thanh toán phải khớp tổng đơn → trigger trg_payments_guard chặn
BEGIN;
UPDATE payments SET amount = amount + 1000 WHERE id = (SELECT id FROM payments LIMIT 1);
ROLLBACK;

-- F) Nhập hàng cho sản phẩm đang hết → thông báo "Hàng về rồi!" cho mọi khách
BEGIN;
SELECT set_config('demo.sp', (SELECT id::text FROM products WHERE active ORDER BY id LIMIT 1), true);
UPDATE products SET stock = 0 WHERE id = current_setting('demo.sp')::int;
CALL restock_product(current_setting('demo.sp')::int, 12, NULL, NULL);   -- CALL không nhận truy vấn con, dùng biến phiên
SELECT audience, title, body FROM notifications ORDER BY id DESC LIMIT 2;
ROLLBACK;
