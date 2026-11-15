# Prompt thiết kế giao diện Toyjoy

Bộ prompt để dùng với các công cụ AI vẽ giao diện (v0, Google Stitch, Figma Make, Lovable, Claude…) cho hệ thống **Toyjoy**: website bán đồ chơi, đồ án môn Hệ quản trị cơ sở dữ liệu (PostgreSQL 18).

## Cách dùng

1. Dán **Phần A – Prompt nền** một lần ở đầu cuộc trò chuyện với công cụ thiết kế.
2. Dán **từng prompt màn hình** (B1, B2, …, D5), mỗi lần một màn hình để kết quả chi tiết. Nên vẽ theo thứ tự: B1 → B2 → B4 → C0 → D1…D5.
3. Sau khi có bản đầu, dùng **Phần E – Prompt tinh chỉnh**, rồi duyệt theo **Phần F – Checklist**.

> Dữ liệu trong prompt là dữ liệu mẫu để vẽ. Khi đưa vào code sẽ thay bằng dữ liệu thật lấy từ API/PostgreSQL.
> Các thành phần đánh dấu ★ ở phần D thuộc **kế hoạch cải tiến CSDL** (chưa có trong code hiện tại). Vẽ trước để thống nhất giao diện, rồi mới cài đặt.

---

## A. Prompt nền (dán đầu tiên)

```text
Bạn là product designer giàu kinh nghiệm về thương mại điện tử và giao diện quản trị dữ liệu. Hãy thiết kế giao diện cho "Toyjoy", một website bán đồ chơi trẻ em hoàn toàn bằng tiếng Việt.

BỐI CẢNH
- Toyjoy là đồ án môn Hệ quản trị cơ sở dữ liệu. Hệ thống dùng PostgreSQL 18, có thủ tục lưu, giao dịch, trigger, index, và tích hợp AI Gemini (tìm kiếm theo ngữ nghĩa, chatbot tư vấn).
- Có 2 khu vực với hai tính cách khác nhau nhưng cùng một thương hiệu:
  1. CỬA HÀNG cho phụ huynh: ấm áp, vui tươi, nhiều khoảng thở, cảm giác tin cậy và an toàn.
  2. QUẢN TRỊ + PHÒNG THỰC HÀNH CSDL cho admin và để trình bày đồ án trước giảng viên: gọn, mật độ dữ liệu cao, rõ ràng, chiếu lên máy chiếu vẫn đọc tốt.
- Người dùng: phụ huynh 25–40 tuổi mua quà cho bé; admin cửa hàng; giảng viên chấm đồ án.

PHONG CÁCH
- "Playful Scandinavian": nền giấy kem, chữ xanh rêu đậm, điểm nhấn cam san hô, pastel xanh lime và tím lavender. Hình khối mềm, góc bo vừa phải, minh họa đồ chơi dạng khối hình học đơn giản.
- Tinh tế, không rối: tối đa 1 màu nhấn mạnh trên mỗi vùng. Không dùng gradient neon, không glassmorphism nặng, không bóng đổ đậm, không dùng emoji thay icon.
- Thương hiệu: logo chữ thường "toyjoy" (wordmark tròn, mềm). Khẩu hiệu: "Niềm vui nhỏ. Thế giới lớn." và "CHƠI VUI. LỚN KHÔN. MỖI NGÀY."

DESIGN TOKENS (giữ đúng mã màu để khớp code hiện có)
- Màu nền & chữ:
  --paper  #fdfcf8  nền trang
  --surface #ffffff  nền thẻ (card)
  --ink    #29382e  chữ chính, nút chính (nền tối)
  --muted  #646c61  chữ phụ (đã chỉnh từ #788075 để đạt tương phản AA)
  --line   #e9e9df  viền, đường kẻ
- Màu nhấn:
  --orange #ef8256  chỉ dùng cho mảng màu lớn, huy hiệu, minh họa. KHÔNG dùng làm màu chữ trên nền sáng.
  --orange-text #b5502a  khi cần chữ/liên kết màu cam trên nền sáng
  --lime   #dcebb4  nền nhãn, vùng nổi bật nhẹ (chữ ink trên lime)
  --purple #e9e2f3  nền phụ, thẻ AI
  --olive  #5f7040  chữ/icon xanh rêu trên nền sáng
- Màu trạng thái (chữ trên nền sáng, đều đạt AA):
  thành công #2f6f4f · cảnh báo #8a5a00 · lỗi #b83a32 · thông tin #2f5f8a
  mỗi màu có nền nhạt đi kèm (tint 10–12%) cho banner/chip.
- Chữ: "Be Vietnam Pro" (hiển thị tốt dấu tiếng Việt). Thang cỡ: Display 56/64, H1 40/48, H2 28/36, H3 20/28, Body 16/26, Small 14/22, Caption 12/18. Số liệu và tiền dùng tabular-nums. Code/SQL dùng "JetBrains Mono" (dự phòng Consolas).
- Bo góc: 8px cho nút/ô nhập, 12px cho thẻ, 999px cho chip/pill, tròn cho avatar.
- Khoảng cách theo lưới 4px (4, 8, 12, 16, 24, 32, 48, 64, 96).
- Bóng: rất nhẹ (0 1px 2px rgba(41,56,46,.06), 0 8px 24px rgba(41,56,46,.06)).
- Bố cục: container tối đa 1280px, 12 cột trên desktop. Breakpoint: 1100px, 800px, 540px. Thiết kế desktop trước, kèm bản mobile 390px cho các màn hình cửa hàng.
- Icon: bộ Lucide, nét 1.75px, cỡ 16/20/24.

NỘI DUNG
- Toàn bộ chữ tiếng Việt có dấu, giọng thân thiện: xưng "bạn", gọi trẻ là "bé". Câu ngắn, rõ.
- Tiền: "389.000 ₫". Ngày giờ: "14/11/2026 09:30" (giờ Việt Nam). Mã đơn: "TJ-00042".
- Không dùng logo, nhân vật hay tên thương hiệu đồ chơi có thật. Ảnh sản phẩm là placeholder vuông 1:1 nền pastel với minh họa đồ chơi đơn giản.

TRẢI NGHIỆM & KHẢ NĂNG TIẾP CẬN
- Tương phản tối thiểu WCAG AA. Vòng focus rõ ràng (2px, màu ink, offset 2px). Vùng bấm ≥ 44px.
- Không truyền đạt trạng thái chỉ bằng màu: luôn có thêm chữ hoặc icon.
- Mỗi màn hình phải có đủ: trạng thái đang tải (skeleton), trạng thái rỗng, trạng thái lỗi kèm nút "Thử lại".
- Hỗ trợ prefers-reduced-motion; chuyển động nhẹ, 150–250ms.

NẾU SINH CODE
- React + TypeScript, icon lucide-react, CSS thuần dùng biến :root như trên (không dùng Tailwind), tách component nhỏ, dùng dữ liệu giả (mock), không gọi API thật.

Hãy xác nhận đã hiểu hệ thống thiết kế, sau đó chờ tôi gửi từng màn hình.
```

