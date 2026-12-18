import test from "node:test";
import assert from "node:assert/strict";
import { fresh, validate, removeTake, audioName } from "../src/model.ts";
const take = (name, parent) => ({
  name,
  data: "data:audio/wav;base64,AA==",
  seconds: 1,
  peaks: [0],
  cues: [],
  ...(parent === undefined ? {} : { parent }),
});
test("removing a take keeps edit links and the selected take", () => {
  // 0 ← 1 ← 2, and 3 edited from 0
  const p = {
    ...fresh(),
    takes: [take("a"), take("b", 0), take("c", 1), take("d", 0)],
    active: 3,
  };
  const r = removeTake(p, 1);
  assert.deepEqual(
    r.takes.map((t) => [t.name, t.parent]),
    [
      ["a", undefined],
      ["c", 0],
      ["d", 0],
    ],
  );
  assert.equal(r.takes[r.active].name, "d");
  validate(r);
  const first = removeTake({ ...p, active: 0 }, 0);
  assert.deepEqual(
    first.takes.map((t) => [t.name, t.parent]),
    [
      ["b", undefined],
      ["c", 0],
      ["d", undefined],
    ],
  );
  assert.equal(first.active, 0);
  validate(first);
  const self = removeTake({ ...p, active: 2 }, 2);
  assert.equal(self.takes[self.active].name, "b");
  const none = removeTake({ ...fresh(), takes: [take("a")] }, 0);
  assert.deepEqual([none.takes.length, none.active], [0, 0]);
  validate(none);
  assert.equal(p.takes.length, 4, "original untouched");
});
test("saved take names keep an audio extension", () => {
  assert.equal(audioName(take("녹음 1.wav")), "녹음 1.wav");
  assert.equal(audioName(take("첫 낭송")), "첫 낭송.wav");
  assert.equal(
    audioName({ ...take("x"), data: "data:audio/mpeg;base64,AA==" }),
    "x.mp3",
  );
  assert.equal(
    audioName({
      ...take("x"),
      data: "data:audio/webm;codecs=opus;base64,AA==",
    }),
    "x.webm",
  );
});
test("line taps while recording become caption times", async () => {
  const { stamp, lines } = await import("../src/model.ts");
  const cues = lines("하나\n둘\n셋");
  // taps at 1.0, 2.5 and 4.0, plus a closing tap at 5.0
  assert.deepEqual(
    stamp(cues, [1, 2.5, 4, 5], 6).map((c) => [c.start, c.end]),
    [
      [0.85, 2.35],
      [2.35, 3.85],
      [3.85, 4.85],
    ],
  );
  // no closing tap: the last tapped line runs to the end; untapped lines stay empty
  assert.deepEqual(
    stamp(cues, [0.1, 2], 3).map((c) => [c.start, c.end]),
    [
      [0, 1.85],
      [1.85, 3],
      [null, null],
    ],
  );
  // a tap closer than the lead never goes before the line before it
  assert.deepEqual(stamp(cues, [1, 1.05], 2)[1].start, 0.9);
  assert.deepEqual(
    stamp(cues, [], 2).map((c) => c.start),
    [null, null, null],
  );
});
