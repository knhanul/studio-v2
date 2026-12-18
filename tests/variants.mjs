import test from "node:test";
import assert from "node:assert/strict";
import {
  readVariants,
  variantAsk,
  examples,
  variantText,
  comparisonKey,
} from "../src/variants.ts";
import {
  freshMedia,
  validateLibrary,
  withAccent,
  tasks,
} from "../src/media.ts";
const board = {
  art: { id: "ink", subject: 4, energy: 3 },
  style: "봄",
  ratio: "16:9",
  scenes: [
    {
      startMs: 0,
      title: "길",
      visual: "꽃",
      mood: "여운",
      kind: "video",
      motion: "고정",
    },
  ],
};
test("three and six options, composition and project validation", () => {
  for (const n of [3, 6]) {
    const request = variantAsk(board, n, "아침");
    for (const s of ["수묵 담채", "인물 없는 풍경", "역동적", "아침", n + "개"])
      assert.ok(request.includes(s));
    const items = examples(board, n);
    assert.deepEqual(
      readVariants("~~~json\n" + JSON.stringify(items) + "\n~~~", n),
      items,
    );
    const m = freshMedia();
    validateLibrary(m);
    m.comparison = {
      key: comparisonKey(board),
      items,
      note: "",
      source: "sample",
    };
    validateLibrary(m);
    assert.notEqual(
      comparisonKey({ ...board, style: "가을" }),
      m.comparison.key,
    );
    const text = variantText(items.at(-1));
    const jobs = tasks(board, 3000, withAccent(board, m, text));
    assert.ok(
      jobs[0].prompt.includes(text) &&
        jobs[1].prompt.includes(text) &&
        !jobs[2].prompt.includes(text),
    );
    m.comparison.items[0].palette = ["url(x)", "#ffffff", "#111111"];
    assert.throws(() => validateLibrary(m));
  }
});
test("reject bad or duplicate responses but accept earlier name and desc arrays", () => {
  const rows = [1, 2, 3].map((i) => ({ name: "name" + i, desc: "desc" + i }));
  assert.equal(readVariants(JSON.stringify(rows), 3).length, 3);
  for (const bad of [
    [],
    [{}, ...rows.slice(1)],
    [rows[0], rows[0], rows[1]],
    rows.map((v) => ({ ...v, desc: " " })),
    rows.map((v) => ({ ...v, palette: 123 })),
  ])
    assert.throws(() => readVariants(JSON.stringify(bad), 3));
  assert.throws(() => readVariants(JSON.stringify(rows), 6));
  assert.throws(() => readVariants("invalid", 3));
});
