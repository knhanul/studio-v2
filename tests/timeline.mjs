import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  validateMix,
  sequence,
  videoAt,
  motion,
  gain,
} from "../src/timeline.ts";
const board = {
  ratio: "16:9",
  style: "",
  scenes: [0, 3000, 8000].map((startMs, i) => ({
    title: "컷" + i,
    startMs,
    kind: "image",
    visual: "달빛",
    mood: "밤",
  })),
};
test("adjusted cuts remain ordered, contiguous and keep total narration duration", () => {
  const m = defaults(),
    initial = sequence(board, 10000, m);
  for (const r of initial)
    m.cuts[r.key] = { ...r.cut, start: r.id === "S03" ? 0 : 99999 };
  const out = sequence(board, 10000, m);
  assert.equal(out[0].start, 0);
  assert.equal(out[2].end, 10000);
  assert(
    out.every((x, i) => x.start < x.end && (!i || x.start === out[i - 1].end)),
  );
  assert.equal(
    out.reduce((s, x) => s + x.end - x.start, 0),
    10000,
  );
  assert.equal(board.scenes[1].startMs, 3000);
});
test("video scaling, trimming, end hold, looping and pan", () => {
  assert.equal(videoAt(1, 8, 6, "auto").rate, 0.75);
  assert.equal(videoAt(1, 2, 10, "auto").rate, 2);
  assert.equal(videoAt(5, 9, 2, "auto").hold, true);
  assert.equal(videoAt(5, 9, 2, "loop").time, 1);
  assert.equal(videoAt(3, 9, 2, "hold").hold, true);
  assert.equal(motion("in", 1), motion("out", 0));
});
test("music fade uses actual end when repeat is disabled", () => {
  const m = { ...defaults(), volume: 20, fadeIn: 2, fadeOut: 2 };
  assert.deepEqual(
    [0, 1, 3, 9, 10].map((t) => gain(t, 10, 4, m)),
    [0, 0.1, 0.2, 0.1, 0],
  );
  m.repeat = false;
  assert.deepEqual(
    [3, 4, 5].map((t) => gain(t, 10, 4, m)),
    [0.1, 0, 0],
  );
});
test("0.6 takes require no mix and invalid options are rejected", () => {
  assert.deepEqual(validateMix(defaults()), defaults());
  for (const val of [
    { volume: 112 },
    { size: 0 },
    { color: "invalid" },
    { cuts: { x: { start: -1 } } },
  ])
    assert.throws(() => validateMix({ ...defaults(), ...val }));
});
