import { test } from "node:test";
import assert from "node:assert/strict";
import { standard, timing, frameStyle } from "../src/lettering.ts";
import { validateMix, defaults } from "../src/timeline.ts";
import { captions } from "../engine/render.mjs";
const v = { ...standard, enter: "zoom", exit: "soft", duration: 500 };
test("short cues preserve a readable plateau", () => {
  assert.deepEqual(timing(v, 200), { intro: 80, outro: 80 });
  assert.equal(frameStyle(v, 200, 40).opacity, 0.5);
  assert.equal(frameStyle(v, 200, 110).opacity, 1);
  assert.equal(frameStyle(v, 200, 160).blur, 0.06);
  assert.equal(frameStyle(standard, 100, 0).opacity, 1);
});
test("legacy backup and design validation", () => {
  validateMix(defaults());
  validateMix({ ...defaults(), lettering: v });
  for (const bad of [
    { duration: 0 },
    { face: "not a font" },
    { exit: "x" },
    { shadow: -1 },
    { margin: 33 },
    { bold: 0 },
  ])
    assert.throws(() =>
      validateMix({ ...defaults(), lettering: { ...v, ...bad } }),
    );
});
test("same ASS animation timeline on both sides of a scene cut", () => {
  const plan = {
    mix: { ...defaults(), lettering: v },
    fps: 30,
    width: 1920,
    height: 1080,
    t: { cues: [{ start: 0.8, end: 2.1, text: "가을" }] },
  };
  const before = captions(plan, { first: 0, count: 30 });
  assert.equal(before, captions(plan, { first: 30, count: 60 }));
  assert.ok(before.includes("0:00:00.80,0:00:02.10"));
  assert.ok(before.includes("\\fad(500,500)"));
  assert.ok(before.includes("\\t(800,1300,\\blur"));
});
