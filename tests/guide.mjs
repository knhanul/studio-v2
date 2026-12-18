import test from "node:test";
import assert from "node:assert/strict";
import {
  basic,
  current,
  splitPoem,
  guidePrompt,
  readGuide,
  validateGuide,
} from "../src/guide.ts";
import { validate, fresh, lines, subtitles } from "../src/model.ts";
const input = {
  title: "첫눈",
  author: "낭송자",
  body: "  작은 눈이\r\n내린다.\r\n \r\n\r\n조용히, 조용히",
};
const g = basic(input);
const obj = {
  key: "id",
  theme: "첫눈",
  speaker: "창가에서",
  direction: "낮은 톤",
  stanzas: ["관찰", "여운"],
  rows: g.rows.map((r) => ({ ...r, end: "short" })),
};
const read = (patch = {}, base = g) =>
  readGuide(JSON.stringify({ ...obj, ...patch }), "id", base, "Grok");
test("blank lines and literal whitespace preserved", () => {
  const rows = splitPoem(input.body);
  assert.equal(rows[0].text, "  작은 눈이");
  assert.deepEqual(
    rows.map((r) => r.group),
    [1, 1, 2],
  );
  assert.deepEqual(
    g.rows.map((r) => r.end),
    ["join", "long", "long"],
  );
});
test("reject foreign result and mismatched layout", () => {
  for (const patch of [
    { key: "old" },
    { stanzas: ["연"] },
    { rows: obj.rows.slice(1) },
    { rows: [{ id: 2, end: "short" }, ...obj.rows.slice(1)] },
  ])
    assert.throws(() => read(patch));
});
test("guide cannot overwrite source, cues or recording", () => {
  const p = {
    ...fresh(),
    ...input,
    takes: [
      {
        name: "private.wav",
        data: "data:audio/wav;base64,QUJD",
        seconds: 4,
        cues: lines(input.body),
        peaks: [],
      },
    ],
  };
  const prompt = guidePrompt(basic(p), "id");
  assert.ok(!prompt.includes("QUJD") && !prompt.includes("private.wav"));
  const { result } = read({ body: "외부 문구", title: "변경" });
  assert.equal(result.body, input.body);
  assert.equal(result.title, input.title);
  assert.equal(validate({ ...p, guide: result }).takes, p.takes);
  assert.ok(current(result, p));
  assert.ok(!current(result, { ...p, body: "수정" }));
});
test("pinned lines survive new reading suggestions", () => {
  const base = structuredClone(g);
  base.rows[0].pin = true;
  assert.equal(read({}, base).result.rows[0].end, "join");
  assert.equal(read().result.rows[0].end, "short");
});
test("invalid highlight and ambiguous phrase never added to original", () => {
  const { result, warnings } = read({
    rows: obj.rows.map((r, i) => ({
      ...r,
      emphasis: ["없는 말", "내린다", "조용히"][i],
    })),
  });
  assert.deepEqual(warnings, [1, 3]);
  assert.equal(result.rows[0].emphasis, "");
  assert.equal(result.rows[1].emphasis, "내린다");
});
test("reject invalid breath and broken backup, keep legacy projects readable", () => {
  const b = structuredClone(g);
  b.rows[0].after = "눈이";
  assert.throws(() => validateGuide(b));
  assert.throws(() => validate({ ...fresh(), guide: b }));
  assert.equal(validate(fresh()).guide, undefined);
});
