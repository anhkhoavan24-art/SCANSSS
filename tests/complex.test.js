import test from "node:test";
import assert from "node:assert/strict";
import {
  analyse,
  checkView,
  reconstruct,
  occupied,
  N,
} from "../src/measure.js";
import { hull } from "../src/geometry.js";
import { Box3, Vector3, Raycaster } from "three";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { parseScan, fileModel } from "../src/import.js";

const mask = (fn) =>
  Array.from({ length: N * N }, (_, i) => +fn(i % N, Math.floor(i / N))).join(
    "",
  );
const front = {
  size: [150, 120],
  silhouette: mask((x, y) => !(x > 40 && x < 55 && y > 15 && y < 45)),
};
const side = { size: [90, 120], silhouette: mask(() => true) };
const top = {
  size: [150, 90],
  silhouette: mask((x, y) => x < 40 || Math.abs(y - 30) < 6),
};
test("three masks retain handle aperture and remove excess thickness", () => {
  const model = reconstruct([front, side, top]);
  assert.equal(occupied(model.silhouettes, 45, 30, 30), false);
  assert.equal(occupied(model.silhouettes, 45, 55, 30), true);
  assert.equal(occupied(model.silhouettes, 45, 55, 8), false);
  const mesh = hull(model);
  const box = new Box3().setFromObject(mesh);
  assert.deepEqual(box.getSize(new Vector3()).toArray(), [150, 120, 90]);
  const hit = new Raycaster(new Vector3(45, 0, 200), new Vector3(0, 0, -1));
  assert.equal(hit.intersectObject(mesh).length, 0);
  const bytes = new STLExporter().parse(mesh, { binary: true });
  const file = parseScan(bytes.buffer, "object.stl");
  assert.deepEqual(file.original, [150, 90, 120]);
});
test("a single moved reference marker cannot validate a missed object", () => {
  const input = {
    box: [20, 40, 310, 240],
    line: [100, 300, 250, 300],
    pixels: { width: 500, height: 500 },
  };
  assert.match(checkView(input, 85.6, { line: true }, []), /Khoanh lại vật/);
  assert.match(
    checkView({ ...input, objectFound: true }, 85.6, {}, []),
    /Đặt lại thước/,
  );
  assert.match(
    checkView(
      {
        ...input,
        refFound: true,
        objectFound: true,
        cardRatio: 1.42,
        cardFill: 0.94,
      },
      85.6,
      {},
      [],
    ),
    /nghiêng/,
  );
  assert.equal(checkView(input, 85.6, { box: true, line: true }, []), "");
});
test("block inconsistent heights and rotated top images", () => {
  assert.throws(() => reconstruct([front, { ...side, size: [90, 150] }]), /5%/);
  assert.throws(
    () => reconstruct([front, side, { ...top, size: [90, 150] }]),
    /5%/,
  );
});
test("read point cloud in metres and correctly map Z-up to height", () => {
  const ply = [
    "ply",
    "format ascii 1.0",
    "element vertex 4",
    "property float x",
    "property float y",
    "property float z",
    "end_header",
    "0 0 0",
    "1 0 0",
    "1 2 0",
    "1 2 3",
    "",
  ].join("\n");
  const scan = parseScan(new TextEncoder().encode(ply).buffer, "test.ply");
  assert.ok(scan.pointsOnly);
  const model = fileModel(scan, 1000, true);
  assert.deepEqual(model.dims, [1000, 2000, 3000]);
  assert.ok(hull(model).isPoints);
  assert.throws(() => parseScan(new ArrayBuffer(2), "bad.ply"));
});
test("lighting gradient around a contrasting object and a separate card", () => {
  const w = 500,
    data = new Uint8Array(4 * w * w);
  for (let i = 0; i < w * w; i++) {
    const x = i % w,
      y = Math.floor(i / w),
      light = 165 + Math.floor((75 * x) / w);
    const foreground =
      (x >= 100 && x < 400 && y >= 50 && y < 250) ||
      (x >= 170 && x < 330 && y >= 320 && y < 421);
    data.fill(foreground ? 32 : light, i * 4, i * 4 + 3);
  }
  const result = analyse({ width: w, height: w, data });
  assert.deepEqual(result.box, [100, 50, 400, 250]);
  assert.equal(result.found, true);
});


test("a horizontal card beside a tall object can calibrate a real camera layout", () => {
  const data = new Uint8ClampedArray(600*600*4).fill(245);
  for(let y=45;y<510;y++) data.fill(22,4*(600*y+40),4*(600*y+306));
  for(let y=350;y<458;y++) data.fill(92,4*(600*y+375),4*(600*y+546));
  const a=analyse({width:600,height:600,data});
  assert.deepEqual(a.box,[40,45,306,510]);
  assert.deepEqual(a.line,[375,404,546,404]);
  assert.equal(a.found,true);
});
