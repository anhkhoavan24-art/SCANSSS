import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Quaternion, Vector3 } from "three";
import { readModel, parseGLB } from "../src/import.js";
import { alignModel } from "../src/align.js";

// Two indexed boxes under a scaled, rotated parent. The embedded texture
// intentionally has no valid image data, as it must never be decoded.
export function fixture(external = false) {
  const geo = new BoxGeometry(0.1, 0.08, 0.06);
  const pos = new Float32Array([...geo.attributes.position.array, 2, 3, 4]),
    idx = geo.index.array;
  const rotation = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 6)
    .toArray();
  const size = pos.byteLength + idx.byteLength;
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { children: [1, 2], scale: [2, 1, 1], rotation },
      { mesh: 0 },
      { mesh: 0, translation: [0.1, 0, 0] },
    ],
    meshes: [
      {
        primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }],
      },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }],
    images: [{ bufferView: 0, mimeType: "image/png" }],
    buffers: [{ byteLength: size, ...(external ? { uri: "model.bin" } : {}) }],
    bufferViews: [
      { buffer: 0, byteLength: pos.byteLength },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: pos.length / 3,
        type: "VEC3",
        min: [-0.05, -0.04, -0.03],
        max: [0.05, 0.04, 0.03],
      },
      { bufferView: 1, componentType: 5123, count: idx.length, type: "SCALAR" },
    ],
  };
  const str = JSON.stringify(json),
    meta = new TextEncoder().encode(str.padEnd(Math.ceil(str.length / 4) * 4));
  const buf = new ArrayBuffer(28 + meta.length + size);
  new Uint32Array(buf, 0, 5).set([
    0x46546c67,
    2,
    buf.byteLength,
    meta.length,
    0x4e4f534a,
  ]);
  new Uint8Array(buf, 20, meta.length).set(meta);
  new Uint32Array(buf, 20 + meta.length, 2).set([size, 0x004e4942]);
  new Float32Array(buf, 28 + meta.length, pos.length).set(pos);
  new Uint16Array(buf, 28 + meta.length + pos.byteLength, idx.length).set(idx);
  return buf;
}
test("GLB applies scene transforms, auto-converts metres, aligns yaw, and allows undo", async () => {
  const file = new File([fixture()], "iphone.GLB");
  const original = await readModel(file, 1, true);
  assert.equal(original.geometry.index.count, 72);
  assert.equal(original.geometry.attributes.position.count, 48);
  assert.ok(Math.abs(original.dims[2] - 80) < 0.001);
  assert.ok(original.dims[1] > 200);
  const aligned = alignModel(original);
  for (const [i, value] of [400, 60, 80].entries())
    assert.ok(Math.abs(aligned.dims[i] - value) < 0.001);
  assert.equal(alignModel(aligned), original);
});
test("reject external geometry, truncated and oversized GLB before reading resources", async () => {
  await assert.rejects(parseGLB(fixture(true), "external.glb"), /nhúng/);
  await assert.rejects(parseGLB(fixture().slice(0, 100), "broken.glb"), /GLB/);
  await assert.rejects(
    readModel({ name: "large.glb", size: 26 * 1024 ** 2 }),
    /25 MB/,
  );
});
