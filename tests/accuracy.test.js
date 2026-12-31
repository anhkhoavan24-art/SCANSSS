import test from "node:test";
import assert from "node:assert/strict";
import { analyse, profile } from "../src/measure.js";
import { busyScene, selectObject } from "../src/select.js";
import { estimate, withMeasurements, reviewPhoto } from "../src/session.js";
import { hull } from "../src/geometry.js";
import { Box3, Vector3 } from "three";

function sample(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set(fn(x, y), 4 * (w * y + x));
  return { data, width: w, height: h };
}
test("a bright fruit against clutter is selected without stem, isolated colour or backdrop", () => {
  const p = sample(420, 480, (x, y) => {
    if (((x - 190) / 118) ** 2 + ((y - 269) / 74) ** 2 <= 1)
      return x < 180 ? [220, 75, 8] : [250, 98, 10];
    if (x > 182 && x < 200 && y >= 150 && y < 200) return [78, 98, 28];
    if (x > 320 && x < 350 && y > 180 && y < 242) return [229, 86, 7];
    return y < 100 ? [22, 27, 31] : y > 354 ? [162, 86, 52] : [213, 216, 221];
  });
  const auto = busyScene(p, analyse(p));
  assert.ok(auto.seed);
  assert.equal(auto.refFound, false);
  for (const m of [auto, selectObject(p, 181, 261)]) {
    assert.deepEqual(m.box, [73, 196, 308, 343]);
    assert.equal(m.mask[160 * 420 + 191], 0);
    assert.equal(m.mask[196 * 420 + 332], 0);
    assert.equal(m.mask[275 * 420 + 128], 1);
    const rows = profile(p, m.mask, m.box);
    assert.ok(
      rows.every((row) =>
        row.slice(2).every((v) => v === 0xdc4b08 || v === 0xfa620a),
      ),
    );
  }
});
test("selection preserves a handle aperture, rejects a background tap and works on blue", () => {
  const p = sample(240, 240, (x, y) => {
    const d = Math.hypot(x - 120, y - 120);
    return d > 35 && d < 85 ? [30, 50, 201] : [230, 230, 230];
  });
  const m = selectObject(p, 60, 120);
  assert.equal(m.mask[120 * 240 + 120], 0);
  assert.equal(m.mask[120 * 240 + 65], 1);
  assert.equal(selectObject(p, 10, 15), null);
});
function shot(w, h, scale = 2) {
  const width = 400,
    height = 400,
    side = 85.6 * scale;
  const p = sample(width, height, (x, y) =>
    x >= 55 && x < 55 + w * scale && y >= 50 && y < 50 + h * scale
      ? [42, 50, 62]
      : [225, 225, 225],
  );
  return {
    pixels: p,
    ...analyse(p),
    edited: { line: true },
    line: [35, 325, 35 + side, 325],
  };
}
test("three separate references recover a flattened object at three camera distances", () => {
  const shots = [shot(72, 40, 3), shot(70, 40, 2), shot(72, 70, 1.5)];
  const answer = estimate(shots, { kind: "multi", mm: 85.6 });
  assert.deepEqual(answer.model.dims.map(Math.round), [72, 70, 40]);
  assert.equal(answer.model.checks.length, 3);
  assert.ok(answer.model.checks.every((c) => c.pct < 0.001));
  const bad = { ...shots[1], line: [35, 325, 35 + 85.6 * 1.6, 325] };
  const issue = estimate([shots[0], bad, shots[2]], {
    kind: "multi",
    mm: 85.6,
  });
  assert.equal(issue.action, "conflict");
  assert.equal(issue.index, 1);
  assert.equal(issue.model, undefined);
  assert.equal(
    reviewPhoto({ ...bad, edited: {} }, 1, { kind: "multi", mm: 85.6 }).action,
    "line",
  );
});
test("9.8 percent aspect disagreement never produces a three-view mesh", () => {
  const m = estimate([shot(62, 60), shot(60, 60), shot(68.5, 60)], {
    kind: "height",
    mm: 60,
  });
  assert.ok(m.model.crossCheck > 9.7 && m.model.crossCheck < 10);
  assert.ok(m.warning);
  assert.ok(!m.model.silhouettes);
});
test("independent measurements never rescale the missing axis or replace original data", () => {
  const base = estimate([shot(62, 60), shot(60, 60)], {
    kind: "height",
    mm: 60,
  }).model;
  const adjusted = withMeasurements(base, [null, 70, 40]);
  assert.equal(adjusted.dims[0], base.dims[0]);
  assert.deepEqual(
    base.dims.map((n) => +n.toFixed(8)),
    [62, 60, 60],
  );
  assert.deepEqual(
    adjusted.dims.map((n) => +n.toFixed(8)),
    [62, 70, 40],
  );
  assert.deepEqual(
    adjusted.originalDims.map((n) => +n.toFixed(8)),
    [62, 60, 60],
  );
  assert.deepEqual(
    new Box3()
      .setFromObject(hull(adjusted))
      .getSize(new Vector3())
      .toArray()
      .map(Math.round),
    [62, 40, 70],
  );
  const again = withMeasurements(adjusted, [null, null, 41]);
  assert.deepEqual(
    again.dims.map((n) => +n.toFixed(8)),
    [62, 60, 41],
  );
  assert.throws(() => withMeasurements(base, [null, NaN, 40]));
});
test("a cross-section missing from another image cannot be stretched into a full model", () => {
  const front = shot(60, 60);
  for (let i = 0; i < front.mask.length; i++) {
    const x = i % 400,
      y = Math.floor(i / 400);
    if (x > 60 && y > 60 && y < 100) front.mask[i] = 0;
  }
  const side = shot(60, 60);
  for (let y = 60; y < 96; y++) side.mask.fill(0, 400 * y, 400 * y + 400);
  const m = estimate([front, side], { kind: "height", mm: 60 });
  assert.ok(m.warning);
  assert.ok(!m.model.silhouettes);
});

test("round mode follows the upright silhouettes and keeps all dimensions with a closed surface", () => {
  const oval = (a, b) => {
    const pixels = sample(400, 400, (x, y) =>
      ((x - 200) / a) ** 2 + ((y - 200) / b) ** 2 < 1
        ? [220, 98, 21]
        : [246, 246, 246],
    );
    return { pixels, ...analyse(pixels), edited: {} };
  };
  const { model } = estimate([oval(130, 80), oval(119, 80), oval(130, 119)], {
    kind: "height",
    mm: 40,
  });
  assert.ok(model.silhouettes);
  const mesh = hull({ ...model, rounded: true });
  const dims = new Box3().setFromObject(mesh).getSize(new Vector3());
  assert.ok(
    Math.abs(dims.x - model.dims[0]) < 0.001 &&
      Math.abs(dims.z - model.dims[1]) < 0.001 &&
      Math.abs(dims.y - 40) < 0.001,
  );
  const {
    index,
    attributes: { position, normal },
  } = mesh.geometry;
  assert.ok(normal.getX(48 * 96) > 0.97);
  assert.ok(position.getX(48 * 96) > position.getX(5 * 96) * 1.5);
  const edges = new Map();
  for (let i = 0; i < index.count; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j),
        b = index.getX(i + ((j + 1) % 3));
      const key = Math.min(a, b) * position.count + Math.max(a, b);
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  assert.ok([...edges.values()].every((n) => n === 2));
});
