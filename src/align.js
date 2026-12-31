import { Vector3 } from "three";

// Search only yaw, preserving the vertical axis supplied by the scanner.
// Use a sample for the search, then measure every vertex of the chosen fit.
export function alignModel(model) {
  if (model.originalPose) return model.originalPose;
  const p = model.geometry.getAttribute("position");
  const step = Math.max(1, Math.ceil(p.count / 20000));
  let best = Infinity,
    angle = 0;
  function test(deg) {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    let l = Infinity,
      r = -Infinity,
      b = Infinity,
      t = -Infinity;
    for (let i = 0; i < p.count; i += step) {
      const x = p.getX(i),
        z = p.getZ(i);
      const u = x * c + z * s,
        v = z * c - x * s;
      l = Math.min(l, u);
      r = Math.max(r, u);
      b = Math.min(b, v);
      t = Math.max(t, v);
    }
    const area = (r - l) * (t - b);
    if (area < best * (1 - 1e-8)) {
      angle = deg;
      best = area;
    }
  }
  test(0);
  for (let i = -45; i < 45; i++) test(i);
  const coarse = angle;
  for (let i = -20; i <= 20; i++) test(coarse + i * 0.05);
  const geometry = model.geometry.clone();
  geometry.rotateY((angle * Math.PI) / 180);
  geometry.computeBoundingBox();
  const { x, y, z } = geometry.boundingBox.getSize(new Vector3());
  if (x * z >= model.dims[0] * model.dims[1]) {
    geometry.dispose();
    return { ...model, originalPose: model, angle: 0 };
  }
  geometry.center();
  return { ...model, originalPose: model, angle, geometry, dims: [x, z, y] };
}
