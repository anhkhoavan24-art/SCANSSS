# SCANSSS 3D — Mobile Precision 3D Object Scanner (Camera + LiDAR + AI)

**Live Mobile Web App:** https://scansss.cloud.run  
*(Backup URL: https://scansss-706363586557.asia-southeast1.run.app)*

Ứng dụng web quét và đo kích thước **vật thể 3D (Rộng × Cao × Sâu, Đường kính Ø, Diện tích bề mặt, Thể tích cm³/L)** tối ưu riêng cho điện thoại **Android & iPhone**.

## Điểm mới ở phiên bản v2.0 (Đơn giản, trực quan & 3D thực thụ)

- **Mô phỏng đo vật thể 3D tương tác 360°**: Mở trang là thấy ngay vật thể 3D đổ khối (Bình giữ nhiệt hình trụ, Hộp linh kiện, Ly gốm, Loa Bluetooth, Thùng hàng) kèm hiệu ứng tia quét LiDAR và đám mây điểm 3D — vuốt 1 ngón để xoay 360° và xem kích thước thực.
- **Camera 3D cực dễ dùng (Không bắt buộc đặt thẻ giấy, chỉ 3 nút kéo)**:
  - Mở tab **Camera 3D**, chọn **Khối hộp 3D** hoặc **Hình trụ 3D** rồi kéo đúng **3 nút tròn lớn (`R` Rộng, `C` Cao, `S` Sâu)** ôm khít vật thể ngay trên khung hình camera trực tiếp.
  - Mặc định tính tỷ lệ 3D ngay bằng thanh trượt khoảng cách `Cách vật (cm)` — không rườm rà.
  - Cần độ chính xác phòng lab **98–99.7%**? Bấm 1 chạm **Chuẩn 99%** rồi kéo **duy nhất 1 thanh thước xanh 2 điểm** ngang qua cạnh đã biết (thẻ ATM `8.56 cm`, tờ `500k₫`, lon nước `11.5 cm` hoặc tự nhập).
- **Hỗ trợ phần cứng Android & iPhone LiDAR**:
  - **Android**: Camera 3D + **WebXR ARCore 3D** chạm trực tiếp góc vật thể ngoài đời thực.
  - **iPhone Pro**: Camera 3D + Cảm biến nghiêng IMU + **Nhập trực tiếp tệp 3D LiDAR (`.PLY`, `.OBJ`, `.STL`)** để trích xuất kích thước khối 3D và thể tích tức thì.
- **Phân tích AI 3D & Lưu đám mây**:
  - Trình xem mô hình 3D xoay 360° sau khi quét, báo cáo ngân sách sai số, gợi ý hộp đóng gói (+2 cm đệm), xuất ảnh 3D PNG / báo cáo JSON và đồng bộ lịch sử qua đăng nhập Google.

## Chạy cục bộ

```bash
bun install
bun run build
npm start
```
