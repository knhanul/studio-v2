// Each path uses normalized scene time, independent of the narration clock.
// Horizontal and vertical coordinates denote image displacement in frame fractions.
function path(
  group: string,
  label: string,
  z0 = 0,
  z1 = z0,
  x0 = 0,
  x1 = 0,
  y0 = 0,
  y1 = 0,
  arcX = 0,
  arcY = 0,
  arcZoom = 0,
  turn = 0,
) {
  return { group, label, z0, z1, x0, x1, y0, y1, arcX, arcY, arcZoom, turn };
}
const zoom = "확대·축소",
  pan = "수평·수직",
  diag = "대각선",
  travel = "이동하며 확대",
  away = "이동하며 축소",
  arc = "곡선·왕복",
  roll = "회전";
export const paths = {
  still: path("기본", "고정"),
  in: path(zoom, "천천히 확대", 0, 0.12),
  out: path(zoom, "천천히 축소", 0.12, 0),
  push: path(zoom, "깊게 접근", 0, 0.32),
  pull: path(zoom, "멀리 물러나기", 0.32, 0),
  breathe: path(zoom, "확대 후 복귀", 0, 0, 0, 0, 0, 0, 0, 0, 0.14),
  open: path(zoom, "축소 후 복귀", 0.15, 0.15, 0, 0, 0, 0, 0, 0, -0.15),
  left: path(pan, "왼쪽 이동", 0.12, 0.12, 0.05, -0.05),
  right: path(pan, "오른쪽 이동", 0.12, 0.12, -0.05, 0.05),
  up: path(pan, "위로 이동", 0.14, 0.14, 0, 0, 0.06, -0.06),
  down: path(pan, "아래로 이동", 0.14, 0.14, 0, 0, -0.06, 0.06),
  nw: path(diag, "왼쪽 위로", 0.16, 0.16, 0.07, -0.07, 0.07, -0.07),
  ne: path(diag, "오른쪽 위로", 0.16, 0.16, -0.07, 0.07, 0.07, -0.07),
  sw: path(diag, "왼쪽 아래로", 0.16, 0.16, 0.07, -0.07, -0.07, 0.07),
  se: path(diag, "오른쪽 아래로", 0.16, 0.16, -0.07, 0.07, -0.07, 0.07),
  inLeft: path(travel, "왼쪽으로 확대", 0, 0.24, 0, -0.1),
  inRight: path(travel, "오른쪽으로 확대", 0, 0.24, 0, 0.1),
  inUp: path(travel, "위로 확대", 0, 0.24, 0, 0, 0, -0.1),
  inDown: path(travel, "아래로 확대", 0, 0.24, 0, 0, 0, 0.1),
  outLeft: path(away, "왼쪽으로 축소", 0.24, 0, 0.1, 0),
  outRight: path(away, "오른쪽으로 축소", 0.24, 0, -0.1, 0),
  outUp: path(away, "위로 축소", 0.24, 0, 0, 0, 0.1, 0),
  outDown: path(away, "아래로 축소", 0.24, 0, 0, 0, -0.1, 0),
  rise: path(
    arc,
    "오른쪽으로 떠오르기",
    0.2,
    0.2,
    -0.08,
    0.08,
    0,
    0,
    0,
    -0.075,
  ),
  fall: path(arc, "왼쪽으로 내려가기", 0.2, 0.2, 0.08, -0.08, 0, 0, 0, 0.075),
  sway: path(arc, "좌우로 돌아오기", 0.18, 0.18, -0.05, -0.05, 0, 0, 0.12),
  float: path(arc, "위아래로 돌아오기", 0.18, 0.18, 0, 0, 0.05, 0.05, 0, -0.12),
  bow: path(arc, "휘어지며 접근", 0.14, 0.24, 0, 0, 0.05, -0.08, 0.06, 0),
  cw: path(roll, "시계 방향", 0, 0, 0, 0, 0, 0, 0, 0, 0, 2),
  ccw: path(roll, "반시계 방향", 0, 0, 0, 0, 0, 0, 0, 0, 0, -2),
  spiralIn: path(roll, "회전하며 접근", 0, 0.22, 0, 0, 0, 0, 0, 0, 0, 3),
  spiralOut: path(roll, "회전하며 후퇴", 0.22, 0, 0, 0, 0, 0, 0, 0, 0, -3),
};
export const moves = Object.fromEntries(
  Object.entries(paths).map(([k, p]) => [k, p.label]),
) as Record<keyof typeof paths, string>;
export const curves = {
  linear: "일정하게",
  smooth: "부드럽게",
  easeIn: "점점 빠르게",
  easeOut: "점점 느리게",
};
export const tones = {
  none: "원본",
  focus: "선명해지기",
  defocus: "흐려지기",
  dream: "몽환적인 흐림",
  dawn: "밝아지기",
  dusk: "어두워지기",
  pulse: "빛이 스치기",
  mono: "흑백",
  color: "색이 살아나기",
  memory: "색이 바래기",
  vivid: "선명한 색감",
  mist: "옅은 안개",
};
export type Effect = {
  move: keyof typeof paths;
  curve?: keyof typeof curves;
  strength?: number;
  tone?: keyof typeof tones;
};
export function validEffect(c: Effect) {
  return (
    typeof c.move === "string" &&
    Object.hasOwn(paths, c.move) &&
    (c.strength === undefined ||
      (Number.isInteger(c.strength) &&
        c.strength >= 25 &&
        c.strength <= 150)) &&
    (c.curve === undefined ||
      (typeof c.curve === "string" && Object.hasOwn(curves, c.curve))) &&
    (c.tone === undefined ||
      (typeof c.tone === "string" && Object.hasOwn(tones, c.tone)))
  );
}
export function progress(c: Effect, f: number) {
  const t = Math.min(1, Math.max(0, f));
  return c.curve === "smooth"
    ? t * t * (3 - 2 * t)
    : c.curve === "easeIn"
      ? t * t
      : c.curve === "easeOut"
        ? t * (2 - t)
        : t;
}
export function frameAt(c: Effect, f: number) {
  const p = paths[c.move],
    t = progress(c, f),
    s = (c.strength ?? 100) / 100,
    w = Math.sin(Math.PI * t);
  const mix = (a: number, b: number, k: number) =>
    s * (a + (b - a) * t + k * w);
  return {
    z: 1 + mix(p.z0, p.z1, p.arcZoom),
    x: mix(p.x0, p.x1, p.arcX),
    y: mix(p.y0, p.y1, p.arcY),
    angle: p.turn * s * (2 * t - 1),
    margin: Math.abs(p.turn) * s * 0.034,
  };
}
export function motion(move: Effect["move"], f: number, c: Effect = { move }) {
  if (move === "still") return "none";
  const { z, x, y, angle, margin } = frameAt(c, f);
  return (
    (margin ? "rotate(" + angle + "deg) scale(" + (1 + margin) + ") " : "") +
    (x || y ? "translate(" + 100 * x + "%," + 100 * y + "%) " : "") +
    "scale(" +
    z +
    ")"
  );
}
export function atmosphere(c: Effect, f: number) {
  const t = progress(c, f),
    s = (c.strength ?? 100) / 100;
  switch (c.tone) {
    case "focus":
    case "defocus":
    case "dream":
      return (
        "blur(" +
        0.52 *
          s *
          (c.tone === "focus" ? 1 - t : c.tone === "defocus" ? t : 0.45) +
        "cqmin)"
      );
    case "dawn":
    case "dusk":
      return (
        "brightness(" + (1 - 0.45 * s * (c.tone === "dawn" ? 1 - t : t)) + ")"
      );
    case "pulse":
      return "brightness(" + (1 + 0.22 * s * Math.sin(Math.PI * t)) + ")";
    case "mono":
      return "grayscale(1)";
    case "color":
      return "saturate(" + t + ")";
    case "memory":
      return "saturate(" + (1 - t) + ")";
    case "vivid":
      return "saturate(" + (1 + 0.45 * s) + ")";
    case "mist":
      return (
        "contrast(" + (1 - 0.32 * s) + ") brightness(" + (1 + 0.17 * s) + ")"
      );
    default:
      return "none";
  }
}
