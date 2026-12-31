# SCANSSS

Bản web độc lập dành cho điện thoại. React, Three.js, Vite, shadcn/ui. Giao diện và xử lý ảnh chạy trên thiết bị, không gọi dịch vụ phân tích từ xa. Có mã ứng dụng iOS thử nghiệm trong thư mục ios.

## Quét vật có hình dạng phức tạp

1. Trên màn hình chính chọn **Thử 3 bước với cốc mẫu** để thực hành trên ảnh mô phỏng. Sau đó chọn **Quét bằng camera** hoặc **Chọn ảnh có sẵn**.
2. Dùng nền trơn tương phản. Đặt thẻ trống ID-1 (85,6 × 54 mm) nằm ngang trong ảnh, có thể đặt cạnh vật. Mặt thẻ hướng về máy, ở ngang tâm vật và không chạm vào vật. Chụp chính diện bằng camera 1×, tránh bóng đổ, ảnh bị nghiêng và ống kính siêu rộng. Tránh dùng thẻ có thông tin cá nhân.
3. Mặt trước, từ bên phải, từ trên là ba hướng trực giao. Khi nhìn từ trên, cạnh trước của vật hướng về đáy ảnh. Kê thẻ lên ngang giữa chiều cao vật. Nếu chỉ cần hai ảnh, có thể bỏ qua ảnh thứ ba, độ chi tiết sẽ giảm.
4. Vùng cam phải phủ vật, lỗ hở sẽ để trống. Kéo chấm để chỉnh, hoặc bấm **Khoanh lại vật** để chọn hai góc đối diện. Dùng **Đặt lại thước** để chạm hai đầu cạnh chuẩn. Mở **Chỉnh nền và thước** nếu dùng A4, nhập chiều dài khác hoặc điều chỉnh ngưỡng tách nền.
5. Mỗi ảnh được hiệu chuẩn theo độ dài thực chia cho chiều dài trên ảnh. Các cạnh được đối chiếu giữa các góc chụp. Độ lệch giữa hai lần đo bằng hiệu tuyệt đối chia cho trung bình. Nếu lệch quá 5%, ứng dụng yêu cầu kiểm tra lại. Sai số cùng chiều vẫn có thể xảy ra ở cả ba ảnh.
6. Ứng dụng dùng thị giác máy tính cổ điển để tách nền. Lấy giao của các vùng vật thể chiếu từ nhiều hướng trên lưới 60 × 60 × 60, tạo lưới tam giác bằng Marching Cubes và lấy mẫu màu từ ảnh. Lỗ thấy xuyên qua một góc có thể được giữ lại. Hõm như lòng cốc, mặt khuất, vật bóng, trong suốt, chi tiết nhỏ hoặc rời nhau vẫn khó tái tạo. Mô hình chỉ là ước tính.
7. Lưu bản đo ảnh vào trình duyệt, hoặc xuất STL theo mm. Chỉ lưu số đo, vùng vật và mẫu màu, không lưu ảnh gốc. Lịch sử cũ vẫn dùng phương pháp dựng từ hai dãy đường biên cũ.

## Nhập dữ liệu LiDAR

Chọn **Nhập bản quét LiDAR** trên web. Nhập PLY (lưới hoặc đám mây điểm) hoặc STL từ ứng dụng quét 3D, tối đa 25 MB. Xác nhận đơn vị và trục đứng của tệp. Ứng dụng đo khung bao theo các trục của tệp. Hãy loại nền, căn thẳng vật và bỏ các điểm thừa trong ứng dụng nguồn. Tệp lớn có thể vượt giới hạn bộ nhớ của điện thoại. Mô hình nhập được đọc cục bộ, không đưa vào lịch sử. Đám mây điểm chưa có mặt tam giác nên không hỗ trợ xuất STL.

## Đánh giá sai số

- Không bảo đảm sai số 0–2%. Bấm **Đối chiếu với thước** để nhập giá trị thật theo mm. Sai số từng cạnh bằng trị tuyệt đối của hiệu số chia cho số đo thật, nhân 100%. Kết quả trên ảnh mẫu chỉ xác minh thuật toán.
- Để đánh giá thiết bị, đo nhiều vật có kích cỡ khác nhau bằng thước cặp, lặp lại ở nhiều khoảng cách và mức sáng. Báo cáo sai số từng trục và tỷ lệ lượt có cả ba cạnh lệch tối đa 2%, bao gồm các lần quét thất bại. Cần kiểm tra thủ công trước khi sử dụng cho gia công.

## Chạy từ mã nguồn

Cần Node.js 22.12+ và npm. Tại thư mục gốc chạy lần lượt

```sh
npm ci
npm test
npm run dev
npm run build
```

Bản tĩnh trong dist có thể đặt trên máy chủ HTTPS. Camera yêu cầu ngữ cảnh bảo mật và người dùng cấp quyền. HTTP qua IP mạng nội bộ có thể bị chặn. Cho phép chọn ảnh nếu không mở được camera.

## iPhone có LiDAR

Safari sử dụng ảnh và tệp đã quét. Mã iOS riêng sử dụng [ARKit sceneDepth](https://developer.apple.com/documentation/arkit/arframe/scenedepth) và ảnh camera cùng khung thời gian. Chỉ hiện nút LiDAR khi ARWorldTrackingConfiguration hỗ trợ. Phù hợp cho hộp có ba cạnh kề vuông góc cùng nhìn thấy được. Chạm một góc chung và ba đầu cạnh. Ứng dụng lọc độ tin cậy, lấy trung vị lân cận, chiếu ngược bằng ma trận nội tại camera, đo khoảng cách 3D rồi chuyển kích thước về giao diện web dưới dạng khung bao. Đây là phép đo bốn điểm, chưa dựng lưới toàn bộ bề mặt từ LiDAR.

Cần macOS, Xcode, XcodeGen và iPhone có LiDAR chạy iOS 16+. Sau khi cài phụ thuộc web, tạo dự án

```sh
node ios/build.mjs
cd ios
xcodegen generate
open SCANSSS.xcodeproj
```

Chọn Team và Bundle ID riêng cho thiết bị, ký và chạy. Chạy lại lệnh đóng gói web mỗi lần đổi giao diện. Kiểm tra truy cập camera, xoay theo chiều dọc, mặt phẳng ảnh/độ sâu, chụp lại và so sánh thước trước khi phát hành. Mã Swift chưa được biên dịch hoặc thử nghiệm trên thiết bị trong môi trường Windows.
