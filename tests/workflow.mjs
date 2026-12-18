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
test("main path skips optional analysis and voice editing", async () => {
  const { forward, backward, detour } = await import("../src/workflow.ts");
  assert.deepEqual(
    [forward(0), forward(8), forward(1), forward(2), forward(3)],
    [1, 1, 3, 3, 4],
  );
  assert.deepEqual(
    [backward(1), backward(3), backward(2), backward(8), backward(4)],
    [0, 1, 1, 0, 3],
  );
  assert.deepEqual(
    [detour(0), detour(1), detour(3), detour(7)],
    [8, 2, undefined, undefined],
  );
});
test("untimed captions are a task, not an error", () => {
  const p = fresh();
  p.body = "길\n들";
  p.takes = [
    {
      seconds: 2,
      cues: [
        { text: "길", start: null, end: null },
        { text: "들", start: null, end: null },
      ],
    },
  ];
  let f = flow(p);
  assert.ok(f.pending);
  assert.equal(f.advance[3], false);
  assert.match(f.notes[3], /시간 지정 전 2행/);
  p.takes[0].cues[0] = { text: "길", start: 0, end: 1 };
  f = flow(p);
  assert.equal(f.pending, false);
  assert.equal(f.first, 1);
  p.takes[0].omitCaptions = true;
  assert.equal(flow(p).pending, false);
});
test("every locked step names the step that opens it", () => {
  const p = fresh();
  const locks = () => flow(p).locks.map((x) => x?.step);
  const open = () => flow(p).access.map((x) => !x);
  const k = flow(p).locks;
  open().forEach((shut, i) => assert.equal(!!k[i], shut));
  assert.equal(locks()[8], 0);
  p.body = "길";
  assert.deepEqual(locks().slice(2, 8), [1, 1, 1, 1, 1, 1]);
  p.takes = [{ seconds: 2, cues: [{ text: "길", start: null, end: null }] }];
  const l = flow(p).locks;
  open().forEach((shut, i) => assert.equal(!!l[i], shut));
  for (const i of [4, 5, 6, 7]) if (l[i]) assert.equal(l[i].step, 3);
  p.takes[0].cues = [line];
  const m = flow(p).locks;
  assert.equal(m[4], undefined);
  for (const i of [5, 6, 7]) assert.equal(m[i]?.step, 4);
});
