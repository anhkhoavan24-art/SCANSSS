export const steps = [
  [
    "Kê quả lên cao",
    "Kê quả trên bục vững để dễ hạ máy. Chọn nền trơn khác màu vỏ, tránh bóng đổ.",
  ],
  [
    "Hạ ống kính",
    "Giữ điện thoại thẳng đứng. Hạ ống kính ngang tâm quả. Với quả cao 4 cm, tâm ở cách mặt bục khoảng 2 cm.",
  ],
  [
    "Chụp mặt trước",
    "Chọn Quét bằng camera rồi Mở camera. Chọn Biết chiều cao nếu đã đo bằng thước. Lấy trọn quả vào khung rồi chụp mặt trước.",
  ],
  [
    "Chụp bên phải",
    "Giữ nguyên quả, di chuyển sang phải 90°. Chụp ngang tâm lần nữa, rồi chọn Kiểm tra 2 ảnh đã chụp.",
  ],
  [
    "Nhập chiều cao",
    "Ở ảnh đầu, chọn Biết chiều cao. Ví dụ, nếu đo được 4 cm thì nhập 4. Ứng dụng dùng số này làm mốc.",
  ],
  [
    "Căn sát viền quả",
    "Chọn Chạm để tách vật, rồi chạm vào giữa quả. Căn khung cam sát bốn phía. Bỏ cuống và bóng nếu chỉ đo thân quả.",
  ],
  [
    "Kiểm tra ảnh bên",
    "Bấm Tiếp tục. Nếu khung lệch, chọn Khoanh lại vật. Chạm góc trên trái rồi góc dưới phải. Sau đó bấm Xem kết quả 3D.",
  ],
  [
    "So với thước",
    "Trong Đối chiếu với thước, ô Rộng là bề ngang ảnh bên. Nếu đo được 7 cm thì nhập 70 mm. Để trống chiều chưa đo.",
  ],
  [
    "Dùng thẻ thay thế",
    "Chưa biết chiều cao? Dựng thẻ trống nằm ngang cạnh quả từ đầu. Mặt thẻ hướng ra máy và ở cùng độ sâu với tâm quả.",
  ],
  [
    "Đặt hai đầu thước",
    "Chọn Thẻ ở ảnh đầu. Nếu đường xanh lệch, bấm Đặt lại thước rồi chạm hai đầu cạnh dài 85,6 mm. Nếu chỉ dùng thẻ ở ảnh đầu, cất thẻ trước khi chụp bên phải.",
  ],
];

export const stepLength = 8;
export function stepAt(seconds) {
  return Math.max(
    0,
    Math.min(steps.length - 1, Math.floor((seconds || 0) / stepLength)),
  );
}
export function vietnameseVoice(voices) {
  const matching = voices.filter((v) => /^vi(?:[-_]|$)/i.test(v.lang));
  return matching.find((v) => v.localService) || matching[0];
}

export function spokenStep(index) {
  return steps[index][1]
    .replace("90°", "chín mươi độ")
    .replace("85,6 mm", "tám mươi lăm phẩy sáu mi li mét")
    .replace("70 mm", "bảy mươi mi li mét")
    .replace("3D", "ba chiều")
    .replace("4 cm", "bốn xen ti mét")
    .replace("7 cm", "bảy xen ti mét")
    .replace("2 cm", "hai xen ti mét")
    .replace("nhập 4.", "nhập số bốn.")
    .replace("2 ảnh", "hai ảnh");
}
