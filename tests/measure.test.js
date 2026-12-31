import test from "node:test";
import assert from "node:assert/strict";
import { analyse, measure, profile, combine } from "../src/measure.js";
function fixture(side = false) {
  const width = 600,
    height = 600,
    data = new Uint8ClampedArray(4 * width * height).fill(255);
  function rect(x, y, w, h) {
    for (let j = y; j < y + h; j++)
      data.fill(0, (j * width + x) * 4, (j * width + x + w) * 4);
  }
  rect(80, 50, side ? 120 : 360, 300);
  rect(160, 400, 171, 108);
  return { width, height, data };
}
test("calibrated views produce correct dimensions on a flat synthetic background", () => {
  const views = [false, true].map((side) => {
    const image = fixture(side),
      a = analyse(image);
    assert.ok(a.found);
    const rows = profile(image, a.mask, a.box);
    assert.equal(rows.length, 96);
    return { rows, size: measure(a, 85.5) };
  });
  const result = combine(...views);
  assert.deepEqual(result.dims, [180, 60, 150]);
  assert.equal(result.mismatch, 0);
});
test("reject invalid reference, track inconsistency", () => {
  assert.throws(() =>
    measure({ box: [1, 1, 21, 21], line: [1, 1, 2, 1] }, 85.6),
  );
  assert.ok(combine({ size: [12, 40] }, { size: [24, 50] }).mismatch > 20);
  assert.deepEqual(
    measure({ box: [0, 0, 200, 300], line: [0, 0, 30, 40] }, 25),
    [100, 150],
  );
});
test("no detected silhouette for blank images", () => {
  const img = fixture();
  img.data.fill(255);
  const a = analyse(img);
  assert.equal(a.found, false);
  assert.equal(profile(img, a.mask, a.box), null);
});
