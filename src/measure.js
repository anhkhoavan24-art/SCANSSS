export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const cm = (mm) =>
  (mm / 10).toLocaleString("vi-VN", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }) + " cm";
export function measure({ box: [x, y, r, b], line: [a, c, d, e] }, mm) {
  const span = Math.hypot(d - a, e - c);
  if (
    ![x, y, r, b, a, c, d, e, mm].every(Number.isFinite) ||
    mm <= 0 ||
    span < 15 ||
    r - x < 16 ||
    b - y < 16
  )
    throw Error("Kéo các mốc ra xa nhau hoặc dùng ảnh gần hơn.");
  return [((r - x) * mm) / span, ((b - y) * mm) / span];
}
export function combine(front, side) {
  const [w, h] = front.size,
    [d, k] = side.size;
  const mismatch = (200 * Math.abs(h - k)) / (h + k);
  return {
    dims: [w, d, (h + k) / 2],
    mismatch,
    profiles: [front.rows, side.rows],
    id: Date.now(),
  };
}

// Sample the perimeter to learn the backdrop, then label connected foreground regions.
export function analyse(
  { data, width: w, height: h },
  threshold = 44,
  detectCard = true,
) {
  const corners = Array.from({ length: 4 }, () => [[], [], []]);
  const sample = [[], [], []],
    n = w * h;
  for (let i = 0; i < n; i += 3) {
    let x = i % w,
      y = Math.floor(i / w);
    if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
      const group = corners[Number(x > w / 2) + 2 * Number(y > h / 2)];
      sample.forEach((s, k) => {
        s.push(data[4 * i + k]);
        if ((x < w * 0.12 || x > w * 0.88) && (y < h * 0.12 || y > h * 0.88))
          group[k].push(data[4 * i + k]);
      });
    }
  }
  const bg = sample.map((s) => s.sort((a, b) => a - b)[s.length >> 1]);
  const [tl, tr, bl, br] = corners.map((group) =>
    group.map((list, k) => {
      const level = list.sort((a, b) => a - b)[list.length >> 1];
      return Math.abs(level - bg[k]) < 80 ? level : bg[k];
    }),
  );
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i % w) / w,
      y = Math.floor(i / w) / h;
    const channel = (k) =>
      data[4 * i + k] -
      ((tl[k] * (1 - x) + tr[k] * x) * (1 - y) +
        (bl[k] * (1 - x) + br[k] * x) * y);
    const r = channel(0),
      g = channel(1),
      b = channel(2);
    mask[i] =
      Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) > threshold ||
      Math.max(r, g, b) - Math.min(r, g, b) > threshold * 0.73
        ? 1
        : 0;
  }
  const seen = mask.slice(),
    q = new Int32Array(n),
    parts = [];
  for (let i = 0; i < n; i++) {
    if (!seen[i]) continue;
    let l = w,
      t = h,
      r = 0,
      b = 0,
      count = 1;
    q[0] = i;
    seen[i] = 0;
    function add(j) {
      if (seen[j]) {
        q[count++] = j;
        seen[j] = 0;
      }
    }
    for (let j = 0; j < count; j++) {
      const p = q[j],
        x = p % w,
        y = Math.floor(p / w);
      l = Math.min(l, x);
      t = Math.min(t, y);
      r = Math.max(r, x + 1);
      b = Math.max(b, y + 1);
      if (x) add(p - 1);
      if (x < w - 1) add(p + 1);
      add(p - w);
      add(p + w);
    }
    if (
      count > n * 0.0015 &&
      count < n * 0.85 &&
      l > 0 &&
      t > 0 &&
      b < h &&
      r < w
    )
      parts.push({
        l,
        t,
        r,
        b,
        count,
        ratio: (r - l) / (b - t),
        fill: count / ((r - l) * (b - t)),
      });
  }
  parts.sort((a, b) => b.count - a.count);
  const separated = (a, p) => a.b <= p.t || a.r <= p.l || a.l >= p.r;
  const cardCandidates = parts
    .slice(0, 10)
    .filter(
      (p) =>
        p.r - p.l >= Math.min(45, w * 0.1) &&
        p.ratio > 1.39 &&
        p.ratio < 1.8 &&
        p.fill > 0.55 &&
        parts.some((a) => a.count > n * 0.01 && separated(a, p)),
    );
  const ref =
    detectCard &&
    cardCandidates.sort(
      (a, b) =>
        Math.abs(a.ratio - 1.586) -
        Math.abs(b.ratio - 1.586) +
        0.4 * (b.fill - a.fill),
    )[0];
  const obj = parts.find((p) => p !== ref && (!ref || separated(p, ref)));
  // A card alone must never serve as both reference and target.
  const objectFound = !!obj && obj.r - obj.l >= 24 && obj.b - obj.t >= 24;
  const refFound = !!ref && ref.r - ref.l >= 45;
  return {
    mask,
    box: obj
      ? [obj.l, obj.t, obj.r, obj.b]
      : [0.2 * w, 0.16 * h, 0.8 * w, 0.61 * h],
    line: ref
      ? [ref.l, (ref.t + ref.b) / 2, ref.r, (ref.t + ref.b) / 2]
      : [w * 0.3, h * 0.78, w * 0.7, h * 0.78],
    found: refFound && objectFound,
    objectFound,
    refFound,
    cardBounds: ref ? [ref.l, ref.t, ref.r, ref.b] : null,
    cardRatio: ref?.ratio,
    cardFill: ref?.fill,
  };
}

