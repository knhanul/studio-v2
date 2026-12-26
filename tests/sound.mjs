import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanVoiceTrack,
  envelope,
  freshSound,
  rate,
  mixAudio,
  plain,
  parseSound,
  soundRequest,
  validSound,
} from "../src/sound.ts";
import { defaults, validateMix } from "../src/timeline.ts";
const rows = [
  { key: "a", id: "S01", title: "산길", start: 0, end: 1500 },
  { key: "b", id: "S02", title: "별", start: 1500, end: 3000 },
];
const s = freshSound();
test("speech look-ahead, syllable hold, release, safe silence", () => {
  const v = new Float32Array(6 * rate);
  assert.equal(envelope(v, s).curve[0], 1);
  v.fill(0.2, rate * 2, rate * 3);
  v.fill(0.2, rate * 3.25, rate * 4);
  const { curve } = envelope(v, s);
  assert(
    curve[44] === 1 &&
      curve[49] < 0.36 &&
      curve[78] < 0.36 &&
      curve[115] < 0.6 &&
      curve[145] === 1,
  );
  assert.equal(envelope(v, { ...s, duck: 0 }).curve[77], 1);
});
test("stereo scene mixer, loop, music exclusion, channel safety", () => {
  const m = {
    ...defaults(),
    volume: 100,
    fadeIn: 0,
    fadeOut: 0,
    sound: {
      ...s,
      normalize: false,
      scenes: { b: { ...plain(), bed: "none" } },
    },
  };
  const bg = new Float32Array(4800);
  for (let i = 0; i < bg.length; i += 2) bg[i] = 0.4;
  const voice = new Float32Array(rate * 6);
  const a = mixAudio(voice, bg, rows, m);
  assert(a.out[rate] > 12000 && a.out[rate + 1] === 0 && a.out[rate * 4] === 0);
  assert(!mixAudio(voice, bg, rows, m, false).out.some(Boolean));
  assert.equal(mixAudio(voice, bg, rows, { ...m, repeat: false }).out[rate], 0);
  assert(
    mixAudio(voice.fill(0.99), bg, rows, m).out.every(
      (x) => x > 0 && x < 31000,
    ),
  );
});
test("synth beds and environments are deterministic and audible", () => {
  const v = new Float32Array(rate * 6);
  for (const name of ["rain", "sea", "wind", "birds", "pad", "piano", "bell"]) {
    const layer = {
      ...plain(),
      ...(["pad", "piano", "bell"].includes(name)
        ? { bed: name }
        : { ambient: name }),
    };
    const m = { ...defaults(), sound: { ...s, scenes: { a: layer } } };
    const a = mixAudio(v, undefined, rows, m);
    assert(a.out.some(Boolean));
    assert.deepEqual(a.out, mixAudio(v, undefined, rows, m).out);
  }
});
test("untrusted audio responses cannot alter times or introduce other tracks", () => {
  const { key, prompt } = soundRequest("밤", rows, ["고요", "여운"], false);
  assert(!prompt.includes("base64"));
  const reply = {
    key,
    scenes: rows.map((r) => ({ ...plain(), bed: "pad", id: r.id, start: 900 })),
  };
  const read = () => parseSound(JSON.stringify(reply), key, rows, false);
  assert.equal(read().a.start, undefined);
  reply.scenes[1].bed = "main";
  assert.throws(read);
  reply.scenes[1].bed = "pad";
  reply.key = "stale";
  assert.throws(read);
  assert.throws(() =>
    validateMix({ ...defaults(), sound: { ...s, duck: 101 } }),
  );
  assert(!validSound({ ...s, scenes: { a: { ...plain(), amount: -1 } } }));
});
test("timeline mute bits isolate narration, music and atmosphere without changing ducking or export", () => {
  const v = new Float32Array(rate * 6).fill(0.12);
  const bg = new Float32Array(4800).fill(0.2);
  const m = {
    ...defaults(),
    volume: 50,
    fadeIn: 0,
    fadeOut: 0,
    sound: { ...s, scenes: { a: { ...plain(), ambient: "wind" } } },
  };
  const mix = (mask) => mixAudio(v, bg, rows, m, true, mask);
  const all = mix(0),
    talk = mix(6),
    music = mix(5),
    ambient = mix(3);
  assert(mix(7).out.every((x) => x === 0));
  assert.deepEqual(talk.curve, music.curve);
  assert.deepEqual(all.curve, ambient.curve);
  assert(talk.out[rate] && music.out[rate] && ambient.out.some(Boolean));
  for (let i = 0; i < v.length; i += 121)
    assert(
      Math.abs(all.out[i] - talk.out[i] - music.out[i] - ambient.out[i]) <= 2,
    );
  assert.deepEqual(all.out, mixAudio(v, bg, rows, m).out);
});
test("quiet voice with brief peak still boosts and loud mastered BGM is tamed", () => {
  const quietVoice = new Float32Array(rate * 6).fill(0.05);
  quietVoice[100] = 0.65; // single breath/pop peak
  const loudBg = new Float32Array(4800).fill(0.6);
  const m = {
    ...defaults(),
    volume: 10,
    fadeIn: 0,
    fadeOut: 0,
    sound: freshSound(),
  };
  const { voice } = envelope(quietVoice, m.sound);
  assert(voice >= 2, `expected quiet voice boost >= 2x, got ${voice}`);
  const voiceOnly = mixAudio(quietVoice, loudBg, rows, m, true, 6);
  const musicOnly = mixAudio(quietVoice, loudBg, rows, m, true, 5);
  assert(
    Math.abs(voiceOnly.out[rate]) > Math.abs(musicOnly.out[rate]) * 3,
    "narration should stay clearly louder than mastered BGM",
  );
});
test("cleanVoiceTrack suppresses lip-smack clicks and idle noise while preserving speech", () => {
  // 2 seconds stereo (rate * 2 * 2 floats): 0..1s quiet pause with a 4ms lip smack at 0.5s, 1..2s spoken 300Hz tone
  const v = new Float32Array(rate * 4);
  for (let i = 0; i < rate * 2; i++) {
    const t = i / rate;
    // Slight idle hiss
    let sample = ((i % 7) - 3) * 0.0005;
    // Short high-frequency mouth click at 0.5s (4 ms burst)
    if (i >= rate * 0.5 && i < rate * 0.5 + 160) {
      sample += Math.sin(2 * Math.PI * 5500 * t) * 0.12;
    }
    // Clear spoken vocal segment at 1.0s..2.0s
    if (i >= rate && i < rate * 2) {
      sample += Math.sin(2 * Math.PI * 300 * t) * 0.25;
    }
    v[i * 2] = sample;
    v[i * 2 + 1] = sample;
  }
  const cleaned = cleanVoiceTrack(v);
  let clickPeakRaw = 0,
    clickPeakClean = 0;
  for (let i = Math.floor(rate * 0.5); i < Math.floor(rate * 0.5) + 160; i++) {
    clickPeakRaw = Math.max(clickPeakRaw, Math.abs(v[i * 2]));
    clickPeakClean = Math.max(clickPeakClean, Math.abs(cleaned[i * 2]));
  }
  let speechPeakClean = 0;
  for (let i = Math.floor(rate * 1.3); i < Math.floor(rate * 1.7); i++) {
    speechPeakClean = Math.max(speechPeakClean, Math.abs(cleaned[i * 2]));
  }
  assert(
    clickPeakClean < clickPeakRaw * 0.25,
    `expected mouth click < 25% of raw (${clickPeakClean} vs ${clickPeakRaw})`,
  );
  assert(
    speechPeakClean > 0.2,
    `expected spoken tone preserved > 0.2, got ${speechPeakClean}`,
  );
  assert(validSound(freshSound()));
  assert(validSound({ ...freshSound(), cleanVoice: false }));
});
