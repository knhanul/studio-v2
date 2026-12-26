import { validSound, type Sound } from "./sound.ts";
import {
  validLettering,
  validCaptionStyle,
  type Lettering,
  type CaptionStyle,
} from "./lettering.ts";
import { validWeather, type Weather } from "./weather.ts";
import { type Transitions, validTransitions } from "./transitions.ts";
import { sid, type Board } from "./board.ts";
import { freshMedia, tasks, status, selected, type Library } from "./media.ts";
import { validEffect, type Effect } from "./effects.ts";
export { motion, moves } from "./effects.ts";
export const modes = {
  auto: "전체 길이 맞춤",
  hold: "원속도 · 끝 화면 유지",
  loop: "원속도 · 반복",
};
export const positions = {
  bottom: "하단",
  center: "중앙",
  top: "상단",
  off: "숨김",
};
export type Cut = Effect & {
  mode: keyof typeof modes;
  fit: "cover" | "contain";
  start: number;
};
export type Mix = {
  sound?: Sound;
  lettering?: Lettering;
  captionStyles?: CaptionStyle[];
  weather?: Record<string, Weather>;
  transitions?: Transitions;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  repeat: boolean;
  size: number;
  position: keyof typeof positions;
  box: boolean;
  color: string;
  cuts: Record<string, Cut>;
};
export const defaults = (): Mix => ({
  volume: 8,
  fadeIn: 2,
  fadeOut: 3,
  repeat: true,
  size: 5,
  position: "bottom",
  box: true,
  color: "#ffffff",
  cuts: {},
});
export function validateMix(m: Mix) {
  const range = (x: number, a: number, b: number) =>
    Number.isFinite(x) && x >= a && x <= b;
  if (
    !m ||
    (m.sound !== undefined && !validSound(m.sound)) ||
    (m.lettering !== undefined && !validLettering(m.lettering)) ||
    (m.captionStyles !== undefined &&
      (!Array.isArray(m.captionStyles) ||
        m.captionStyles.length > 30 ||
        !m.captionStyles.every(validCaptionStyle))) ||
    (m.weather !== undefined && !validWeather(m.weather)) ||
    (m.transitions !== undefined && !validTransitions(m.transitions)) ||
    !range(m.volume, 0, 100) ||
    !range(m.fadeIn, 0, 30) ||
    !range(m.fadeOut, 0, 30) ||
    !range(m.size, 3, 9) ||
    typeof m.color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(m.color) ||
    !Object.hasOwn(positions, m.position) ||
    typeof m.box !== "boolean" ||
    typeof m.repeat !== "boolean" ||
    !m.cuts ||
    typeof m.cuts !== "object" ||
    Array.isArray(m.cuts) ||
    Object.values(m.cuts).some(
      (c) =>
        !c ||
        !Number.isSafeInteger(c.start) ||
        c.start < 0 ||
        !validEffect(c) ||
        !Object.hasOwn(modes, c.mode) ||
        !["cover", "contain"].includes(c.fit),
    )
  )
    throw Error("타임라인 설정을 확인하세요.");
  return m;
}
export function sequence(
  b: Board,
  total: number,
  m: Mix,
  lib: Library = freshMedia(),
) {
  const jobs = tasks(b, total, lib);
  const rows = b.scenes.flatMap((s, i) => {
    const id = sid(i),
      sceneKey = JSON.stringify([id, s.startMs, s.title]);
    const sceneCut: Cut = m.cuts[sceneKey] ?? {
      move: "still",
      mode: "auto",
      fit: "cover",
      start: s.startMs,
    };
    if (b.mode === "full-video") {
      const sceneClips = jobs.filter((j) => j.scene === id && j.kind === "video");
      if (sceneClips.length) {
        return sceneClips.map((j) => {
          const clipKey =
            sceneClips.length === 1
              ? sceneKey
              : JSON.stringify([j.key, j.start, s.title]);
          const cut: Cut = m.cuts[clipKey] ?? {
            ...sceneCut,
            start: j.start,
          };
          const asset = selected(lib, j.key);
          const st = status(j, lib, jobs);
          const targetMs = j.end - j.start;
          const actualMs = asset ? Math.round(asset.seconds * 1000) : 0;
          const note = !asset
            ? "미디어 없음"
            : actualMs < targetMs * 0.5
              ? "클립 길이 부족 · 확인 필요"
              : st === "review"
                ? "재검토 필요"
                : "";
          return {
            id: j.key,
            key: clipKey,
            cut,
            asset,
            note,
            title: sceneClips.length === 1 ? s.title : `${s.title} · ${j.key}`,
            start: j.start,
            end: j.end,
          };
        });
      }
      return [
        {
          id,
          key: sceneKey,
          cut: sceneCut,
          asset: undefined,
          note: "미디어 없음",
          title: s.title,
          start: s.startMs,
          end: total,
        },
      ];
    }
    const job = jobs.find((j) => j.key === id + "-" + s.kind);
    if (!job) {
      return [
        {
          id,
          key: sceneKey,
          cut: sceneCut,
          asset: undefined,
          note: "미디어 없음",
          title: s.title,
          start: s.startMs,
          end: total,
        },
      ];
    }
    const state = status(job, lib, jobs);
    const image = selected(lib, id + "-image");
    const asset = state === "ready" ? selected(lib, job.key) : image;
    const note =
      state === "ready"
        ? ""
        : (state === "review" ? "재검토 · " : "") +
          (asset
            ? s.kind === "video"
              ? "기준 이미지 사용"
              : "이미지 확인 필요"
            : "미디어 없음");
    return [
      {
        id,
        key: sceneKey,
        cut: sceneCut,
        asset,
        note,
        title: s.title,
        start: s.startMs,
        end: total,
      },
    ];
  });
  // Bound each edit to half the original distance on either side so cuts stay ordered.
  return rows
    .map((r, i) => {
      const min = i ? Math.ceil((rows[i - 1].start + r.start) / 2) : 0;
      const max = i
        ? Math.ceil((r.start + (rows[i + 1]?.start ?? total)) / 2) - 1
        : 0;
      const start = Math.max(min, Math.min(max, r.cut.start));
      return { ...r, min, max, start };
    })
    .map((r, i, a) => ({ ...r, end: a[i + 1]?.start ?? total }));
}
export function videoAt(
  elapsed: number,
  duration: number,
  length: number,
  mode: Cut["mode"],
) {
  const rate =
    mode === "auto" ? Math.max(0.5, Math.min(2, length / duration)) : 1;
  const raw = elapsed * rate;
  const time =
    mode === "loop" ? raw % length : Math.min(raw, Math.max(0, length - 0.001));
  return { time, rate, hold: mode !== "loop" && raw >= length };
}
export function gain(t: number, total: number, len: number, m: Mix) {
  const end = m.repeat ? total : Math.min(total, len);
  if (t < 0 || t >= end) return 0;
  return (
    (m.volume / 100) *
    Math.min(
      1,
      m.fadeIn ? t / m.fadeIn : 1,
      m.fadeOut ? (end - t) / m.fadeOut : 1,
    )
  );
}
