import {
  sampleMask,
  assessMask,
  checkView,
  measure,
  profile,
  reconstruct,
  deviation,
  N,
  occupied,
} from "./measure.js";
import { fitFruit, fruitProfile } from "./fruit.js";
import { reviewBox } from "./box.js";

// Store every shot first. A missing marker cannot interrupt the camera session.
export function recordShot(shots, index, photo) {
  const next = shots.slice();
  next[index] = photo;
  const done = next.length === 3;
  return { shots: next, index: done ? 0 : next.length, review: done };
}
export function reviewPhoto(photo, index, scale) {
  if (scale.box) return reviewBox(photo, index, scale);
  if (!scale.fruit) return validatePhoto(photo, index, scale);
  const body = fitFruit(photo, index === 2);
  const advice = validatePhoto(photo, index, scale);
  if (photo.tilt > 6)
    return {
      body,
      action: "retake",
      message:
        "Máy lệch " +
        photo.tilt +
        "°. " +
        (index === 2
          ? "Chụp thẳng từ trên xuống."
          : "Giữ điện thoại thẳng đứng, ống kính ngang tâm quả rồi chụp lại."),
    };
  if (!body)
    return {
      action: "select",
      message:
        "Chưa thấy rõ viền quả. Chạm giữa vỏ, tránh cuống và vùng lóa. Nếu vẫn thiếu viền, chụp lại trên nền trơn.",
    };
  if (advice.action) return { ...advice, body };
  return { body };
}
function validatePhoto(photo, index, scale) {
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
  } else if (!index || scale.kind === "multi") {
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
          scale.mm === 85.6
            ? "Chưa thấy thẻ. Đặt lại thước bằng cách chạm hai đầu cạnh dài của thẻ, hoặc nhập chiều cao thật."
            : "Đặt lại thước bằng cách chạm vào hai đầu cạnh chuẩn.",
      };
    const issue = checkView(photo, scale.mm, photo.edited, []);
    if (issue) return { action: "line", message: issue };
  }
  if (scale.fruit) return {};
  const silhouette = sampleMask(photo.mask, w, h, photo.box);
  const warning = assessMask(silhouette);
  return { silhouette: warning ? null : silhouette, warning };
}