### Dữ liệu mẫu dùng chung

```text
Danh mục (8): Thú bông, Búp bê, Lắp ráp, Rubik, Cờ & board game, Xe & mô hình, Sáng tạo, Giáo dục.

Sản phẩm mẫu (tên | danh mục | giá | giá gốc | tồn kho | tuổi):
- Thành phố sắc màu | Lắp ráp | 389.000 ₫ | 459.000 ₫ | 48 | 3–8   (nhãn: Bán chạy)
- Gấu bông Mây | Thú bông | 249.000 ₫ | 299.000 ₫ | 4 | 0–10      (nhãn: Sắp hết)
- Xe đua Tia Chớp | Xe & mô hình | 179.000 ₫ | 219.000 ₫ | 31 | 3–10
- Robot khám phá Nova | Giáo dục | 459.000 ₫ | 529.000 ₫ | 12 | 6–12
- Khủng long Lá Xanh | Xe & mô hình | 219.000 ₫ | — | 0 | 3–8      (Tạm hết hàng)
- Tên lửa lên cung trăng | Lắp ráp | 329.000 ₫ | 379.000 ₫ | 20 | 5–10
- Ghép hình Cầu Vồng | Sáng tạo | 289.000 ₫ | — | 15 | 3–6
- Đàn gỗ Nốt Nhạc | Giáo dục | 269.000 ₫ | 319.000 ₫ | 9 | 1–5
- Lâu đài trong mơ | Lắp ráp | 549.000 ₫ | 629.000 ₫ | 7 | 5–12
- Bảng màu diệu kỳ | Sáng tạo | 199.000 ₫ | — | 26 | 3–8

Khách hàng mẫu: Minh Anh, Gia Huy, Thảo Vy, Quốc Bảo, Ngọc Hân. Admin: "Quản trị Toyjoy".
Ví demo của khách: 5.000.000 ₫ (ví nội bộ để minh họa giao dịch, không phải tiền thật).
Trạng thái đơn: Chờ xác nhận · Đã thanh toán · Đang giao hàng · Hoàn tất · Đã hủy (Đã hoàn ví).
```

---

## B. Cửa hàng (khách hàng)

### B1. Trang chủ

