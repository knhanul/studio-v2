// Builds the two example works used by README, START-HERE and the tests.
//   node --experimental-strip-types examples/make.mjs
// Needs FFmpeg on PATH (JPEG scene images). Audio is synthesized here, so the
// recitation is a hummed stand-in voice, not speech.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validate } from "../src/model.ts";
import { context, signature } from "../src/board.ts";
import { tasks, bind, freshMedia } from "../src/media.ts";
import { defaults } from "../src/timeline.ts";
import { looks } from "../src/captionLooks.ts";
import { standard } from "../src/lettering.ts";
import { emptyTransitions } from "../src/transitions.ts";
import { preset } from "../src/weather.ts";
import { freshSound, plain } from "../src/sound.ts";

const here = new URL(".", import.meta.url);
const rate = 16000,
  seconds = 12;

function wav(samples, sr) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sr, 24);
  out.writeUInt32LE(sr * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) =>
    out.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, v)) * 32767),
      44 + i * 2,
    ),
  );
  return "data:audio/wav;base64," + out.toString("base64");
}
// A hummed line per caption: syllable pulses on a falling pitch, silence between.
function voice(cues) {
  const s = new Float32Array(rate * seconds);
  for (const [n, c] of cues.entries()) {
    const syllables = c.text.replace(/\s/g, "").length;
    for (let i = Math.round(c.start * rate); i < c.end * rate; i++) {
      const t = i / rate - c.start,
        span = c.end - c.start,
        f = 150 + 30 * Math.sin(n) - 25 * (t / span),
        pulse = Math.sin((Math.PI * t * syllables) / span) ** 2,
        edge = Math.min(1, t / 0.05, (span - t) / 0.05);
      let v = 0;
      for (let h = 1; h <= 4; h++) v += Math.sin(2 * Math.PI * f * h * t) / h;
      s[i] = 0.32 * v * (0.25 + 0.75 * pulse) * edge;
    }
  }
  return s;
}
// The "test melody": a slow pentatonic phrase with a soft attack and decay.
function melody() {
  const s = new Float32Array(rate * seconds),
    notes = [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 12];
  notes.forEach((k, n) => {
    const f = 261.63 * 2 ** (k / 12);
    for (let i = n * rate; i < (n + 1) * rate; i++) {
      const t = i / rate - n,
        env = Math.min(1, t / 0.04) * Math.exp(-2.2 * t);
      s[i] +=
        0.3 *
        env *
        (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t));
    }
  });
  return s;
}
function peaks(s) {
  return Array.from({ length: 230 }, (_, i) => {
    let max = 0;
    for (
      let j = Math.floor((i * s.length) / 230);
      j < ((i + 1) * s.length) / 230;
      j++
    )
      max = Math.max(max, Math.abs(s[j]));
    return Math.round(max * 1000) / 1000;
  });
}
// Simple abstract landscapes: sky gradient, horizon band and a glow.
function image(dir, name, [top, bottom, ground, glow, x, y]) {
  const file = join(dir, name + ".jpg");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    `gradients=s=640x360:c0=${top}:c1=${bottom}:x0=0:y0=0:x1=0:y1=360:d=1`,
    "-vf",
    `drawbox=x=0:y=250:w=640:h=110:color=${ground}:t=fill,` +
      `drawbox=x=${x}:y=${y}:w=56:h=56:color=${glow}@0.85:t=fill,gblur=sigma=6`,
    "-frames:v",
    "1",
    "-q:v",
    "5",
    file,
  ]);
  return "data:image/jpeg;base64," + readFileSync(file).toString("base64");
}
function cues(list) {
  return list.map(([text, start, end]) => ({ text, start, end }));
}
function work({
  title,
  author,
  lines,
  scenes,
  art,
  style,
  music,
  pictures,
  mix,
  name,
}) {
  const dir = mkdtempSync(join(tmpdir(), "nuni-example-"));
  try {
    const cs = cues(lines),
      voiceSamples = voice(cs);
    const take = {
      name,
      data: wav(voiceSamples, rate),
      seconds,
      peaks: peaks(voiceSamples),
      cues: cs,
    };
    const p = {
      version: 2,
      title,
      author,
      body: lines.map((l) => l[0]).join("\n"),
      takes: [take],
      active: 0,
    };
    const board = {
      art,
      scenes: scenes.map(([title, visual, mood, startMs]) => ({
        startMs,
        kind: "image",
        title,
        visual,
        motion: "",
        mood,
      })),
      style,
      ratio: "16:9",
      source: "예제",
      signature: signature(context(p, take)),
      confirmed: true,
    };
    take.board = board;
    let lib = { ...freshMedia(), includeMusic: !!music };
    const jobs = tasks(board, seconds * 1000, lib);
    for (const j of jobs) {
      const asset = {
        id: "example-" + j.key.toLowerCase(),
        job: j.key,
        kind: j.kind,
        data:
          j.kind === "music"
            ? wav(music, rate)
            : image(dir, j.key, pictures[j.scene]),
        name: j.kind === "music" ? "시험 선율.wav" : j.key + ".jpg",
        seconds: j.kind === "music" ? seconds : 0,
        width: j.kind === "music" ? 0 : 640,
        height: j.kind === "music" ? 0 : 360,
        from: "예제",
        prompt: j.prompt,
        basis: j.basis,
        reference: "",
      };
      lib = bind(lib, j, asset);
    }
    take.media = lib;
    const keys = board.scenes.map((s, i) =>
      JSON.stringify([
        "S" + String(i + 1).padStart(2, "0"),
        s.startMs,
        s.title,
      ]),
    );
    take.mix = mix(keys);
    validate(structuredClone(p));
    return p;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const sound = work({
  name: "호숫가 낭송.wav",
  title: "호숫가의 하루",
  author: "",
  lines: [
    ["아침 물가에 바람이 머물고", 0.2, 2.7],
    ["윤슬이 발끝까지 밀려온다", 3.2, 5.7],
    ["한낮의 나무 그늘 아래", 6.2, 8.7],
    ["저녁 호수가 하루를 접는다", 9.2, 11.7],
  ],
  scenes: [
    ["아침 물가", "잔잔한 호수와 갈대, 낮게 깔린 아침 빛", "맑음", 0],
    ["윤슬", "물결 위에 부서지는 빛의 조각들", "설렘", 3000],
    ["나무 그늘", "호숫가 큰 나무와 흔들리는 그림자", "평온", 6000],
    ["저녁 호수", "붉게 물든 수면과 멀어지는 산 능선", "그리움", 9000],
  ],
  art: { id: "water", subject: 1, energy: 1 },
  style: "",
  music: melody(),
  pictures: {
    S01: ["0xbfe3f2", "0xf4efe0", "0x5f8f7a", "0xfff6d0", 470, 120],
    S02: ["0x7fb8d8", "0xd8eef5", "0x3d7a99", "0xffffff", 290, 210],
    S03: ["0xa8d5a2", "0xe8f2d8", "0x4d7a43", "0xfff1b0", 120, 90],
    S04: ["0x4a3e6b", "0xf2a477", "0x2d3a5c", "0xffc27a", 300, 200],
  },
  mix: (keys) => ({
    ...defaults(),
    volume: 20,
    lettering: { ...standard },
    weather: { [keys[1]]: preset("sun") },
    transitions: {
      ...emptyTransitions(),
      entries: { [keys[2]]: { kind: "dissolve", ms: 600 } },
    },
    sound: {
      ...freshSound(),
      scenes: Object.fromEntries(keys.map((k) => [k, plain()])),
    },
  }),
});

const demo = work({
  name: "물빛 저녁 낭송.wav",
  title: "물빛 저녁",
  author: "누니 예제",
  lines: [
    ["새벽 호수에 물안개가 피어오르고", 0, 2.6],
    ["노을빛 물결이 천천히 번진다", 3.1, 5.6],
    ["오후의 젖은 돌들이 반짝이고", 6.1, 8.6],
    ["밤이 오면 그리움이 물가에 남는다", 9.1, 11.6],
  ],
  scenes: [
    ["새벽 호수", "물안개가 낮게 흐르는 새벽 호수의 수면", "맑음", 0],
    ["노을 물결", "노을이 번지는 물결과 먼 산 능선", "따뜻함", 3000],
    ["반짝이는 돌", "햇살을 받아 반짝이는 물가의 젖은 돌", "평온", 6000],
    ["밤의 물가", "별빛이 내려앉은 물가와 잠든 나룻배", "그리움", 9000],
  ],
  art: { id: "water", subject: 4, energy: 1 },
  style: "",
  music: null,
  pictures: {
    S01: ["0xc9d6df", "0xeef2f3", "0x7d93a0", "0xffffff", 420, 140],
    S02: ["0xe9835f", "0xf6c98f", "0x6c4a5e", "0xffe0a0", 300, 200],
    S03: ["0x23313a", "0x3b4d57", "0x1a2328", "0xd9c38a", 90, 260],
    S04: ["0x0f1838", "0x2b3566", "0x0b1024", "0xfff3c0", 500, 60],
  },
  mix: (keys) => ({
    ...defaults(),
    ...looks["시 낭송"],
    cuts: {
      [keys[1]]: { move: "spiralOut", mode: "auto", fit: "cover", start: 3000 },
    },
    weather: {
      [keys[0]]: preset("petals"),
      [keys[1]]: preset("leaves"),
      [keys[2]]: preset("snow"),
      [keys[3]]: preset("stars"),
    },
    transitions: {
      intro: 0,
      outro: 1000,
      entries: {
        [keys[1]]: { kind: "fade", ms: 1000 },
        [keys[2]]: { kind: "dissolve", ms: 600 },
        [keys[3]]: { kind: "fadeblack", ms: 800 },
      },
    },
  }),
});

writeFileSync(
  new URL("NUNI-Studio-v2-0.20.0-sound.nuni.json", here),
  JSON.stringify(sound),
);
writeFileSync(
  new URL("NUNI-Studio-v2-0.20.0-demo.nuni.json", here),
  JSON.stringify(demo),
);
console.log("examples written");
