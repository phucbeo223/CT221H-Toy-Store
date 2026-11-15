-- 05 · AI & PHÂN TÍCH: tìm theo ngữ nghĩa, dự báo nhu cầu, phân loại khách hàng

-- A) Tìm theo ngữ nghĩa bằng vector đã lưu (cần đồng bộ embedding một lần trong trang admin).
--    Ví dụ "sản phẩm giống món #X nhất": dùng chính vector của món X làm câu hỏi, không cần gọi API.
SELECT p.id, p.name, round(cosine_similarity(p.embedding, q.embedding)::numeric, 3) AS do_giong
FROM products p, (SELECT embedding FROM products WHERE embedding IS NOT NULL ORDER BY id LIMIT 1) q
WHERE p.active AND p.embedding IS NOT NULL
ORDER BY do_giong DESC
LIMIT 8;

-- So sánh: LIKE chỉ tìm được khi có đúng cụm chữ
SELECT id, name FROM products WHERE active AND (name || ' ' || description) ILIKE '%giúp bé tập trung%';

-- B) Dữ liệu lịch sử 90 ngày (chạy một lần; gọi lại sẽ tự bỏ qua). OUT: số đơn, số khách mới.
CALL generate_sales_history(90, 400, NULL, NULL);

-- C) Dự báo 7 ngày tới từ 28 ngày gần nhất: trung bình trượt vs hồi quy tuyến tính, chọn theo MAE
SELECT name, stock, sold_history, avg_daily, lr_slope AS xu_huong,
       mae_ma, mae_lr, method, forecast, days_left, restock
FROM forecast_product_demand(7, 28)
LIMIT 15;

-- Chuỗi bán theo ngày của một sản phẩm (để vẽ biểu đồ)
SELECT * FROM product_daily_sales((SELECT product_id FROM forecast_product_demand(7, 28) LIMIT 1), 30);

-- D) Phân loại khách RFM theo phân vị dữ liệu thật
SELECT segment, count(*) AS so_khach, sum(monetary) AS doanh_thu
FROM customer_segments(180) GROUP BY segment ORDER BY doanh_thu DESC;

SELECT name, recency_days, frequency, monetary, r_score, f_score, m_score, segment
FROM customer_segments(180) WHERE frequency > 0 LIMIT 20;
