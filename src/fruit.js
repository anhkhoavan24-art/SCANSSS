import { clamp } from "./measure.js";

// Fit the body in full-resolution pixels. The 60x60 reconstruction mask
// is too coarse to measure the height of a small fruit.
const rays = 240;
const directions = Array.from({ length: rays }, (_, i) => [
  Math.cos((2 * Math.PI * i) / rays),
  Math.sin((2 * Math.PI * i) / rays),
]);
function quantile(values, fraction) {
  const ordered = values.slice().sort((a, b) => a - b);
  return ordered[Math.floor((values.length - 1) * fraction)];
}

// Weighted linear fit to a*x²+2*b*x*y+c*y²+d*x+e*y=1, in local units.
// Pivoting avoids unstable fits to small or one-sided sets of arcs.
function solve(points, weights) {
  const m = Array.from({ length: 5 }, () => new Float64Array(6));
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      v = [x * x, 2 * x * y, y * y, x, y, 1];
    for (let j = 0; j < 5; j++)
      for (let k = 0; k <= 5; k++) m[j][k] += weights[i] * v[j] * v[k];
  }
  for (let i = 0; i < 5; i++) {
    let pivot = i;
    for (let j = i + 1; j < 5; j++)
      if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j;
    if (Math.abs(m[pivot][i]) < 1e-8) return null;
    const temp = m[i];
    m[i] = m[pivot];
    m[pivot] = temp;
    const div = m[i][i];
    for (let k = i; k <= 5; k++) m[i][k] /= div;
    for (let j = 0; j < 5; j++)
      if (j !== i) {
        const factor = m[j][i];
        for (let k = i; k <= 5; k++) m[j][k] -= factor * m[i][k];
      }
  }
  return m.map((row) => row[5]);
}

function robustEllipse(points) {
  let weights = points.map(([x, y]) => 1 / Math.max(1, (x * x + y * y) ** 2));
  let fit;
  for (let i = 0; i < 7; i++) {
    fit = solve(points, weights);
    if (!fit) return null;
    const [a, b, c, d, e] = fit;
    const errors = points.map(([x, y]) =>
      Math.abs(a * x * x + 2 * b * x * y + c * y * y + d * x + e * y - 1),
    );
    const cutoff = Math.max(0.045, 4.5 * quantile(errors, 0.5));
    weights = errors.map((err) => Math.max(0, 1 - (err / cutoff) ** 2) ** 2);
  }
  const [a, b, c, d, e] = fit,
    det = a * c - b * b;
  if (!(a > 0 && c > 0 && det > 1e-7)) return null;
  const x = (b * e - c * d) / (2 * det),
    y = (b * d - a * e) / (2 * det);
  const scale = 1 - (d * x + e * y) / 2;
  const diff = Math.hypot(a - c, 2 * b);
  const major = Math.sqrt((2 * scale) / (a + c - diff)),
    minor = Math.sqrt((2 * scale) / (a + c + diff));
  const angle = 0.5 * Math.atan2(-2 * b, c - a);
  return { x, y, major, minor, angle };
}

