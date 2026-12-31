# SCANSSS

Bản web độc lập dành cho điện thoại. React, Three.js, Vite, shadcn/ui. Giao diện và xử lý ảnh chạy trên thiết bị, không gọi dịch vụ phân tích từ xa. Có mã ứng dụng iOS thử nghiệm trong thư mục ios.

## Xem video hướng dẫn

Chọn **Xem video hướng dẫn** ở trang chủ hoặc trong **Hướng dẫn** khi đang quét. [Video MP4 80 giây](public/huong-dan.mp4) dùng hình minh họa và chữ tiếng Việt. Trên web, dùng mũi tên hoặc danh sách để chọn một trong 10 đoạn. **Đọc bước này** tạm dừng video và đọc hướng dẫn bằng giọng tiếng Việt qua Speech Synthesis nếu thiết bị hỗ trợ. MP4 riêng không có âm thanh.

- Đoạn 0:08 hướng dẫn hạ ống kính ngang tâm vật. Khi máy hỗ trợ, chọn **Cân góc máy** và cấp quyền cảm biến chuyển động nếu được hỏi. Nút chỉ báo độ nghiêng của điện thoại so với hướng chụp, không kiểm tra chiều cao ống kính hoặc vị trí của vật. Mức lệch từ 5° trở xuống hiện màu xanh. Bấm lần nữa để tắt.
- Đoạn 0:32 minh họa dùng chiều cao thật theo cm. Khi chọn **Biết chiều cao** có thể bỏ qua thẻ. Đoạn 0:56 minh họa cách đối chiếu theo mm. Ví dụ, 7 cm là 70 mm.
- Đoạn 1:04 minh họa cách đặt thẻ nếu chưa biết chiều cao. Nếu chọn **Thẻ ở ảnh đầu**, hãy cất thẻ trước khi chụp bên phải.

## Đo hộp và quả tròn dẹt

Chọn hình dạng ở màn hình chụp đầu tiên hoặc khi kiểm tra ảnh. Để đổi cách đo một lần quét còn mở, bấm **Chỉnh lại ảnh và mốc đo**. Các điểm chọn của chế độ Hộp được lưu riêng trong lần quét.

- **Hộp** dùng các góc của một mặt chữ nhật. [Sơ đồ đặt thẻ](public/dat-the-hop.svg) minh họa hướng chụp và thứ tự chạm. Dựng thẻ ID-1 nằm ngang cạnh hộp. Để mặt thẻ và mặt đang đo cùng mặt phẳng. Chụp chính diện, tránh thấy nắp hoặc cạnh bên. Nếu dùng thẻ ở mỗi ảnh, di chuyển thẻ ngang bằng mặt bên khi đổi góc, kê thẻ ngang bằng nắp khi chụp từ trên.
- Kiểm tra khung cam trên mặt hộp và khung xanh trên toàn bộ thẻ. Kéo chấm hoặc chọn lại bốn góc theo chiều kim đồng hồ, bắt đầu từ góc trên trái. Mốc dùng cả hai chiều thẻ 85,60 × 53,98 mm. Ứng dụng kiểm tra độ vuông, tỉ lệ cạnh, phần bị chồng và độ méo. Với phối cảnh nhẹ, bốn góc thẻ cho phép hiệu chỉnh mặt phẳng. Nếu không đạt, chọn lại hoặc chụp lại. Hộp chữ nhật 3D dùng ba số đo độc lập theo trục, không ép đáy thành hình vuông.
- Với **Thẻ ở ảnh đầu**, mọi kích thước phụ thuộc mốc đầu. Ví dụ hộp 5 × 5 × 4 cm phải cho mặt trước gần 5 × 4 cm ngay khi kiểm tra ảnh đầu. Nếu sai hãy kiểm tra mốc trước khi tiếp tục. Chọn **Thẻ ở mỗi ảnh** để kiểm tra chéo chiều cao. Hai ảnh cùng đặt sai độ sâu có thể cho số đo khớp nhau nhưng vẫn sai so với thước.
- **Quả tròn dẹt** đo trục dài và ngắn của thân quả bằng cách khớp elip với viền ảnh. Hai bề ngang đo riêng từ ảnh trước và bên. Đặt cuống hướng lên, giữ ống kính ngang tâm quả. Nếu dùng thẻ, đặt thẻ cùng độ sâu với tâm quả. Kiểm tra đường xanh ngọc, dùng **Chạm để tách vật** nếu dính cuống hoặc bóng. Mô hình xấp xỉ bằng các lát elip, không thể hiện chi tiết lõm ở cuống. Chế độ này khác nút **Vật tròn** ở kết quả, vốn chỉ làm thay đổi cách dựng hình.
- Khi bật **Cân góc máy** và có dữ liệu cảm biến mới, hai chế độ này yêu cầu chụp lại nếu lệch trên 6°. Cảm biến chỉ đo độ nghiêng, không kiểm tra khoảng cách hoặc góc quay sang trái, phải. Các phép thử trên ảnh mô phỏng không xác thực sai số khi dùng iPhone thực tế.

