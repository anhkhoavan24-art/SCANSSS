// A blank ID-1 card and a box face must lie in the same plane.
// Quadrilaterals use clockwise screen order starting at the upper left.
const W = 85.6,
  H = 53.98;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const diff = (a, b) => (2 * Math.abs(a - b)) / (a + b);
const cross = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// Fit the middle of each boundary, ignoring rounded corners and isolated noise.
function fitEdge(points, limit) {
  let line;
  for (let pass = 0; pass < 3; pass++) {
    if (points.length < 9) return null;
    let sx = 0,
      sy = 0,
      sxx = 0,
      sxy = 0;
    for (const [x, y] of points) {
      sx += x;
      sy += y;
      sxx += x * x;
      sxy += x * y;
    }
    const n = points.length,
      a = (n * sxy - sx * sy) / (n * sxx - sx * sx),
      b = (sy - a * sx) / n;
    line = [a, b];
    const keep = points.filter(
      ([x, y]) => Math.abs(a * x + b - y) <= limit * (pass ? 1 : 2),
    );
    if (keep.length < n * 0.91) return null;
    if (keep.length === n) break;
    points = keep;
  }
  return line;
}
export function detectFace(mask, w, box) {
  if (!box || !mask) return null;
  const [l, t, r, b] = box.map(Math.round);
  const width = r - l,
    height = b - t;
  if (Math.min(width, height) < 40) return null;
  const top = [],
    bottom = [],
    left = [],
    right = [];
  let area = 0;
  for (let x = l; x < r; x++) {
    let a = t,
      z = b;
    while (a < b && !mask[a * w + x]) a++;
    while (z > t && !mask[(z - 1) * w + x]) z--;
    if (a >= z) continue;
    area += z - a;
    if (x > l + 0.14 * width && x < r - 0.14 * width) {
      top.push([x + 0.5, a]);
      bottom.push([x + 0.5, z]);
    }
  }
  if (area < width * height * 0.75) return null;
  for (let y = t + Math.ceil(0.14 * height); y < b - 0.14 * height; y++) {
    let a = l,
      z = r;
    while (a < r && !mask[y * w + a]) a++;
    while (z > l && !mask[y * w + z - 1]) z--;
    if (a >= z) continue;
    left.push([y + 0.5, a]);
    right.push([y + 0.5, z]);
  }
  const [T, B, L, R] = [top, bottom, left, right].map((points, i) =>
    fitEdge(points, Math.max(1.3, (i < 2 ? height : width) * 0.012)),
  );
  if ([T, B, L, R].some((line) => !line || Math.abs(line[0]) > 0.24))
    return null;
  function intersect([a, b], [c, d]) {
    const x = (d + c * b) / (1 - a * c);
    return [x, a * x + b];
  }
  const corners = [
    intersect(T, L),
    intersect(T, R),
    intersect(B, R),
    intersect(B, L),
  ];
  // Reject a partial fit extending past the selected region.
  if (
    corners.some(
      ([x, y]) =>
        x < l - width * 0.03 ||
        y < t - height * 0.03 ||
        x > r + width * 0.03 ||
        y > b + height * 0.03,
    )
  )
    return null;
  return corners;
}

function rectangle(points, minimum = 36) {
  if (points?.length !== 4) return null;
  const [a, b, c, d] = points;
  if (!(a[0] < b[0] && d[0] < c[0] && a[1] < d[1] && b[1] < c[1])) return null;
  const edges = points.map((p, i) => dist(p, points[(i + 1) % 4]));
  const skew = points.some((p, i) => {
    const cosineComplement =
      cross(p, points[(i + 1) % 4], points[(i + 3) % 4]) /
      (edges[i] * edges[(i + 3) % 4]);
    return !(cosineComplement > 0.991);
  });
  if (skew || Math.min(...edges) < minimum) return null;
  return {
    w: (edges[0] + edges[2]) / 2,
    h: (edges[1] + edges[3]) / 2,
    spread: Math.max(diff(edges[0], edges[2]), diff(edges[1], edges[3])),
  };
}

function overlaps(a, b) {
  for (const polygon of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const side = (p) => cross(polygon[i], polygon[(i + 1) % 4], p);
      if ((polygon === a ? b : a).every((p) => side(p) < 0)) return false;
    }
  }
  return true;
}

