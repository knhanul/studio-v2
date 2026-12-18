import type { Cue } from "./model.ts";
export type Mode = "replace" | "cut" | "mute";
export const ms = (v: number) => Math.round(v * 1000) / 1000;
// Preserve duration exactly outside the chosen range. Only the inside edges fade.
export function splicePCM(
  pcm: Float32Array,
  a: number,
  b: number,
  insert: Float32Array,
  rate: number,
) {
  if (
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    a < 0 ||
    b > pcm.length ||
    a >= b ||
    (b - a === pcm.length && !insert.length)
  )
    throw Error("선택 구간을 확인하세요.");
  const out = new Float32Array(pcm.length - (b - a) + insert.length);
  out.set(pcm.subarray(0, a));
  out.set(insert, a);
  out.set(pcm.subarray(b), a + insert.length);
  const fade = Math.min(
    Math.round(rate * 0.004),
    Math.floor(insert.length / 2),
  );
  for (let j = 0; j < fade; j++) {
    if (a) out[a + j] *= j / fade;
    if (b < pcm.length) out[a + insert.length - 1 - j] *= j / fade;
  }
  const left = Math.min(a, Math.round(rate * 0.004)),
    right = Math.min(pcm.length - b, Math.round(rate * 0.004));
  for (let i = 0; i < left; i++) out[a - 1 - i] *= i / left;
  for (let i = 0; i < right; i++) out[a + insert.length + i] *= i / right;
  return out;
}
export function remap(
  cues: Cue[],
  a: number,
  b: number,
  length: number,
): Cue[] {
  const move = (v: number | null) =>
    v === null
      ? null
      : v <= a
        ? v
        : v >= b
          ? ms(v + length - (b - a))
          : ms(a + ((v - a) * length) / (b - a));
  return cues.map((c) => {
    if (c.end !== null && c.end <= a) return { ...c };
    if (c.start !== null && c.start >= b)
      return { ...c, start: move(c.start), end: move(c.end) };
    if (c.start === null && c.end === null) return { ...c };
    const start = move(c.start),
      end = move(c.end);
    if (start !== null && end !== null && end <= start)
      return { ...c, start: null, end: null, review: true };
    return { ...c, start, end, review: true };
  });
}