// Per-height silhouette extents, plus samples for the surface colour. Rows are in top-down order.
export function profile({ data, width: w, height: h }, mask, [l, t, r, b]) {
  const rows = [];
  for (let i = 0; i < 96; i++) {
    const y = clamp(Math.floor(t + ((b - t) * (i + 0.5)) / 96), 0, h - 1);
    let left = 96,
      right = 0;
    const colors = [];
    for (let j = 0; j < 96; j++) {
      const x = clamp(Math.floor(l + ((r - l) * (j + 0.5)) / 96), 0, w - 1),
        p = y * w + x;
      if (mask[p]) {
        left = Math.min(left, j);
        right = j + 1;
      }
      if (j % 4 === 2)
        colors.push(
          mask[p]
            ? (data[4 * p] << 16) + (data[4 * p + 1] << 8) + data[4 * p + 2]
            : null,
        );
    }
    // Never project the table or a card onto the sides of a curved object.
    const inside = colors
      .map((c, i) => (c === null ? -1 : i))
      .filter((i) => i !== -1);
    if (inside.length)
      for (let k = 0; k < colors.length; k++) {
        if (colors[k] == null)
          colors[k] =
            colors[
              inside.reduce((a, b) =>
                Math.abs(b - k) < Math.abs(a - k) ? b : a,
              )
            ];
      }
    rows.push([left / 96, right / 96, ...colors]);
  }
  const ok = rows.filter(([a, b, c]) => b - a > 0.04 && c != null).length >= 86;
  if (!ok) return null;
  for (let i = 0; i < 96; i++) {
    if (rows[i][1] - rows[i][0] < 0.04 || rows[i][2] === null)
      rows[i] =
        rows[i - 1] || rows.find(([a, b, c]) => b - a >= 0.04 && c != null);
  }
  return rows;
}

