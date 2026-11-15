# Kịch bản trình bày đồ án Toyjoy

Đồ án môn Hệ quản trị CSDL nên phần trình bày chính chạy **trực tiếp trong pgAdmin** – giao diện quản trị của PostgreSQL – để thấy rõ mọi xử lý nằm trong CSDL, không qua code ứng dụng. Website cửa hàng dùng để minh họa kết quả phía người dùng (đơn hàng, thông báo, nhật ký). Trang **Phòng thực hành CSDL** trên web là phương án phụ, mặc định tắt.

## 1. Chuẩn bị

1. `docker compose --profile lab up -d` → chạy CSDL, website (http://localhost:5173) và pgAdmin (http://localhost:5050).
2. Mở pgAdmin (không cần đăng nhập) → **CT221H → Toyjoy – PostgreSQL 18** → chuột phải **toyjoy** → **Query Tool**.
3. **File → Open → toyjoy-demo** → chọn kịch bản `01_thu_tuc.sql` … `05_phan_tich.sql`. Bôi đen từng khối → **Execute (F5)**. Kết quả ở **Data Output**, thông điệp `RAISE NOTICE` ở tab **Messages**. pgAdmin chỉ hiện kết quả của câu cuối trong khối được chạy.
4. Mở thêm website, đăng nhập `admin@toyjoy.vn` / `Admin@12345` (Quản trị) và `hello@toyjoy.vn` / `Toyjoy@123` (khách) ở cửa sổ riêng để xem hiệu ứng phía người dùng.
5. (Tùy chọn) bật Phòng thực hành trên web: `DB_LAB_ENABLED=1 docker compose --profile lab up -d`.

Không cần Gemini key cho phần CSDL. Có key thì làm thêm phần tìm theo ngữ nghĩa bằng câu hỏi tự nhiên.

> Lưu ý PostgreSQL: tham số của `CALL` không được là truy vấn con. Các kịch bản chuẩn bị tham số trước bằng `set_config('demo.x', …, true)` rồi truyền `current_setting('demo.x')::kiểu` vào `CALL`.

## 2. Thủ tục lưu: cài đặt, tham số vào/ra, gọi và xuất kết quả – `01_thu_tuc.sql`

1. Khối 1: danh sách thủ tục, tham số IN/OUT và mô tả (lấy từ `pg_proc`). Trong cây đối tượng: **Schemas → public → Procedures** → chuột phải `place_order` → **Properties / CREATE Script**.
2. Khối 2: mã nguồn `CREATE OR REPLACE PROCEDURE place_order` (`pg_get_functiondef`).
3. Khối 3 (chạy từ BEGIN đến ROLLBACK): chuẩn bị tham số → `CALL place_order(...)` → Data Output hiện **p_order_id, p_total** (tham số OUT), Messages hiện NOTICE → xem đơn vừa tạo → ROLLBACK. Đổi ROLLBACK thành COMMIT để lưu thật, sau đó mở website (tài khoản hello@toyjoy.vn) thấy đơn mới và thông báo.
4. Khối 4: gọi hai lần cùng `p_request_key` → chỉ có 1 đơn (chống gửi trùng).
5. Khối 5: `restock_product` trả OUT tồn kho trước/sau.
6. Khối 6: phương thức `bitcoin` → `ERROR: Phương thức thanh toán không hợp lệ` (P0001), không ghi gì.

## 3. Giao dịch và khôi phục khi có sự cố – `02_giao_dich.sql`

Chạy **từng câu một** và chạy câu "Ảnh chụp số liệu" trước, trong và sau mỗi kịch bản:

| Kịch bản | Điều xảy ra | Kết quả |
| --- | --- | --- |
| A · Lỗi hệ thống giữa chừng | `place_order` thành công (đơn ghi, kho/ví trừ, trigger chạy) rồi `SELECT 1/0` | Giao dịch lỗi → ROLLBACK → mọi con số, kể cả nhật ký và thông báo, trở về như cũ |
| B · Món thứ hai hết hàng | Món đầu đủ hàng, món sau vượt tồn kho | `ERROR: Không đủ tồn kho cho …` → không món nào được ghi |
| C · Ví không đủ tiền | Trả bằng ví cho món đắt nhất | `ERROR: Số dư ví demo không đủ` |
| D · SAVEPOINT | Nhập hàng → SAVEPOINT → câu vi phạm CHECK → `ROLLBACK TO SAVEPOINT` | Chỉ hủy câu lỗi, lần nhập hàng vẫn còn |
| E · Hai người mua món cuối | Hai cửa sổ Query Tool, cửa sổ 1 chưa COMMIT | Cửa sổ 2 bị treo chờ khóa `FOR UPDATE`; cửa sổ 1 COMMIT → cửa sổ 2 báo hết hàng |

Giải thích: trigger chạy trong cùng giao dịch nên dữ liệu trigger ghi cũng bị hoàn tác; số identity không quay lại nên mã đơn có thể nhảy số; đã COMMIT thì phải dùng giao dịch bù trừ (`cancel_order`).

## 4. Trigger: giá trị cũ/mới, nhật ký, thông báo, ràng buộc, đồng bộ – `03_trigger.sql`

1. Danh sách trigger, thời điểm BEFORE/AFTER, sự kiện. Trong cây đối tượng: **Tables → products → Triggers**.
2. Khối A: giảm giá + đổi sort_order → audit_logs có giá/sort cũ và mới, notifications có “Giá mới, niềm vui mới!” gửi mọi khách. Chạy với COMMIT rồi mở website: tab **Nhật ký trigger** (admin) và chuông thông báo (khách).
3. Khối B: cập nhật không đổi gì → không sinh nhật ký.
4. Khối C: đổi mô tả → embedding bị đặt NULL (đồng bộ AI); sold_count do trigger đồng bộ khi đặt/hủy đơn.
5. Khối D: đơn Hoàn tất → Chờ xác nhận → `ERROR: Không thể chuyển đơn … từ "Hoàn tất" sang "Chờ xác nhận"` (trg_orders_guard).
6. Khối E: sửa số tiền thanh toán → `ERROR: Số tiền thanh toán … không khớp tổng đơn …` (trg_payments_guard).
7. Khối F: nhập hàng cho món đang hết → thông báo “Hàng về rồi!” cho mọi khách.

## 5. Index: dữ liệu lớn, đo thời gian, so sánh tốc độ – `04_index.sql`

1. `CALL lab.generate_bench_data(500000, NULL, NULL)` → 500.000 dòng trong schema `lab` (khoảng 1 giây, 72 MB).
2. Đo thủ công: `EXPLAIN (ANALYZE, BUFFERS)` khi chưa có index (Seq Scan / Gather) → `CREATE INDEX` → đo lại (Index Scan). pgAdmin có thể bấm **Explain Analyze (Shift+F7)** để xem sơ đồ kế hoạch thực thi.
3. Đo tự động 5 loại index bằng `lab.run_index_benchmark` (gọi qua `LATERAL`): thời gian trước/sau (trung vị 7 lần), tăng tốc, thời gian tạo, dung lượng, chi phí INSERT 5.000 dòng. Kết quả lưu ở bảng `benchmark_results`.
4. Danh sách index thật của cửa hàng.

Nói rõ: tỉ lệ phụ thuộc máy và bộ nhớ đệm; index không miễn phí – tốn dung lượng và làm ghi chậm hơn (thấy rõ ở GIN trigram).

## 6. AI & phân tích – `05_phan_tich.sql`

1. Tìm “sản phẩm giống món X” bằng vector đã lưu và `cosine_similarity` (cần đồng bộ embedding một lần trong trang admin, có Gemini key); so với `ILIKE` chỉ tìm đúng cụm chữ. Tìm bằng câu hỏi tự nhiên cần Gemini tạo vector cho câu hỏi nên chạy trên website (Tìm bằng AI).
2. `CALL generate_sales_history(90, 400, NULL, NULL)` – đã chạy khi khởi động, gọi lại tự bỏ qua.
3. `forecast_product_demand(7, 28)`: trung bình trượt vs hồi quy tuyến tính, chọn theo MAE, số ngày còn đủ hàng, gợi ý nhập. Website: tab **AI & phân tích** có biểu đồ.
4. `customer_segments(180)`: điểm R, F, M theo phân vị và nhóm khách. Website: tab **AI & phân tích** có bản đồ nhiệt.

## 7. Chatbot Gemini — trình bày bằng câu hỏi

1. Bấm **Hỏi Toyjoy** → “Bé 6 tuổi thích vũ trụ, dưới 500.000đ nên mua gì?”. Hỏi tiếp “Có món rẻ hơn không?” để minh họa ngữ cảnh nhiều lượt.
2. Chatbot đọc danh mục thật, ưu tiên ngữ cảnh embedding/cosine, gọi Gemini để trả lời và trả ID sản phẩm. API đối chiếu ID với catalog trước khi hiển thị thẻ mua hàng. Không có món phù hợp thì chatbot cần nói rõ.
3. Đăng nhập admin rồi hỏi “Khách nào thuộc nhóm cần chăm sóc?” hoặc “Cửa hàng đã thu bao nhiêu tiền?”. Máy chủ đọc lại PostgreSQL ở mỗi câu hỏi và trả lời theo quy tắc; chỉ admin được hỏi phân nhóm/doanh thu. Số liệu này và lịch sử trả lời nội bộ không được gửi đến Gemini. Câu trả lời ghi nhãn dữ liệu PostgreSQL.
4. Giải thích: chatbot là giao diện hỏi đáp dễ trình bày; tìm vector và RFM bên dưới vẫn giữ nguyên. RFM chấm điểm theo phân vị dữ liệu (hàm customer_segments), không phải mô hình ML đã huấn luyện. Câu trả lời AI cần đối chiếu dữ liệu trên màn hình.

## 8. Khách hàng giao dịch và trao đổi với admin

API đang chạy → `npm run demo:transactions`. Script chỉ dùng 8 khách demo trong README, tạo dữ liệu qua các API nghiệp vụ và chống tạo trùng khi chạy lại.

| Tài khoản | Mật khẩu | Kịch bản |
| --- | --- | --- |
| hello@toyjoy.vn, demo1@toyjoy.vn | Toyjoy@123 | Đặt COD, admin nhận tin và xác nhận đã tiếp nhận |
| demo2@toyjoy.vn, demo3@toyjoy.vn | Toyjoy@123 | Thanh toán ví, admin chuyển đang giao |
| demo4@toyjoy.vn, demo5@toyjoy.vn | Toyjoy@123 | Thanh toán ví, admin giao rồi hoàn tất |
| demo6@toyjoy.vn, demo7@toyjoy.vn | Toyjoy@123 | Đặt bằng ví rồi hủy, tự hoàn ví và hoàn kho |

Mở hai cửa sổ có phiên đăng nhập riêng (ví dụ cửa sổ thường và riêng tư). Khách → Hỏi Toyjoy → Nhắn admin; admin@toyjoy.vn / Admin@12345 → Quản trị → Hộp thư khách hàng. Chọn khách, xem tin có mã đơn đính kèm và trả lời; quay lại khách chờ tối đa 5 giây để thấy tin. Dữ liệu lưu khi tải lại; khách khác không thấy hội thoại này. Thay đổi giao hàng trong mục Đơn hàng, rồi xem khách nhận thông báo. Đơn mới vẫn có thể tạo bằng giỏ hàng bình thường.

## 9. Kiểm chứng tự động

- `npm test`: chạy trong schema tạm. Gồm đặt hàng/hủy đơn nguyên tử, hai khách mua cùng món cuối, lỗi sau khi tạo đơn được ROLLBACK, trigger OLD/NEW, **vòng đời đơn bị chặn khi chuyển sai, thanh toán phải khớp đơn, sold_count đồng bộ, thủ tục nhập hàng trả OUT và báo "Hàng về", nhật ký ví không chứa mật khẩu, dữ liệu lịch sử + dự báo + RFM** (`tests/business-rules.test.mjs`).
- `TEST_API_URL=http://localhost:5173 node scripts/check-api.mjs` khi hệ thống đang chạy (phần 01–04 chỉ kiểm tra khi bật `DB_LAB_ENABLED=1`): gọi thủ tục, 3 kịch bản lỗi phải khôi phục, 3 vi phạm phải bị chặn, đo index 100.000 dòng, hàm phân tích; ghi kết quả vào `outputs/verification.json`.
