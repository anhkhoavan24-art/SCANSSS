import * as T from "three";
import { MarchingCubes } from "three/addons/objects/MarchingCubes.js";
import { N, occupied, clamp } from "./measure.js";

export function surface({ silhouettes, dims: [w, d, h], profiles }) {
  const material = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.83,
  });
  const field = new MarchingCubes(N + 4, material, false, false, 115000);
  field.isolation = 0.5;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (occupied(silhouettes, x, y, z))
          field.setCell(x + 2, y + 2, z + 2, 1);
      }
  // A narrow separable filter interpolates the binary steps before meshing.
  // Keep a padded border and preserve thin walls along any single axis.
  const size = N + 4,
    tmp = new Float32Array(field.field.length);
  for (const stride of [1, size, size * size]) {
    const a = field.field;
    for (let i = stride; i < a.length - stride; i++)
      tmp[i] = a[i] * 0.62 + (a[i - stride] + a[i + stride]) * 0.19;
    a.set(tmp);
    tmp.fill(0);
  }
  field.update();
  if (field.count > field.positionArray.length / 3 || !field.count) {
    field.geometry.dispose();
    material.dispose();
    throw Error("Đường viền quá nhiễu. Đổi nền rồi chụp lại.");
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    "position",
    new T.BufferAttribute(field.positionArray.slice(0, field.count * 3), 3),
  );
  geometry.setAttribute(
    "normal",
    new T.BufferAttribute(field.normalArray.slice(0, field.count * 3), 3),
  );
  field.geometry.dispose();
  geometry.center();
  geometry.computeBoundingBox();
  const span = geometry.boundingBox.getSize(new T.Vector3());
  geometry.scale(w / span.x, h / span.y, d / span.z);
  const p = geometry.attributes.position,
    normal = geometry.attributes.normal;
  const colors = new Float32Array(p.count * 3),
    color = new T.Color();
  function pick(face, u, v) {
    const rows = profiles?.[face];
    if (!rows) return 0x677683;
    const row = rows[clamp(Math.floor(v * 96), 0, 95)];
    return row[2 + clamp(Math.floor(u * 24), 0, 23)];
  }
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(normal.getX(i)),
      ny = Math.abs(normal.getY(i)),
      nz = Math.abs(normal.getZ(i));
    const x = 0.5 + p.getX(i) / w,
      y = 0.5 - p.getY(i) / h,
      z = 0.5 + p.getZ(i) / d;
    const rgb =
      profiles[2] && ny > nx && ny > nz
        ? pick(2, x, z)
        : nx > nz
          ? pick(1, 1 - z, y)
          : pick(0, x, y);
    color.setHex(rgb).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  return new T.Mesh(geometry, material);
}
