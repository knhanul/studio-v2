export const weatherNames = {
  petals: "꽃잎",
  leaves: "낙엽",
  snow: "눈",
  rain: "비",
  fog: "안개",
  stars: "별빛",
  sun: "햇살",
  dust: "빛 입자",
};
export type Weather = {
  kind: keyof typeof weatherNames;
  density: number;
  speed: number;
  wind: number;
  opacity: number;
};
export function preset(kind: Weather["kind"]): Weather {
  return {
    kind,
    density: 60,
    speed: 100,
    wind: kind === "rain" ? -20 : kind === "stars" ? 0 : 35,
    opacity: kind === "fog" ? 55 : kind === "rain" ? 65 : 85,
  };
}
export function validWeather(data: Record<string, Weather>) {
  const inRange = (v: number, a: number, b: number) =>
    Number.isInteger(v) && v >= a && v <= b;
  return (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Object.values(data).every(
      (v) =>
        v &&
        typeof v.kind === "string" &&
        Object.hasOwn(weatherNames, v.kind) &&
        inRange(v.density, 1, 100) &&
        inRange(v.speed, 10, 200) &&
        inRange(v.wind, -100, 100) &&
        inRange(v.opacity, 1, 100),
    )
  );
}
export function weatherSize(w: number, h: number, v: Weather) {
  const size = v.kind === "fog" || v.kind === "sun" ? 432 : 960;
  const dim = (n: number) =>
    Math.max(2, 2 * Math.round((n * size) / Math.max(w, h) / 2));
  return [dim(w), dim(h)];
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const wrap = (v: number) => v - Math.floor(v);
// Absolute time and stable seeds keep preview, scrubbing and MP4 in sync.
export function paintWeather(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  v: Weather,
  seconds: number,
  seed: number,
) {
  buf.fill(0);
  let state = (seed + 1) * 7919;
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const t = (seconds * v.speed) / 100,
    wind = v.wind / 100,
    d = v.density / 100,
    alpha = v.opacity / 100,
    kind = v.kind;
  const { sin, cos, abs, sqrt, exp } = Math;
  function put(
    x: number,
    y: number,
    r: number,
    g: number,
    b: number,
    opacity: number,
  ) {
    const k = (y * w + x) * 4,
      a = clamp(opacity * alpha);
    if (a < 0.002) return;
    const old = (buf[k + 3] / 255) * (1 - a),
      sum = a + old;
    buf[k] = (r * a + buf[k] * old) / sum;
    buf[k + 1] = (g * a + buf[k + 1] * old) / sum;
    buf[k + 2] = (b * a + buf[k + 2] * old) / sum;
    buf[k + 3] = sum * 255;
  }
  if (kind === "fog" || kind === "sun") {
    for (let y = 0; y < h; y++) {
      const dy = y / h;
      for (let x = 0; x < w; x++) {
        const dx = x / w;
        if (kind === "fog") {
          const a = dx - t * wind * 0.09;
          const b =
            dy +
            0.036 * sin(9 * a + t * 0.22) +
            0.025 * sin(17 * a - 3 * dy + t * 0.35);
          const ribbon =
            exp(-32 * (b - 0.64) ** 2) +
            0.56 * exp(-110 * (b - 0.86) ** 2) +
            0.32 * exp(-130 * (b - 0.39) ** 2);
          const cloud =
            0.58 +
            0.15 * sin(7 * a + 17 * b) +
            0.13 * cos(36 * b + 14 * a - t * 0.32) +
            0.1 * sin(50 * b - 23 * a + t * 0.36);
          put(x, y, 228, 242, 248, (0.18 + d) * ribbon * cloud);
        } else {
          const u = dx - 0.78 + 0.045 * sin(t * 0.34) * wind,
            dist = sqrt(u * u + dy * dy);
          const a = (u + 0.3 * dy) / (0.26 + dy) + wind * 0.045 * sin(t * 0.3);
          const bands =
            0.55 +
            0.22 * sin(31 * a + t * 0.26) +
            0.14 * sin(76 * a - t * 0.16) +
            0.08 * sin(134 * a + t * 0.47);
          const beams = exp(-5 * a * a) * bands ** 2 * (1 - 0.74 * dy);
          put(
            x,
            y,
            255,
            238,
            176,
            (0.25 + d) * (0.86 * exp(-11 * dist * dist) + beams),
          );
        }
      }
    }
    return;
  }
  const count = Math.ceil(
    { petals: 82, leaves: 57, rain: 360, snow: 240, stars: 148, dust: 104 }[
      kind
    ] * d,
  );
  const scale = Math.min(w, h) / 540;
  for (let i = 0; i < count; i++) {
    const depth = 0.28 + 0.72 * rand(),
      phase = rand() * 6.283,
      base = rand(),
      start = rand(),
      shade = rand(),
      rate = 0.74 + rand() * 0.5;
    const falling = kind !== "dust" && kind !== "stars";
    const speed =
      kind === "rain"
        ? 0.92
        : kind === "snow"
          ? 0.14
          : kind === "dust"
            ? -0.062
            : kind === "stars"
              ? 0
              : 0.22;
    const wave = phase + t * (1.6 + depth) * rate;
    const drift =
      wind * t * (kind === "rain" ? 0.32 : kind === "stars" ? 0 : 0.19) * depth;
    const swirl =
      kind === "rain" || kind === "stars"
        ? 0
        : 0.042 * sin(wave * 0.62) + 0.016 * cos(wave);
    const x = (wrap(base + drift + swirl) * 1.14 - 0.07) * w;
    const y =
      (wrap(
        start +
          t * speed * rate * depth +
          (falling && kind !== "rain" ? 0.012 * sin(wave) : 0),
      ) *
        1.16 -
        0.08) *
      h;
    const radius =
      scale *
      depth *
      { rain: 24, petals: 13, leaves: 17, snow: 4, stars: 10, dust: 18 }[kind];
    const angle =
      kind === "rain"
        ? Math.atan2(-wind * 0.32 * w, 0.92 * rate * h)
        : wave * 0.73 + sin(wave * 0.9);
    const cs = cos(angle),
      sn = sin(angle),
      pulse = 0.5 + 0.5 * sin(wave);
    const extent = radius * 1.25 + 1;
    const xmin = Math.max(0, Math.floor(x - extent)),
      xmax = Math.min(w - 1, Math.ceil(x + extent));
    const ymin = Math.max(0, Math.floor(y - extent)),
      ymax = Math.min(h - 1, Math.ceil(y + extent));
    for (let j = ymin; j <= ymax; j++)
      for (let k = xmin; k <= xmax; k++) {
        const dx = (k - x) / radius,
          dy = (j - y) / radius,
          r2 = dx * dx + dy * dy;
        if (r2 > 1.4) continue;
        const u = dx * cs + dy * sn,
          q = dy * cs - dx * sn;
        if (kind === "rain") {
          put(
            k,
            j,
            205,
            230,
            255,
            clamp(1 - abs(u) * radius * 0.95) * (0.42 + 0.28 * q) * depth,
          );
          continue;
        }
        if (kind === "snow") {
          put(k, j, 244, 250, 255, exp(-r2 * 3) * (0.55 + 0.6 * depth));
          continue;
        }
        if (kind === "dust" || kind === "stars") {
          const ray = kind === "stars" ? exp(-abs(dx * dy) * 120 - 2 * r2) : 0;
          const glow = exp(-5 * r2) * 0.35 + exp(-65 * r2) + ray * 0.85;
          put(
            k,
            j,
            255,
            kind === "stars" ? 252 : 222,
            kind === "stars" ? 247 : 119,
            glow * (0.21 + pulse * 0.85) * depth,
          );
          continue;
        }
        const leaf = kind === "leaves",
          fold = 0.25 + 0.75 * abs(sin(wave)),
          z = q + 0.09 * sin(u * 3 + wave);
        const width = leaf
          ? 0.47 * (1 - u * u)
          : 0.68 * sqrt(Math.max(0, 1 - u * u)) * (1 + 0.34 * u);
        const edge = (width * fold - abs(z)) * radius;
        if (edge < -0.5 || u > 1 || u < -1) continue;
        const light = clamp(0.46 + 0.32 * u + (0.22 * z) / fold + 0.18 * shade);
        const a = clamp(0.5 + edge) * (0.6 + 0.48 * depth);
        if (leaf)
          put(
            k,
            j,
            180 + 75 * light,
            55 + 94 * shade + 45 * light,
            18 + 31 * light,
            a * (abs(z) < 0.035 ? 0.55 : 1),
          );
        else
          put(
            k,
            j,
            245 + 10 * light,
            67 + 126 * light + 23 * shade,
            115 + 95 * light,
            a,
          );
      }
  }
}
