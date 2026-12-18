import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { paths, tones, curves, frameAt, atmosphere } from "../src/effects.ts";
import { validateMix, defaults } from "../src/timeline.ts";
import { photoFilters } from "../engine/photo.mjs";
test("all motion paths stay in frame and use bounded parameters", () => {
  for (const move of Object.keys(paths))
    for (const curve of Object.keys(curves))
      for (const strength of [25, 100, 150])
        for (let i = 0; i <= 100; i++) {
          const { x, y, z, angle, margin } = frameAt(
            { move, curve, strength },
            i / 100,
          );
          assert.ok(
            Math.max(Math.abs(x), Math.abs(y)) * 2 <= z - 1 + 1e-7,
            move,
          );
          assert.ok(
            Math.cos((angle * Math.PI) / 180) +
              (Math.abs(Math.sin((angle * Math.PI) / 180)) * 16) / 9 <=
              1 + margin + 1e-7,
          );
        }
  const validate = (cut) =>
    validateMix({
      ...defaults(),
      cuts: { a: { move: "in", mode: "auto", fit: "cover", start: 0, ...cut } },
    });
  validate({});
  for (const bad of [
    { move: "constructor" },
    { curve: "bad" },
    { strength: 0 },
    { strength: "50" },
    { tone: "invalid" },
  ])
    assert.throws(() => validate(bad));
});
test(
  "FFmpeg encodes every move and tone, motion keeps corners covered",
  { skip: !process.env.TEST_RENDER },
  () => {
    const modes = Object.keys(tones);
    Object.keys(paths).forEach((move, i) => {
      const c = {
        move,
        tone: modes[i % modes.length],
        strength: 150,
        curve: Object.keys(curves)[i % 4],
      };
      const [w, h] = i % 2 ? [160, 90] : [90, 160];
      const filters = photoFilters(c, 9, w, h, 30);
      assert.ok(atmosphere(c, 0.5));
      const raw = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-filter_threads",
        "1",
        "-f",
        "lavfi",
        "-i",
        "color=white:s=" + w + "x" + h + ":d=0.02",
        "-vf",
        filters.join(","),
        "-frames:v",
        "9",
        "-pix_fmt",
        "gray",
        "-f",
        "rawvideo",
        "pipe:1",
      ]);
      assert.equal(raw.length, w * h * 9);
      for (let j = 0; j < 9; j++)
        for (const at of [0, w - 1, w * h - 1, w * h - w])
          assert.ok(
            raw[j * w * h + at] > 35,
            move + " " + c.tone + " corner " + at,
          );
    });
  },
);
test(
  "focus progressively restores fine details",
  { skip: !process.env.TEST_RENDER },
  () => {
    const filters = photoFilters(
      { move: "still", tone: "focus", curve: "smooth" },
      10,
      320,
      180,
      30,
    );
    const raw = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-filter_threads",
      "1",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=320x180:d=0.01",
      "-vf",
      filters.join(","),
      "-frames:v",
      "10",
      "-pix_fmt",
      "gray",
      "-f",
      "rawvideo",
      "pipe:1",
    ]);
    function detail(i) {
      let sum = 0;
      for (let j = 1; j < 57600; j++)
        sum += Math.abs(raw[i * 57600 + j] - raw[i * 57600 + j - 1]);
      return sum;
    }
    assert.ok(detail(0) < detail(5) && detail(5) < detail(9));
  },
);
