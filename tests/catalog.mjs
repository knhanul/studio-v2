import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { summary, session, hasContent } from "../src/catalog.ts";
import { fresh } from "../src/model.ts";
const p = JSON.parse(
  readFileSync("examples/NUNI-Studio-v2-0.20.0-sound.nuni.json"),
);
test("catalog readiness does not imply an exported MP4", () => {
  const s = summary(p);
  assert.equal(s.progress, 83);
  assert.equal(s.next, 7);
  assert.equal(summary(p, true).progress, 100);
  assert.equal(s.scenes, 4);
  assert.equal(s.takes, 1);
  assert.equal(session(p, 6).tab, 6);
});
test("draft is separate from a missing or inaccessible stage", () => {
  assert.equal(hasContent(fresh()), false);
  assert.equal(summary(fresh()).progress, 0);
  assert.equal(session(fresh(), 6).tab, 0);
  assert.notEqual(session(p).id, session(p).id);
});
test("caption errors point back to their row", () => {
  const edited = structuredClone(p);
  edited.takes[0].cues[1].start = 0.1;
  const r = summary(edited);
  assert.ok(r.issue);
  assert.equal(r.next, 3);
  assert.match(r.note, /2행/);
});
