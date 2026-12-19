import { type Comparison, validateComparison } from "./variants.ts";
import {
  direction,
  artKey,
  assemblePrompt,
  recommendStyles,
  styleById,
  isLegacyArt,
} from "./art.ts";
import { sid, type Board } from "./board.ts";
import {
  validateFullVideo,
  type FullVideoState,
} from "./fullVideo.ts";
export type Kind = "image" | "video" | "music";
export const labels = { image: "이미지", video: "동영상", music: "배경음악" };
export type Asset = {
  id: string;
  job: string;
  kind: Kind;
  data: string;
  name: string;
  seconds: number;
  width: number;
  height: number;
  from: string;
  prompt: string;
  basis: string;
  reference: string;
};
export type Library = {
  comparison?: Comparison;
  fullVideo?: FullVideoState;
  style: string;
  music: string;
  includeMusic: boolean;
  assets: Asset[];
  chosen: Record<string, string>;
  edits: Record<string, string>;
};
export type Job = {
  key: string;
  scene: string;
  label: string;
  kind: Kind;
  start: number;
  end: number;
  ref: string;
  basis: string;
  prompt: string;
};
export const freshMedia = (): Library => ({
  style: "",
  music:
    "말소리를 가리지 않는 잔잔한 피아노, 절제된 현악, 서서히 사라지는 끝맺음",
  includeMusic: true,
  assets: [],
  chosen: {},
  edits: {},
});
const allowed = {
  image: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  music: [
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/ogg",
    "audio/flac",
    "audio/aac",
    "audio/webm",
  ],
};
export const accept = (k: Kind) => allowed[k].join(",");
export function validateLibrary(m: Library) {
  if (m?.comparison !== undefined) validateComparison(m.comparison);
  if (m?.fullVideo !== undefined) validateFullVideo(m.fullVideo);
  const str = (x: unknown) => typeof x === "string";
  if (
    !m ||
    !str(m.style) ||
    !str(m.music) ||
    typeof m.includeMusic !== "boolean" ||
    !Array.isArray(m.assets) ||
    !m.edits ||
    !m.chosen ||
    ![m.edits, m.chosen].every(
      (o) =>
        typeof o === "object" &&
        !Array.isArray(o) &&
        Object.values(o).every(str),
    )
  )
    throw Error("미디어 설정 오류");
  const ids = new Set();
  for (const a of m.assets) {
    if (
      !a ||
      ![
        a.id,
        a.job,
        a.data,
        a.name,
        a.from,
        a.prompt,
        a.basis,
        a.reference,
      ].every(str) ||
      !a.id ||
      ids.has(a.id) ||
      !Object.hasOwn(allowed, a.kind) ||
      !allowed[a.kind].some((x) =>
        a.data.startsWith("data:" + x + ";base64,"),
      ) ||
      ![a.seconds, a.width, a.height].every((x) => Number.isFinite(x) && x >= 0)
    )
      throw Error("미디어 자료 오류");
    ids.add(a.id);
  }
  for (const [k, id] of Object.entries(m.chosen))
    if (!m.assets.some((a) => a.id === id && a.job === k))
      throw Error("선택 파일 오류");
  return m;
}
export function styles(b: Board) {
  const text = [b.style, ...b.scenes.map((s) => s.mood + " " + s.visual)].join(
    " ",
  );
  return recommendStyles(text).map((r) => {
    const st = styleById(r.id)!;
    return {
      id: r.id,
      name: r.name,
      desc: st.lookPrompt,
      reason: r.reason,
      score: Math.floor(r.score),
    };
  });
}
export function accent(b: Board, m: Library) {
  return b.art ? (m.edits["art-" + artKey(b.art)] ?? "") : m.style;
}
export function withAccent(b: Board, m: Library, value: string) {
  return b.art
    ? { ...m, edits: { ...m.edits, ["art-" + artKey(b.art)]: value } }
    : { ...m, style: value };
}
export function tasks(b: Board, total: number, m: Library): Job[] {
  if (b.mode === "full-video") {
    const list: Job[] = [];
    const clips = m.fullVideo?.clips ?? [];
    if (clips.length) {
      for (const c of clips) {
        const basis = JSON.stringify([c.id, "video", c.grokPrompt, c.sceneId]);
        list.push({
          key: c.id,
          scene: c.sceneId,
          kind: "video",
          start: c.startMs,
          end: c.endMs,
          label: c.id + " 동영상",
          ref: "",
          basis,
          prompt: m.edits[basis] ?? c.grokPrompt,
        });
      }
    } else {
      b.scenes.forEach((s, i) => {
        const scene = sid(i),
          key = scene + "-C01",
          end = b.scenes[i + 1]?.startMs ?? total;
        const extraStyle = [b.style, accent(b, m)].filter(Boolean).join(" · ");
        const styleBlock = b.art
          ? assemblePrompt(b.art, "text-to-video", { extraStyle })
          : extraStyle;
        const base = [
          "Create a " +
            Math.max(1, Math.round((end - s.startMs) / 1000)) +
            "-second silent cinematic video clip in " +
            b.ratio +
            " aspect ratio directly from text (no reference image required).",
          styleBlock ? "Style & Direction:\n" + styleBlock : "",
          "Scene: " + s.visual,
          s.motion ? "Motion: " + s.motion : "",
          s.mood ? "Mood: " + s.mood : "",
          "STRICT: No dialogue, no subtitles, no on-screen text, no background music.",
        ]
          .filter(Boolean)
          .join("\n");
        const basis = JSON.stringify([key, "video", base, scene]);
        list.push({
          key,
          scene,
          kind: "video",
          start: s.startMs,
          end,
          label: key + " 동영상",
          ref: "",
          basis,
          prompt: m.edits[basis] ?? base,
        });
      });
    }
    if (m.includeMusic) {
      const base = [
        "낭송 영상용 연주곡을 생성하세요. 보컬, 대사, 가사 없이 제작합니다.",
        m.music,
        "목표 길이 " + (total / 1000).toFixed(3) + "초.",
        "시간별 정서 변화",
        ...b.scenes.map(
          (s) => (s.startMs / 1000).toFixed(2) + "초 · " + (s.mood || s.title),
        ),
      ].join("\n");
      const basis = JSON.stringify(["music", base]);
      list.push({
        key: "BGM",
        scene: "BGM",
        kind: "music",
        label: "BGM 배경음악",
        start: 0,
        end: total,
        ref: "",
        basis,
        prompt: m.edits[basis] ?? base,
      });
    }
    return list;
  }
  const extraStyle = [b.style, accent(b, m)].filter(Boolean).join(" · ");
  const list: Job[] = [];
  for (const kind of ["image", "video"] as const)
    b.scenes.forEach((s, i) => {
      if (kind === "video" && s.kind !== "video") return;
      const scene = sid(i),
        key = scene + "-" + kind,
        end = b.scenes[i + 1]?.startMs ?? total;
      const styleDirective =
        b.art && !isLegacyArt(b.art)
          ? assemblePrompt(
              b.art,
              kind === "image" ? "still-image" : "ref-to-video",
              { extraStyle },
            )
          : [direction(b.style, b.art), accent(b, m)].filter(Boolean).join(" · ");
      const shared = [
        b.ratio + " 화면. " + styleDirective,
        "장면 연출 · " + s.visual,
        "정서 · " + s.mood,
        "화면에 글자, 자막, 로고를 넣지 마세요.",
      ].join("\n");
      const base =
        kind === "image"
          ? [
              "한 장의 완성된 이미지를 생성하세요.",
              shared,
              s.kind === "video"
                ? "동영상의 첫 프레임으로 사용할 안정적인 구도."
                : "",
            ]
              .join("\n")
              .trim()
          : [
              "첨부한 기준 이미지를 첫 프레임으로 동영상을 생성하세요. 인물과 공간 및 색감을 유지하세요.",
              shared,
              "움직임 · " +
                (s.motion || "자연스럽고 미세한 움직임, 안정된 카메라"),
              "목표 길이 " +
                ((end - s.startMs) / 1000).toFixed(3) +
                "초. 대사와 배경음악 없이 제작하세요.",
            ].join("\n");
      const basis = JSON.stringify([scene, kind, base, s.title]);
      list.push({
        key,
        scene,
        kind,
        start: s.startMs,
        end,
        label:
          scene +
          " " +
          (kind === "image" && s.kind === "video"
            ? "기준 이미지"
            : labels[kind]),
        ref: kind === "video" ? scene + "-image" : "",
        basis,
        prompt: m.edits[basis] ?? base,
      });
    });
  if (m.includeMusic) {
    const base = [
      "낭송 영상용 연주곡을 생성하세요. 보컬, 대사, 가사 없이 제작합니다.",
      m.music,
      "목표 길이 " + (total / 1000).toFixed(3) + "초.",
      "시간별 정서 변화",
      ...b.scenes.map(
        (s) => (s.startMs / 1000).toFixed(2) + "초 · " + (s.mood || s.title),
      ),
    ].join("\n");
    const basis = JSON.stringify(["music", base]);
    list.push({
      key: "BGM",
      scene: "BGM",
      kind: "music",
      label: "BGM 배경음악",
      start: 0,
      end: total,
      ref: "",
      basis,
      prompt: m.edits[basis] ?? base,
    });
  }
  return list;
}
export function selected(m: Library, key: string) {
  return m.assets.find((a) => a.id === m.chosen[key] && a.job === key);
}
export function status(
  j: Job,
  m: Library,
  all: Job[],
): "ready" | "blocked" | "review" | "empty" {
  const a = selected(m, j.key),
    ref = j.ref && all.find((r) => r.key === j.ref);
  if (ref && status(ref, m, all) !== "ready") return "blocked";
  if (!a) return "empty";
  if (
    a.basis !== j.basis ||
    a.prompt !== j.prompt ||
    a.kind !== j.kind ||
    (ref && a.reference !== m.chosen[j.ref])
  )
    return "review";
  return "ready";
}
export function bind(m: Library, j: Job, a: Asset) {
  if (j.kind !== a.kind) throw Error("파일 유형이 다릅니다.");
  const linked = {
    ...a,
    job: j.key,
    basis: j.basis,
    prompt: j.prompt,
    reference: j.ref ? m.chosen[j.ref] : "",
  };
  if (j.ref && !linked.reference) throw Error("기준 이미지를 먼저 선택하세요.");
  return {
    ...m,
    assets: [...m.assets.filter((x) => x.id !== a.id), linked],
    chosen: { ...m.chosen, [j.key]: linked.id },
  };
}
export function pack(jobs: Job[], m: Library) {
  return jobs.map((j) => {
    const a = selected(m, j.key);
    return {
      job: j.key,
      startMs: j.start,
      endMs: j.end,
      kind: j.kind,
      prompt: j.prompt,
      reference: j.ref,
      state: status(j, m, jobs),
      asset: a
        ? {
            name: a.name,
            width: a.width,
            height: a.height,
            seconds: a.seconds,
            from: a.from,
          }
        : null,
    };
  });
}
