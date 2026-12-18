import test from "node:test";
import assert from "node:assert/strict";
import {
  paintWeather,
  preset,
  weatherNames,
  weatherSize,
} from "../src/weather.ts";
import { defaults, validateMix } from "../src/timeline.ts";
test("all eight weather layers are visible, animated and reproducible on seek", () => {
  for (const kind of Object.keys(weatherNames)) {
    const v = preset(kind);
    for (const [a, b] of [
      [16, 9],
      [9, 16],
      [1, 1],
    ]) {
      const [w, h] = weatherSize(a, b, v);
      const draw = (time) => {
        const d = new Uint8ClampedArray(w * h * 4);
        paintWeather(d, w, h, v, time, 2);
        return Buffer.from(d.buffer);
      };
      const f = draw(1.5);
      assert.ok(
        f.some((x, i) => i % 4 === 3 && x > 10),
        kind,
      );
      assert.ok(!f.equals(draw(2.5)), kind);
      assert.ok(f.equals(draw(1.5)), kind);
    }
  }
});
test("legacy and weather backups validate and reject unsupported values", () => {
  validateMix(defaults());
  const check = (patch) =>
    validateMix({
      ...defaults(),
      weather: { abc: { ...preset("rain"), ...patch } },
    });
  check({});
  for (const patch of [
    { density: -1 },
    { opacity: 101 },
    { wind: Infinity },
    { speed: "100" },
    { kind: "constructor" },
  ])
    assert.throws(() => check(patch));
});
