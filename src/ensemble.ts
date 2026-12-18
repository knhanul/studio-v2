import {
  applyEffects,
  localDirector,
  parseDirector,
  type Proposal,
  type Rows,
  type brief,
} from "./director.ts";
import { looks } from "./captionLooks.ts";
import { emptyTransitions, joins, type Join } from "./transitions.ts";
import { weatherNames, preset, type Weather } from "./weather.ts";
import { validateMix, type Mix } from "./timeline.ts";
type Data = ReturnType<typeof brief>;
type Extra = {
  weather: Weather["kind"] | "none";
  join: Join["kind"];
  ms: number;
};
export type Choice = Proposal & Partial<Extra>;
export type Plan = { items: Choice[]; caption?: string };
export type Scope = {
  photo: boolean;
  weather: boolean;
  join: boolean;
  caption: boolean;
  protect: boolean;
};
export const initialScope = (): Scope => ({
  photo: true,
  weather: true,
  join: true,
  caption: false,
  protect: true,
});
export const ready = (rows: Rows) => rows.filter((r) => !!r.asset && !r.note);
function environment(text: string): Extra["weather"] {
  const rules: [RegExp, Weather["kind"]][] = [
    [/눈송이|함박눈|첫눈이|눈발|눈이 내리|폭설|설경/, "snow"],
    [/빗방울|장대비|빗줄기|비가 내리|소나기|보슬비/, "rain"],
    [/별빛|별이|별하늘|은하수|밤하늘/, "stars"],
    [/안개|운무|물안개/, "fog"],
    [/낙엽|단풍/, "leaves"],
    [/꽃잎|벚꽃|진달래/, "petals"],
    [/햇살|일출|햇빛/, "sun"],
    [/반딧불|빛 입자|노을/, "dust"],
  ];
  return rules.find(([re]) => re.test(text))?.[1] ?? "none";
}
function limit(ms: number, duration: number) {
  return Math.max(100, Math.min(ms, Math.floor(duration / 2)));
}
export function localPlan(data: Data): Plan {
  const effects = localDirector(data);
  const items = data.scenes
    .filter((s) => s.ready)
    .map((s) => {
      const base: Proposal = effects.find((v) => v.id === s.id) ?? {
        id: s.id,
        move: "still",
        tone: "none",
        strength: 100,
        curve: "linear",
        reason: "동영상의 원래 움직임을 유지합니다.",
      };
      const pause = s.quietMs.some(
        ([a, b]) => a - s.startMs < 300 && b - a >= 250 && b - a < s.durationMs,
      );
      const short = s.durationMs < 1400;
      const weather =
        short || data.subject === 2
          ? "none"
          : environment(s.title + " " + s.visual);
      const join: Join["kind"] =
        short || !s.startMs
          ? "cut"
          : pause || /고요|여운|침묵/.test(s.mood)
            ? "fade"
            : data.energy >= 2
              ? "wipeleft"
              : "dissolve";
      return {
        ...base,
        weather,
        join,
        ms:
          join === "cut"
            ? 100
            : limit(pause ? 950 : join === "fade" ? 750 : 450, s.durationMs),
        reason:
          base.reason +
          (pause && join === "fade"
            ? " 시작 부분의 쉼에 맞춰 천천히 전환합니다."
            : ""),
      };
    });
  const mood = data.scenes.map((s) => s.mood).join(" ");
  const caption = /동화|어린이/.test(data.direction + " " + data.title)
    ? "동화"
    : /여운|그리움|회상/.test(mood)
      ? "여운"
      : data.energy >= 2
        ? "다큐멘터리"
        : "시 낭송";
  return { items, caption };
}
export function readPlan(raw: string, key: string, rows: Rows): Plan {
  const rs = ready(rows);
  const items = parseDirector(
    raw,
    key,
    rs.map((r) => r.id),
  );
  const d = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  if (
    d.caption === undefined &&
    d.scenes.every(
      (s: any) =>
        s.weather === undefined && s.join === undefined && s.ms === undefined,
    )
  )
    return { items };
  if (typeof d.caption !== "string" || !Object.hasOwn(looks, d.caption))
    throw Error("자막 스타일 이름을 확인하세요.");
  return {
    caption: d.caption,
    items: items.map((v, i) => {
      const { weather, join, ms } = d.scenes[i],
        r = rs[i];
      if (
        typeof weather !== "string" ||
        (weather !== "none" && !Object.hasOwn(weatherNames, weather)) ||
        typeof join !== "string" ||
        !Object.hasOwn(joins, join) ||
        !Number.isInteger(ms) ||
        ms < 100 ||
        ms > 3000 ||
        (!r.start && join !== "cut")
      )
        throw Error(r.id + "의 환경 효과, 전환 종류 또는 시간을 확인하세요.");
      return {
        ...v,
        weather: weather as Extra["weather"],
        join: join as Join["kind"],
        ms: limit(ms, r.end - r.start),
      };
    }),
  };
}
export function combine(
  m: Mix,
  rows: Rows,
  plan: Plan,
  checked: Set<string>,
  scope: Scope,
) {
  const chosen = ready(rows).filter((r) => checked.has(r.id));
  const images = chosen.filter(
    (r) =>
      r.asset?.kind === "image" &&
      scope.photo &&
      (!scope.protect || !m.cuts[r.key]),
  );
  let next: Mix = images.length
    ? applyEffects(m, rows, plan.items, new Set(images.map((r) => r.id)))
    : m;
  for (const r of chosen) {
    const item = plan.items.find((v) => v.id === r.id);
    if (!item) continue;
    if (
      scope.weather &&
      item.weather &&
      (!scope.protect || !m.weather?.[r.key])
    ) {
      const weather = { ...next.weather };
      if (item.weather !== "none") weather[r.key] = preset(item.weather);
      else if (weather[r.key]) delete weather[r.key];
      if (item.weather !== "none" || m.weather?.[r.key])
        next = { ...next, weather };
    }
    if (
      r.start &&
      scope.join &&
      item.join &&
      item.ms &&
      (!scope.protect || !m.transitions?.entries[r.key])
    ) {
      const tr = next.transitions ?? emptyTransitions();
      next = {
        ...next,
        transitions: {
          ...tr,
          entries: { ...tr.entries, [r.key]: { kind: item.join, ms: item.ms } },
        },
      };
    }
  }
  if (
    scope.caption &&
    plan.caption &&
    Object.hasOwn(looks, plan.caption) &&
    m.position !== "off"
  )
    next = { ...next, ...looks[plan.caption] };
  return validateMix(next);
}
