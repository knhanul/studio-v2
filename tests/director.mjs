import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  brief,
  describePixels,
  directorRequest,
  parseDirector,
  targets,
  applyEffects,
  localDirector,
} from "../src/director.ts";
import { sequence } from "../src/timeline.ts";
import { plan } from "../src/exportPlan.ts";
const p = JSON.parse(
  readFileSync(
    new URL(
      "../examples/NUNI-Studio-v2-0.20.0-demo.nuni.json",
      import.meta.url,
    ),
  ),
);
const t = p.takes[0],
  m = t.mix,
  r = sequence(t.board, 12000, m, t.media);
const data = brief(p, r, { S03: { light: 15, detail: "왼쪽" } }, [
  { from: 7000, to: 7600 },
]);
const { key, prompt } = directorRequest(data),
  scenes = localDirector(data),
  ids = r.map((x) => x.id);
test("Recommendations follow edited timing and scene context without attaching media", () => {
  assert.ok(
    !prompt.includes("base64") &&
      prompt.includes("인물 없는 풍경") &&
      prompt.includes("spiralIn") &&
      prompt.includes("quietMs"),
  );
  assert.equal(scenes[2].curve, "easeOut");
  assert.equal(scenes[2].tone, "dawn");
  assert.ok(scenes.every((s, i) => !i || s.move !== scenes[i - 1].move));
  const edited = brief(
    p,
    r.map((v, i) => (i === 0 ? { ...v, end: 1000 } : v)),
    {},
    [],
  );
  assert.notEqual(directorRequest(edited).key, key);
  assert.equal(localDirector(edited)[0].move, "still");
});
test("Reject stale, duplicate, missing and invalid recommendations, ignore unrelated fields", () => {
  const read = (list, k = key) =>
    parseDirector(
      "~~~json\n" + JSON.stringify({ key: k, scenes: list }) + "\n~~~",
      key,
      ids,
    );
  assert.deepEqual(
    read(scenes.map((x) => ({ ...x, start: 25, mode: "loop" }))),
    scenes,
  );
  assert.throws(() => read(scenes, "stale"));
  assert.throws(() => read(scenes.slice(1)));
  for (const bad of [
    { id: "S02" },
    { strength: 151 },
    { tone: "bad" },
    { move: "bad" },
    { curve: "unknown" },
    { reason: "" },
  ])
    assert.throws(() => read([{ ...scenes[0], ...bad }, ...scenes.slice(1)]));
});
test("Apply only selected ready images without changing cuts, subtitles or exported duration", () => {
  const bad = [
    r[0],
    { ...r[1], asset: { ...r[1].asset, kind: "video" } },
    { ...r[2], note: "review" },
    { ...r[3], asset: undefined },
  ];
  assert.deepEqual(
    targets(bad).map((x) => x.id),
    ["S01"],
  );
  const n = applyEffects(m, bad, scenes, new Set(ids));
  assert.equal(n.cuts[r[1].key], m.cuts[r[1].key]);
  assert.equal(n.cuts[r[2].key], undefined);
  assert.equal(m.cuts[r[0].key], undefined);
  const project = { ...p, takes: [{ ...t, mix: n }] };
  const out = plan({
    project,
    options: { captions: true, music: false, size: 1080 },
  });
  assert.equal(out.clips[0].cut.move, scenes[0].move);
  assert.equal(out.frames, 360);
  assert.deepEqual(
    out.clips.map((v) => v.start),
    [0, 3000, 6000, 9000],
  );
});
test("Image detail uses contrast rather than interpreting subjects", () => {
  const pixels = new Uint8ClampedArray(12 * 4);
  for (const n of [1, 3]) pixels.fill(255, n * 4, n * 4 + 3);
  assert.equal(describePixels(pixels, 12, 1).detail, "왼쪽");
});
