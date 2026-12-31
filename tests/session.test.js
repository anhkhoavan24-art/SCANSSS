import test from "node:test";
import assert from "node:assert/strict";
import { recordShot, estimate, reviewPhoto } from "../src/session.js";
import { analyse } from "../src/measure.js";

function shot(w, h, card = false) {
  const data = new Uint8ClampedArray(400 * 400 * 4).fill(240);
  for (let i = 40; i < h + 40; i++)
    data.fill(40, 4 * (400 * i + 40), 4 * (400 * i + 40 + w));
  if (card)
    for (let i = 300; i < 363; i++)
      data.fill(60, 4 * (400 * i + 100), 4 * (400 * i + 200));
  const pixels = { data, width: 400, height: 400 };
  return { pixels, ...analyse(pixels), edited: {} };
}
const known = { kind: "height", mm: 125 },
  reference = { kind: "85.6", mm: 85.6 };

test("advance after every capture even on a blank frame, then offer a manual bounding box", () => {
  const blank = shot(0, 0);
  const first = recordShot([], 0, blank);
  assert.equal(first.index, 1);
  assert.equal(first.review, false);
  const side = recordShot(first.shots, 1, shot(80, 150));
  assert.equal(side.index, 2);
  assert.equal(side.review, false);
  const full = recordShot(side.shots, 2, shot(100, 80));
  assert.equal(full.review, true);
  assert.equal(full.shots[0], blank);
  assert.equal(estimate(full.shots, known).action, "box");
  const marked = { ...blank, edited: { box: true }, box: [40, 40, 140, 190] };
  const fixed = estimate([marked, ...side.shots.slice(1)], known);
  assert.ok(fixed.warning);
  assert.ok(!fixed.model.silhouettes);
  assert.equal(fixed.model.dims[2], 125);
});
test("one reference on the front scales all three orthogonal pictures at different distances", () => {
  const shots = [shot(200, 100, true), shot(60, 120), shot(240, 60)];
  const { model } = estimate(shots, reference);
  assert.deepEqual(model.dims, [171.2, 42.8, 85.6]);
  assert.equal(model.crossCheck, 0);
  assert.equal(model.silhouettes.length, 3);
});
test("without a card, use measured height and two views without inventing a consistency score", () => {
  const shots = [shot(180, 120), shot(80, 160)];
  assert.equal(estimate(shots, reference).action, "line");
  assert.equal(estimate(shots, { kind: "height", mm: 0 }).action, "height");
  const { model } = estimate(shots, known);
  assert.deepEqual(model.dims, [187.5, 62.5, 125]);
  assert.equal(model.crossCheck, null);
  assert.equal(model.silhouettes.length, 2);
});
test("a rotated top view can be discarded while retaining front and side", () => {
  const shots = [shot(180, 120), shot(80, 160), shot(50, 150)];
  const { model, index, warning } = estimate(shots, known);
  assert.equal(index, 2);
  assert.match(warning, /lệch/);
  assert.ok(!model.silhouettes);
  assert.equal(estimate(shots.slice(0, 2), known).model.silhouettes.length, 2);
});
test("short marker, missing dimensions or unfinished frame can be corrected", () => {
  const photo = shot(120, 120);
  assert.equal(
    reviewPhoto(
      { ...photo, line: [5, 5, 5, 5], edited: { line: true } },
      0,
      reference,
    ).action,
    "line",
  );
  assert.equal(
    reviewPhoto(photo, 0, { kind: "custom", mm: NaN }).action,
    "length",
  );
  assert.equal(
    reviewPhoto({ ...photo, box: [45, 45, 50, 50] }, 1, known).action,
    "box",
  );
});
