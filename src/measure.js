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
export function analyse({ data, width: w, height: h }) {
  const sample = [[], [], []],
    n = w * h;
  for (let i = 0; i < n; i += 3) {
    let x = i % w,
      y = Math.floor(i / w);
    if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3)
      sample.forEach((s, k) => s.push(data[4 * i + k]));
  }
  const bg = sample.map((s) => s.sort((a, b) => a - b)[s.length >> 1]);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = data[4 * i] - bg[0],
      g = data[4 * i + 1] - bg[1],
      b = data[4 * i + 2] - bg[2];
    mask[i] =
      Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) > 44 ||
      Math.max(r, g, b) - Math.min(r, g, b) > 32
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
  const ref = parts.find(
    (p) =>
      p.t > h * 0.48 &&
      p.ratio > 1.39 &&
      p.ratio < 1.8 &&
      p.fill > 0.55 &&
      parts.some((a) => a.b <= p.t),
  );
  const obj = parts.find((p) => p !== ref);
  return {
    mask,
    box: obj
      ? [obj.l, obj.t, obj.r, obj.b]
      : [0.2 * w, 0.16 * h, 0.8 * w, 0.61 * h],
    line: ref
      ? [ref.l, (ref.t + ref.b) / 2, ref.r, (ref.t + ref.b) / 2]
      : [w * 0.3, h * 0.78, w * 0.7, h * 0.78],
    found: !!ref && !!obj,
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
          (data[4 * p] << 16) + (data[4 * p + 1] << 8) + data[4 * p + 2],
        );
    }
    rows.push([left / 96, right / 96, ...colors]);
  }
  const ok = rows.filter(([a, b]) => b - a > 0.04).length >= 86;
  if (!ok) return null;
  for (let i = 0; i < 96; i++) {
    if (rows[i][1] - rows[i][0] < 0.04)
      rows[i] = rows[i - 1] || rows.find(([a, b]) => b - a >= 0.04);
  }
  return rows;
}