```text
Thiết kế TRANG CHỦ cửa hàng Toyjoy (desktop 1440px + mobile 390px).

1. Thanh thông báo mảnh trên cùng, nền ink, chữ trắng: "Gói quà miễn phí cho mọi đơn hàng".
2. Header dính khi cuộn: logo "toyjoy" bên trái; menu giữa: Khám phá đồ chơi · Chơi & học · Câu chuyện Toyjoy; bên phải: icon tìm kiếm, chuông thông báo có chấm số chưa đọc, tài khoản, giỏ hàng có số lượng. Mobile: menu thu vào nút hamburger, giỏ hàng luôn hiện.
3. Hero chia 2 cột: trái là eyebrow "CHƠI VUI. LỚN KHÔN. MỖI NGÀY.", tiêu đề lớn "Niềm vui nhỏ. Thế giới lớn." (chữ "lớn" được nhấn bằng nét vẽ tay màu cam), mô tả "Để trí tưởng tượng cất cánh cùng những món đồ chơi an toàn, sáng tạo và đầy yêu thương.", 2 nút: "Cùng bé khám phá" (nút chính, nền ink) và "Tìm bằng AI" (nút viền, icon Sparkles). Dưới nút: 5 sao và "Niềm vui được ba mẹ tin chọn". Phải là cụm minh họa khối đồ chơi hình học (khối vuông, vòng tròn, tam giác) màu lime/tím/cam, xếp chồng vui mắt.
4. Dải danh mục: 8 ô danh mục dạng thẻ bo tròn có icon đơn giản và số sản phẩm; cuộn ngang trên mobile.
5. Dải 4 cam kết, mỗi mục có icon: An toàn cho bé (chất liệu thân thiện) · Gói quà xinh miễn phí · Giao tận nhà (phí 0 ₫ trong bản demo) · Nuôi sáng tạo (mỗi lần chơi, một khám phá).
6. Khối "Gợi ý cho bé": lưới 4 cột thẻ sản phẩm nổi bật (dùng dữ liệu mẫu).
7. Khối mời dùng AI: nền tím nhạt, tiêu đề "Món quà vừa ý bé.", ô nhập lớn với gợi ý "Quà sáng tạo cho bé 6 tuổi, dưới 300 nghìn", nút "Khám phá ngay".
8. Khối câu chuyện: "Tuổi thơ không cần quá nhiều. Chỉ cần đủ niềm vui." kèm đoạn ngắn và minh họa.
9. Footer: 4 cột (Một chút về Toyjoy, Giao hàng & đổi trả, Tài khoản của bạn, Đơn hàng của bạn), dòng cuối "PLAY MORE. GROW MORE." và ghi chú "Dữ liệu minh họa phục vụ đồ án".
```

### B2. Danh mục & tìm kiếm (từ khóa / AI)

```text
Thiết kế trang DANH MỤC & TÌM KIẾM.

- Đầu trang: ô tìm kiếm lớn có nút chuyển 2 chế độ (segmented control): "Từ khóa" | "Tìm bằng AI ✦".
  • Từ khóa: placeholder "Tên đồ chơi, ví dụ: gấu bông".
  • AI: placeholder "Mô tả điều bạn cần, ví dụ: quà giúp bé 5 tuổi tập trung, dưới 300 nghìn". Kèm dòng nhỏ "Tìm theo ý nghĩa bằng Gemini, không cần gõ đúng tên".
- Cột trái (desktop) / bottom sheet (mobile) "Bộ lọc của bạn": danh mục (checkbox có số lượng), độ tuổi của bé (chip 0–2, 3–5, 6–8, 9–12, 12+), khoảng giá (thanh trượt 2 đầu), còn hàng; nút "Xóa bộ lọc".
- Thanh trên lưới: số kết quả, các bộ lọc đang áp dụng dạng chip có nút xóa, sắp xếp: Gợi ý cho bé / Giá thấp đến cao / Giá cao đến thấp / Mới nhất.
- Thẻ sản phẩm: ảnh 1:1 nền pastel; nhãn góc trên (Bán chạy / Giảm 15% / Sắp hết / Tạm hết hàng); nút tim yêu thích; tên tối đa 2 dòng; danh mục + độ tuổi; giá đậm + giá gốc gạch ngang; nút "Thêm vào giỏ" (vô hiệu khi hết hàng). Khi ở chế độ AI, thẻ có thêm thanh nhỏ "Độ phù hợp 87%".
- Khi ở chế độ AI, đầu lưới có nhãn "Kết quả theo ngữ nghĩa · Gemini embedding · 12 món phù hợp nhất".
- Vẽ thêm các trạng thái: đang tải (skeleton 8 thẻ); không có kết quả ("Chưa tìm thấy món đồ chơi phù hợp. Thử thay đổi từ khóa hoặc bỏ bớt bộ lọc nhé." + nút "Xem tất cả đồ chơi"); AI chưa cấu hình (banner dịu màu thông tin: "Tìm kiếm AI đang chờ cấu hình. Bạn vẫn có thể tìm theo từ khóa."); lỗi kết nối kèm nút "Thử lại".
```

### B3. Chi tiết sản phẩm

```text
Thiết kế CHI TIẾT SẢN PHẨM dạng modal lớn (desktop) và trang toàn màn hình (mobile) cho "Robot khám phá Nova".

- Trái: ảnh lớn 1:1 + 3 ảnh nhỏ; dưới ảnh ghi chú nguồn ảnh nhỏ.
- Phải: breadcrumb danh mục; tên; giá 459.000 ₫, giá gốc 529.000 ₫, chip "Tiết kiệm 70.000 ₫"; dòng tồn kho "Còn 12 sản phẩm" (nếu ≤5: chữ cảnh báo "Chỉ còn 4 sản phẩm"); độ tuổi "6–12 tuổi"; mô tả; bộ chọn số lượng (1–20); nút chính "Thêm vào giỏ hàng" + nút tim; dòng tin cậy "An toàn cho bé · Gói quà miễn phí".
- Dưới: "Có thể bé cũng thích", 4 sản phẩm tương tự (gợi ý theo ngữ nghĩa).
```

