import test from "node:test";
import assert from "node:assert/strict";
import { hull } from "../src/geometry.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { Box3, Vector3 } from "three";
test("millimetre mesh is closed and exported with all triangles", () => {
  const rows = Array.from({ length: 96 }, (_, i) => [
    0,
    1 - Math.abs(i - 48) / 192,
    ...Array(24).fill(0xaabbcc),
  ]);
  const mesh = hull({ dims: [150, 75, 115], profiles: [rows, rows] });
  const size = new Box3().setFromObject(mesh).getSize(new Vector3());
  assert.deepEqual(size.toArray(), [150, 115, 75]);
  const p = mesh.geometry.getAttribute("position"),
    edges = new Set();
  const key = (i) =>
    new Vector3().fromBufferAttribute(p, i).toArray().join(",");
  for (let i = 0; i < p.count; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = key(i + j),
        b = key(i + ((j + 1) % 3));
      if (!edges.delete(b + ">" + a)) {
        assert.ok(!edges.has(a + ">" + b));
        edges.add(a + ">" + b);
      }
    }
  assert.equal(edges.size, 0);
  const stl = new STLExporter().parse(mesh, { binary: true });
  assert.equal(stl.getUint32(80, true), p.count / 3);
  assert.equal(stl.byteLength, 84 + (50 * p.count) / 3);
});
