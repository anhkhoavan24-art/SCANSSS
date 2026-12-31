// Local selection from a tapped patch. In saturated areas compare hue and
// chroma separately from lightness so highlights do not split an object.
function colorAt(data, i) {
  const r = data[i],
    g = data[i + 1],
    b = data[i + 2];
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b);
  return [r, g, b, hi, hi - lo];
}
function patch({ data, width: w, height: h }, x, y) {
  const channels = [[], [], []];
  for (let v = Math.max(0, y - 3); v <= Math.min(h - 1, y + 3); v++)
    for (let u = Math.max(0, x - 3); u <= Math.min(w - 1, x + 3); u++)
      for (let k = 0; k < 3; k++) channels[k].push(data[(v * w + u) * 4 + k]);
  return colorAt(
    channels.map((values) => values.sort((a, b) => a - b)[values.length >> 1]),
    0,
  );
}
function hue(r, g, b, hi, c) {
  if (!c) return 0;
  return hi === r ? (g - b) / c : hi === g ? 2 + (b - r) / c : 4 + (r - g) / c;
}
export function selectObject(pixels, x, y, level = 44) {
  const { data, width: w, height: h } = pixels;
  const n = w * h;
  x = Math.round(x);
  y = Math.round(y);
  if (!(x >= 0 && x < w && y >= 0 && y < h)) return null;
  const [red, green, blue, bright, chroma] = patch(pixels, x, y);
  const saturated = chroma > 36 && chroma > bright * 0.28;
  const center = hue(red, green, blue, bright, chroma);
  const matches = new Uint8Array(n);
  const brightnessThreshold = bright * Math.max(0.18, 0.79 - level * 0.004);
  const minSat = (chroma / bright) * Math.max(0.28, 0.905 - level * 0.005);
  for (let j = 0; j < n; j++) {
    const i = j * 4,
      r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const hi = Math.max(r, g, b),
      c = hi - Math.min(r, g, b);
    if (saturated) {
      const highlight = hi > 235 && hi >= bright * 0.97 ? 0.57 : 1;
      if (
        c < Math.max(18, highlight * chroma * (0.86 - level * 0.006)) ||
        hi < brightnessThreshold ||
        c < highlight * minSat * hi
      )
        continue;
      const dh = Math.abs(hue(r, g, b, hi, c) - center);
      if (Math.min(dh, 6 - dh) < 0.12 + level * 0.0045) matches[j] = 1;
    } else if (
      Math.max(Math.abs(r - red), Math.abs(g - green), Math.abs(b - blue)) <
      level * 1.25
    )
      matches[j] = 1;
  }
  // Majority filter, then grow only the connected region under the finger.
  const mask = new Uint8Array(n),
    queue = new Int32Array(n);
  let start = -1,
    nearest = 64;
  for (let v = 1; v < h - 1; v++)
    for (let u = 1; u < w - 1; u++) {
      const i = v * w + u;
      const sum =
        matches[i - w - 1] +
        matches[i - w] +
        matches[i - w + 1] +
        matches[i - 1] +
        matches[i] +
        matches[i + 1] +
        matches[i + w - 1] +
        matches[i + w] +
        matches[i + w + 1];
      if (sum < 5) continue;
      mask[i] = 1;
      const dist = (u - x) ** 2 + (v - y) ** 2;
      if (dist < nearest) {
        start = i;
        nearest = dist;
      }
    }
  if (start === -1) return null;
  let l = w,
    t = h,
    r = 0,
    b = 0,
    end = 0;
  function add(i) {
    if (mask[i] === 1) {
      mask[i] = 2;
      queue[end++] = i;
    }
  }
  add(start);
  for (let j = 0; j < end; j++) {
    const i = queue[j],
      u = i % w,
      v = Math.floor(i / w);
    l = Math.min(l, u);
    t = Math.min(t, v);
    r = Math.max(r, u + 1);
    b = Math.max(b, v + 1);
    add(i - 1);
    add(i + 1);
    add(i - w);
    add(i + w);
  }
  if (
    end < Math.max(256, n * 0.001) ||
    end > n * 0.82 ||
    r - l < 20 ||
    b - t < 20 ||
    l < 2 ||
    t < 2 ||
    r >= w - 1 ||
    b >= h - 1
  )
    return null;
  for (let i = 0; i < n; i++) mask[i] = +(mask[i] === 2);
  // Fill only small enclosed specks. Keep openings such as handles.
  const limit = Math.max(9, Math.floor(end * 0.003));
  const visited = mask.slice();
  function visit(i) {
    if (!visited[i]) {
      visited[i] = 1;
      queue[end++] = i;
    }
  }
  for (let v = t; v < b; v++)
    for (let u = l; u < r; u++) {
      const i = v * w + u;
      if (visited[i]) continue;
      end = 0;
      let edge = false;
      visit(i);
      for (let j = 0; j < end; j++) {
        const a = queue[j],
          x = a % w,
          y = Math.floor(a / w);
        if (x === l || x === r - 1 || y === t || y === b - 1) edge = true;
        if (x > l) visit(a - 1);
        if (x < r - 1) visit(a + 1);
        if (y > t) visit(a - w);
        if (y < b - 1) visit(a + w);
      }
      if (!edge && end <= limit)
        for (let j = 0; j < end; j++) mask[queue[j]] = 1;
    }
  return { mask, box: [l, t, r, b], objectFound: true, seed: [x, y] };
}

// On busy backgrounds look for a large, distinct coloured region near
// the centre. Never turn a random object near the edge into a scale marker.
export function busyScene(pixels, base) {
  const { width: w, height: h, data } = pixels;
  let ring = 0,
    marked = 0;
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4) {
      if (x >= w * 0.04 && x < w * 0.96 && y >= h * 0.04 && y < h * 0.96)
        continue;
      marked += base.mask[y * w + x];
      ring++;
    }
  if (marked < ring * 0.19) return base;
  const candidates = [];
  for (let y = 0.2; y < 0.84; y += 0.08)
    for (let x = 0.18; x < 0.86; x += 0.08) {
      const u = Math.floor(w * x),
        v = Math.floor(h * y);
      const [, , , hi, c] = patch(pixels, u, v);
      if (c > 55 && c > hi * 0.38)
        candidates.push([u, v, c - 160 * Math.hypot(x - 0.5, y - 0.5)]);
    }
  candidates.sort((a, b) => b[2] - a[2]);
  const uncertain = {
    ...base,
    refFound: false,
    found: false,
    objectFound: false,
    clutter: true,
  };
  for (const [x, y] of candidates.slice(0, 2)) {
    const selected = selectObject(pixels, x, y);
    if (selected) {
      const [l, t, r, b] = selected.box;
      if ((r - l) * (b - t) > w * h * 0.04)
        return { ...uncertain, ...selected };
    }
  }
  return uncertain;
}