## Quét bằng camera

1. Chọn **Quét bằng camera** rồi **Mở camera**. Có thể thử với cốc mẫu trước. Nếu trình duyệt không cấp quyền, dùng **Chụp bằng máy** hoặc **Chọn từ thư viện**.
2. Dùng nền trơn tương phản, chừa khoảng trống quanh vật và tránh bóng đổ. Giữ máy 1× ngang tâm vật. Có thể dùng thẻ ở ảnh đầu hoặc chọn **Thẻ ở mỗi ảnh** để kiểm tra chéo trước khi chụp. Với vật thông thường, dựng thẻ trống ID-1 (85,6 × 54 mm) nằm ngang cạnh vật, mặt thẻ song song với màn hình, cùng khoảng cách đến máy với tâm vật. Không dùng thẻ có thông tin riêng tư. Có thể thay thẻ bằng thước hoặc dùng chiều cao thật.
3. Chụp chính diện. Máy giữ ảnh và tự chuyển sang bên phải dù chưa tách được nền hoặc chưa tìm được thẻ. Đi sang phải 90° và chụp, giữ nguyên tư thế vật. Chọn **Kiểm tra 2 ảnh đã chụp** hoặc thêm ảnh nhìn thẳng từ trên, mặt trước của vật ở phía dưới ảnh.
4. Nếu chọn thẻ ở từng góc, khi chụp từ trên hãy kê thẻ nằm ngang ở nửa chiều cao của vật (ngang nắp nếu đo hộp), cạnh dài song song với đáy ảnh. Ở bước kiểm tra, chạm từng ảnh thu nhỏ để chỉnh hoặc chụp lại riêng góc đó. Vùng tô phải vừa khít vật. Khi nền có nhiều chi tiết, SCANSSS tìm vùng màu liền nhau và hiển thị màu xanh ngọc. Nếu dính nền hoặc cuống, chọn **Chạm để tách vật** rồi chạm vào giữa thân vật. Với vật nhiều màu, **Dùng nền** để tách theo phông trơn. Kéo chấm hoặc chạm **Khoanh lại vật** rồi chọn hai góc đối diện sát vật, kể cả phần nhô ra. Điều chỉnh ngưỡng ở **Chỉnh phần nền thừa**. Trong ảnh đầu, nếu đường xanh sai, chọn **Đặt lại thước** rồi chạm hai đầu cạnh chuẩn, hoặc chọn **Không có thẻ · Nhập chiều cao** và nhập số đo theo cm.
5. Nếu dùng một mốc, tỉ lệ ảnh trước lấy từ thẻ, thước hoặc chiều cao thật. Ảnh bên dùng chung chiều cao thật để suy ra chiều rộng. Khi dùng thẻ ở từng góc, mỗi ảnh có tỉ lệ riêng. Các chiều xuất hiện hai lần chỉ được lấy trung bình nếu khớp trong ngưỡng 3%. Ảnh trên luôn được kiểm tra tỉ lệ dài/rộng với hai ảnh đầu bằng độ lệch tương đối so với trung bình. Nếu lệch trên 3%, không dựng lưới ba góc. Kiểm tra vị trí thẻ và tư thế vật, chụp lại góc sai hoặc bỏ ảnh trên nếu hai ảnh đầu hợp lệ. Sự nhất quán giữa các ảnh không cho biết sai số tuyệt đối.
6. Mô hình lấy giao các vùng vật thể chiếu lên lưới 60 × 60 × 60, tạo mặt tam giác bằng Marching Cubes và lấy mẫu màu từ ảnh. Lỗ nhìn xuyên qua từ một hướng có thể được giữ lại. Các hõm, phần bị che, vật trong suốt, chi tiết nhỏ hoặc rời nhau vẫn khó tái tạo. Nếu các đường viền không đủ rõ, có thể xem riêng số đo và khung bao.
7. Khi dùng **Vật bất kỳ**, có thể chọn **Vật tròn** trên kết quả khi hai đường viền đứng đủ rõ. Chế độ này ước lượng từng lát cắt ngang bằng elip, bỏ qua lỗ và hõm, giữ nguyên kích thước khi xuất STL. Với vật nhiều chi tiết hãy dùng **Theo đường viền**.
8. Từ kết quả, chọn **Chỉnh lại ảnh và mốc đo** để sửa lần quét đang mở. Các ảnh chỉ còn trong bộ nhớ tạm của lần quét hiện tại. Lưu bản đo ảnh vào trình duyệt hoặc xuất STL theo mm. Lịch sử chỉ lưu số đo, vùng vật và mẫu màu. Ảnh gốc không được lưu trong lịch sử.

