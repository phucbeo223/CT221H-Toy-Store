# Bài tập nhóm CT255H: dự báo số lượng bán tại Toyjoy

## Bài toán và lựa chọn thuật toán

Phần bài tập nhóm trong tài liệu mới yêu cầu xây dựng hệ thống có giao diện, so sánh các thuật toán đã học và chọn thuật toán tích hợp. Toyjoy chọn dự báo số lượng bán theo sản phẩm/ngày để hỗ trợ quản trị nhập hàng. Đây là hồi quy: dùng MAE và RMSE, không dùng Accuracy/AUC/confusion matrix của bài toán phân loại.

| Nội dung môn học | Áp dụng vào hệ thống |
| --- | --- |
| Lab 1–3: phân tích và dashboard | Giao diện tổng quan, bảng số liệu, biểu đồ và chọn sản phẩm |
| Lab 4–6: DT, kNN, SVM | DecisionTreeRegressor, KNeighborsRegressor và SVR |
| Lab 7: SVR và Linear Regression | So sánh hồi quy, đánh giá MAE/RMSE |
| Lab 8–9: so sánh DT, kNN, SVM, ANN | So sánh các họ thuật toán; ANN dùng MLPRegressor |
| Lab 10: luật kết hợp | Phù hợp với bài toán gợi ý mua cùng nhau. Không đưa vào bảng dự báo vì Apriori trả luật kết hợp, không dự báo lượng bán bằng cùng đích số. |

Các thuật toán phân loại trong lab được dùng dưới dạng hồi quy tương ứng cho đích số lượng. Hệ thống không cố gọi mọi thuật toán là cùng một loại mô hình hay so sánh support/confidence với MAE/RMSE.

## Dữ liệu

- Đọc trực tiếp `orders`, `order_items`, `products` trong PostgreSQL; chỉ lấy sản phẩm đang bán có lịch sử. Không đọc tên, email, số điện thoại hoặc địa chỉ khách vào dữ liệu huấn luyện.
- Đơn hợp lệ: `paid`, `shipping`, `completed`. Loại `pending`, `cancelled` và ngày hiện tại chưa đầy đủ. Ngày được xác định theo múi giờ Việt Nam.
- Lấy tối đa 180 ngày, điền 0 cho ngày không bán. Cần tối thiểu 70 ngày lịch và 28 ngày có bán trong 56 ngày cuối.
- CSDL demo riêng của lần cài này là `toyjoy_bi`. Danh mục có 160 sản phẩm, lịch sử 90 ngày sinh bằng thủ tục của dự án; các đơn demo được ghi nhãn và thống kê. Không dùng kết quả này để khẳng định độ chính xác trên kinh doanh thực tế.
- Đặc trưng: sin/cos ngày trong tuần, chỉ số thời gian, lag 1 ngày, lag 7 ngày, trung bình 7/28 ngày và độ lệch chuẩn 7 ngày. Sử dụng 28 ngày đầu làm lịch sử tạo đặc trưng. Nhiều sản phẩm dùng chung một mô hình dựa trên lịch sử bán, không mã hóa mã khách hoặc mã đơn.

## Thiết kế thực nghiệm

1. Với `N` ngày lịch, tạo 3 cửa sổ kiểm định bắt đầu tại `N−28`, `N−21`, `N−14`; mỗi cửa sổ dài 7 ngày. Phần huấn luyện mở rộng và luôn đứng trước cửa sổ kiểm định.
2. So sánh 9 cấu hình: baseline trung bình 28 ngày; Linear Regression; DT độ sâu 3/6, lá tối thiểu 20; kNN k=5/15, trọng số khoảng cách; SVR RBF C=1/10, epsilon=0.1; ANN 16–8 nút, tối đa 150 vòng, seed 42.
3. Các mô hình dùng cùng đặc trưng và tập ngày. StandardScaler chỉ fit trên tập huấn luyện của từng cửa sổ. ANN cũng chuẩn hóa đích trên tập huấn luyện. Không dùng random cross-validation cho chuỗi thời gian.
4. Dự báo 7 bước đệ quy: khi dự báo ngày tiếp theo, dùng các dự báo đã tạo cho các lag/rolling tương lai. Không lấy số bán thực tế trong cửa sổ kiểm định để tạo đặc trưng.
5. Mặc định chọn RMSE gộp thấp nhất qua 3 cửa sổ, hòa thì MAE rồi mã cấu hình để tái lập. RMSE phù hợp mục tiêu hạn chế sai số lớn khi nhập hàng. Có thể chọn MAE trước lần huấn luyện; MAE có thể ưu tiên dự báo thấp với lượng bán thưa. Tiêu chí được lưu trong kết quả.
6. Cố định cấu hình đã chọn trước khi chấm tuần kiểm tra cuối (`N−7` đến `N−1`). Báo cáo MAE, RMSE, tổng thực tế, tổng dự báo và độ lệch tổng. Không đổi sang mô hình khác dựa trên điểm tuần kiểm tra.
7. Fit lại cấu hình được chọn trên toàn bộ lịch sử và tạo dự báo 7 ngày tới. Lưu dự báo và kết quả JSON; giao diện dùng kết quả đã lưu. Tồn kho/ẩn hiện sản phẩm được đọc lại từ DB khi mở trang. Mô hình không tự ghi lệnh nhập hàng hay thay tồn kho.

MAE là trung bình độ lệch tuyệt đối. RMSE là căn bậc hai của trung bình bình phương sai số. Đơn vị là món/sản phẩm/ngày; sai số đo trên dự báo chưa làm tròn. Tổng dự báo 7 ngày làm tròn lên khi hiển thị kế hoạch nhập hàng. Thời gian hiển thị là tổng fit và dự báo của 3 cửa sổ trên máy hiện tại, không phải thời gian suy luận production riêng biệt.