### B4. Giỏ hàng & thanh toán

```text
Thiết kế GIỎ HÀNG (drawer trượt từ phải) và THANH TOÁN (3 bước: Giỏ hàng → Thông tin nhận hàng → Thanh toán).

- Drawer: danh sách món (ảnh nhỏ, tên, giá, bộ tăng/giảm số lượng, xóa); tạm tính; "Phí giao hàng: 0 ₫ · Gói quà miễn phí"; nút "Tiến hành đặt hàng". Trạng thái rỗng: "Giỏ hàng đang chờ niềm vui. Chọn một món đồ chơi cho bé nhé."
- Bước thông tin: Người nhận, Số điện thoại (kiểm tra định dạng 0xxxxxxxxx), Địa chỉ giao hàng; báo lỗi ngay dưới ô.
- Bước thanh toán: 2 thẻ chọn: "Thanh toán khi nhận hàng (COD)" và "Ví demo" (hiện số dư 5.000.000 ₫; nếu không đủ: khóa lựa chọn và báo "Số dư ví demo không đủ"). Ghi chú nhỏ: "Giá và tồn kho được kiểm tra lại trên máy chủ trước khi xác nhận."
- Tóm tắt đơn ở cột phải dính (sticky).
- Vẽ 3 kết quả:
  1. Đang xử lý: nút chuyển thành spinner "Đang xác nhận đơn…", khóa không cho bấm lần 2.
  2. Thành công: icon check, "Đã đặt hàng thành công", mã "TJ-00123", tổng tiền, nút "Xem đơn hàng".
  3. Thất bại do cơ sở dữ liệu từ chối: banner lỗi "Không đủ tồn kho cho Gấu bông Mây" và dòng giải thích "Đơn chưa được tạo, không có khoản tiền nào bị trừ, giỏ hàng vẫn giữ nguyên." (thể hiện giao dịch được hoàn tác).
```

### B5. Tài khoản & đơn hàng

```text
Thiết kế trang TÀI KHOẢN.

- Thẻ ví demo nổi bật: "Số dư ví demo 4.541.000 ₫", ghi chú "Ví nội bộ phục vụ minh họa giao dịch, không phải tiền thật."
- "Đơn hàng của tôi": mỗi đơn là một thẻ gồm mã TJ-xxxxx, ngày đặt, tổng tiền, phương thức (COD/Ví), chip trạng thái; thanh tiến trình trạng thái: Chờ xác nhận → Đã thanh toán → Đang giao hàng → Hoàn tất (nhánh riêng: Đã hủy · Đã hoàn tiền vào ví demo). Mở rộng để xem danh sách món.
- Nút "Hủy đơn" chỉ hiện ở đơn Chờ xác nhận / Đã thanh toán, mở hộp xác nhận "Hủy đơn và hoàn ví demo?". Đơn đang giao hiển thị gợi ý "Cần hỗ trợ? Nhắn admin".
- Trạng thái rỗng: "Bạn chưa có đơn hàng nào. Cùng chọn một món quà đầu tiên nhé."
```

### B6. Thông báo

```text
Thiết kế POPOVER THÔNG BÁO mở từ icon chuông (rộng 380px).

- Tab: Tất cả | Chưa đọc. Nút "Đánh dấu đã đọc tất cả".
- 3 loại có icon và màu nền nhẹ riêng:
  • Giảm giá (gửi đến tất cả khách): "Giá mới, niềm vui mới! Gấu bông Mây vừa giảm từ 299.000 ₫ xuống 249.000 ₫."
  • Trạng thái đơn: "Đơn hàng TJ-00123 · Đang giao hàng".
  • Admin trả lời: "Admin đã trả lời bạn: Đơn đã xác nhận và đang giao."
- Thông báo chưa đọc có chấm và chữ đậm hơn; thời gian tương đối ("5 phút trước"). Trạng thái rỗng: "Chưa có thông báo mới."
```

### B7. Chatbot tư vấn & nhắn admin

```text
Thiết kế WIDGET CHAT nổi góc phải dưới (nút tròn có icon MessageCircle; mở ra bảng 400×600, mobile toàn màn hình).

- Đầu bảng: 2 tab "Tư vấn AI ✦" | "Nhắn admin".
- Tab Tư vấn AI:
  • Lời chào: "Chào bạn! Bạn muốn tìm loại đồ chơi nào?"
  • Chip gợi ý nhanh: "Quà dưới 300 nghìn", "Đồ chơi lắp ráp", "Đơn hàng của tôi".
  • Bong bóng: khách bên phải (nền ink, chữ trắng), trợ lý bên trái (nền trắng, viền line).
  • Trong câu trả lời có 1–3 thẻ sản phẩm nhỏ ngang (ảnh, tên, giá, nút "Thêm vào giỏ").
  • Dưới mỗi câu trả lời là nhãn nguồn nhỏ: "Gemini · tìm theo ngữ nghĩa" hoặc "Dữ liệu tài khoản của bạn".
  • Trạng thái đang trả lời (3 chấm), lỗi "Chatbot đang chờ cấu hình. Bạn vẫn có thể nhắn trực tiếp cho admin."
- Tab Nhắn admin: luồng tin nhắn khách–admin, có thể gắn mã đơn (chip "TJ-00123") vào tin nhắn, ô soạn tối đa 2000 ký tự có bộ đếm, trạng thái đã gửi.
```

