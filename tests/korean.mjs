import test from "node:test";
import assert from "node:assert/strict";
import { hasBatchim, hasRieulBatchim, josa, particle } from "../src/korean.ts";

test("Korean batchim detection for Hangul words and digits", () => {
  assert.equal(hasBatchim("미디어 제작"), true);
  assert.equal(hasBatchim("스토리보드"), false);
  assert.equal(hasBatchim("낭송 녹음"), true);
  assert.equal(hasBatchim("자막 맞추기"), false);
  assert.equal(hasBatchim("영상 출력"), true);
  assert.equal(hasBatchim("가을"), true);
  assert.equal(hasRieulBatchim("가을"), true);
  assert.equal(hasRieulBatchim("녹음"), false);
  assert.equal(hasBatchim("녹음 1"), true);
  assert.equal(hasRieulBatchim("녹음 1"), true);
  assert.equal(hasBatchim("녹음 2"), false);
  assert.equal(hasBatchim("서시.nuni.json"), false);
});

test("Korean postpositions match batchim and rieul rules", () => {
  assert.equal(josa("미디어 제작", "은/는"), "미디어 제작은");
  assert.equal(josa("스토리보드", "은/는"), "스토리보드는");
  assert.equal(josa("낭송 녹음", "으로/로"), "낭송 녹음으로");
  assert.equal(josa("스토리보드", "으로/로"), "스토리보드로");
  assert.equal(josa("자막 맞추기", "으로/로"), "자막 맞추기로");
  assert.equal(josa("가을", "으로/로"), "가을로");
  assert.equal(josa("파일", "으로/로"), "파일로");
  assert.equal(josa("작품", "이/가"), "작품이");
  assert.equal(josa("노래", "을/를"), "노래를");
  assert.equal(particle("작품 준비", "은/는"), "는");
  assert.equal(particle("낭송 녹음", "은/는"), "은");
});