Phương pháp chia thời gian và fit tiền xử lý trong tập huấn luyện dựa theo tài liệu chính thức [TimeSeriesSplit](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html) và [tránh rò rỉ dữ liệu](https://scikit-learn.org/stable/common_pitfalls.html). Chương trình tự chia theo ngày thay vì áp dụng TimeSeriesSplit trực tiếp lên các hàng sản phẩm.

## Kịch bản demo

### Kết quả mẫu ngày 26/11/2026

Lần chạy mặc định RMSE trên 160 sản phẩm, 90 ngày lịch (28/8–25/11/2026), 3.984 đơn có sản phẩm tham gia huấn luyện; tất cả là đơn demo. Có 9.920 mẫu sau bước tạo lag. Mỗi họ thuật toán dưới đây dùng cấu hình có RMSE kiểm định thấp nhất trong phạm vi thử nghiệm:

| Mô hình | Cấu hình | MAE kiểm định | RMSE kiểm định |
| --- | --- | ---: | ---: |
| Linear Regression | Mặc định | 0,664611 | **0,844985** |
| ANN / MLP | 16–8 nút | 0,674687 | 0,849428 |
| Trung bình 28 ngày | Baseline | 0,637702 | 0,850375 |
| Decision Tree | max_depth=3 | 0,660335 | 0,852756 |
| kNN | k=15 | 0,661057 | 0,862522 |
| SVR RBF | C=10 | 0,580538 | 0,923812 |

Linear Regression được chọn theo RMSE kiểm định. Trên tuần kiểm tra 19–25/11, RMSE=0,812820 và MAE=0,648420; baseline RMSE=0,815697 và MAE=0,619866. Cải thiện RMSE nhỏ (khoảng 0,35%), còn MAE cao hơn baseline. Tổng thực tế 512 món, dự báo chưa làm tròn 627,65 món, lệch +115,65 món (khoảng +22,59%). Cần trình bày cả độ lệch này; không kết luận mô hình đã đủ tốt để tự động nhập hàng.

Nếu ưu tiên MAE, cấu hình tốt nhất trong thực nghiệm là SVR RBF C=1: MAE kiểm định=0,557790 nhưng RMSE=0,931020. Đây là ví dụ tiêu chí khác nhau cho kết quả chọn khác nhau; mô hình được tích hợp mặc định cho kế hoạch nhập hàng hiện là Linear Regression theo RMSE. Bảng trên là số liệu của lần chạy cụ thể, không phải giá trị được hard-code vào giao diện. Khi đổi dữ liệu hoặc thư viện, cần chạy lại và báo cáo kết quả mới.

1. Chạy `npm run start:local`, mở `http://127.0.0.1:5173/`, đăng nhập `admin@toyjoy.vn` / `Admin@12345`.
2. **Tài khoản → Quản trị cửa hàng → Học máy & dự báo**.
3. Chọn tiêu chí trước khi chạy; mặc định RMSE. Bấm **Huấn luyện & chọn mô hình**. API trả 202 và trình duyệt cập nhật tiến độ; chạy trùng trả 409. Có thể đổi tab rồi quay lại.
4. Trình bày bảng 9 cấu hình, tiêu chí chọn, điểm tuần kiểm tra và tổng dự báo so với tổng thực tế. Không nói một mô hình tốt nhất với mọi độ đo.
5. Chọn sản phẩm, xem đường thực tế/dự báo và mở bảng số lượng từng ngày. Bảng nhập hàng dùng `max(0, 2 × dự báo 7 ngày − tồn kho hiện tại)` như một quy tắc minh họa, không phải tối ưu tồn kho.
6. **Tải kết quả JSON** để lưu số liệu cho báo cáo, gồm cấu hình, cửa sổ kiểm định, phiên bản thư viện, seed, điểm, dữ liệu biểu đồ và dự báo. Ghi lại tiêu chí, ngày chạy và nguồn dữ liệu khi đưa vào báo cáo.

## Cài đặt và kiểm chứng

```powershell
python -m pip install -r ml/requirements.txt
npm run typecheck
npm run ml:test
npm test
```

`npm test` cần API và PostgreSQL đang chạy. Kiểm thử CSDL sử dụng schema tạm và rollback; kiểm thử Python kiểm tra lag, ngày liên tục, cách chặn dữ liệu tương lai, dự báo đệ quy và việc sửa tuần test không được đổi lựa chọn dựa trên validation. Docker đã cài Python và dùng volume `toyjoy_ml` để giữ kết quả khi tạo lại container; image Docker cần build/kiểm tra riêng nếu triển khai bằng Docker.

Các API `/api/admin/ml`, `/api/admin/ml/train`, `/api/admin/ml/report` đều dùng quyền admin có sẵn. Python chạy ở máy chủ qua tham số cố định, không thực thi mã người dùng. Kết quả cũ được giữ nếu huấn luyện mới thất bại. Chi tiết lỗi được hiển thị, không tạo dự báo giả khi thiếu thư viện hoặc thiếu dữ liệu.

## Giới hạn

Mô hình dự báo lượng bán đã ghi nhận, không phải nhu cầu bị mất khi hết hàng. Chưa có đặc trưng khuyến mãi, ngày lễ, giá lịch sử hay thay đổi danh mục. Chưa có khoảng dự báo. Sản phẩm không có lịch sử bị loại khỏi dự báo và cần quy tắc riêng. Nếu kỳ dự báo đã kết thúc, trang yêu cầu huấn luyện lại. Hiệu quả trên dữ liệu thật cần đánh giá lại, bao gồm độ lệch tổng, các mặt hàng bán nhiều và chi phí thiếu/thừa hàng.
