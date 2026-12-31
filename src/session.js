import {
  sampleMask,
  assessMask,
  checkView,
  measure,
  profile,
  reconstruct,
  deviation,
} from "./measure.js";

// Store every shot first. A missing marker cannot interrupt the camera session.
export function recordShot(shots, index, photo) {
  const next = shots.slice();
  next[index] = photo;
  const done = next.length === 3;
  return { shots: next, index: done ? 0 : next.length, review: done };
}
export function reviewPhoto(photo, index, scale) {
  const [l, t, r, b] = photo.box;
  const { width: w, height: h } = photo.pixels;
  if (!photo.objectFound && !photo.edited.box)
    return {
      action: "box",
      message: "Chạm hai góc đối diện của khung vừa khít vật.",
    };
  if (r - l < 16 || b - t < 16 || l < 0 || t < 0 || r > w || b > h)
    return { action: "box", message: "Khung quá nhỏ. Khoanh lại toàn bộ vật." };
  if (!index && scale.kind === "height") {
    if (!(scale.mm >= 1 && scale.mm <= 100000))
      return {
        action: "height",
        message: "Nhập chiều cao thật từ đáy đến đỉnh vật, tính bằng cm.",
      };
  } else if (!index) {
    if (!Number.isFinite(scale.mm) || scale.mm <= 0)
      return {
        action: "length",
        message: "Nhập độ dài thật của cạnh chuẩn theo mm.",
      };
    if (
      Math.min(r - l, b - t) < Math.max(24, Math.min(w, h) * 0.075) ||
      l < 1 ||
      t < 1 ||
      r >= w - 1 ||
      b >= h - 1
    )
      return {
        action: "box",
        message:
          "Hãy chụp vật đủ lớn, chừa khoảng trống quanh vật và căn lại khung.",
      };
    if (!photo.refFound && !photo.edited.line)
      return {
        action: "line",
        message:
          scale.kind === "85.6"
            ? "Chưa thấy thẻ. Đặt lại thước bằng cách chạm hai đầu cạnh dài của thẻ, hoặc nhập chiều cao thật."
            : "Đặt lại thước bằng cách chạm vào hai đầu cạnh chuẩn.",
      };
    const issue = checkView(photo, scale.mm, photo.edited, []);
    if (issue) return { action: "line", message: issue };
  }
  const silhouette = sampleMask(photo.mask, w, h, photo.box);
  const warning = assessMask(silhouette);
  return { silhouette: warning ? null : silhouette, warning };
}

export function estimate(shots, scale) {
  if (shots.length < 2) throw Error("Cần ảnh chính diện và ảnh bên phải.");
  const reviews = shots.map((s, i) => reviewPhoto(s, i, scale));
  const invalid = reviews.findIndex((r) => r.action);
  if (invalid >= 0) return { ...reviews[invalid], index: invalid };
  const ratios = shots.map(({ box: [l, t, r, b] }) => (r - l) / (b - t));
  const [length, height] =
    scale.kind === "height"
      ? [ratios[0] * scale.mm, scale.mm]
      : measure(shots[0], scale.mm);
  const width = height * ratios[1];
  const dims = [length, width, height];
  if (dims.some((d) => !Number.isFinite(d) || d <= 0))
    throw Error("Chưa đủ dữ liệu để tính kích thước.");
  // The front and side share the same vertical extent. The optional top view
  // independently checks the length-to-width ratio, never the absolute scale.
  const crossCheck =
    shots.length === 3 ? deviation(ratios[2], length / width) : null;
  const base = {
    dims,
    crossCheck,
    calibration: scale.kind,
    id: Date.now(),
    profiles: [null, null],
  };
  const bad = reviews.findIndex((item) => !item.silhouette);
  if (bad >= 0)
    return { model: base, warning: reviews[bad].warning, index: bad };
  if (crossCheck > 10)
    return {
      model: base,
      warning:
        "Tỉ lệ mặt trên lệch " +
        crossCheck.toFixed(1).replace(".", ",") +
        "%. Kiểm tra hướng ảnh hoặc dùng hai góc đầu.",
      index: 2,
    };
  const sizes = [
    [length, height],
    [width, height],
    [length, width],
  ];
  const views = shots.map((s, i) => ({
    size: sizes[i],
    silhouette: reviews[i].silhouette,
    rows: profile(s.pixels, s.mask, s.box),
  }));
  try {
    const shape = reconstruct(views);
    return {
      model: {
        ...base,
        profiles: shape.profiles,
        silhouettes: shape.silhouettes,
      },
    };
  } catch (e) {
    return { model: base, warning: e.message, index: shots.length - 1 };
  }
}
