import { validate, subtitles, type Project } from "./model.ts";
import { context, signature, ms } from "./board.ts";
import { selected, tasks, status } from "./media.ts";
import { defaults, sequence } from "./timeline.ts";
export type Options = { size: 1080 | 2160; captions: boolean; music: boolean };
export type Request = { project: Project; options: Options };
export function compact(p: Project) {
  const t = { ...p.takes[p.active] };
  delete t.parent;
  delete t.previous;
  if (t.media) {
    const m = t.media;
    t.media = {
      ...m,
      assets: m.assets.filter((a) => m.chosen[a.job] === a.id),
    };
  }
  return { ...p, active: 0, takes: [t] };
}
export function plan({ project: p, options: o }: Request) {
  validate(p);
  if (
    !o ||
    ![1080, 2160].includes(o.size) ||
    typeof o.captions !== "boolean" ||
    typeof o.music !== "boolean"
  )
    throw Error("출력 설정을 확인하세요.");
  const t = p.takes[p.active],
    b = t?.board;
  if (!b?.confirmed || b.signature !== signature(context(p, t)))
    throw Error("현재 낭송의 스토리보드를 먼저 확정하세요.");
  const total = ms(t.seconds),
    mix = t.mix ?? defaults(),
    lib = t.media;
  const rows = sequence(b, total, mix, lib);
  const bad = rows.filter((r) => !r.asset || r.note);
  if (bad.length)
    throw Error(
      bad.map((r) => r.id + " " + r.note).join(" / ") +
        " · 미디어 제작에서 확인하세요.",
    );
  const fps = 30,
    frames = Math.ceil((total * fps) / 1000);
  const clips =
    b.mode === "full-video" && lib?.fullVideo?.clips?.length
      ? lib.fullVideo.clips.map((c, i, arr) => {
          const first = Math.round((c.startMs * fps) / 1000),
            end =
              i === arr.length - 1
                ? frames
                : Math.round((c.endMs * fps) / 1000);
          const a = selected(lib, c.id);
          if (end <= first)
            throw Error(c.id + " 클립을 한 프레임 이상으로 늘려 주세요.");
          if (!a || a.kind !== "video" || a.seconds <= 0)
            throw Error(c.id + " 동영상 클립을 먼저 등록하세요.");
          const targetMs = c.endMs - c.startMs;
          const actualMs = Math.round(a.seconds * 1000);
          if (actualMs < targetMs * 0.5)
            throw Error(
              c.id +
                " 동영상 길이 부족 (" +
                (actualMs / 1000).toFixed(2) +
                "초 / 목표 " +
                (targetMs / 1000).toFixed(2) +
                "초) · 추가 생성 또는 구간을 조정하세요.",
            );
          const sceneRow =
            rows.find((r) => r.id === c.id) ?? rows[c.sceneIndex] ?? rows[0];
          const slightlyShort = actualMs < targetMs;
          return {
            id: c.id,
            key: sceneRow.key,
            cut: {
              ...sceneRow.cut,
              mode: (slightlyShort ? "auto" : "hold") as "auto" | "hold",
              start: c.startMs,
            },
            asset: a,
            note: "",
            title: c.id + " " + (c.excerpt || sceneRow.title).slice(0, 32),
            start: c.startMs,
            end: c.endMs,
            min: c.startMs,
            max: c.endMs,
            first,
            count: end - first,
          };
        })
      : rows.map((r, i) => {
          const first = Math.round((r.start * fps) / 1000),
            end =
              i === rows.length - 1 ? frames : Math.round((r.end * fps) / 1000);
          const a = r.asset!;
          if (end <= first)
            throw Error(r.id + " 장면을 한 프레임 이상으로 늘려 주세요.");
          if (
            a.kind !== b.scenes[i].kind ||
            (a.kind === "video" && a.seconds <= 0)
          )
            throw Error(r.id + " 파일을 확인하세요.");
          return { ...r, asset: a, first, count: end - first };
        });
  if (o.captions) {
    if (mix.position === "off")
      throw Error("타임라인에서 자막 위치를 선택하세요.");
    subtitles(t.cues, t.seconds);
  }
  const music = o.music && lib?.includeMusic ? selected(lib, "BGM") : undefined;
  if (
    o.music &&
    (!mix.sound ||
      (music &&
        rows.some((r) => (mix.sound?.scenes[r.key]?.bed ?? "main") === "main")))
  ) {
    if (!lib || !music || music.kind !== "music" || music.seconds <= 0)
      throw Error("BGM을 등록하거나 음악 포함을 해제하세요.");
    const jobs = tasks(b, total, lib);
    if (b.mode !== "full-video" && status(jobs.at(-1)!, lib, jobs) !== "ready")
      throw Error("미디어 제작에서 BGM을 재검토하세요.");
  }
  const width = b.ratio === "16:9" ? (o.size * 16) / 9 : o.size,
    height = b.ratio === "9:16" ? (o.size * 16) / 9 : o.size;
  return {
    t: {
      ...t,
      cues: t.cues.filter(
        (c) => c.text.trim() || c.start !== null || c.end !== null,
      ),
    },
    mix,
    music:
      o.music &&
      (!mix.sound ||
        rows.some((r) => (mix.sound?.scenes[r.key]?.bed ?? "main") === "main"))
        ? music
        : undefined,
    includeSound: o.music,
    width,
    height,
    clips,
    frames,
    fps,
    captions: o.captions,
    total,
  };
}
