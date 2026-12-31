# SCANSSS

Bản web độc lập dành cho điện thoại. React, Three.js, Vite, shadcn/ui. Giao diện và xử lý ảnh chạy trên thiết bị, không gọi dịch vụ phân tích từ xa. Có mã ứng dụng iOS thử nghiệm trong thư mục ios.

## Thử trên điện thoại

1. Mở trang qua HTTPS bằng Safari hoặc Chrome. Trong **Hướng dẫn**, bấm **Thử với ảnh mẫu** để thực hành mà không cần camera.
2. Chọn vật có các mặt rõ và nền trơn tương phản. Đặt thẻ nhựa trống chuẩn ID-1 nằm ngang dưới vật, cùng độ sâu với mặt cần đo. Tránh dùng thẻ có thông tin cá nhân. Nếu dùng thước hoặc giấy A4, chọn cạnh và độ dài tương ứng trên cả hai ảnh.
3. Chụp thẳng vào mặt trước. Giữ điện thoại song song mặt vật, tránh ống kính góc siêu rộng, bóng đổ, ngược sáng và phối cảnh nghiêng. Chừa viền nền quanh vật và khoảng trống giữa vật với thẻ.
4. Kiểm tra khung cam và kéo hai đầu đường xanh theo cạnh đã biết. Xoay vật 90° quanh trục đứng và chụp cạnh bên phải. Căn lại thẻ cho đúng mặt phẳng.
5. Xem kết quả, xoay mô hình hoặc tải STL theo mm. Lưu kết quả sẽ ghi số đo và các mẫu màu đường viền vào localStorage. Không lưu ảnh gốc. Xóa từng bản ghi trong Lịch sử.

## Phương pháp và giới hạn

- Dùng thị giác máy tính cổ điển. Lấy mẫu nền ở mép ảnh và tách các vùng liên thông. Dựa vào tỷ lệ và vị trí để gợi ý thẻ. Người dùng kiểm tra lại mốc trước khi tính. Mỗi ảnh có tỷ lệ mm/pixel riêng từ chiều dài chuẩn chia cho khoảng cách hai điểm ảnh.
- Chiều dài lấy ở mặt trước, chiều rộng lấy ở mặt bên. Chiều cao là trung bình hai lần đo. Độ lệch giữa hai ảnh bằng chênh lệch tuyệt đối chia cho trung bình, cảnh báo khi vượt 3%. Hai ảnh có thể cùng bị lệch theo một hướng.
- Mô hình dùng 96 lát cắt ngang với giới hạn trái/phải từ hai hướng. Bề mặt dựng gần đúng và màu lấy mẫu từ hai ảnh. Thiếu đường viền sẽ dùng khung hộp có ghi chú. Phần lõm, lỗ, mặt khuất, vật tròn, nghiêng, bóng gương hoặc trong suốt có thể sai đáng kể. STL chỉ mang hình học, không mang màu hay thông tin đơn vị.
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

Safari sử dụng luồng hai ảnh. Mã iOS riêng sử dụng [ARKit sceneDepth](https://developer.apple.com/documentation/arkit/arframe/scenedepth) và ảnh camera cùng khung thời gian. Chỉ hiện nút LiDAR khi ARWorldTrackingConfiguration hỗ trợ. Phù hợp cho hộp có ba cạnh kề vuông góc cùng nhìn thấy được. Chạm một góc chung và ba đầu cạnh. Ứng dụng lọc độ tin cậy, lấy trung vị lân cận, chiếu ngược bằng ma trận nội tại camera, đo khoảng cách 3D rồi chuyển kích thước về giao diện web dưới dạng khung bao. Đây là phép đo bốn điểm, chưa dựng lưới toàn bộ bề mặt từ LiDAR.

Cần macOS, Xcode, XcodeGen và iPhone có LiDAR chạy iOS 16+. Sau khi cài phụ thuộc web, tạo dự án

```sh
node ios/build.mjs
cd ios
xcodegen generate
open SCANSSS.xcodeproj
```

Chọn Team và Bundle ID riêng cho thiết bị, ký và chạy. Chạy lại lệnh đóng gói web mỗi lần đổi giao diện. Kiểm tra truy cập camera, xoay theo chiều dọc, mặt phẳng ảnh/độ sâu, chụp lại và so sánh thước trước khi phát hành. Mã Swift chưa được biên dịch hoặc thử nghiệm trên thiết bị trong môi trường Windows.
