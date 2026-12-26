import test from "node:test";
import assert from "node:assert/strict";
import {
  measure,
  context,
  localPlan,
  signature,
  parsePlan,
  planPrompt,
  exportPlan,
  validateBoard,
  sceneCues,
  splitLongVideos,
} from "../src/board.ts";
import { basic } from "../src/guide.ts";
import { fresh, validate } from "../src/model.ts";
const p = {
  ...fresh(),
  title: "달빛",
  body: "겨울 길에\n달이 떴다.\n\n바다로 간다.",
};
p.guide = basic(p);
const t = {
  name: "test.wav",
  seconds: 18,
  peaks: [],
  data: "data:audio/wav;base64,QWJj",
  cues: ["겨울 길에", "달이 떴다.", "바다로 간다."].map((text, i) => ({
    text,
    start: i * 6,
    end: i * 6 + 4,
  })),
};
const c = context(p, t);
const pauses = measure(
  new Float32Array(18000).fill(0.3).fill(0, 4000, 6000).fill(0, 10000, 12000),
  1000,
);
const scenes = localPlan(c, pauses);
const b = {
  source: "local",
  scenes,
  signature: signature(c),
  confirmed: true,
  style: "",
  ratio: "16:9",
};
test("low volume windows measured on the recording", () =>
  assert.deepEqual(pauses, [
    { from: 4000, to: 6000 },
    { from: 10000, to: 12000 },
  ]));
test("join does not split, stanza transition retained", () =>
  assert.deepEqual(
    scenes.map((x) => x.startMs),
    [0, 11000],
  ));
test("derived end covers entire recording without gaps", () => {
  const x = exportPlan(b, c);
  assert.equal(x.scenes[0].endMs, x.scenes[1].startMs);
  assert.equal(x.scenes.at(-1).endMs, 18000);
  assert.equal(x.scenes[0].captions.length, 2);
  assert.equal(
    x.scenes.reduce((n, q) => n + q.durationMs, 0),
    18000,
  );
});
test("no recording data in AI request", () => {
  const q = planPrompt(c, pauses, "풍경", "16:9", "abc");
  assert.ok(
    !q.includes("base64") &&
      q.includes("달빛") &&
      q.includes("11000") === false,
  );
});
test("reject malformed AI response", () => {
  const read = (a, key = "hi") =>
    parsePlan(JSON.stringify({ key, scenes: a }), "hi", 18000);
  assert.deepEqual(read(scenes), scenes);
  for (const startMs of [-1, 0, 4.5, 18000, 19000])
    assert.throws(() => read([scenes[0], { ...scenes[1], startMs }]));
  assert.throws(() => read(scenes, "wrong"));
  assert.throws(() => read([]));
  assert.throws(() => read([{ ...scenes[0], kind: "text" }]));
});
test("stale confirmation prevents export", () => {
  assert.throws(() => exportPlan(b, { ...c, body: "달빛" }));
  assert.throws(() => exportPlan({ ...b, confirmed: false }, c));
});
test("saved board validated per take", () => {
  assert.ok(validate({ ...p, takes: [{ ...t, board: b }] }));
  assert.throws(() =>
    validate({ ...p, takes: [{ ...t, seconds: 6, board: b }] }),
  );
});
test("no caption data still yields a full recording scene", () => {
  const a = context(p, { ...t, cues: [] });
  assert.equal(localPlan(a, []).length, 1);
  assert.equal(sceneCues(c, 2000, 3000)[0].id, 1);
});
test("long pace groups a 2-minute work into 3-5 calm unified scenes instead of per-subtitle cuts", () => {
  const longTake = {
    name: "long.wav",
    seconds: 120,
    peaks: [],
    data: "data:audio/wav;base64,QWJj",
    cues: Array.from({ length: 10 }, (_, i) => ({
      text: `${i + 1}번째 자막 문장입니다.`,
      start: i * 12,
      end: i * 12 + 10,
    })),
  };
  const longCtx = context(p, longTake);
  const longScenes = localPlan(longCtx, [], "full-video", "long");
  assert.ok(longScenes.length >= 3 && longScenes.length <= 5);
  assert.equal(longScenes[0].startMs, 0);
  assert.ok(longScenes.every((s) => s.kind === "video"));
  const prompt = planPrompt(longCtx, [], "시네마틱", "16:9", "k1", "image", "long");
  assert.match(prompt, /절대로 자막 행마다 장면을 나누지 마세요/);
  assert.match(prompt, /25~45초/);
});
test("splitLongVideos splits video scenes exceeding maxVideoSec while keeping image scenes intact", () => {
  const mixed = [
    { startMs: 0, kind: "image", title: "도입", visual: "호수", motion: "", mood: "고요" },
    { startMs: 35000, kind: "video", title: "전개", visual: "언덕", motion: "걷기", mood: "여운" },
    { startMs: 58000, kind: "video", title: "마무리", visual: "별빛", motion: "올려다봄", mood: "잔잔" },
  ];
  // S01 image (35s) stays intact; S02 video (23s > 15s) splits into 2 (~11.5s each); S03 video (12s <= 15s) stays intact
  const split = splitLongVideos(mixed, 70000, 15);
  assert.equal(split.length, 4);
  assert.equal(split[0].kind, "image");
  assert.equal(split[0].startMs, 0);
  assert.equal(split[1].kind, "video");
  assert.equal(split[1].startMs, 35000);
  assert.equal(split[2].kind, "video");
  assert.ok(split[2].startMs > 35000 && split[2].startMs < 58000);
  assert.equal(split[3].startMs, 58000);
  const promptWithCap = planPrompt(c, pauses, "시네마틱", "16:9", "k2", "image", "long", 15);
  assert.match(promptWithCap, /최대 15초 이하/);
});
