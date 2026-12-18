import { standard } from "../src/lettering.ts";
import { preset } from "../src/weather.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fresh } from "../src/model.ts";
import { signature, context } from "../src/board.ts";
import { freshMedia, bind, tasks } from "../src/media.ts";
import { defaults, sequence } from "../src/timeline.ts";
import { plan } from "../src/exportPlan.ts";
import { render } from "../engine/render.mjs";
test(
  "FFmpeg MP4 with timed voice, music, short clip, caption and cancellation",
  { skip: !process.env.TEST_RENDER, timeout: 120000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "nuni test-"));
    const ff = (...args) =>
      execFileSync("ffmpeg", ["-loglevel", "error", ...args], {
        cwd: dir,
        maxBuffer: 32 * 1024 ** 2,
      });
    function data(name, mime, src, ...args) {
      ff("-f", "lavfi", "-i", src, ...args, name);
      return (
        "data:" +
        mime +
        ";base64," +
        readFileSync(join(dir, name)).toString("base64")
      );
    }
    try {
      const p = fresh();
      const t = {
        name: "test",
        data: data("voice.wav", "audio/wav", "sine=f=440:d=2:r=48000"),
        seconds: 2,
        peaks: [0, 1],
        cues: [{ start: 0.2, end: 1.4, text: "고요한 밤" }],
        mix: defaults(),
      };
      p.takes = [t];
      const b = (t.board = {
        ratio: "16:9",
        style: "",
        source: "local",
        confirmed: true,
        signature: signature(context(p, t)),
        scenes: [0, 1000].map((startMs, i) => ({
          startMs,
          kind: i ? "video" : "image",
          title: "하늘" + i,
          visual: "별빛",
          motion: "",
          mood: "고요",
        })),
      });
      let m = freshMedia();
      const png = data(
        "red.png",
        "image/png",
        "color=red:s=320x180",
        "-frames:v",
        "1",
        "-threads",
        "1",
      );
      const video = data(
        "blue.mp4",
        "video/mp4",
        "color=blue:s=320x180:r=30:d=0.3",
        "-c:v",
        "libx264",
      );
      const audio = data("music.mp3", "audio/mpeg", "sine=f=880:d=0.6:r=48000");
      for (const j of tasks(b, 2000, m))
        m = bind(m, j, {
          kind: j.kind,
          id: j.key,
          name: j.key,
          from: "test",
          data: j.kind === "image" ? png : j.kind === "video" ? video : audio,
          seconds: j.kind === "video" ? 0.3 : j.kind === "music" ? 0.6 : 0,
          width: 320,
          height: 180,
        });
      t.media = m;
      const rows = sequence(b, 2000, t.mix, m);
      t.mix.cuts[rows[0].key] = {
        ...rows[0].cut,
        move: "spiralIn",
        tone: "focus",
        curve: "smooth",
        strength: 75,
      };
      t.mix.cuts[rows[1].key] = { ...rows[1].cut, start: 1100, mode: "loop" };
      const req = {
        project: p,
        options: { size: 1080, music: true, captions: true },
      };
      const dest = join(dir, "작품.mp4");
      const steps = [];
      await render(req, dest, { progress: (n) => steps.push(n) });
      assert.equal(steps.at(-1), 100);
      const probe = (path) =>
        JSON.parse(
          execFileSync("ffprobe", [
            "-v",
            "error",
            "-show_streams",
            "-of",
            "json",
            path,
          ]),
        ).streams;
      const [v, a] = probe(dest);
      assert.deepEqual(
        [
          v.codec_name,
          v.width,
          v.height,
          v.nb_frames,
          a.codec_name,
          a.sample_rate,
        ],
        ["h264", 1920, 1080, "60", "aac", "48000"],
      );
      assert(Math.abs(+a.duration - 2) < 0.025);
      const pix = (s) =>
        ff(
          "-ss",
          String(s),
          "-i",
          dest,
          "-frames:v",
          "1",
          "-vf",
          "scale=160:90",
          "-pix_fmt",
          "rgb24",
          "-f",
          "rawvideo",
          "-",
        );
      const red = pix(1.05),
        blue = pix(1.15);
      assert(red[0] > 220 && blue[2] > 220);
      assert(red.some((x, i) => i % 3 === 1 && x > 70));
      assert(!pix(1.75).some((x, i) => i % 3 === 1 && x > 70));
      const pcm = ff(
        "-i",
        dest,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "48000",
        "-f",
        "f32le",
        "-",
      );
      function tone(freq, at, samples = pcm) {
        let x = 0,
          y = 0;
        for (let i = 0; i < 4800; i++) {
          const sample = samples.readFloatLE((i + at * 48000) * 4),
            r = (i * 2 * Math.PI * freq) / 48000;
          x += sample * Math.cos(r);
          y += sample * Math.sin(r);
        }
        return Math.hypot(x, y);
      }
      assert(tone(440, 0.2) > 50 && tone(440, 1.7) > 50 && tone(880, 0.8) > 2);
      assert(tone(880, 0.8) > tone(880, 0) * 2);
      t.mix.sound = { duck: 75, restore: 500, normalize: false, scenes: {} };
      const reduced = join(dir, "duck.mp4");
      await render(req, reduced);
      const shifted = ff(
        "-i",
        reduced,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "48000",
        "-f",
        "f32le",
        "-",
      );
      const ratio = tone(880, 0.8, shifted) / tone(880, 0.8);
      assert(
        ratio > 0.16 && ratio < 0.36,
        "expected 75% duck, got ratio " + ratio,
      );
      assert(tone(440, 0.8, shifted) > 50);
      delete t.mix.sound;
      await assert.rejects(render(req, dest), /기존 파일/);
      const ctrl = new AbortController();
      await assert.rejects(
        render(req, join(dir, "cancel.mp4"), {
          signal: ctrl.signal,
          progress: (n) => {
            if (n > 0) ctrl.abort();
          },
        }),
      );
      assert(
        !readdirSync(dir).some(
          (s) => s.startsWith(".nuni-") || s === "cancel.mp4",
        ),
      );
      if (process.env.SAMPLE_DIR)
        writeFileSync(
          join(process.env.SAMPLE_DIR, "sample.json"),
          JSON.stringify(req),
        );
      req.options = { size: 2160, music: false, captions: false };
      t.mix.cuts[rows[1].key].mode = "auto";
      assert.equal(plan(req).width, 3840);
      const out = join(dir, "4K.mp4");
      await render(req, out);
      const [hi] = probe(out);
      assert.deepEqual([hi.width, hi.height, hi.nb_frames], [3840, 2160, "60"]);
      b.ratio = "9:16";
      assert.throws(() => plan(req), /미디어/);
      req.options = { size: 1080, music: true, captions: true };
      t.mix.repeat = false;
      t.mix.cuts[rows[0].key].move = "left";
      t.mix.cuts[rows[0].key].fit = "contain";
      t.mix.cuts[rows[1].key].mode = "hold";
      for (const ratio of ["9:16", "1:1"]) {
        b.ratio = ratio;
        for (const j of tasks(b, 2000, m))
          m = bind(
            m,
            j,
            m.assets.find((a) => a.id === j.key),
          );
        t.media = m;
        const output = join(
          dir,
          ratio === "9:16" ? "portrait.mp4" : "square.mp4",
        );
        t.mix.transitions = {
          intro: 200,
          outro: 200,
          entries: {
            [rows[1].key]: {
              kind: ratio === "9:16" ? "wipeleft" : "wiperight",
              ms: 300,
            },
          },
        };
        await render(req, output);
        const [clip, sound] = probe(output);
        assert.deepEqual(
          [clip.width, clip.height, clip.nb_frames],
          [1080, ratio === "9:16" ? 1920 : 1080, "60"],
        );
        assert(Math.abs(+sound.duration - 2) < 0.025);
      }
      b.scenes.push({ ...b.scenes[0], title: "마지막", startMs: 1500 });
      // Adding the third scene changes both the second clip duration and the BGM prompt.
      for (const job of tasks(b, 2000, m)) {
        const id = job.key === "S03-image" ? "S01-image" : job.key;
        m = bind(m, job, { ...m.assets.find((a) => a.id === id), id: job.key });
      }
      t.media = m;
      const last = sequence(b, 2000, t.mix, m)[2];
      t.mix.transitions.entries[last.key] = { kind: "fadewhite", ms: 200 };
      t.mix.weather = {
        [rows[0].key]: preset("rain"),
        [rows[1].key]: preset("fog"),
        [last.key]: preset("sun"),
      };
      t.mix.lettering = {
        ...standard,
        enter: "zoom",
        exit: "soft",
        duration: 430,
      };
      const mixed = join(dir, "mixed.mp4");
      await render(req, mixed);
      const [film, voice] = probe(mixed);
      assert.equal(film.nb_frames, "60");
      assert.ok(Math.abs(+voice.duration - 2) < 0.025);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
