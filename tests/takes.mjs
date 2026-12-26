import test from "node:test";
import assert from "node:assert/strict";
import { fresh, validate, removeTake, audioName } from "../src/model.ts";
const take = (name, parent) => ({
  name,
  data: "data:audio/wav;base64,AA==",
  seconds: 1,
  peaks: [0],
  cues: [],
  ...(parent === undefined ? {} : { parent }),
});
test("removing a take keeps edit links and the selected take", () => {
  // 0 ← 1 ← 2, and 3 edited from 0
  const p = {
    ...fresh(),
    takes: [take("a"), take("b", 0), take("c", 1), take("d", 0)],
    active: 3,
  };
  const r = removeTake(p, 1);
  assert.deepEqual(
    r.takes.map((t) => [t.name, t.parent]),
    [
      ["a", undefined],
      ["c", 0],
      ["d", 0],
    ],
  );
  assert.equal(r.takes[r.active].name, "d");
  validate(r);
  const first = removeTake({ ...p, active: 0 }, 0);
  assert.deepEqual(
    first.takes.map((t) => [t.name, t.parent]),
    [
      ["b", undefined],
      ["c", 0],
      ["d", undefined],
    ],
  );
  assert.equal(first.active, 0);
  validate(first);
  const self = removeTake({ ...p, active: 2 }, 2);
  assert.equal(self.takes[self.active].name, "b");
  const none = removeTake({ ...fresh(), takes: [take("a")] }, 0);
  assert.deepEqual([none.takes.length, none.active], [0, 0]);
  validate(none);
  assert.equal(p.takes.length, 4, "original untouched");
});
test("saved take names keep an audio extension", () => {
  assert.equal(audioName(take("녹음 1.wav")), "녹음 1.wav");
  assert.equal(audioName(take("첫 낭송")), "첫 낭송.wav");
  assert.equal(
    audioName({ ...take("x"), data: "data:audio/mpeg;base64,AA==" }),
    "x.mp3",
  );
  assert.equal(
    audioName({
      ...take("x"),
      data: "data:audio/webm;codecs=opus;base64,AA==",
    }),
    "x.webm",
  );
});
test("line taps while recording become caption times", async () => {
  const { stamp, lines } = await import("../src/model.ts");
  const cues = lines("하나\n둘\n셋");
  // taps at 1.0, 2.5 and 4.0, plus a closing tap at 5.0
  assert.deepEqual(
    stamp(cues, [1, 2.5, 4, 5], 6).map((c) => [c.start, c.end]),
    [
      [0.85, 2.35],
      [2.35, 3.85],
      [3.85, 4.85],
    ],
  );
  // no closing tap: the last tapped line runs to the end; untapped lines stay empty
  assert.deepEqual(
    stamp(cues, [0.1, 2], 3).map((c) => [c.start, c.end]),
    [
      [0, 1.85],
      [1.85, 3],
      [null, null],
    ],
  );
  // a tap closer than the lead never goes before the line before it
  assert.deepEqual(stamp(cues, [1, 1.05], 2)[1].start, 0.9);
  assert.deepEqual(
    stamp(cues, [], 2).map((c) => c.start),
    [null, null, null],
  );
});
test("slash in caption text breaks lines in preview, SRT, and ASS", async () => {
  const { formatCaptionText, subtitles } = await import("../src/model.ts");
  assert.equal(formatCaptionText("첫째 줄 / 둘째 줄"), "첫째 줄\n둘째 줄");
  assert.equal(formatCaptionText("하나/둘 / 셋"), "하나\n둘\n셋");
  assert.equal(formatCaptionText("https://example.com"), "https://example.com");
  const srt = subtitles(
    [{ text: "긴 문장 앞부분 / 긴 문장 뒷부분", start: 0, end: 5 }],
    6,
  );
  assert.match(srt, /긴 문장 앞부분\n긴 문장 뒷부분/);
});
test("suppressClicks attenuates spacebar click window while keeping surrounding speech", async () => {
  const { suppressClicks } = await import("../src/audio.ts");
  const rate = 1000;
  const chunk = new Float32Array(2000).fill(0.8);
  const cleaned = suppressClicks([chunk], rate, [0, 1.0]);
  // Before tap window (e.g. 0.5s) remains untouched
  assert.ok(cleaned[0][500] > 0.79);
  // Right at tap timestamp (1.0s) is strongly attenuated
  assert.ok(cleaned[0][1000] < 0.05);
  // After tap window (1.5s) recovers cleanly
  assert.ok(cleaned[0][1500] > 0.79);
});
test("per-cue caption styles resolve, validate, and emit distinct ASS styles", async () => {
  const { defaultCaptionStyles, resolveCueLook, validCaptionStyle } =
    await import("../src/lettering.ts");
  const { defaults, validateMix } = await import("../src/timeline.ts");
  const { captions } = await import("../engine/render.mjs");
  const styles = defaultCaptionStyles();
  assert.ok(styles.length >= 4);
  assert.ok(styles.every(validCaptionStyle));
  const custom = { ...styles[0], id: "custom-1", name: "인트로 커스텀", scale: 1.6 };
  const mix = { ...defaults(), captionStyles: [...styles, custom] };
  assert.ok(validateMix(mix));
  const titleLook = resolveCueLook(mix, "title");
  assert.equal(titleLook.position, "center");
  assert.ok(titleLook.size > mix.size);
  const customLook = resolveCueLook(mix, "custom-1");
  assert.ok(customLook.size > titleLook.size);
  const ass = captions(
    {
      mix,
      t: {
        cues: [
          { text: "진달래꽃", start: 0, end: 3, style: "title" },
          { text: "나 보기가 역겨워", start: 3, end: 6 },
        ],
      },
      width: 1920,
      height: 1080,
      fps: 30,
    },
    { first: 0, count: 180 },
  );
  assert.match(ass, /Style: Main,/);
  assert.match(ass, /Style: S0,/);
  assert.match(ass, /,S0,,0,0,0,,.*진달래꽃/);
  assert.match(ass, /,Main,,0,0,0,,나 보기가 역겨워/);
});