### B8. Đăng nhập / Đăng ký

```text
Thiết kế MODAL ĐĂNG NHẬP / ĐĂNG KÝ: 2 tab, các ô Họ và tên, Email, Mật khẩu (có nút hiện/ẩn, yêu cầu ≥ 8 ký tự), nút chính, dòng phụ "Đăng nhập để lưu đơn hàng và nhận những niềm vui mới." Có trạng thái lỗi "Email hoặc mật khẩu không đúng." và "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau."
```

---

## C. Quản trị

### C0. Khung quản trị

```text
Thiết kế KHUNG TRANG QUẢN TRỊ Toyjoy (desktop 1440px; ưu tiên dễ đọc khi chiếu máy chiếu).

- Sidebar trái 248px, nền paper, các mục có icon: Tổng quan · Sản phẩm · Đơn hàng · Nhật ký · Thông báo · Phòng thực hành CSDL · AI & phân tích · Hộp thư khách hàng (có số tin chưa đọc). Mục đang chọn: nền lime, chữ ink.
- Topbar: eyebrow "TOYJOY / KHÔNG GIAN QUẢN TRỊ", lời chào "Chào Quản trị Toyjoy ✳", câu "Chăm chút cửa hàng. Nuôi lớn niềm vui."; bên phải: 2 chip trạng thái kết nối "PostgreSQL 18 · đã kết nối" (xanh) và "Gemini · chưa có API key" (cảnh báo), nút "Về cửa hàng".
- Vùng nội dung dùng thẻ trắng viền mảnh, mật độ cao hơn cửa hàng, bảng có hàng cao 48px, số căn phải dùng tabular-nums.
```

### C1. Tổng quan

```text
Thiết kế màn hình TỔNG QUAN quản trị.
- 4 thẻ KPI: Sản phẩm đang bán 64 · Đơn hợp lệ 128 · Khách hàng 9 · Doanh thu đã thu 41.250.000 ₫ (mỗi thẻ có chênh lệch so với 7 ngày trước).
- Biểu đồ 14 ngày: cột = doanh thu, đường = số đơn, 2 trục; tooltip theo ngày.
- Danh sách "Sắp hết hàng" (tồn ≤ 10): ảnh nhỏ, tên, thanh tồn kho, nút "Nhập thêm".
- Thông báo dành cho admin mới nhất.
```

### C2. Sản phẩm

```text
Thiết kế QUẢN LÝ SẢN PHẨM.
- Bảng: ảnh, SKU, tên, danh mục, giá, tồn kho, độ tuổi, thứ tự hiển thị (sort_order), hiện/ẩn (switch). Tìm kiếm, lọc danh mục, nút "Thêm sản phẩm".
- Sửa trong drawer bên phải (form đầy đủ, kiểm tra hợp lệ: giá 1.000–100.000.000 ₫, tồn ≥ 0, tuổi tối đa ≥ tuổi tối thiểu).
- Sau khi lưu: toast "Đã lưu sản phẩm. Trigger đã ghi nhật ký thay đổi" + liên kết "Xem nhật ký"; nếu giảm giá: thêm dòng "Đã gửi thông báo giảm giá đến tất cả khách hàng".
- Lỗi vi phạm ràng buộc CSDL: "Dữ liệu vi phạm ràng buộc cơ sở dữ liệu" ngay trên form.
```

### C3. Đơn hàng

```text
Thiết kế QUẢN LÝ ĐƠN HÀNG.
- Bảng: mã đơn, khách (tên + email), ngày, tổng tiền, phương thức, trạng thái đơn, trạng thái thanh toán. Lọc theo trạng thái (tab có đếm số), tìm theo mã.
- Mỗi dòng chỉ hiện nút cho bước kế tiếp hợp lệ: Chờ xác nhận/Đã thanh toán → "Giao hàng"; Đang giao → "Hoàn tất". Đơn hoàn tất/đã hủy không có nút.
- Lỗi khi CSDL từ chối chuyển trạng thái: banner "Chuyển trạng thái không hợp lệ".
```

### C4. Nhật ký thay đổi (audit)

```text
Thiết kế NHẬT KÝ THAY ĐỔI do trigger ghi tự động.
- Banner đầu: "Nhật ký do trigger PostgreSQL ghi tự động. Sửa giá hoặc sort_order trong mục Sản phẩm để xem giá trị OLD và NEW."
- Bộ lọc: bảng (products / orders / payments), thao tác (INSERT / UPDATE / DELETE), người thực hiện, khoảng thời gian.
- Dòng thời gian: mỗi mục gồm chip thao tác (INSERT xanh, UPDATE xanh dương, DELETE đỏ), "products / 12", người thực hiện "admin@toyjoy.vn", thời gian.
- Bảng so sánh: Trường thay đổi | Giá trị cũ (OLD) | Giá trị mới (NEW). Ô OLD nền đỏ rất nhạt kèm dấu "−", ô NEW nền xanh rất nhạt kèm dấu "+". Ví dụ: price 299000 → 249000; sort_order 5 → 1.
```

