import { type Art, validArt } from "./art.ts";
import { type Mix, validateMix } from "./timeline.ts";
import { type Library, validateLibrary } from "./media.ts";
import { validateBoard, ms, type Board } from "./board.ts";
import { validateGuide, type Guide } from "./guide.ts";
export type Cue = {
  review?: boolean;
  text: string;
  start: number | null;
  end: number | null;
  /** Optional display style preset ID (undefined / "body" = default body style). */
  style?: string;
};
export type Take = {
  art?: Art;
  omitCaptions?: boolean;
  mix?: Mix;
  media?: Library;
  board?: Board;
  parent?: number;
  previous?: Cue[];
  name: string;
  data: string;
  seconds: number;
  peaks: number[];
  cues: Cue[];
};
export type Project = {
  guide?: Guide;
  version: 2;
  title: string;
  author: string;
  body: string;
  takes: Take[];
  active: number;
};
export const fresh = (): Project => ({
  version: 2,
  title: "",
  author: "",
  body: "",
  takes: [],
  active: 0,
});
export const lines = (s: string): Cue[] =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((text) => ({ text, start: null, end: null }));
export function clock(t: number, srt = false) {
  const ms = Math.round(t * 1000);
  const digits = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return (
    (srt || ms >= 3600000 ? digits(ms / 3600000) + ":" : "") +
    digits((ms / 60000) % 60) +
    ":" +
    digits((ms / 1000) % 60) +
    (srt ? "," : ".") +
    String(ms % 1000).padStart(3, "0")
  );
}
export function formatCaptionText(text: string) {
  return text
    .trim()
    .replace(/(?<![:/])\s*\/\s*(?!\/)/g, "\n")
    .trim();
}
export function subtitles(cues: Cue[], duration: number) {
  cues = cues.filter(
    (c) => c.text.trim() || c.start !== null || c.end !== null,
  );
  if (!cues.length) throw Error("자막을 먼저 추가하세요.");
  let prev = 0;
  return cues
    .map(({ text, start, end }, i) => {
      if (
        !text.trim() ||
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start === null ||
        end === null ||
        Math.round(start * 1000) < prev ||
        Math.round(end * 1000) <= Math.round(start * 1000) ||
        Math.round(end * 1000) > Math.round(duration * 1000)
      )
        throw Error(
          i +
            1 +
            "번째 자막의 내용과 시간을 확인하세요. 빈칸, 겹침, 음성 길이 초과는 저장할 수 없습니다.",
        );
      prev = Math.round(end * 1000);
      return (
        i +
        1 +
        "\n" +
        clock(start, true) +
        " --> " +
        clock(end, true) +
        "\n" +
        formatCaptionText(text) +
        "\n"
      );
    })
    .join("\n");
}
export function validate(p: Project) {
  const str = (x: unknown) => typeof x === "string";
  if (
    p?.version !== 2 ||
    ![p.title, p.author, p.body].every(str) ||
    !Array.isArray(p.takes) ||
    !Number.isInteger(p.active) ||
    p.active < 0 ||
    p.active >= Math.max(1, p.takes.length) ||
    !p.takes.every(
      (t, i) =>
        (t.parent === undefined ||
          (Number.isInteger(t.parent) && t.parent >= 0 && t.parent < i)) &&
        (t.art === undefined || validArt(t.art)) &&
        (t.omitCaptions === undefined || typeof t.omitCaptions === "boolean") &&
        str(t.name) &&
        /^data:audio\/[a-z0-9.+-]+;base64,/i.test(t.data) &&
        Number.isFinite(t.seconds) &&
        t.seconds > 0 &&
        Array.isArray(t.peaks) &&
        t.peaks.length <= 1000 &&
        t.peaks.every(Number.isFinite) &&
        (t.previous === undefined ||
          (Array.isArray(t.previous) &&
            t.previous.every(
              (c) =>
                str(c.text) &&
                (c.style === undefined || str(c.style)) &&
                [c.start, c.end].every((x) => x === null || Number.isFinite(x)),
            ))) &&
        Array.isArray(t.cues) &&
        t.cues.every(
          (c) =>
            str(c.text) &&
            (c.style === undefined || str(c.style)) &&
            [c.start, c.end].every((x) => x === null || Number.isFinite(x)),
        ),
    )
  )
    throw Error("누니 스튜디오 2 백업 파일을 확인하세요.");
  if (p.guide !== undefined) validateGuide(p.guide);
  for (const t of p.takes)
    if (t.board !== undefined) validateBoard(t.board, ms(t.seconds));
  for (const t of p.takes) if (t.media !== undefined) validateLibrary(t.media);
  for (const t of p.takes) if (t.mix !== undefined) validateMix(t.mix);
  return p;
}
// Drop one take. Takes edited from it now point at its own source, and the
// selected take stays the same one (or the take before it, if it was dropped).
export function removeTake(p: Project, k: number): Project {
  const gone = p.takes[k];
  const takes = p.takes
    .filter((_, i) => i !== k)
    .map((t) => {
      if (t.parent === undefined) return t;
      const { parent: from, ...rest } = t;
      let parent = from === k ? gone.parent : from;
      if (parent !== undefined && parent > k) parent--;
      return parent === undefined ? rest : { ...rest, parent };
    });
  const active =
    p.active === k
      ? Math.max(0, k - 1)
      : p.active > k
        ? p.active - 1
        : p.active;
  return {
    ...p,
    takes,
    active: takes.length ? Math.min(active, takes.length - 1) : 0,
  };
}
// A file name for saving a take, with an extension even after renaming.
export function audioName(t: Take) {
  if (/\.[a-z0-9]{2,4}$/i.test(t.name)) return t.name;
  const type = (t.data.match(/^data:audio\/([a-z0-9.+-]+)/i) ?? [])[1] ?? "";
  const ext =
    { mpeg: "mp3", "x-wav": "wav", wave: "wav", mp4: "m4a", "x-m4a": "m4a" }[
      type.toLowerCase()
    ] ??
    (type.toLowerCase() || "wav");
  return t.name + "." + ext;
}
// Line times tapped while recording: each mark is when a line's reading
// began, and one more mark may close the last line. Taps come a little after
// the first sound, so starts move earlier by `lead`, never before the line
// before. Lines without a tap keep no time.
export function stamp(
  cues: Cue[],
  marks: number[],
  seconds: number,
  lead = 0.15,
): Cue[] {
  const ms = (t: number) => Math.round(t * 1000) / 1000;
  const starts: number[] = [];
  for (const m of marks.slice(0, cues.length + 1)) {
    const prev = starts.at(-1) ?? 0;
    starts.push(ms(Math.min(seconds, Math.max(prev, m - lead))));
  }
  return cues.map((c, i) => {
    if (i >= starts.length) return { ...c, start: null, end: null };
    const end = i + 1 < starts.length ? starts[i + 1] : ms(seconds);
    return end > starts[i]
      ? { ...c, start: starts[i], end, review: false }
      : { ...c, start: starts[i], end: null };
  });
}
