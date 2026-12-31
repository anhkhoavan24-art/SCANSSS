import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3 } from "three";
import { analyse } from "../src/measure.js";
import { estimate, reviewPhoto } from "../src/session.js";
import { hull } from "../src/geometry.js";
import { fitFruit } from "../src/fruit.js";

const first = { kind: "85.6", mm: 85.6, box: true };
const multi = { kind: "multi", mm: 85.6, box: true };
const known = { kind: "height", mm: 40, box: true };
const quad = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
function scene(object, card = false) {
  const width = 920,
    height = 540,
    data = new Uint8ClampedArray(width * height * 4).fill(238);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (object(x + 0.5, y + 0.5)) data.set([235, 108, 23, 255], i);
      if (card && x >= 450 && x < 878 && y >= 145 && y < 415)
        data.set([20, 65, 167, 255], i);
    }
  const pixels = { width, height, data };
  return { pixels, ...analyse(pixels, 44, card), edited: {} };
}
function box(w, h, card = false) {
  return scene(
    (x, y) => x >= 60 && x < 60 + w && y >= 140 && y < 140 + h,
    card,
  );
}
function close(actual, expected, tolerance) {
  for (let i = 0; i < 3; i++)
    assert.ok(
      Math.abs(actual[i] - expected[i]) < tolerance,
      actual + " vs " + expected,
    );
}
function meshSize(model) {
  const mesh = hull(model);
  const { x, y, z } = new Box3().setFromObject(mesh).getSize(new Vector3());
  mesh.geometry.dispose();
  mesh.material.dispose();
  return [x, z, y];
}
test("50 x 50 x 40 mm box with one side-by-side card and two separate image scales", () => {
  const front = box(250, 200, true),
    side = box(185, 148);
  const { model } = estimate([front, side], first);
  assert.ok(model.boxMode);
  close(model.dims, [50, 50, 40], 0.03);
  close(meshSize(model), model.dims, 0.001);
  // A two-point mark on only 54 mm of the long edge cannot set the scale.
  const short = {
    ...front,
    line: [456, 145, 726, 145],
    edited: { line: true },
  };
  assert.equal(reviewPhoto(short, 0, { ...first, box: false }).action, "line");
  close(estimate([short, side], first).model.dims, [50, 50, 40], 0.03);
});
test("box calibration rejects partial, portrait, misplaced and strongly skewed cards", () => {
  const front = box(250, 200, true),
    side = box(200, 160);
  for (const cardPoints of [
    quad(450, 145, 270, 270),
    quad(501, 180, 270, 170),
    quad(450, 30, 270, 428),
    quad(85, 120, 428, 270),
    [
      [450, 145],
      [865, 165],
      [820, 415],
      [450, 415],
    ],
  ]) {
    const attempt = estimate([{ ...front, cardPoints }, side], first);
    assert.equal(attempt.action, "card");
    assert.ok(!attempt.model);
  }
  assert.equal(estimate([box(250, 200), side], first).action, "card");
  assert.equal(
    estimate([front, { ...side, tilt: 15 }], first).action,
    "retake",
  );
});
test("calibrate a box under mild perspective in a common plane and reject a conflicting second card", () => {
  const front = box(250, 200, true),
    side = box(180, 160);
  const project = ([x, y]) => [
    425 + (x * 4) / (1 + 0.00032 * x),
    255 + (y * 4) / (1 + 0.00032 * x),
  ];
  const cardPoints = quad(9, -26, 85.6, 53.98).map(project),
    facePoints = quad(-74, -19, 50, 40).map(project);
  const image = scene((u, v) => {
    const divisor = 4 - 0.00032 * (u - 425);
    const x = (u - 425) / divisor,
      y = (v - 255) / divisor;
    return (
      (x >= 9 && x < 94.6 && y >= -26 && y < 27.98) ||
      (x >= -74 && x < -24 && y >= -19 && y < 21)
    );
  });
  const tilted = { pixels: image.pixels, ...analyse(image.pixels), edited: {} };
  assert.ok(tilted.refFound);
  close(estimate([tilted, side], first).model.dims, [50, 45, 40], 0.6);
  const { model } = estimate(
    [{ ...tilted, cardPoints, facePoints }, side],
    first,
  );
  close(model.dims, [50, 45, 40], 0.01);
  assert.equal(
    estimate([front, box(250, 230, true)], multi).action,
    "conflict",
  );
  close(
    estimate([front, box(225, 200, true), box(250, 225, true)], multi).model
      .dims,
    [50, 45, 40],
    0.03,
  );
  close(estimate([front, side], known).model.dims, [50, 45, 40], 0.01);
});
function oval(width, height, degrees, stem = false, card = false) {
  const a = (degrees * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return scene((x, y) => {
    const u = c * (x - 215) + s * (y - 258),
      v = c * (y - 258) - s * (x - 215);
    return (
      ((u * 2) / width) ** 2 + ((v * 2) / height) ** 2 <= 1 ||
      (stem && Math.abs(u) < 5 && v < -height / 2 + 2 && v > -height / 2 - 37)
    );
  }, card);
}
test("70 x 40 mm flattened fruit, rotated in the frame with a thin stem and independent side diameter", () => {
  const front = oval(350, 200, 24, true, true),
    side = oval(264, 160, -14, true);
  const { model } = estimate([front, side], {
    kind: "85.6",
    mm: 85.6,
    fruit: true,
  });
  assert.ok(model?.fruit);
  close(model.dims, [70, 66, 40], 0.55);
  close(meshSize(model), model.dims, 0.002);
  close(
    estimate([front, side], { ...known, box: false, fruit: true }).model.dims,
    [70, 66, 40],
    0.55,
  );
  assert.ok(
    Math.abs(
      estimate([front, side], { kind: "height", mm: 40 }).model.dims[0] - 70,
    ) > 4,
  );
});
test("top-down fruit retains image axes, and a rectangle or badly clipped mask cannot become a fruit", () => {
  const scale = { kind: "height", mm: 40, fruit: true };
  const front = oval(300, 200, 0),
    side = oval(330, 200, 0);
  const top = oval(300, 330, 0);
  close(estimate([front, side, top], scale).model.dims, [60, 66, 40], 0.5);
  assert.equal(fitFruit(box(220, 160)), null);
  assert.equal(reviewPhoto({ ...front, tilt: 12 }, 0, scale).action, "retake");
  assert.equal(
    reviewPhoto({ ...front, box: [100, 168, 133, 260] }, 0, scale).action,
    "select",
  );
});
