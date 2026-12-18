import test from "node:test";
import assert from "node:assert/strict";
import { flow, inspectCues, order } from "../src/workflow.ts";
import { fresh, subtitles } from "../src/model.ts";
const blank = { text: " ", start: null, end: null };
const line = { text: "길", start: 0, end: 1 };
test("desktop sequence and optional analysis", () => {
  const p = fresh();
  assert.equal(new Set(order).size, 9);
  assert.equal(flow(p).advance[0], false);
  p.body = "길";
  assert.ok(flow(p).advance[0] && flow(p).advance[8]);
  assert.equal(flow(p).advance[1], false);
  p.takes = [{ seconds: 2, cues: [line, blank] }];
  assert.equal(flow(p).advance[3], true);
  assert.equal(flow(p).advance[4], false);
  p.takes[0].cues.push(line);
  assert.equal(flow(p).first, 2);
  assert.equal(flow(p).advance[3], false);
  p.takes[0].omitCaptions = true;
  assert.equal(flow(p).advance[3], true);
});
test("blank, missing, overlapping and out-of-range captions", () => {
  assert.equal(subtitles([line, blank], 2), subtitles([line], 2));
  assert.deepEqual(
    [
      ...inspectCues(
        [
          line,
          blank,
          { ...line, end: null },
          line,
          { ...line, start: 1, end: 3 },
          { ...line, text: "" },
        ],
        2,
      ).keys(),
    ],
    [2, 3, 4, 5],
  );
});
