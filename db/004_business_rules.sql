-- 004 · Ràng buộc dịch vụ, đồng bộ dữ liệu và thủ tục quản trị
-- Chạy lại nhiều lần vẫn an toàn: CREATE OR REPLACE, IF NOT EXISTS, DROP TRIGGER IF EXISTS.

-- =====================================================================
-- 1. ĐỒNG BỘ DỮ LIỆU: products.sold_count luôn bằng tổng số lượng đã bán
--    trong các đơn chưa hủy. Trigger tự cộng khi có order_items mới và tự
--    trừ khi đơn bị hủy, ứng dụng không phải tự tính.
-- =====================================================================
ALTER TABLE products ADD COLUMN IF NOT EXISTS sold_count integer NOT NULL DEFAULT 0 CHECK(sold_count>=0);

CREATE OR REPLACE FUNCTION sync_sold_count_items() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Dữ liệu lịch sử có thể chèn sẵn đơn đã hủy: chỉ cộng khi đơn còn hiệu lực.
  IF EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND status<>'cancelled') THEN
    UPDATE products SET sold_count=sold_count+NEW.quantity WHERE id=NEW.product_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_order_items_sold ON order_items;
CREATE TRIGGER trg_order_items_sold AFTER INSERT ON order_items
  FOR EACH ROW EXECUTE FUNCTION sync_sold_count_items();

CREATE OR REPLACE FUNCTION sync_sold_count_cancel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE products p SET sold_count=greatest(0,p.sold_count-i.quantity)
  FROM order_items i WHERE i.order_id=NEW.id AND p.id=i.product_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_orders_sold_cancel ON orders;
