export const joins = {
  cut: "즉시 전환",
  fade: "크로스페이드",
  dissolve: "디졸브",
  wipeleft: "왼쪽 닦아내기",
  wiperight: "오른쪽 닦아내기",
  fadeblack: "검정 경유",
  fadewhite: "흰색 경유",
};
export type Join = { kind: keyof typeof joins; ms: number };
export type Transitions = {
  intro: number;
  outro: number;
  entries: Record<string, Join>;
};
export const emptyTransitions = (): Transitions => ({
  intro: 0,
  outro: 0,
  entries: {},
});
export const straight: Join = { kind: "cut", ms: 800 };
export function validTransitions(t: Transitions) {
  const within = (n: number) => Number.isInteger(n) && n >= 100 && n <= 3000;
  return (
    !!t &&
    [t.intro, t.outro].every((n) => n === 0 || within(n)) &&
    !!t.entries &&
    typeof t.entries === "object" &&
    !Array.isArray(t.entries) &&
    Object.values(t.entries).every(
      (x) =>
        !!x &&
        typeof x.kind === "string" &&
        Object.hasOwn(joins, x.kind) &&
        within(x.ms),
    )
  );
}
export function transitionAt(
  settings: Transitions | undefined,
  key: string,
  index: number,
  last: boolean,
  count: number,
) {
  const entry = index === 0 ? straight : (settings?.entries[key] ?? straight);
  const frames = (ms: number) =>
    Math.min(Math.floor(count / 2), Math.round(ms * 0.03));
  const incoming = frames(
    index === 0 ? (settings?.intro ?? 0) : entry.kind === "cut" ? 0 : entry.ms,
  );
  return {
    kind: entry.kind,
    overlap: index > 0 ? incoming : 0,
    intro: index === 0 ? incoming : 0,
    outro: last ? frames(settings?.outro ?? 0) : 0,
  };
}
