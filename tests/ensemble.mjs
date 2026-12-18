import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sequence } from "../src/timeline.ts";
import { brief, directorRequest } from "../src/director.ts";
import { combine, localPlan, readPlan, initialScope } from "../src/ensemble.ts";
const p = JSON.parse(
  readFileSync("examples/NUNI-Studio-v2-0.20.0-demo.nuni.json"),
);
const t = p.takes[0],
  m = t.mix,
  rows = sequence(t.board, 12000, m, t.media);
const data = brief(p, rows, {}, []),
  plan = localPlan(data),
  { key, prompt } = directorRequest(data);
const all = new Set(rows.map((r) => r.id)),
  opts = { ...initialScope(), protect: false, caption: true };
test("unified request and validated reply", () => {
  assert.ok(
    !prompt.includes("base64") &&
      prompt.includes("weather") &&
      prompt.includes("caption") &&
      prompt.includes("join"),
  );
  const parse = (item = {}, caption = plan.caption) =>
    readPlan(
      JSON.stringify({
        key,
        scenes: plan.items.map((v, i) => (i ? v : { ...v, ...item })),
        caption,
      }),
      key,
      rows,
    );
  assert.deepEqual(parse(), plan);
  for (const bad of [
    { weather: "fake" },
    { join: "fade" },
    { ms: 3001 },
    { join: "x" },
    { ms: 55 },
  ])
    assert.throws(() => parse(bad));
  assert.throws(() => parse({}, "bad"));
  assert.deepEqual(
    plan.items.map((i) => i.weather),
    ["fog", "dust", "sun", "stars"],
  );
});
test("protect existing layers, opt in to global lettering separately", () => {
  const saved = JSON.stringify(m);
  const keep = combine(m, rows, plan, all, initialScope());
  assert.deepEqual(keep.weather, m.weather);
  assert.deepEqual(keep.transitions, m.transitions);
  assert.deepEqual(keep.lettering, m.lettering);
  const n = combine(m, rows, plan, new Set(["S01"]), opts);
  assert.equal(n.weather[rows[0].key].kind, "fog");
  assert.equal(n.weather[rows[1].key], m.weather[rows[1].key]);
  assert.equal(n.lettering.enter, "soft");
  assert.equal(n.transitions, m.transitions);
  assert.equal(JSON.stringify(m), saved);
});
test("video retains source motion and trim while accepting scene layers", () => {
  const mixed = rows.map((r, i) =>
    i === 1 ? { ...r, asset: { ...r.asset, kind: "video" } } : r,
  );
  const n = combine(m, mixed, plan, all, opts),
    k = rows[1].key;
  assert.equal(n.cuts[k], m.cuts[k]);
  assert.equal(n.weather[k].kind, "dust");
  assert.equal(n.transitions.entries[k].kind, plan.items[1].join);
  assert.equal(n.transitions.intro, m.transitions.intro);
  assert.equal(n.transitions.outro, m.transitions.outro);
  assert.equal(
    combine(m, rows, plan, all, {
      ...opts,
      join: false,
      weather: false,
      photo: false,
      caption: false,
    }),
    m,
  );
});
