import test from "node:test";
import assert from "node:assert/strict";
import { match, rough, parseWords, fillGaps } from "../src/align.ts";
const w = (word, start, end, probability = 0.96) => ({
  word,
  start,
  end,
  probability,
});
const ref = "달이 뜨면,\n\n이 길을 걸어요…";
const words = [
  w("달이뜨면", 0.3, 1.5),
  w("이길을", 3, 3.8),
  w("걸어요", 3.8, 5),
];
test("original punctuation and natural pause", () => {
  const a = match(ref, { segments: [{ words }] }, 6);
  assert.deepEqual(
    a.map((c) => c.text),
    ["달이 뜨면,", "이 길을 걸어요…"],
  );
  assert.equal(a[0].end, 1.5);
  assert.equal(a[1].start, 3);
  assert.ok(a.every((c) => !c.review));
});
test("unaligned lines do not invent speech times", () => {
  const a = match("달이 뜨면\n산 너머\n이 길을 걸어요", words, 6);
  assert.equal(a[1].start, null);
  assert.equal(a[2].start, 3);
});
test("line inside one word requires review", () => {
  const a = match("가나다\n라마바", [w("가나다라마바", 0, 3)], 4);
  assert.equal(a[0].end, 1.5);
  assert.equal(a[1].start, 1.5);
  assert.ok(a.every((c) => c.review));
});
test("repeat and low probability", () => {
  assert.ok(
    match("기다려\n기다려", [w("기다려", 0, 1), w("기다려", 2, 3)], 3).every(
      (c) => c.review,
    ),
  );
  assert.equal(match("돌아와", [w("돌아와", 0, 1, 0.1)], 2)[0].review, true);
});
test("reject mismatch, unordered data and silence", () => {
  assert.throws(() => parseWords({ duration: 15, words }, 6));
  assert.throws(() => parseWords([...words].reverse(), 6));
  assert.throws(() => rough(ref, new Float32Array(500), 1000));
});
test("estimate only speech windows", () => {
  const a = rough(
    "봄날\n저녁",
    new Float32Array(4000).fill(0.5, 0, 1000).fill(0.5, 3000),
    1000,
  );
  assert.equal(a[0].end, 1);
  assert.equal(a[1].start, 3);
});
test("fill within anchors only", () => {
  const a = match("달이 뜨면\n산 너머\n이 길을 걸어요", words, 6);
  const b = fillGaps(a, new Float32Array(6000).fill(0.3, 1800, 2600), 1000);
  assert.deepEqual(a[0], b[0]);
  assert.deepEqual(a[2], b[2]);
  assert.equal(b[1].start, 1.8);
  assert.equal(b[1].end, 2.6);
  assert.ok(b[1].review);
  assert.equal(fillGaps(a, new Float32Array(6000), 1000)[1].start, null);
});