### C5. Thông báo & C6. Hộp thư khách hàng

```text
Thiết kế 2 màn hình:
1. THÔNG BÁO: form gửi thông báo cho tất cả khách (tiêu đề 3–120 ký tự, nội dung 5–1000 ký tự, xem trước thông báo giống popover phía khách) + lịch sử đã gửi.
2. HỘP THƯ KHÁCH HÀNG: 2 cột: trái là danh sách khách (avatar chữ cái, tên, tin cuối, thời gian, chấm chưa đọc); phải là luồng tin nhắn với khách đã chọn, chip đơn hàng được gắn, ô trả lời.
```

---

## D. Phòng thực hành CSDL (quan trọng nhất)

Đây là nơi trình bày 5 yêu cầu của đồ án Hệ quản trị CSDL. Các thành phần ★ thuộc kế hoạch cải tiến.

### D0. Khung phòng thực hành

```text
Thiết kế KHUNG "PHÒNG THỰC HÀNH CSDL" trong trang quản trị, dùng để trình bày đồ án trước giảng viên.

- Phong cách "sổ tay thí nghiệm": mỗi yêu cầu là một phần đánh số lớn 01–05, cấu trúc giống nhau:
  Mục tiêu (1 câu) → Cách làm trong PostgreSQL (khối SQL) → Nút chạy → Kết quả thật → Giải thích ngắn (2–3 gạch đầu dòng).
- Thanh điều hướng dọc dính bên trái nội dung: 01 Thủ tục lưu · 02 Giao dịch & khôi phục · 03 Trigger · 04 Index & hiệu năng · 05 AI & phân tích.
- Nút "Chế độ trình chiếu" ở góc phải: ẩn sidebar, phóng chữ lên 125%, mỗi phần chiếm một màn hình.
- Khối SQL: nền #1f2a23, chữ sáng, tô màu cú pháp dịu (từ khóa SQL màu lime, chuỗi màu cam nhạt, chú thích màu xám), có nút "Sao chép" và số dòng.
```

### D1. Thủ tục lưu ★

```text
Thiết kế phần "01 / THỦ TỤC LƯU".

- Cột trái: danh sách thủ tục đang cài trong PostgreSQL: place_order, cancel_order, update_order_status ★, restock_product ★. Mỗi mục ghi số tham số IN/OUT.
- Cột phải có 2 tab:
  1. "Mã nguồn": câu CREATE OR REPLACE PROCEDURE place_order(...) đầy đủ (lấy từ pg_get_functiondef), tham số IN/OUT được tô nổi bật.
  2. "Gọi thử":
     • Bảng tham số: Tên | Chiều (chip IN / OUT) | Kiểu (uuid, jsonb, text, bigint) | Ý nghĩa.
       IN p_user_id uuid – khách hàng; IN p_items jsonb – giỏ hàng; IN p_method text – cod/wallet; IN p_address jsonb – địa chỉ; IN p_request_key text – khóa chống gửi trùng; OUT p_order_id uuid – mã đơn tạo ra; OUT p_total bigint – tổng tiền do CSDL tính.
     • Form nhập IN: chọn khách từ danh sách; trình soạn giỏ hàng (chọn sản phẩm + số lượng, nút "Thêm món", xem JSON tương ứng); chọn phương thức; địa chỉ.
     • Khung "Câu lệnh sẽ chạy": câu CALL place_order(...) được sinh trực tiếp theo dữ liệu nhập.
     • Công tắc kết thúc: "COMMIT – lưu thật" | "ROLLBACK – chạy thử, không lưu".
     • Nút "Chạy thủ tục".
- Kết quả: bảng tham số OUT (p_order_id = 7f3c…, p_total = 638.000 ₫); thời gian chạy "12,4 ms"; NOTICE/EXCEPTION từ PostgreSQL nếu có; bảng "Dữ liệu bị ảnh hưởng": orders +1, order_items +2, products.stock −3, users.wallet_balance −638.000 ₫, payments +1.
- Thẻ "Kết nối bằng pgAdmin / DBeaver" ★: Host 127.0.0.1 · Port 5434 · Database toyjoy · User toyjoy, mỗi dòng có nút sao chép, kèm câu CALL mẫu để chạy trực tiếp.
```

### D2. Giao dịch & khôi phục ★

