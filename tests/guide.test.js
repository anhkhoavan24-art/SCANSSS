import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cameraTilt } from "../src/level.js";
import {
  steps,
  stepAt,
  stepLength,
  spokenStep,
  vietnameseVoice,
} from "../src/tutorial.js";
import { estimate } from "../src/session.js";
import { analyse } from "../src/measure.js";

test("Tilt is relative to the horizon for the first two views and to the table for the last", () => {
  assert.equal(cameraTilt(90, 0), 0);
  assert.equal(cameraTilt(0, 90), 0);
  assert.equal(cameraTilt(58, 0), 32);
  assert.equal(cameraTilt(102, 0), 12);
  assert.equal(cameraTilt(0, 0, true), 0);
  assert.equal(cameraTilt(90, 0, true), 90);
  assert.equal(cameraTilt(180, 0, true), 180);
  assert.equal(cameraTilt(null, 0), null);
  assert.equal(cameraTilt(0, NaN), null);
});

test("Each video chapter is seekable and has a spoken instruction, including the final frame", () => {
  const file = readFileSync(
    new URL("../public/huong-dan.mp4", import.meta.url),
  );
  const pos = file.indexOf("mvhd");
  assert.ok(pos > 0 && pos < file.indexOf("mdat"));
  assert.equal(
    file.readUInt32BE(pos + 20) / file.readUInt32BE(pos + 16),
    steps.length * stepLength,
  );
  for (let i = 0; i < steps.length; i++) {
    assert.equal(stepAt(i * stepLength), i);
    assert.equal(stepAt((i + 1) * stepLength - 0.01), i);
    assert.doesNotMatch(spokenStep(i), /[0-9°]/);
  }
  assert.equal(stepAt(80), steps.length - 1);
  assert.match(spokenStep(7), /bảy mươi mi li mét/);
  assert.match(spokenStep(9), /tám mươi lăm phẩy sáu/);
});
test("Prefer local Vietnamese narration, never substitute another language", () => {
  const vi = { lang: "vi-VN" },
    local = { lang: "vi_VN", localService: true },
    en = { lang: "en-US", localService: true };
  assert.equal(vietnameseVoice([en]), undefined);
  assert.equal(vietnameseVoice([en, vi]), vi);
  assert.equal(vietnameseVoice([en, vi, local]), local);
});

// Ideal synthetic views of a 70 x 40 mm ellipse at two image scales.
// No reference to the expected width is passed to the measurement engine.
function ellipse(px, withCard) {
  const width = 960,
    height = 620,
    data = new Uint8ClampedArray(width * height * 4).fill(240);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (
        ((x + 0.5 - 233) / (35 * px)) ** 2 +
          ((y + 0.5 - 300) / (20 * px)) ** 2 <=
        1
      )
        data.set([243, 116, 31, 255], (y * width + x) * 4);
      if (withCard && x >= 480 && x < 908 && y >= 140 && y < 410)
        data.set([34, 90, 190, 255], (y * width + x) * 4);
    }
  const pixels = { width, height, data };
  return { pixels, ...analyse(pixels, 44, withCard), edited: {} };
}
test("Side-by-side card and known-height paths independently scale the illustrated flattened fruit", () => {
  const side = ellipse(4, false);
  const front = ellipse(5, true);
  assert.ok(front.refFound);
  for (const { model } of [
    estimate([front, side], { kind: "85.6", mm: 85.6 }),
    estimate([ellipse(5, false), side], { kind: "height", mm: 40 }),
  ]) {
    assert.deepEqual(
      model.dims.map((n) => Number(n.toFixed(9))),
      [70, 70, 40],
    );
  }
});
