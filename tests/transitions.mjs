import test from "node:test";
import assert from "node:assert/strict";
import { emptyTransitions, transitionAt, joins } from "../src/transitions.ts";
import { defaults, validateMix } from "../src/timeline.ts";
test("legacy backups and invalid transitions", () => {
  validateMix(defaults());
  const transitions = emptyTransitions();
  const check = () => validateMix({ ...defaults(), transitions });
  check();
  for (const kind of Object.keys(joins)) {
    transitions.entries.a = { kind, ms: 500 };
    check();
  }
  for (const bad of [
    { kind: "fake", ms: 500 },
    { kind: "fade", ms: Infinity },
    { kind: "fade", ms: 3001 },
  ]) {
    transitions.entries.a = bad;
    assert.throws(check);
  }
});
test("short scenes limit transitions and preserve total duration", () => {
  const settings = {
    intro: 3000,
    outro: 3000,
    entries: { a: { kind: "fade", ms: 3000 } },
  };
  for (const frames of [1, 2, 3, 10, 90, 120, 240]) {
    const v = transitionAt(settings, "a", 1, true, frames);
    assert.ok(v.overlap + v.outro <= frames);
    assert.equal(v.overlap, Math.min(90, Math.floor(frames / 2)));
    const first = transitionAt(settings, "a", 0, true, frames);
    assert.equal(first.overlap, 0);
    assert.ok(first.intro + first.outro <= frames);
  }
});