## Dùng LiDAR trên iPhone và Windows

iPhone 14 Pro Max có LiDAR. Safari trên iPhone chưa cung cấp luồng độ sâu trực tiếp cho trang web. Có thể thực hiện toàn bộ các bước sau trên điện thoại mà không cần máy Mac.

1. Quét bằng chế độ LiDAR trong ứng dụng iOS, chẳng hạn [3D Scanner App](https://apps.apple.com/vn/app/3d-scanner-app/id1419913995). Đi chậm quanh vật, quét các mặt khuất và cắt bỏ nền, mặt bàn, điểm rời. Kiểm tra các điều khoản và phí xuất tệp trong ứng dụng.
2. Xuất GLB 2.0 không nén, tối đa 25 MB, dùng **Chia sẻ → Lưu vào Tệp**. Nếu muốn mở trên Windows, chuyển tệp đó sang máy.
3. Trong SCANSSS, chọn **LiDAR trên iPhone · Nhập tệp → Chọn tệp 3D**. GLB dùng mét và trục đứng Y theo chuẩn glTF. Chỉ đọc lưới tam giác tĩnh có dữ liệu nhúng, bỏ qua ảnh bề mặt. Với STL hoặc PLY cần xác nhận đơn vị và trục đứng lúc xuất.
4. Chọn **Xem mô hình và số đo**. Nếu vật nằm chéo, **Căn thẳng vật** tìm góc xoay quanh trục đứng để thu nhỏ diện tích đáy khung bao, rồi đo lại toàn bộ các điểm. Nút **Trả về góc gốc** hoàn tác. Căn thẳng không loại bỏ nền hoặc sửa vật bị nghiêng khỏi mặt phẳng ngang.

Tệp được đọc cục bộ và không lưu vào lịch sử. Tệp lớn có thể vượt giới hạn bộ nhớ của điện thoại. Đám mây điểm PLY chưa có mặt tam giác nên không hỗ trợ xuất STL.

## Đánh giá sai số

- Không bảo đảm sai số 0–2%. Bấm **Đối chiếu với thước** để nhập giá trị thật theo mm. Sai số từng cạnh bằng trị tuyệt đối của hiệu số chia cho số đo thật, nhân 100%. Kết quả trên ảnh mẫu chỉ xác minh thuật toán.
- Với kết quả camera, **Áp dụng số đo thật** thay riêng từng chiều bằng số mm đã nhập và co giãn mô hình theo các trục đó. Dài là bề ngang ảnh trước, rộng là bề ngang ảnh bên. Chiều bỏ trống giữ số đo gốc. Có thể khôi phục, lưu thành lần mới và xuất STL đã chỉnh. Sai lệch luôn so với kết quả trước chỉnh. Phần này không tự xác nhận độ chính xác.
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

## Dự án iOS thử nghiệm cho nhà phát triển

Safari sử dụng ảnh và tệp đã quét. Mã iOS riêng sử dụng [ARKit sceneDepth](https://developer.apple.com/documentation/arkit/arframe/scenedepth) và ảnh camera cùng khung thời gian. Chỉ hiện nút LiDAR khi ARWorldTrackingConfiguration hỗ trợ. Phù hợp cho hộp có ba cạnh kề vuông góc cùng nhìn thấy được. Chạm một góc chung và ba đầu cạnh. Ứng dụng lọc độ tin cậy, lấy trung vị lân cận, chiếu ngược bằng ma trận nội tại camera, đo khoảng cách 3D rồi chuyển kích thước về giao diện web dưới dạng khung bao. Đây là phép đo bốn điểm, chưa dựng lưới toàn bộ bề mặt từ LiDAR.

Cần macOS, Xcode, XcodeGen và iPhone có LiDAR chạy iOS 16+. Sau khi cài phụ thuộc web, tạo dự án

```sh
node ios/build.mjs
cd ios
xcodegen generate
open SCANSSS.xcodeproj
```

Chọn Team và Bundle ID riêng cho thiết bị, ký và chạy. Chạy lại lệnh đóng gói web mỗi lần đổi giao diện. Kiểm tra truy cập camera, xoay theo chiều dọc, mặt phẳng ảnh/độ sâu, chụp lại và so sánh thước trước khi phát hành. Mã Swift chưa được biên dịch hoặc thử nghiệm trên thiết bị trong môi trường Windows.