```text
Thiết kế phần "02 / GIAO DỊCH & KHÔI PHỤC".

- 4 thẻ kịch bản để chọn:
  a) Thành công → COMMIT.
  b) Món thứ 2 trong giỏ hết hàng → thủ tục RAISE EXCEPTION → ROLLBACK ★.
  c) Ví demo không đủ tiền → ROLLBACK ★.
  d) Lỗi hệ thống giữa chừng (SELECT 1/0) sau khi đã tạo đơn và trừ kho → ROLLBACK.
- Dòng thời gian ngang các bước: BEGIN → Khóa dòng (FOR UPDATE) → Kiểm tra tồn kho & số dư → Ghi orders → Ghi order_items & trừ kho → Trừ ví → Ghi payments → COMMIT hoặc ROLLBACK. Bước đã chạy tô xanh, bước lỗi tô đỏ có icon X và thông điệp lỗi, các bước sau đó mờ đi.
- Bảng đối chiếu 3 cột: Trước giao dịch | Trong giao dịch (trước lỗi) | Sau COMMIT/ROLLBACK, cho các dòng: tồn kho sản phẩm, số dư ví, số đơn của khách, số dòng nhật ký, số thông báo. Ô có thay đổi được tô nền; cột cuối trùng cột đầu thì hiện dấu "=".
- Banner kết quả: "Dữ liệu đã trở về trạng thái ban đầu" (thành công, xanh) hoặc "Giao dịch đã được ghi" (COMMIT).
- Ghi chú nhỏ: "Số thứ tự tự tăng (identity) không quay lại khi ROLLBACK nên mã đơn có thể nhảy số."
- Khối phụ "Hai người mua cùng món cuối cùng": 2 làn song song (Khách A, Khách B) chạy cùng lúc; làn A thành công, làn B nhận "Không đủ tồn kho"; tồn kho cuối = 0, không âm.
```

### D3. Trigger ★

```text
Thiết kế phần "03 / TRIGGER & RÀNG BUỘC".

- Sơ đồ luồng ngang: UPDATE products → BEFORE UPDATE (trg_product_events: kiểm tra, đặt lại embedding nếu đổi mô tả, cập nhật updated_at) → ghi dòng → AFTER (trg_products_audit: ghi OLD/NEW vào audit_logs) → notifications (giảm giá → tất cả khách; tồn ≤ 5 → admin).
- Bảng trigger đang hoạt động: Tên | Bảng | Thời điểm (BEFORE/AFTER) | Sự kiện (INSERT/UPDATE/DELETE) | Chức năng.
- "Sân thử trigger" ★: chọn sản phẩm (ví dụ Gấu bông Mây), sửa nhanh: giá, sort_order, tồn kho, mô tả; khung hiển thị câu UPDATE tương ứng; nút "Chạy UPDATE".
- Kết quả hiện ngay trong 3 thẻ cạnh nhau:
  1. Nhật ký OLD → NEW: price 299000 → 249000, sort_order 5 → 1.
  2. Thông báo vừa sinh: "Giá mới, niềm vui mới!" → gửi tới: Tất cả khách hàng (9 người).
  3. Đồng bộ dữ liệu: "embedding đặt lại NULL (cần đồng bộ lại)", "sold_count cập nhật 41 → 43" ★.
- "Ràng buộc dịch vụ" ★: nút "Thử chuyển đơn Hoàn tất → Chờ xác nhận"; kết quả là thẻ đỏ hiển thị lỗi từ trigger "Không thể chuyển đơn từ completed về pending", kèm dòng "Dữ liệu không thay đổi".
```

### D4. Index & hiệu năng ★

```text
Thiết kế phần "04 / INDEX & HIỆU NĂNG".

- Bảng cấu hình ★: chọn số dòng dữ liệu mẫu (100.000 / 500.000 / 1.000.000); chọn loại truy vấn cần đo (checkbox):
  • Tìm chính xác – B-tree (WHERE sku = …)
  • Khoảng thời gian – B-tree range (created_at BETWEEN …)
  • Nhiều cột – (user_id, created_at)
  • Index một phần – WHERE active
  • Tìm chuỗi ILIKE '%gấu%' – GIN trigram
  Nút "Đo tốc độ thực tế".
- Thanh tiến trình theo giai đoạn: Sinh dữ liệu → Đo khi chưa có index (7 lần) → Tạo index → Đo khi có index (7 lần) → Lưu kết quả.
- Kết quả:
  • Mỗi loại truy vấn là một hàng: biểu đồ thanh ngang so sánh "Chưa có index" và "Đã có index" (ms, trung vị 7 lần; dùng trục log khi chênh lệch lớn), hệ số tăng tốc lớn "×142", chip kế hoạch thực thi "Seq Scan → Index Scan" hoặc "→ Bitmap Heap Scan".
  • Các chỉ số phụ ★: thời gian tạo index (ms), dung lượng index (MB), INSERT chậm đi bao nhiêu (%) khi có index.
  • Bảng 7 lần đo, trung vị in đậm.
  • Mở rộng xem EXPLAIN ANALYZE dạng cây (node, rows, time, buffers).
- Lịch sử các lần đo (thời điểm, số dòng, trước, sau, tăng tốc) + nút "Xuất kết quả CSV".
- Giải thích: "B-tree giúp tra cứu theo khóa từ O(n) xuống O(log n). Index tăng tốc đọc nhưng tốn dung lượng và làm ghi chậm hơn."
```

### D5. AI & phân tích ★

