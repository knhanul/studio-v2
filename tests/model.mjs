import test from "node:test";
import assert from "node:assert/strict";
import { lines, subtitles, clock, validate, fresh } from "../src/model.ts";
import { wav } from "../src/audio.ts";
test("ignore blank lines for captions only", () =>
  assert.deepEqual(
    lines("봄\n\n  여름").map((c) => c.text),
    ["봄", "여름"],
  ));
test("time rollover", () =>
  assert.equal(clock(3599.9999, true), "01:00:00,000"));
test("gaps preserved", () =>
  assert.match(
    subtitles(
      [
        { text: "봄", start: 0, end: 1 },
        { text: "여름", start: 3, end: 4 },
      ],
      5,
    ),
    /00:00:03,000/,
  ));
test("reject missing, overlapping or invalid cues", () => {
  for (const start of [null, -1, 0, 1.5, 2, 3])
    assert.throws(() =>
      subtitles(
        [
          { text: "봄", start: 0, end: 1.6 },
          { text: "여름", start, end: 2 },
        ],
        3,
      ),
    );
});
test("backup structure", () => {
  assert.deepEqual(validate(fresh()), fresh());
  assert.throws(() => validate({ ...fresh(), active: 1 }));
});
test("preserve PCM silence and sample count", async () => {
  const v = new DataView(
    await wav([new Float32Array([1, 0, 0, -1])], 48000).arrayBuffer(),
  );
  assert.equal(v.getUint32(40, true), 8);
  assert.equal(v.getInt32(46, true), 0);
  assert.equal(v.getInt16(50, true), -32768);
});
