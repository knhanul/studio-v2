import { validate, type Project } from "./model.ts";
import { flow, steps } from "./workflow.ts";
import { selected } from "./media.ts";
export const hasContent = (p: Project) =>
  !!(p.title || p.author || p.body || p.takes.length || p.guide);
export function summary(p: Project, exported = false) {
  const t = p.takes[p.active],
    f = flow(p);
  const stages = [
    !!p.body.trim(),
    !!t,
    !!t && (!!t.omitCaptions || !f.issues.size),
    f.confirmed,
    f.complete,
    exported,
  ];
  const review = t?.cues.filter((c) => c.review).length ?? 0;
  const problem = f.issues.size && !t?.omitCaptions && !f.pending;
  const next = problem
    ? 3
    : !stages[0]
      ? 0
      : !t
        ? 1
        : f.pending
          ? 3
          : !f.confirmed
            ? 4
            : !f.complete
              ? 5
              : 7;
  const note = problem
    ? (f.first ?? 0) + 1 + "행 · " + f.issues.get(f.first!)
    : exported
      ? "MP4 저장 완료"
      : next === 7
        ? "출력 준비 완료"
        : next === 4
          ? "장면 구성 확인"
          : next === 5
            ? f.notes[5] + " · 미디어 확인"
            : next === 3
              ? "자막 시간을 지정하세요"
              : next === 0
                ? "원문을 입력하세요"
                : "낭송을 녹음하거나 가져오세요";
  return {
    title: p.title.trim() || "제목 없는 작품",
    author: p.author,
    takes: p.takes.length,
    duration: t?.seconds ?? 0,
    lines: t?.cues.filter((c) => c.text.trim()).length ?? 0,
    scenes: t?.board?.scenes.length ?? 0,
    review: t?.omitCaptions ? 0 : review,
    issue: !!problem,
    pending: f.pending,
    note,
    next,
    stages,
    progress: Math.round((stages.filter(Boolean).length / 6) * 100),
  };
}
type Point = { key: string; time: number; tab: number };
export type Card = ReturnType<typeof summary> & {
  id: string;
  revision: number;
  updated: number;
  cover: string;
  current: Point;
  prior?: Point;
  versions: (Point & { label: string })[];
  alias: string;
  archived: boolean;
};
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) =>
    v.toString(16).padStart(8, "0"),
  ).join("");
export type Session = {
  id: string;
  p: Project;
  tab: number;
  card?: Card;
  saved?: Project;
  queue: Promise<void>;
  alias: string;
  exported?: Project;
};
export function session(p: Project, tab = 0, card?: Card, alias = ""): Session {
  const f = flow(p);
  return {
    id: card?.id ?? uid(),
    p,
    tab: steps[tab] && f.access[tab] ? tab : 0,
    card,
    saved: card ? p : undefined,
    alias: card?.alias ?? alias,
    queue: Promise.resolve(),
    exported: card?.stages[5] ? p : undefined,
  };
}
let db: Promise<IDBDatabase> | undefined;
function connect() {
  return (db ??= new Promise<IDBDatabase>((ok, no) => {
    const req = indexedDB.open("nuni-audio-2", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("draft");
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  }));
}
async function get<T>(key: IDBValidKey): Promise<T | undefined> {
  const d = await connect();
  return new Promise((ok, no) => {
    const q = d.transaction("draft").objectStore("draft").get(key);
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
export async function catalog(): Promise<Card[]> {
  const d = await connect();
  return new Promise((ok, no) => {
    const q = d
      .transaction("draft")
      .objectStore("draft")
      .getAll(IDBKeyRange.bound("card:", "card:\uffff"));
    q.onsuccess = () =>
      ok((q.result as Card[]).sort((a, b) => b.updated - a.updated));
    q.onerror = () => no(q.error);
  });
}
export async function openCard(
  c: Card,
  point = c.current,
  copy = false,
  tab = point.tab,
) {
  const p = validate((await get<Project>(point.key))!);
  return session(
    p,
    tab,
    copy ? undefined : c,
    copy
      ? (c.alias || c.title) + (point === c.current ? " 복사본" : " 복구본")
      : "",
  );
}
async function write(c: Card, prev?: Card, p?: Project) {
  const d = await connect();
  return new Promise<void>((ok, no) => {
    const tx = d.transaction("draft", "readwrite"),
      store = tx.objectStore("draft"),
      id = "card:" + c.id;
    const q = store.get(id);
    let conflict = false;
    q.onsuccess = () => {
      if (q.result?.revision !== prev?.revision) {
        conflict = true;
        tx.abort();
        return;
      }
      if (p) store.put(p, c.current.key);
      if (prev) {
        const keep = new Set([
          c.current.key,
          c.prior?.key,
          ...c.versions.map((v) => v.key),
        ]);
        for (const v of [prev.current, prev.prior, ...prev.versions])
          if (v && !keep.has(v.key)) store.delete(v.key);
      }
      store.put(c, id);
    };
    tx.oncomplete = () => ok();
    tx.onabort = () =>
      no(
        Error(
          conflict
            ? "다른 창에서 변경한 작품입니다. 현재 내용을 작품 백업으로 저장하세요."
            : "저장 공간 또는 브라우저 저장 권한을 확인하세요.",
        ),
      );
  });
}
function coverSrc(p: Project) {
  const t = p.takes[p.active],
    m = t?.media;
  if (!m) return "";
  return (
    selected(m, "S01-image")?.data ??
    m.assets.find((a) => a.kind === "image" && m.chosen[a.job] === a.id)
      ?.data ??
    ""
  );
}
async function thumbnail(src: string) {
  if (!src) return "";
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const scale = Math.max(320 / img.width, 180 / img.height),
      w = img.width * scale,
      h = img.height * scale;
    canvas.getContext("2d")!.drawImage(img, (320 - w) / 2, (180 - h) / 2, w, h);
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return "";
  }
}
export function persist(s: Session, p: Project, tab: number, label?: string) {
  const run = async () => {
    const prev = s.card,
      changed = s.saved !== p;
    if (!prev && !hasContent(p)) return;
    const now = Date.now();
    const current = {
      key: changed || !prev ? "work:" + uid() : prev.current.key,
      time: changed ? now : (prev?.current.time ?? now),
      tab,
    };
    const versions = prev?.versions.slice() ?? [];
    if (label) versions.unshift({ ...current, time: now, label });
    const cover =
      prev && s.saved && coverSrc(s.saved) === coverSrc(p)
        ? prev.cover
        : await thumbnail(coverSrc(p));
    const card: Card = {
      ...summary(p, s.exported === p),
      id: s.id,
      revision: (prev?.revision ?? 0) + 1,
      updated: Date.now(),
      alias: p.title === s.p.title ? s.alias : "",
      cover,
      current,
      prior: changed ? prev?.current : prev?.prior,
      versions,
      archived: false,
    };
    await write(card, prev, changed ? p : undefined);
    s.saved = p;
    s.card = card;
  };
  const result = s.queue.then(run);
  s.queue = result.catch(() => {});
  return result;
}
export async function archive(c: Card) {
  await write({ ...c, archived: !c.archived, revision: c.revision + 1 }, c);
}
export async function migrate() {
  if (await get<Card>("card:legacy")) return;
  const p = await get<Project>(1);
  if (p && hasContent(validate(p))) {
    const s = session(p);
    s.id = "legacy";
    await persist(s, p, 0);
  }
}