export function fitFruit(
  { pixels: { width: w, height: h }, box, mask },
  top = false,
) {
  const [l, t, r, b] = box;
  if (!mask || Math.min(r - l, b - t) < 48) return null;
  // A coarse centroid stays close to the body even if a thin stem sticks out.
  const stride = Math.max(1, Math.floor(Math.max(r - l, b - t) / 160));
  let ox = 0,
    oy = 0,
    n = 0;
  for (let y = Math.ceil(t); y < b; y += stride)
    for (let x = Math.ceil(l); x < r; x += stride) {
      if (mask[y * w + x]) {
        ox += x + 0.5;
        oy += y + 0.5;
        n++;
      }
    }
  if (n < 128) return null;
  ox /= n;
  oy /= n;
  const unit = Math.sqrt((n * stride * stride) / Math.PI);
  const gap = Math.max(3, unit * 0.035);
  const inside = (x, y) =>
    x >= l &&
    x < r &&
    y >= t &&
    y < b &&
    mask[Math.floor(y) * w + Math.floor(x)];
  const points = [];
  for (const [dx, dy] of directions) {
    let last = 0,
      filled = 0;
    const limit = Math.hypot(r - l, b - t);
    for (let s = 0.5; s < limit; s += 0.5) {
      if (inside(ox + dx * s, oy + dy * s)) {
        last = s;
        filled += 0.5;
      } else if (s > unit * 0.25 && s - last > gap) break;
    }
    if (last > unit * 0.3 && filled > last * 0.8)
      points.push([(dx * (last + 0.25)) / unit, (dy * (last + 0.25)) / unit]);
  }
  if (points.length < rays * 0.87) return null;
  const fit = robustEllipse(points);
  if (!fit) return null;
  const { x, y, major, minor, angle } = fit;
  if (!(minor > 0.4 && major < 2 && major / minor < 3.2)) return null;
  const cx = ox + x * unit,
    cy = oy + y * unit;
  const roll = !top && major / minor > 1.055 ? angle : 0;

  const c = Math.cos(roll),
    s = Math.sin(roll);
  const ca = Math.cos(angle),
    sa = Math.sin(angle);
  const rx = roll ? major : Math.hypot(major * ca, minor * sa);
  const ry = roll ? minor : Math.hypot(major * sa, minor * ca);
  const errors = [],
    sides = [[], [], [], []];
  for (const [u, v] of points) {
    const dx = u - x,
      dy = v - y;
    const radial = Math.hypot(
      (ca * dx + sa * dy) / major,
      (ca * dy - sa * dx) / minor,
    );
    errors.push(Math.abs(radial - 1));
    if (Math.abs(radial - 1) > 0.085) continue;
    const px = (c * dx + s * dy) / rx,
      py = (c * dy - s * dx) / ry;
    if (Math.abs(py) < 0.34)
      sides[px > 0 ? 0 : 1].push(Math.abs(px) / Math.sqrt(1 - py * py));
    if (Math.abs(px) < 0.34)
      sides[py > 0 ? 2 : 3].push(Math.abs(py) / Math.sqrt(1 - px * px));
  }
  // A box, a large missing arc, or a shadow covering a pole cannot be trusted.
  if (
    quantile(errors, 0.5) > 0.041 ||
    quantile(errors, 0.83) > 0.088 ||
    sides.some((side) => side.length < 7)
  )
    return null;
  // Prefer the actual flanks/poles to an ideal ellipse for a flattened crown.
  const [right, left, down, up] = sides.map((side) => quantile(side, 0.5));
  const a = (unit * rx * (right + left)) / 2,
    d = (unit * ry * (down + up)) / 2;
  const dx = (unit * rx * (right - left)) / 2,
    dy = (unit * ry * (down - up)) / 2;
  const x0 = cx + c * dx - s * dy,
    y0 = cy + s * dx + c * dy;
  const halfW = Math.hypot(a * c, d * s),
    halfH = Math.hypot(d * c, a * s);
  if (
    x0 - halfW < 1 ||
    x0 + halfW > w - 1 ||
    y0 - halfH < 1 ||
    y0 + halfH > h - 1 ||
    Math.min(a, d) < 23
  )
    return null;
  return { cx: x0, cy: y0, rx: a, ry: d, angle: roll };
}

// A smooth solid with independent diameters. Sample the colour inside the
// measured arcs so neither the background nor the stem is projected onto it.
export function fruitProfile(
  { pixels: { width: w, height: h, data }, mask },
  { cx, cy, rx, ry, angle },
) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return Array.from({ length: 96 }, (_, row) => {
    const y = (row + 0.5) / 48 - 1;
    const span = Math.sqrt(1 - y * y);
    const colors = Array.from({ length: 24 }, (_, column) => {
      const x = clamp((column + 0.5) / 12 - 1, -span * 0.94, span * 0.94);
      for (const scale of [0.97, 0.87, 0.7, 0.5, 0.2, 0]) {
        const u = Math.floor(cx + scale * (rx * x * c - ry * y * s));
        const v = Math.floor(cy + scale * (rx * x * s + ry * y * c));
        if (u < 0 || u >= w || v < 0 || v >= h || !mask[v * w + u]) continue;
        const k = 4 * (v * w + u);
        return (data[k] << 16) + (data[k + 1] << 8) + data[k + 2];
      }
      return 0x888888;
    });
    return [(1 - span) / 2, (1 + span) / 2, ...colors];
  });
}
