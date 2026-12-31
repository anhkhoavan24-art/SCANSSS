import * as T from "three";
import { clamp } from "./measure.js";

// For rounded solids only. The horizontal extents of each ring come from
// the two upright views. Missing surfaces are estimated by elliptical sections.
export function roundSurface({ profiles, dims: [w, d, h] }) {
  const [front, side] = profiles;
  const sections = 96,
    steps = 96,
    points = [],
    colors = [],
    indices = [];
  const pixel = (row, u) =>
    new T.Color(row[2 + clamp(Math.floor(u * 24), 0, 23)]);
  function bounds(rows, i) {
    const extent = (k) =>
      (rows[clamp(i - 2, 0, 95)][k] +
        4 * rows[clamp(i - 1, 0, 95)][k] +
        6 * rows[i][k] +
        4 * rows[clamp(i + 1, 0, 95)][k] +
        rows[clamp(i + 2, 0, 95)][k]) /
      16;
    const left = extent(0),
      right = extent(1);
    return [(left + right) / 2, (right - left) / 2];
  }
  const color = new T.Color();
  for (let i = 0; i < sections; i++) {
    const [cx, rx] = bounds(front, i),
      [cz, rz] = bounds(side, i);
    const y = 0.5 - (i + 0.5) / sections;
    for (let j = 0; j < steps; j++) {
      const angle = (2 * Math.PI * j) / steps,
        c = Math.cos(angle),
        s = Math.sin(angle);
      const u = cx + rx * c,
        v = cz + rz * s;
      points.push(u - 0.5, y, 0.5 - v);
      color.copy(pixel(front[i], u)).lerp(pixel(side[i], v), c * c);
      colors.push(color.r, color.g, color.b);
      if (i) {
        const a = (i - 1) * steps + j,
          b = (i - 1) * steps + ((j + 1) % steps);
        indices.push(a, a + steps, b, b, a + steps, b + steps);
      }
    }
  }
  for (const i of [0, sections - 1]) {
    const center = points.length / 3;
    points.push(
      bounds(front, i)[0] - 0.5,
      i ? -0.5 : 0.5,
      0.5 - bounds(side, i)[0],
    );
    color.copy(pixel(front[i], 0.5)).lerp(pixel(side[i], 0.5), 0.5);
    colors.push(color.r, color.g, color.b);
    for (let j = 0; j < steps; j++) {
      const a = i * steps + j,
        b = i * steps + ((j + 1) % steps);
      if (i) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.center();
  geometry.computeBoundingBox();
  const span = geometry.boundingBox.getSize(new T.Vector3());
  geometry.scale(w / span.x, h / span.y, d / span.z);
  geometry.computeVertexNormals();
  return new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
  );
}
