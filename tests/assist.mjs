import test from "node:test";
import assert from "node:assert/strict";
import { makePrompt, receive } from "../src/assist.ts";
const words = [
  { word: "겨울", start: 0.2, end: 0.8, probability: 0.8 },
  { word: "산책", start: 1, end: 2, probability: 0.8 },
];
const body = "겨울,\n산책.";
const send = (rows) => JSON.stringify({ key: "test", rows });
test("prompt contains reference and numbered observations", () =>
  assert.ok(makePrompt(body, 2, words, "test").includes('[1,"겨울",0.2,0.8]')));
test("word mapping keeps local times and source punctuation", () => {
  const c = receive(
    send([
      { id: 1, first: 1, last: 1 },
      { id: 2, first: 2, last: 2 },
    ]),
    "test",
    body,
    2,
    words,
  );
  assert.equal(c[0].text, "겨울,");
  assert.equal(c[1].start, 1);
});
test("direct audio reply flagged for review", () =>
  assert.equal(
    receive(
      send([
        { id: 1, start: 0, end: 1 },
        { id: 2, start: null, end: null },
      ]),
      "test",
      body,
      2,
      [],
    )[0].review,
    true,
  ));
test("reject unrelated, missing, overlapped and out of range results", () => {
  for (const text of [
    "{}",
    send([]),
    send([
      { id: 1, start: 0, end: 1 },
      { id: 2, start: 0.5, end: 2 },
    ]),
    send([
      { id: 1, start: 0, end: 1 },
      { id: 2, start: 1, end: 5 },
    ]),
  ])
    assert.throws(() => receive(text, "test", body, 2, []));
});