```text
Thiết kế phần "05 / AI & PHÂN TÍCH" (dùng chung cho tab "AI & phân tích").

A. Tìm kiếm theo ngữ nghĩa (Gemini)
- Sơ đồ pipeline: Mô tả sản phẩm → Gemini Embedding (768 chiều) → Lưu vector trong PostgreSQL → Câu hỏi của khách → Embedding câu hỏi → Xếp hạng cosine similarity → Top 12.
- Trạng thái: "64/64 sản phẩm có embedding · gemini-embedding-001", chip API key, thanh tiến trình đồng bộ, nút "Đồng bộ embedding".
- Bảng so sánh ★ cho cùng một câu "đồ chơi giúp bé tập trung, dưới 300 nghìn":
  cột trái "Tìm bằng LIKE" (0 kết quả, kèm câu SQL ILIKE); cột phải "Tìm theo ngữ nghĩa" (danh sách có điểm tương đồng 0,82 / 0,79 / 0,74, kèm câu SQL ORDER BY cosine_similarity).

B. Dự báo nhu cầu sản phẩm ★
- Chọn sản phẩm; biểu đồ đường số lượng bán theo ngày (90 ngày) + phần dự báo 7 ngày tới vẽ nét đứt, so sánh 2 phương pháp: Trung bình 28 ngày và Hồi quy tuyến tính (regr_slope / regr_intercept). Dải tin cậy tô nhạt.
- Thẻ so sánh sai số MAE trên 7 ngày gần nhất giữa 2 phương pháp; phương pháp tốt hơn được đánh dấu.
- Bảng "Cần nhập thêm": sản phẩm | tồn kho | dự báo 7 ngày | ước tính hết sau | gợi ý nhập. Dòng nguy cấp có chip "Hết trong ~3 ngày".
- Chú thích: "Tính bằng hàm SQL forecast_product_demand() chạy trong PostgreSQL."

C. Phân loại khách hàng RFM ★
- Giải thích ngắn: R = mua gần đây, F = tần suất, M = tổng chi tiêu; mỗi chỉ số chấm 1–5 bằng NTILE(5) theo phân phối dữ liệu thật.
- Heatmap 5×5 (trục R và F), màu ô theo tổng chi tiêu M, số khách trong ô.
- Thẻ các nhóm: Thân thiết · Tiềm năng · Mới · Cần chăm sóc · Sắp rời bỏ; mỗi thẻ có số khách, % doanh thu, nút "Gửi thông báo cho nhóm này".
- Bảng khách: tên, R/F/M (thang 5 chấm), nhóm, lần mua cuối, tổng chi.
- Chú thích: "Tính bằng hàm SQL customer_segments() trong PostgreSQL, không dùng ngưỡng cố định."
```

---

## E. Prompt tinh chỉnh (dùng sau bản đầu)

```text
- Tăng độ tương phản cho chữ phụ và nhãn bảng; kiểm tra mọi cặp màu đạt WCAG AA.
- Giảm bớt màu nhấn: mỗi vùng chỉ còn một điểm nhấn màu cam.
- Làm bản mobile 390px cho màn hình này, giữ nguyên thứ tự ưu tiên nội dung.
- Vẽ thêm đủ các trạng thái: đang tải (skeleton), rỗng, lỗi kèm nút Thử lại.
- Chuẩn hóa: bo góc 8/12/999, khoảng cách theo lưới 4px, số liệu căn phải dạng tabular-nums.
- Với Phòng thực hành CSDL: phóng to chữ và khối SQL để đọc rõ trên máy chiếu (tối thiểu 16px cho code).
- Xuất danh sách component dùng lại (Button, Chip trạng thái, Thẻ sản phẩm, Bảng dữ liệu, Khối SQL, Thẻ KPI, Banner) kèm các biến thể.
```

## F. Checklist duyệt thiết kế

- [ ] Đúng mã màu, font Be Vietnam Pro, logo chữ thường "toyjoy".
- [ ] Chữ tiếng Việt có dấu đầy đủ, tiền dạng `389.000 ₫`, ngày `dd/MM/yyyy HH:mm`.
- [ ] Không dùng màu cam `#ef8256` làm màu chữ trên nền sáng; chữ phụ dùng `#646c61`.
- [ ] Mỗi màn hình có trạng thái đang tải, rỗng và lỗi.
- [ ] Trạng thái luôn có chữ hoặc icon đi kèm màu.
- [ ] Bản mobile cho mọi màn hình cửa hàng (B1–B8).
- [ ] Phòng thực hành CSDL thể hiện đủ 5 yêu cầu: thủ tục (IN/OUT, mã nguồn, gọi thử), giao dịch (COMMIT/ROLLBACK, đối chiếu trước/sau), trigger (OLD/NEW, thông báo, ràng buộc, đồng bộ), index (dữ liệu lớn, thời gian, so sánh), AI (ngữ nghĩa, dự báo, phân loại khách).
- [ ] Mọi kết quả trong phòng thực hành đều có câu SQL đi kèm để giảng viên đối chiếu.
- [ ] Không dùng logo, nhân vật hay tên thương hiệu đồ chơi có thật.