export function estimate(shots, scale) {
  if (shots.length < 2) throw Error("Cần ảnh chính diện và ảnh bên phải.");
  const reviews = shots.map((s, i) => reviewPhoto(s, i, scale));
  const invalid = reviews.findIndex((r) => r.action);
  if (invalid >= 0) return { ...reviews[invalid], index: invalid };
  // Only substitute the lengths used for scaling. The original photo,
  // selection and card endpoints remain in the camera coordinate system.
  const spans = shots.map((shot, i) => {
    const body = reviews[i].body;
    return body
      ? { box: [0, 0, 2 * body.rx, 2 * body.ry], line: shot.line }
      : shot;
  });
  const ratios = spans.map(({ box: [l, t, r, b] }, i) =>
    scale.box ? reviews[i].size[0] / reviews[i].size[1] : (r - l) / (b - t),
  );
  const physical = (i) =>
    scale.box ? reviews[i].size : measure(spans[i], scale.mm);
  let [length, height] =
    scale.kind === "height" ? [ratios[0] * scale.mm, scale.mm] : physical(0);
  let width = height * ratios[1];
  const checks = [];
  const multi = scale.kind === "multi";
  const crossCheck =
    shots.length === 3 ? deviation(ratios[2], length / width) : null;
  const pct = (n) => n.toFixed(1).replace(".", ",") + "%";
  if (multi) {
    const [sideWidth, sideHeight] = physical(1);
    checks.push({ axis: "Cao", first: height, second: sideHeight, index: 1 });
    width = sideWidth;
    if (shots[2]) {
      const [topLength, topWidth] = physical(2);
      checks.push(
        { axis: "Dài", first: length, second: topLength, index: 2 },
        { axis: "Rộng", first: width, second: topWidth, index: 2 },
      );
      length = (length + topLength) / 2;
      width = (width + topWidth) / 2;
    }
    height = (height + sideHeight) / 2;
    for (const check of checks)
      check.pct = deviation(check.first, check.second);
    const conflict = checks.find((c) => c.pct > 3);
    if (conflict) {
      const { index, axis, first, second } = conflict;
      const cm = (n) => (n / 10).toFixed(2).replace(".", ",");
      return {
        index,
        action: "conflict",
        message:
          axis +
          " đo được " +
          cm(first) +
          " và " +
          cm(second) +
          " cm, lệch " +
          pct(conflict.pct) +
          (scale.box
            ? ". Kiểm tra bốn góc mặt hộp và thẻ ở từng ảnh."
            : ". Kiểm tra khung vật và hai đầu thẻ ở từng ảnh."),
      };
    }
  }
  const dims = [length, width, height];
  if (dims.some((d) => !Number.isFinite(d) || d <= 0))
    throw Error("Chưa đủ dữ liệu để tính kích thước.");
  const base = {
    dims,
    checks,
    crossCheck,
    calibration: scale.kind,
    id: Date.now(),
    profiles: [null, null],
  };
  if (crossCheck > 3) {
    const warning =
      "Tỉ lệ ảnh trên lệch " +
      pct(crossCheck) +
      ". Kiểm tra viền cả ba ảnh. Chụp từ trên xuống, để mặt trước sát đáy ảnh.";
    if (scale.fruit || scale.box) return { index: 2, warning };
    return { index: 2, model: { ...base, qualityWarning: warning }, warning };
  }
  if (scale.box) {
    return { model: { ...base, boxMode: true, viewCount: shots.length } };
  }
  if (scale.fruit) {
    return {
      model: {
        ...base,
        fruit: true,
        rounded: true,
        profiles: shots
          .slice(0, 2)
          .map((shot, i) => fruitProfile(shot, reviews[i].body)),
        viewCount: shots.length,
      },
    };
  }
  const bad = reviews.findIndex((item) => !item.silhouette);
  if (bad >= 0)
    return { model: base, warning: reviews[bad].warning, index: bad };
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
    const mismatch = projectionMismatch(shape.silhouettes);
    if (mismatch) return { model: base, ...mismatch };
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

// Compare the visual hull back to each input outline. Do not stretch a
// clipped object to fit the input bounds when projections disagree.
function projectionMismatch(masks) {
  const visible = masks.map(() => new Uint8Array(N * N));
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!occupied(masks, x, y, z)) continue;
        visible[0][(N - 1 - y) * N + x] = 1;
        visible[1][(N - 1 - y) * N + N - 1 - z] = 1;
        if (visible[2]) visible[2][z * N + x] = 1;
      }
  for (let i = 0; i < masks.length; i++) {
    let total = 0,
      kept = 0,
      left = N,
      right = -1,
      top = N,
      bottom = -1;
    for (let k = 0; k < N * N; k++) {
      if (masks[i][k] === "1") total++;
      if (!visible[i][k]) continue;
      kept++;
      const x = k % N,
        y = Math.floor(k / N);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (
      kept < total * 0.92 ||
      Math.min(right - left + 1, bottom - top + 1) < N * 0.965
    )
      return {
        index: i,
        warning:
          "Viền vật không khớp khi ghép các góc. Chạm vào thân vật để tách lại nền hoặc chụp lại góc này.",
      };
  }
  return null;
}
export function withMeasurements(model, measured) {
  if (
    !Array.isArray(measured) ||
    measured.length !== 3 ||
    !measured.some((n) => n != null) ||
    measured.some(
      (n) => n != null && (!Number.isFinite(n) || n < 1 || n > 100000),
    )
  )
    throw Error("Số đo không hợp lệ.");
  const original = model.originalDims || model.dims;
  return {
    ...model,
    originalDims: original,
    measured,
    dims: original.map((d, i) => measured[i] ?? d),
    id: Date.now(),
  };
}
