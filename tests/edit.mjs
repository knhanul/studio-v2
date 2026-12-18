import test from "node:test";
import assert from "node:assert/strict";
import { splicePCM, remap } from "../src/splice.ts";
import { validate, fresh } from "../src/model.ts";
const pcm = new Float32Array(1000).fill(0.8);
const cues = [
  [0, 1],
  [1, 2],
  [2, 4],
  [5, 6],
].map(([start, end]) => ({ text: "행", start, end }));
test("shorten without modifying original", () => {
  const result = splicePCM(pcm, 300, 500, new Float32Array(100), 1000);
  assert.equal(result.length, 900);
  assert.deepEqual(result.slice(0, 295), pcm.slice(0, 295));
  assert.equal(result[300], 0);
  assert.ok(pcm[300] > 0.7);
});
test("cut & mute", () => {
  assert.equal(splicePCM(pcm, 0, 500, new Float32Array(), 1000).length, 500);
  const muted = splicePCM(pcm, 100, 200, new Float32Array(100), 1000);
  assert.equal(muted.length, 1000);
  assert.ok(muted.slice(100, 200).every((x) => x === 0));
});
test("no empty selection or empty result", () => {
  for (const [a, b] of [
    [1, 1],
    [0, 1000],
    [-1, 200],
    [3, 1001],
  ])
    assert.throws(() => splicePCM(pcm, a, b, new Float32Array(), 1000));
});
test("longer replacement shifts later subtitles and flags only overlaps", () => {
  const c = remap(cues, 1, 3, 4);
  assert.deepEqual(c[0], cues[0]);
  assert.equal(c[1].end, 3);
  assert.equal(c[2].start, 3);
  assert.equal(c[2].end, 6);
  assert.equal(c[3].start, 7);
  assert.deepEqual(
    c.map((c) => !!c.review),
    [false, true, true, false],
  );
});
test("cut clears removed time but preserves text", () => {
  const c = remap(cues, 1, 2, 0);
  assert.deepEqual(c[1], { text: "행", start: null, end: null, review: true });
  assert.equal(c[2].start, 1);
});
test("reject cyclic history", () => {
  assert.throws(() =>
    validate({
      ...fresh(),
      takes: [
        {
          name: "test",
          seconds: 1,
          peaks: [],
          cues: [],
          data: "data:audio/wav;base64,AAA",
          parent: 0,
        },
      ],
    }),
  );
});