CREATE TRIGGER trg_orders_sold_cancel AFTER UPDATE OF status ON orders
  FOR EACH ROW WHEN (NEW.status='cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION sync_sold_count_cancel();

-- Đồng bộ lần đầu cho dữ liệu đã có; các lần chạy sau không cập nhật dòng nào.
SELECT set_config('app.bulk_load','on',true);
UPDATE products p SET sold_count=s.qty
FROM (SELECT pr.id,COALESCE(sum(i.quantity) FILTER (WHERE o.status<>'cancelled'),0)::int qty
      FROM products pr LEFT JOIN order_items i ON i.product_id=pr.id LEFT JOIN orders o ON o.id=i.order_id
      GROUP BY pr.id) s
WHERE p.id=s.id AND p.sold_count<>s.qty;
SELECT set_config('app.bulk_load','off',true);

-- =====================================================================
-- 2. RÀNG BUỘC DỊCH VỤ bằng trigger (những quy tắc CHECK không diễn tả được)
-- =====================================================================

-- 2a. Vòng đời đơn hàng: chỉ cho phép các bước chuyển hợp lệ,
--     không cho sửa khách hàng, tổng tiền, phương thức sau khi tạo.
CREATE OR REPLACE FUNCTION orders_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allowed text[];
BEGIN
  IF (NEW.user_id,NEW.total,NEW.payment_method,NEW.request_key) IS DISTINCT FROM (OLD.user_id,OLD.total,OLD.payment_method,OLD.request_key) THEN
    RAISE EXCEPTION 'Không được sửa khách hàng, tổng tiền hoặc phương thức thanh toán của đơn TJ-% sau khi tạo', lpad(OLD.number::text,5,'0');
  END IF;
  IF NEW.created_at IS DISTINCT FROM OLD.created_at AND COALESCE(current_setting('app.bulk_load',true),'')<>'on' THEN
    RAISE EXCEPTION 'Không được sửa thời điểm đặt của đơn TJ-%', lpad(OLD.number::text,5,'0');
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    allowed:=CASE OLD.status
      WHEN 'pending' THEN ARRAY['paid','shipping','cancelled']
      WHEN 'paid' THEN ARRAY['shipping','cancelled']
      WHEN 'shipping' THEN ARRAY['completed']
      ELSE ARRAY[]::text[] END;
    IF NOT (NEW.status=ANY(allowed)) THEN
      RAISE EXCEPTION 'Không thể chuyển đơn TJ-% từ "%" sang "%"', lpad(OLD.number::text,5,'0'), order_status_label(OLD.status), order_status_label(NEW.status)
        USING HINT='Vòng đời hợp lệ: Chờ xác nhận → (Đã thanh toán) → Đang giao hàng → Hoàn tất. Chỉ hủy được khi chưa giao.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_orders_guard ON orders;
CREATE TRIGGER trg_orders_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION orders_guard();

-- 2b. Thanh toán phải khớp đơn hàng (ràng buộc giữa hai bảng).
CREATE OR REPLACE FUNCTION payments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM orders WHERE id=NEW.order_id;
  IF NEW.amount<>o.total THEN
    RAISE EXCEPTION 'Số tiền thanh toán % không khớp tổng đơn %', vnd(NEW.amount), vnd(o.total);
  END IF;
  IF NEW.method<>o.payment_method THEN
    RAISE EXCEPTION 'Phương thức thanh toán không khớp với đơn hàng';
  END IF;
  IF NEW.status='refunded' AND NEW.method<>'wallet' THEN
    RAISE EXCEPTION 'Chỉ hoàn tiền được cho đơn trả bằng ví';
  END IF;
  IF TG_OP='UPDATE' AND OLD.status IN ('refunded','cancelled') AND NEW.status<>OLD.status THEN
    RAISE EXCEPTION 'Thanh toán đã kết thúc (%) không thể đổi trạng thái', OLD.status;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_payments_guard ON payments;
CREATE TRIGGER trg_payments_guard BEFORE INSERT OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION payments_guard();

-- 2c. Nhật ký cho dòng tiền: thanh toán và số dư ví (mật khẩu đã bị loại khỏi nhật ký).
DROP TRIGGER IF EXISTS trg_payments_audit ON payments;
CREATE TRIGGER trg_payments_audit AFTER INSERT OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION audit_changes();
DROP TRIGGER IF EXISTS trg_wallet_audit ON users;
CREATE TRIGGER trg_wallet_audit AFTER UPDATE OF wallet_balance ON users
  FOR EACH ROW WHEN (OLD.wallet_balance IS DISTINCT FROM NEW.wallet_balance) EXECUTE FUNCTION audit_changes();

-- =====================================================================
-- 3. THỦ TỤC QUẢN TRỊ (IN/OUT), dùng chung cho ứng dụng và pgAdmin
-- =====================================================================

-- Admin chuyển trạng thái đơn. Trigger trg_orders_guard kiểm tra vòng đời.
CREATE OR REPLACE PROCEDURE update_order_status(
  IN p_order_id uuid, IN p_status text,
  OUT p_old_status text, OUT p_new_status text
) LANGUAGE plpgsql AS $$
DECLARE o orders%ROWTYPE;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('shipping','completed') THEN
    RAISE EXCEPTION 'Admin chỉ chuyển đơn sang "Đang giao hàng" hoặc "Hoàn tất"';
  END IF;
  SELECT * INTO o FROM orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đơn hàng'; END IF;
  IF o.status=p_status THEN
    RAISE EXCEPTION 'Đơn TJ-% đã ở trạng thái "%"', lpad(o.number::text,5,'0'), order_status_label(o.status);
  END IF;
  p_old_status:=o.status;
  UPDATE orders SET status=p_status WHERE id=p_order_id;
  -- Giao xong đơn COD nghĩa là đã thu tiền.
  IF p_status='completed' THEN
    UPDATE payments SET status='paid',updated_at=now() WHERE order_id=p_order_id AND status='pending';
  END IF;
  p_new_status:=p_status;
  RAISE NOTICE 'update_order_status: đơn TJ-% chuyển "%" → "%"', lpad(o.number::text,5,'0'), order_status_label(p_old_status), order_status_label(p_new_status);
END $$;

-- Nhập thêm hàng. Nếu sản phẩm đang hết hàng, trigger product_events gửi thông báo "Hàng về" cho mọi khách.
CREATE OR REPLACE PROCEDURE restock_product(
  IN p_product_id integer, IN p_quantity integer,
  OUT p_old_stock integer, OUT p_new_stock integer
) LANGUAGE plpgsql AS $$
DECLARE product_name text;
BEGIN
  IF p_quantity IS NULL OR p_quantity<=0 OR p_quantity>10000 THEN
    RAISE EXCEPTION 'Số lượng nhập phải từ 1 đến 10.000';
  END IF;
  SELECT stock,name INTO p_old_stock,product_name FROM products WHERE id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy sản phẩm'; END IF;
  UPDATE products SET stock=stock+p_quantity WHERE id=p_product_id RETURNING stock INTO p_new_stock;
  RAISE NOTICE 'restock_product: % tồn kho % → % (+%)', product_name, p_old_stock, p_new_stock, p_quantity;
END $$;

-- Mô tả hiển thị trong pgAdmin và Phòng thực hành CSDL.
COMMENT ON PROCEDURE place_order IS 'Đặt hàng trong một giao dịch: khóa khách và sản phẩm, kiểm tra tồn kho và số dư, ghi orders, order_items, payments, trừ kho và ví. OUT: mã đơn và tổng tiền do CSDL tính.';
COMMENT ON PROCEDURE cancel_order IS 'Hủy đơn chưa giao: trả hàng về kho, hoàn tiền vào ví nếu trả bằng ví. Gọi lặp không hoàn tiền hai lần. OUT: trạng thái đơn.';
COMMENT ON PROCEDURE update_order_status IS 'Admin chuyển đơn sang Đang giao hàng/Hoàn tất; trigger trg_orders_guard kiểm tra vòng đời; hoàn tất đơn COD thì ghi đã thu tiền. OUT: trạng thái cũ và mới.';
COMMENT ON PROCEDURE restock_product IS 'Nhập thêm hàng; nếu sản phẩm đang hết, trigger gửi thông báo "Hàng về" cho mọi khách. OUT: tồn kho trước và sau.';