// Keep interior gaps. The top image faces the front of the object at its bottom edge.
// At the right face, image left is the front edge.
export const N = 60;
export function sampleMask(mask, width, height, [l, t, r, b]) {
  const sample = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let count = 0;
      for (const a of [0.25, 0.5, 0.75])
        for (const c of [0.25, 0.5, 0.75]) {
          const x = clamp(
            Math.floor(l + ((r - l) * (i + a)) / N),
            0,
            width - 1,
          );
          const y = clamp(
            Math.floor(t + ((b - t) * (j + c)) / N),
            0,
            height - 1,
          );
          count += mask[x + y * width];
        }
      sample[j * N + i] = count >= 5 ? 1 : 0;
    }
  return cleanMask(sample);
}
// Retain the main connected component and its holes, discarding isolated noise.
export function cleanMask(sample) {
  const seen = sample.slice();
  let best = [];
  for (let p = 0; p < seen.length; p++) {
    if (!seen[p]) continue;
    const q = [p];
    seen[p] = 0;
    for (let i = 0; i < q.length; i++) {
      const x = q[i] % N,
        y = Math.floor(q[i] / N);
      for (let v = Math.max(0, y - 1); v <= Math.min(N - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(N - 1, x + 1); u++) {
          const k = v * N + u;
          if (seen[k]) {
            seen[k] = 0;
            q.push(k);
          }
        }
    }
    if (q.length > best.length) best = q;
  }
  const out = Array(N * N).fill("0");
  for (const i of best) out[i] = "1";
  return out.join("");
}
export function assessMask(mask) {
  const coords = [];
  for (let i = 0; i < mask.length; i++) if (mask[i] === "1") coords.push(i);
  if (coords.length < N * N * 0.025)
    return "Không thấy rõ vật. Hãy dùng nền trơn có màu khác vật.";
  const xs = coords.map((i) => i % N),
    ys = coords.map((i) => Math.floor(i / N));
  if (
    Math.max(...xs) - Math.min(...xs) < N * 0.86 ||
    Math.max(...ys) - Math.min(...ys) < N * 0.86
  )
    return "Viền nhận diện chưa sát vật. Hãy thu khung cam hoặc đổi nền.";
  return "";
}
export function occupied([front, side, top], x, y, z) {
  return (
    front[(N - 1 - y) * N + x] === "1" &&
    side[(N - 1 - y) * N + N - 1 - z] === "1" &&
    (!top || top[z * N + x] === "1")
  );
}
export function deviation(a, b) {
  return (200 * Math.abs(a - b)) / (a + b);
}
export function compare(views, size) {
  if (!views.length) return null;
  const axes =
    views.length === 1
      ? [[views[0].size[1], size[1], "Chiều cao"]]
      : [
          [views[0].size[0], size[0], "Chiều dài"],
          [views[1].size[0], size[1], "Chiều rộng"],
        ];
  return axes
    .map(([a, b, label]) => ({ a, b, label, pct: deviation(a, b) }))
    .sort((a, b) => b.pct - a.pct)[0];
}
export function reconstruct(views) {
  if (views.length < 2 || views.length > 3)
    throw Error("Cần hai hoặc ba góc chụp.");
  const [front, side, top] = views,
    base = combine(front, side);
  const checks = views
    .slice(1)
    .map((v, i) => compare(views.slice(0, i + 1), v.size));
  base.mismatch = Math.max(...checks.map((v) => v.pct));
  if (base.mismatch > 5)
    throw Error(
      "Kích thước giữa các ảnh lệch quá 5%. Kiểm tra lại mốc và góc chụp.",
    );
  if (top)
    base.dims = [
      (front.size[0] + top.size[0]) / 2,
      (side.size[0] + top.size[1]) / 2,
      base.dims[2],
    ];
  base.profiles = views.map((v) => v.rows);
  const silhouettes = views.map((v) => v.silhouette);
  if (silhouettes.every(Boolean)) {
    const axes = [new Set(), new Set(), new Set()];
    for (let z = 0; z < N; z++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          if (occupied(silhouettes, x, y, z)) {
            axes[0].add(x);
            axes[1].add(y);
            axes[2].add(z);
          }
        }
    if (axes.some((a) => a.size < N * 0.88))
      throw Error(
        "Các đường viền chưa khớp. Kiểm tra hướng chụp và nền của từng ảnh.",
      );
    base.silhouettes = silhouettes;
  }
  return base;
}

export function checkView(
  { box, line, pixels, objectFound, refFound, cardRatio, cardFill, cardBounds },
  mm,
  edited,
  views,
) {
  const [l, t, r, b] = box,
    [a, c, d, e] = line;
  const { width: w, height: h } = pixels;
  if (!objectFound && !edited.box)
    return "Bấm “Khoanh lại vật” rồi chạm hai góc đối diện của khung bao.";
  if (!refFound && !edited.line)
    return "Bấm “Đặt lại thước” rồi chạm hai đầu cạnh dài của thẻ.";
  if (!Number.isFinite(mm) || mm <= 0)
    return "Nhập độ dài thật của cạnh chuẩn theo mm.";
  if (Math.hypot(a - d, c - e) < Math.max(45, w * 0.105))
    return "Cạnh chuẩn quá ngắn trong ảnh. Hãy chụp gần hơn hoặc dùng thước dài hơn.";
  if (Math.min(r - l, b - t) < Math.max(24, Math.min(w, h) * 0.075))
    return "Vật quá nhỏ trong ảnh. Hãy chụp gần hơn.";
  if (l < 1 || t < 1 || r >= w - 1 || b >= h - 1)
    return "Vật chạm mép ảnh. Chụp lùi ra để thấy trọn vật.";
  if (
    mm === 85.6 &&
    !edited.line &&
    (Math.abs(cardRatio / 1.586 - 1) > 0.065 || cardFill < 0.8)
  )
    return "Thẻ có vẻ bị nghiêng hoặc khuất. Chụp thẳng hoặc căn lại hai chấm xanh.";
  if (mm === 85.6 && Math.abs(c - e) > Math.abs(a - d) * 0.14)
    return "Thẻ đang nghiêng. Đặt cạnh dài nằm ngang rồi chụp lại.";
  if (mm === 85.6 && edited.line && refFound && cardBounds) {
    const [x, y, u, v] = cardBounds;
    const onCard = (px, py) =>
      px >= x - 6 && px <= u + 6 && py >= y - 6 && py <= v + 6;
    if (
      onCard(a, c) &&
      onCard(d, e) &&
      Math.hypot(d - a, c - e) < (u - x) * 0.93
    )
      return "Đường xanh mới đi qua một phần thẻ. Chọn đủ hai đầu cạnh dài 85,6 mm.";
  }
  if (
    Math.min(c, e) < b &&
    Math.max(c, e) > t &&
    Math.min(a, d) < r &&
    Math.max(a, d) > l
  )
    return "Thước xanh đang đè lên vật. Hãy tách thẻ ra khỏi vật.";
  const check = compare(views, measure({ box, line }, mm));
  if (check?.pct > 5)
    return (
      check.label +
      " lệch " +
      check.pct.toFixed(1).replace(".", ",") +
      "% (" +
      cm(check.a) +
      " và " +
      cm(check.b) +
      "). Kiểm tra lại cạnh chuẩn và hướng chụp."
    );
  return "";
}