// Inverse of the projective map from the unit square onto the card.
// Reject unstable extrapolations instead of projecting across a steep view.
function cardPlane([a, b, c, d]) {
  const x = b[0] - c[0],
    y = b[1] - c[1],
    u = d[0] - c[0],
    v = d[1] - c[1];
  const ex = a[0] - b[0] + c[0] - d[0],
    ey = a[1] - b[1] + c[1] - d[1];
  const p = (ex * v - ey * u) / (x * v - y * u),
    q = (ey * x - ex * y) / (x * v - y * u);
  return ([X, Y]) => {
    const i = b[0] - a[0] + p * (b[0] - X),
      j = d[0] - a[0] + q * (d[0] - X);
    const k = b[1] - a[1] + p * (b[1] - Y),
      l = d[1] - a[1] + q * (d[1] - Y);
    return [
      (W * ((X - a[0]) * l - (Y - a[1]) * j)) / (i * l - k * j),
      (H * ((Y - a[1]) * i - (X - a[0]) * k)) / (i * l - k * j),
    ];
  };
}

export function reviewBox(photo, index, scale) {
  const {
    mask,
    pixels: { width: w, height: h },
  } = photo;
  const onCard = scale.kind === "multi" || (!index && scale.kind === "85.6");
  const face =
    photo.facePoints ||
    (photo.objectFound || photo.edited?.box
      ? detectFace(mask, w, photo.box)
      : null);
  const marker = onCard
    ? photo.cardPoints ||
      (photo.refFound ? detectFace(mask, w, photo.cardBounds) : null)
    : null;
  const valid = (q) =>
    q?.every(([x, y]) => x >= 1 && y >= 1 && x <= w - 1 && y <= h - 1);
  const result = { face, marker };
  const problem = (action, message) => ({ ...result, action, message });
  if (photo.tilt > 6)
    return problem(
      "retake",
      "Máy lệch " + photo.tilt + "°. Hãy chụp vuông góc với mặt hộp.",
    );
  const f = rectangle(face);
  if (!f || !valid(face) || f.spread > 0.05)
    return problem(
      "face",
      "Chọn đúng bốn góc của một mặt hộp. Nếu thấy nhiều mặt, hãy chụp lại thẳng hơn.",
    );
  if (
    !index &&
    scale.kind === "height" &&
    !(scale.mm >= 1 && scale.mm <= 100000)
  )
    return problem("height", "Nhập chiều cao thật của hộp theo cm.");
  let width = f.w,
    height = f.h;
  if (onCard) {
    const card = rectangle(marker);
    if (!card || !valid(marker) || card.w < Math.max(82, Math.min(w, h) * 0.14))
      return problem(
        "card",
        "Chọn đủ bốn góc thẻ 85,6 × 54 mm. Chụp gần hơn nếu thẻ quá nhỏ.",
      );
    if (card.spread > 0.043 || diff(card.w / card.h, W / H) > 0.035)
      return problem(
        "card",
        "Tỉ lệ hai cạnh chưa đúng. Dựng thẻ ngang, cùng mặt phẳng với mặt hộp. Chọn đủ bốn góc, kể cả phần bo tròn.",
      );
    if (overlaps(face, marker))
      return problem(
        "card",
        "Thẻ và mặt hộp đang chồng lên nhau. Hãy tách rời hoặc chọn lại bốn góc.",
      );
    if (
      photo.cardPoints &&
      photo.refFound &&
      photo.cardBounds &&
      photo.cardFill > 0.87
    ) {
      const [left, top, right, bottom] = photo.cardBounds;
      if (
        marker.every(
          ([x, y]) =>
            x >= left - 5 && x <= right + 5 && y >= top - 5 && y <= bottom + 5,
        ) &&
        card.w < (right - left) * 0.9
      )
        return problem(
          "card",
          "Khung xanh mới ôm một phần thẻ. Kéo ra đủ bốn góc ngoài của thẻ.",
        );
    }
    // Prefer a similarity for front-on captures with only pixel-level
    // differences. A noisy perspective estimate magnifies tiny corner errors.
    const mmPerPixel = (W / card.w + H / card.h) / 2;
    width *= mmPerPixel;
    height *= mmPerPixel;
    if (card.spread > 0.009) {
      const corrected = rectangle(face.map(cardPlane(marker)), 1);
      // Permit a larger correction only when it also straightens the box.
      const limit =
        corrected && corrected.spread < f.spread * 0.5 && f.spread > 0.01
          ? 0.08
          : 0.04;
      if (
        !corrected ||
        corrected.spread > 0.03 ||
        diff(width, corrected.w) > limit ||
        diff(height, corrected.h) > limit
      )
        return problem(
          "card",
          "Góc thẻ và mặt hộp chưa khớp. Kiểm tra các góc hoặc chụp lại, đặt thẻ ngang bằng mặt hộp.",
        );
      width = corrected.w;
      height = corrected.h;
    }
  } else if (!index && scale.kind !== "height") {
    return problem(
      "scale",
      "Chọn Thẻ ở ảnh đầu, Thẻ ở mỗi ảnh hoặc Biết chiều cao để đo hộp.",
    );
  }
  result.size = [width, height];
  return result;
}
