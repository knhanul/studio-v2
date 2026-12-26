import {
  flow,
  order,
  steps,
  forward,
  backward,
  detour,
  optional,
} from "./workflow";
import { Ribbon } from "./Ribbon";
import { josa, particle } from "./korean";

import { ExportPanel } from "./ExportPanel";
import { resolveCaptionStyles } from "./lettering.ts";
import { Timeline } from "./TimelinePanel.tsx";
import { Media } from "./MediaPanel.tsx";
import { Storyboard } from "./Storyboard";
import { GuidePanel, Reader } from "./GuidePanel";
import { AISettings, AIContext } from "./AssistPanel";
import { Sync } from "./Sync";
import { Editor } from "./Editor";
import React, {
  Component,
  useState as state,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
class SurfaceError extends Component<
  { children: ReactNode; resetKey: string; onBack: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error)
      this.setState({ error: null });
  }
  render() {
    if (this.state.error)
      return (
        <div className="mediaGate" role="alert">
          <strong>화면 오류</strong>
          <h2>이 단계를 표시하는 중 오류가 발생했습니다.</h2>
          <p>{this.state.error.message}</p>
          <button className="dark" onClick={this.props.onBack}>
            이전 단계로 돌아가기
          </button>
        </div>
      );
    return this.props.children;
  }
}
import { createRoot } from "react-dom/client";
import {
  fresh,
  clock,
  lines,
  subtitles,
  formatCaptionText,
  validate,
  removeTake,
  audioName,
  stamp,
  type Project,
  type Take,
  type Cue,
} from "./model.ts";
import { input, analyze, monitor } from "./audio";
import "./style.css";
import "./desktop.css";
import "./tracks.css";
import "./workspace.css";

import { Workshop } from "./Workshop";
import { Notices, notify as show } from "./notice";
import { session, persist, hasContent, type Session } from "./catalog.ts";

declare global {
  interface Window {
    nuniDialog?: { confirm: (message: string) => boolean };
    nuniFolder?: {
      save: (
        project: Project,
        folderName?: string,
      ) => Promise<{ folderPath: string; fileCount: number } | null>;
      open: () => Promise<{ folderPath: string; project: unknown } | null>;
    };
  }
}
if (typeof window !== "undefined" && window.nuniDialog?.confirm) {
  window.confirm = (message?: string) =>
    window.nuniDialog!.confirm(String(message ?? ""));
}
function download(name: string, file: Blob | string) {
  const a = document.createElement("a");
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.href = typeof file === "string" ? file : URL.createObjectURL(file);
  a.click();
  if (typeof file !== "string")
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function readSize(key: string, fallback: number) {
  const n = Number(localStorage.getItem("nuni-size-" + key));
  return Number.isInteger(n) && n >= 12 && n <= 60 ? n : fallback;
}
function Studio({
  work,
  open,
}: {
  work: Session;
  open: (s?: Session) => void;
}) {
  React.useLayoutEffect(()=>{window.nuniAI?.setChannel?.(crypto.randomUUID())},[work.id]);
  const initial = work.p;
  const [p, set] = state(initial),
    [tab, go] = state(work.tab),
    [reading, setReading] = state(() => readSize("reading", 15)),
    [recordSize, setRecordSize] = state(() => readSize("record", 18)),
    [status, save] = state("저장 중"),
    [busy, lock] = state(false);
  const [recording, rec] = state(false),
    [power, meter] = state(0),
    [time, tick] = state(0),
    [playing, play] = state(false);
  const [devices, list] = state<MediaDeviceInfo[]>([]),
    [id, select] = state(""),
    [cursor, choose] = state(0);
  const audio = useRef<HTMLAudioElement>(null),
    stop = useRef<null | ((suppressTimes?: number[]) => Promise<Blob>)>(null);
  const take = p.takes[p.active],
    cues = take?.cues || [],
    duration = take?.seconds || 0;
  const [editing, setEditing] = state(false);
  const [draft, setDraft] = state(false);
  const [switching, block] = state(false);
  const [count, countdown] = state(0),
    [lead, setLead] = state(
      () => localStorage.getItem("nuni-countdown") !== "0",
    ),
    [suppressKey, setSuppressKey] = state(
      () => localStorage.getItem("nuni-suppress-key") !== "0",
    ),
    [probe, listen] = state(-1),
    [naming, rename] = state<number>(),
    [taps, setTaps] = state<number[]>([]);
  // Prompter: when each line's reading began, in seconds from the recording start.
  const tapped = useRef<number[]>([]),
    keyTaps = useRef<number[]>([]),
    began = useRef(0);
  const rows = React.useMemo(() => lines(p.body).length, [p.body]);
  const frozen = busy || recording || editing || switching || count > 0;
  const progress = React.useMemo(() => flow(p), [p]);
  const pos = order.indexOf(tab),
    next = forward(tab)!,
    prev = backward(tab)!,
    side = detour(tab);
  const [rail, fold] = state(
    () =>
      (localStorage.getItem("nuni-rail") ??
        (window.innerWidth <= 1200 ? "1" : "0")) === "1",
  );
  const size = tab === 1 ? recordSize : reading;
  function font(n: number) {
    (tab === 1 ? setRecordSize : setReading)(n);
    localStorage.setItem(
      "nuni-size-" + (tab === 1 ? "record" : "reading"),
      String(n),
    );
  }
  const zoomTools = (
    <div className="fontControls">
      <span>글자 크기</span>
      <button
        aria-label="글자 작게"
        disabled={size <= 12}
        onClick={() => font(Math.max(12, size - 2))}
      >
        가−
      </button>
      <output>{size}px</output>
      <button
        aria-label="글자 크게"
        disabled={size >= 60}
        onClick={() => font(Math.min(60, size + 2))}
      >
        가＋
      </button>
      <button onClick={() => font(tab === 1 ? 18 : 15)}>기본값</button>
    </div>
  );
  function move(i: number) {
    if (frozen || i === tab || !progress.access[i] || !leave()) return;
    reset();
    go(i);
  }
  function jump() {
    if (progress.first === undefined) return;
    choose(progress.first);
    const row = document.getElementById("cue" + progress.first);
    row?.scrollIntoView({ block: "center" });
    row
      ?.querySelector<HTMLInputElement>("input")
      ?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || document.querySelector("dialog[open]") || frozen) return;
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        if (progress.advance[tab]) move(next);
      }
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        move(prev);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function leave() {
    if (draft && !confirm("적용하지 않은 편집을 버리고 이동할까요?"))
      return false;
    setDraft(false);
    return true;
  }
  function activate(index: number) {
    reset();
    update({ active: index });
  }
  const update = (change: Partial<Project>) => {
    save("저장 중");
    set((old) => ({ ...old, ...change }));
  };
  const edit = (change: Partial<Take> | ((t: Take) => Partial<Take>)) => {
    save("저장 중");
    set((old) => {
      const cur = old.takes[old.active];
      if (!cur) return old;
      const delta = typeof change === "function" ? change(cur) : change;
      return {
        ...old,
        takes: old.takes.map((t, idx) =>
          idx === old.active ? { ...t, ...delta } : t,
        ),
      };
    });
  };
  const patch = (i: number, v: Partial<Cue>) =>
    edit((t) => ({
      cues: (t.cues || []).map((c, j) => (i === j ? { ...c, ...v } : c)),
    }));
  const refresh = () =>
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((xs) => list(xs.filter((x) => x.kind === "audioinput")))
      .catch(() => {});
  useEffect(() => {
    refresh();
  }, []);
  const timer = useRef<number | undefined>(undefined);

  const [versionNote, notify] = state("");
  function failure(e: unknown) {
    save("저장 실패 · 백업 필요");
    show(
      (e as Error).message +
        " 이 기기에 저장하지 못했습니다. 화면을 닫기 전에 작품 백업을 파일로 저장하세요.",
      { action: { label: "작품 백업 ↓", run: backup } },
    );
  }
  useEffect(() => {
    let current = true;
    save("저장 중");
    const store = () =>
      persist(work, p, tab)
        .then(() => {
          if (current) save("자동 저장됨");
        })
        .catch(() => {
          if (current) save("저장 실패 · 백업 필요");
        });
    timer.current = window.setTimeout(store, 250);
    function flush() {
      if (document.visibilityState === "hidden") {
        clearTimeout(timer.current);
        void store();
      }
    }
    document.addEventListener("visibilitychange", flush);
    return () => {
      current = false;
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [p, tab]);
  async function switchTo(next?: Session) {
    if (frozen || draft || switching) return;
    clearTimeout(timer.current);
    reset();
    block(true);
    try {
      await persist(work, p, tab);
      open(next);
    } catch (e) {
      failure(e);
      block(false);
    }
  }
  const versionBox = useRef<HTMLDialogElement>(null);
  const menu = useRef<HTMLDetailsElement>(null),
    keysBox = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key !== "?" ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector("dialog[open]") ||
        (e.target as Element).matches(
          "input,textarea,select,[contenteditable=true]",
        )
      )
        return;
      e.preventDefault();
      if (keysBox.current) keysBox.current.open = !keysBox.current.open;
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menu.current?.open && !menu.current.contains(e.target as Node))
        menu.current.open = false;
    };
    const closeKeys = (e: MouseEvent) => {
      if (keysBox.current?.open && !keysBox.current.contains(e.target as Node))
        keysBox.current.open = false;
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("mousedown", closeKeys);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("mousedown", closeKeys);
    };
  }, []);
  const labelInput = useRef<HTMLInputElement>(null);
  async function savePoint() {
    const name = labelInput.current?.value.trim();
    if (!name) return;
    clearTimeout(timer.current);
    block(true);
    try {
      await persist(work, p, tab, name.slice(0, 80));
      save("자동 저장됨");
      versionBox.current?.close();
      notify("버전 저장됨");
      window.setTimeout(() => notify(""), 1700);
    } catch (e) {
      failure(e);
    } finally {
      block(false);
    }
  }
  function rendered(saved = false) {
    work.exported = p;
    if (saved) backedUp();
    void persist(work, p, tab).catch(failure);
  }
  // Recordings live only in this device's storage until saved to a file:
  // offer a backup after recording, while timing captions and before export.
  const backupKey = "nuni-backup-" + work.id,
    takeMark = p.takes.map((t) => t.seconds + ":" + t.data.length).join("|");
  const [backedMark, setBacked] = state(
      () => localStorage.getItem(backupKey) ?? "",
    ),
    [later, defer] = state("");
  function backedUp() {
    localStorage.setItem(backupKey, takeMark);
    setBacked(takeMark);
  }
  function backup() {
    download(
      title + ".nuni.json",
      new Blob([JSON.stringify(p)], { type: "application/json" }),
    );
    backedUp();
  }
  async function saveFolder() {
    if (!window.nuniFolder || frozen) return;
    lock(true);
    try {
      const res = await window.nuniFolder.save(p, title);
      if (!res) return;
      backedUp();
      show(
        `작품 폴더를 저장했습니다 (${res.fileCount}개 미디어 파일): ${res.folderPath}`,
        { tone: "info" },
      );
    } catch (e) {
      show(
        e instanceof Error
          ? e.message
          : "작품 폴더를 저장하지 못했습니다.",
      );
    } finally {
      lock(false);
    }
  }
  async function openFolder() {
    if (!window.nuniFolder || frozen || draft) return;
    if (menu.current) menu.current.open = false;
    lock(true);
    try {
      const res = await window.nuniFolder.open();
      if (!res) return;
      replace(validate(res.project as Project));
    } catch (e) {
      show(
        e instanceof Error
          ? e.message
          : "작품 폴더를 불러오지 못했습니다.",
      );
    } finally {
      lock(false);
    }
  }
  const nudge =
    !!p.takes.length &&
    takeMark !== backedMark &&
    later !== takeMark &&
    [1, 3, 7].includes(tab);
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (draft || frozen || status !== "자동 저장됨") {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft, frozen, status]);
  function reset() {
    audio.current?.pause();
    tick(0);
    choose(0);
    play(false);
  }
  function replace(next: Project) {
    void switchTo(session(next));
  }
  async function add(file: Blob, name: string, marks: number[] = []) {
    lock(true);
    reset();
    try {
      let t = await analyze(file, name, p.body);
      if (marks.length) t = { ...t, cues: stamp(t.cues, marks, t.seconds) };
      update({ takes: [...p.takes, t], active: p.takes.length });
      go(1);
    } catch {
      if (file instanceof File)
        show(
          "‘" +
            file.name +
            "’을(를) 읽을 수 없습니다. WAV, MP3 등 음성 파일인지 확인하세요.",
          { action: { label: "다른 파일 선택", run: pickAudio } },
        );
      else {
        // Keep the take: hand the raw recording over as a file.
        const rescue =
          "NUNI 녹음 복구 " +
          new Date().toLocaleString("sv-SE").replace(/[: ]/g, "-") +
          ".wav";
        download(rescue, file);
        show(
          "녹음을 작품에 넣지 못했습니다. 녹음은 다운로드 폴더에 ‘" +
            rescue +
            "’로 저장했습니다. ‘음성 가져오기’로 이 파일을 다시 불러오세요.",
          { action: { label: "음성 가져오기", run: pickAudio } },
        );
      }
    } finally {
      lock(false);
    }
  }
  async function finish() {
    const end = stop.current;
    if (!end) return;
    stop.current = null;
    const marks = tapped.current;
    const clicks = suppressKey ? keyTaps.current : [];
    tapped.current = [];
    keyTaps.current = [];
    lock(true);
    rec(false);
    try {
      await add(
        await end(clicks),
        "녹음 " + (p.takes.length + 1) + ".wav",
        marks,
      );
    } catch {
      show(
        "녹음을 마무리하지 못했습니다. 마이크 연결을 확인하고 다시 녹음하세요.",
        { action: { label: "다시 녹음", run: record } },
      );
    } finally {
      lock(false);
    }
  }
  function pickAudio() {
    document
      .querySelector<HTMLInputElement>('input[type=file][accept="audio/*"]')
      ?.click();
  }
  function record() {
    reset();
    if (lead) countdown(3);
    else void start();
  }
  useEffect(() => {
    if (!count) return;
    const t = window.setTimeout(() => {
      countdown(count - 1);
      if (count === 1) void start();
    }, 1000);
    return () => clearTimeout(t);
  }, [count]);
  // Show the input level while waiting to record.
  useEffect(() => {
    if (tab !== 1 || recording || busy || switching) return;
    let stop: (() => void) | undefined,
      live = true;
    listen(-1);
    monitor(id, (v) => live && listen(v))
      .then((s) => {
        if (live) {
          stop = s;
          refresh();
        } else s();
      })
      .catch(() => live && listen(-2));
    return () => {
      live = false;
      stop?.();
    };
  }, [tab, recording, busy, switching, id]);
  async function start() {
    lock(true);
    meter(0);
    try {
      stop.current = await input(
        id,
        (x, s) => {
          meter(x);
          tick(s);
        },
        () => {
          void finish();
          show(
            "마이크 연결이 끊겨 녹음을 마쳤습니다. 끊기기 전까지 녹음된 부분은 새 테이크로 저장합니다.",
          );
        },
      );
      began.current = performance.now();
      tapped.current = rows ? [0] : [];
      keyTaps.current = [];
      setTaps(tapped.current);
      rec(true);
      // Space taps lines; keep it from pressing the focused record button.
      (document.activeElement as HTMLElement | null)?.blur();
      refresh();
    } catch (err) {
      console.error(String(err));
      show(
        "마이크를 쓸 수 없습니다. 주소창 옆 권한 설정에서 마이크를 허용하고, 마이크가 연결되어 있는지 확인하세요. 브라우저판은 Chrome 또는 Edge에서 열어 주세요.",
        { action: { label: "다시 시도", run: record } },
      );
    } finally {
      lock(false);
    }
  }
  function tap() {
    if (!stop.current || tapped.current.length > rows) return;
    const sec = (performance.now() - began.current) / 1000;
    tapped.current = [...tapped.current, sec];
    keyTaps.current = [...keyTaps.current, sec];
    setTaps(tapped.current);
    // Pressing Space on the final line completes and saves the recording automatically.
    if (rows && tapped.current.length > rows) {
      window.setTimeout(() => {
        void finish();
      }, 120);
    }
  }
  function untap() {
    if (tapped.current.length <= (rows ? 1 : 0)) return;
    const sec = (performance.now() - began.current) / 1000;
    keyTaps.current = [...keyTaps.current, sec];
    tapped.current = tapped.current.slice(0, -1);
    setTaps(tapped.current);
  }
  useEffect(() => {
    if (tab !== 1 || !recording || !rows) return;
    function key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const next = e.code === "Space" || e.code === "ArrowDown",
        back = e.code === "ArrowUp" || e.code === "Backspace";
      if (!next && !back) return;
      e.preventDefault();
      if (e.type === "keydown" && !e.repeat) next ? tap() : untap();
    }
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
    };
  }, [tab, recording, rows]);
  const saveMenu = useRef<HTMLDetailsElement>(null);
  const cueStopAt = useRef<number | null>(null);
  function seek(s: number) {
    cueStopAt.current = null;
    if (audio.current) {
      audio.current.currentTime = s;
      tick(s);
    }
  }
  function playCue(start: number, end: number | null) {
    const a = audio.current;
    if (!a) return;
    cueStopAt.current = end !== null && end > start ? end : null;
    a.currentTime = start;
    tick(start);
    a.play().catch(() =>
      show(
        "재생할 수 없습니다. 음성 파일을 다시 가져오거나 테이크를 바꿔 보세요.",
      ),
    );
  }
  function toggle() {
    cueStopAt.current = null;
    const a = audio.current;
    if (a)
      a.paused
        ? a
            .play()
            .catch(() =>
              show(
                "재생할 수 없습니다. 음성 파일을 다시 가져오거나 테이크를 바꿔 보세요.",
              ),
            )
        : a.pause();
  }
  function mark() {
    if (!take || !cues.length) return;
    const now = Math.min(
      duration,
      Math.round((audio.current?.currentTime || 0) * 1000) / 1000,
    );
    const arr = cues.map((c) => ({ ...c }));
    const prev = arr[cursor - 1];
    if (prev && prev.start !== null && now <= prev.start) return;
    if (prev && (cursor === arr.length || prev.end === null || prev.end > now))
      prev.end = now;
    if (arr[cursor]) {
      if (now >= duration) return;
      arr[cursor].start = now;
      if ((arr[cursor].end ?? 0) <= now) arr[cursor].end = null;
      choose(cursor + 1);
      document
        .getElementById("cue" + (cursor + 1))
        ?.scrollIntoView({ block: "nearest" });
    }
    edit({ cues: arr });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        tab !== 3 ||
        frozen ||
        !take ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as Element).matches("input,textarea,select")
      )
        return;
      if (e.code === "KeyM") {
        e.preventDefault();
        mark();
      }
      if (e.code === "Space" && !(e.target as Element).matches("button")) {
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const title =
    (p.title === work.p.title && work.alias) || p.title || "제목 없는 작품";
  const current = cues.find(
    (c) => c.start !== null && c.start <= time && time < (c.end ?? duration),
  );
  const reload = () => {
    if (
      !cues.length ||
      confirm("현재 테이크의 자막과 시간을 원문 기준으로 초기화할까요?")
    ) {
      edit({ cues: lines(p.body) });
      choose(0);
    }
  };
  const statusText = editing
    ? "편집 작업 중"
    : draft
      ? "미적용 편집 있음"
      : busy
        ? "처리 중"
        : recording
          ? "녹음 중"
          : status;
  const takesBlock = (
    <>
      <hr />
      <div className="row">
        <h2>테이크 {p.takes.length}</h2>
      </div>
      <div>
        <Ribbon label="음성" disabled={false}>
          <label className={frozen ? "off" : ""}>
            음성 가져오기
            <input
              hidden
              disabled={frozen}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) add(f, f.name);
              }}
            />
          </label>
        </Ribbon>
      </div>
      <div className="takes">
        {p.takes.map((t, i) => {
          const timed = t.cues.filter(
            (c) => c.start !== null && c.end !== null && c.text.trim(),
          ).length;
          const badge = t.omitCaptions
            ? "자막 생략"
            : t.cues.length
              ? "자막 " + timed + "/" + t.cues.length
              : "자막 없음";
          const boardBadge = t.board?.scenes.length
            ? " · " + t.board.scenes.length + "장면"
            : "";
          return (
            <div key={i} className={"takeRow" + (take === t ? " active" : "")}>
              {naming === i ? (
                <input
                  autoFocus
                  aria-label="테이크 이름"
                  defaultValue={t.name}
                  maxLength={80}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") rename(undefined);
                  }}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    rename(undefined);
                    if (name && name !== t.name)
                      update({
                        takes: p.takes.map((x, j) =>
                          j === i ? { ...x, name } : x,
                        ),
                      });
                  }}
                />
              ) : (
                <button
                  className={take === t ? "active" : ""}
                  title={
                    take === t
                      ? "기준 테이크 · 자막, 장면, 출력에 사용"
                      : "클릭하면 이 테이크의 자막·장면·미디어로 전환합니다"
                  }
                  aria-pressed={take === t}
                  disabled={frozen}
                  onClick={() => {
                    reset();
                    update({ active: i });
                  }}
                >
                  <span className="takeMain">
                    <b>
                      {take === t ? "★ " : ""}
                      {t.name}
                    </b>
                    <small className="takeStat">
                      {clock(t.seconds)} · {badge}
                      {boardBadge}
                    </small>
                  </span>
                </button>
              )}
              <button
                className="takeTool"
                aria-label={t.name + " 이름 바꾸기"}
                title="이름 바꾸기"
                disabled={frozen || naming !== undefined}
                onClick={() => rename(i)}
              >
                ✎
              </button>
              <button
                className="takeTool"
                aria-label={t.name + " 삭제"}
                title="테이크 삭제"
                disabled={frozen || naming !== undefined}
                onClick={() => {
                  if (
                    !confirm(
                      "‘" +
                        t.name +
                        "’ 테이크를 삭제할까요?\n이 테이크의 음성과 자막, 장면, 미디어 설정이 함께 삭제되며 되돌릴 수 없습니다. 필요하면 먼저 ‘버전 저장’을 하세요.",
                    )
                  )
                    return;
                  reset();
                  const rest = removeTake(p, i);
                  update(rest);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
      {p.takes.length > 1 && (
        <small>
          ★ 기준 테이크를 바꾸면 해당 테이크의 자막, 장면, 미디어로 전환됩니다.
        </small>
      )}
      {!take && <p>기존 WAV, MP3 파일로도 시작할 수 있어요.</p>}
    </>
  );
  return (
    <>
      <header>
        <b>
          <i>∿</i> NUNI <span>Studio</span>
        </b>
        <small>v2 · 0.23.0</small>
        <AISettings locked={frozen} />
        <div className="spacer" title={title}>
          {title}
        </div>
        <button disabled={frozen || draft} onClick={() => switchTo()}>
          작품 관리
        </button>
        <details
          className={"fileMenu saveMenu" + (frozen ? " off" : "")}
          ref={saveMenu}
          onToggle={(e) => {
            if (frozen && e.currentTarget.open) e.currentTarget.open = false;
          }}
        >
          <summary title={nudge ? "새 녹음 백업 권장" : statusText}>
            {nudge && <span className="backupDot" aria-label="백업 권장" />}
            저장 · {statusText}
          </summary>
          <div>
            {nudge && (
              <div className="saveNudgeNote">
                <small>새 녹음이 있습니다. 안전한 보관을 위해 백업을 권장합니다.</small>
                <button
                  type="button"
                  onClick={() => defer(takeMark)}
                >
                  안내 숨기기
                </button>
              </div>
            )}
            <button
              disabled={frozen || draft || !hasContent(p)}
              onClick={() => {
                if (saveMenu.current) saveMenu.current.open = false;
                if (labelInput.current)
                  labelInput.current.value =
                    "편집본 " + ((work.card?.versions.length ?? 0) + 1);
                versionBox.current?.showModal();
                labelInput.current?.select();
              }}
            >
              {versionNote || "버전 저장"}
            </button>
            <small>작품 관리에서 복구할 수 있도록 현재 시점을 기록합니다.</small>
            {window.nuniFolder && (
              <>
                <button
                  disabled={frozen}
                  onClick={() => {
                    if (saveMenu.current) saveMenu.current.open = false;
                    void saveFolder();
                  }}
                >
                  작품 폴더 저장
                </button>
                <small>PC 폴더에 음성과 미디어 파일을 함께 저장합니다.</small>
              </>
            )}
            <button
              className="primary"
              disabled={frozen}
              onClick={() => {
                if (saveMenu.current) saveMenu.current.open = false;
                backup();
              }}
            >
              작품 백업 ↓ (.nuni.json)
            </button>
            <small>다른 PC로 옮기거나 장기 보관할 전체 백업 파일을 저장합니다.</small>
          </div>
        </details>
        {!switching && (
          <details
            className={"fileMenu" + (frozen || draft ? " off" : "")}
            ref={menu}
            onToggle={(e) => {
              if ((frozen || draft) && e.currentTarget.open)
                e.currentTarget.open = false;
            }}
          >
            <summary>다른 작품</summary>
            <div>
              <button
                disabled={frozen || draft}
                onClick={() => {
                  menu.current!.open = false;
                  replace(fresh());
                }}
              >
                ＋ 새 작품
              </button>
              {window.nuniFolder && (
                <button
                  disabled={frozen || draft}
                  onClick={() => void openFolder()}
                >
                  작품 폴더 열기
                </button>
              )}
              <label className={frozen ? "off" : ""}>
                백업 파일 열기
                <input
                  hidden
                  type="file"
                  accept=".json"
                  disabled={frozen || draft}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (menu.current) menu.current.open = false;
                    if (f)
                      try {
                        replace(validate(JSON.parse(await f.text())));
                      } catch {
                        show(
                          "‘" +
                            f.name +
                            "’" +
                            particle(f.name, "은/는") +
                            " 누니 스튜디오 작품 백업(.nuni.json)이 아니거나 손상되었습니다.",
                        );
                      }
                  }}
                />
              </label>
              <small>지금 작품은 자동 저장된 뒤 닫힙니다.</small>
            </div>
          </details>
        )}
      </header>
      <dialog ref={versionBox} className="versionBox" aria-label="버전 저장">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void savePoint();
          }}
        >
          <h2>현재 버전 보관</h2>
          <p>작품 관리에서 이 시점의 내용을 복구할 수 있습니다.</p>
          <label>
            버전 이름
            <input ref={labelInput} required maxLength={80} pattern=".*\S.*" />
          </label>
          <div>
            <button
              type="button"
              disabled={switching}
              onClick={() => versionBox.current?.close()}
            >
              취소
            </button>
            <button disabled={switching} className="primary">
              저장
            </button>
          </div>
        </form>
      </dialog>
      <main inert={switching} className={rail ? "compact" : ""} data-step={tab}>
        <div className="rail">
          <button
            className="fold"
            aria-label="단계 목록 접기 또는 펼치기"
            onClick={() => {
              fold(!rail);
              localStorage.setItem("nuni-rail", rail ? "0" : "1");
            }}
          >
            ☰ <span>제작 단계</span>
          </button>
          <nav aria-label="제작 단계">
            {order.map((i, k) => (
              <React.Fragment key={i}>
                {groups[i] && <div className="railGroup">{groups[i]}</div>}
                <button
                  aria-label={steps[i]}
                  aria-current={tab === i ? "step" : undefined}
                  data-tip={steps[i]}
                  title={
                    steps[i] +
                    " · " +
                    (progress.locks[i]?.text ?? progress.notes[i])
                  }
                  disabled={frozen}
                  className={
                    (tab === i ? "on" : "") +
                    (optional.includes(i) ? " optionalStep" : "") +
                    (progress.access[i] ? "" : " locked")
                  }
                  onClick={() => {
                    const lock = progress.locks[i];
                    if (!lock) return move(i);
                    show(josa(steps[i], "은/는") + " " + lock.text, {
                      tone: "info",
                      action:
                        lock.step === tab
                          ? undefined
                          : {
                              label: josa(steps[lock.step], "으로/로") + " 이동",
                              run: () => move(lock.step),
                            },
                    });
                  }}
                >
                  <em className={progress.done[i] ? "finished" : ""}>
                    {String(k + 1).padStart(2, "0")}
                  </em>
                  <span>
                    {steps[i]}
                    <small>{progress.notes[i]}</small>
                  </span>
                  {progress.done[i] ? (
                    <b>✓</b>
                  ) : !progress.access[i] ? (
                    <span className="lockMark" aria-hidden="true">
                      🔒
                    </span>
                  ) : null}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </div>
        <div className="desk">
          <span className="compactTitle">{steps[tab]}</span>
          <div className="surface" key={tab}>
            <SurfaceError
              resetKey={tab + "-" + p.active}
              onBack={() => go(Math.max(0, tab - 1))}
            >
              {tab === 7 && take ? (
                <ExportPanel
                  onRendered={rendered}
                  key={p.active}
                  p={p}
                  go={go}
                  lock={lock}
                  download={download}
                  selectTake={activate}
                />
              ) : tab === 6 && take ? (
                <Timeline
                  lock={lock}
                  key={p.active}
                  p={p}
                  save={(mix) => edit({ mix })}
                  onCueStyle={(idx, style) =>
                    patch(idx, { style: style || undefined })
                  }
                  go={go}
                  selectTake={activate}
                />
              ) : tab === 5 && take ? (
                <Media
                  key={p.active}
                  p={p}
                  save={(media) => edit({ media })}
                  lock={lock}
                  download={download}
                  board={() => go(4)}
                  selectTake={activate}
                />
              ) : tab === 4 && take ? (
                <Storyboard
                  key={p.active}
                  p={p}
                  save={(board) => edit({ board, art: board.art })}
                  saveArt={(art) => edit({ art })}
                  selectTake={activate}
                  download={download}
                />
              ) : tab === 2 && take ? (
                <Editor
                  key={p.active}
                  project={p}
                  setEditing={setEditing}
                  setDraft={setDraft}
                  mic={id}
                  devices={devices}
                  select={select}
                  refresh={refresh}
                  switchTake={(i) => {
                    if (leave()) activate(i);
                  }}
                  apply={(t) => {
                    reset();
                    setDraft(false);
                    update({ takes: [...p.takes, t], active: p.takes.length });
                  }}
                />
              ) : (
                <div className="grid">
                  <section>
                    {tab === 0 ? (
                      <>
                        <div className="row">
                          <h2>작품 원문</h2>
                          <small>
                            {p.body.replace(/\s/g, "").length}자 ·{" "}
                            {lines(p.body).length}행
                          </small>
                        </div>
                        <input
                          className="title"
                          placeholder="작품 제목"
                          value={p.title}
                          onChange={(e) => update({ title: e.target.value })}
                        />
                        <input
                          className="author"
                          placeholder="지은이"
                          value={p.author}
                          onChange={(e) => update({ author: e.target.value })}
                        />
                        <textarea
                          className="body"
                          style={{ fontSize: size }}
                          placeholder="이곳에 시를 붙여 넣으세요.&#10;행과 연 사이의 빈 줄도 그대로 유지됩니다."
                          value={p.body}
                          onChange={(e) => update({ body: e.target.value })}
                        />
                        <small>
                          원문을 수정해도 기존 테이크의 자막은 유지됩니다.
                        </small>
                      </>
                    ) : tab === 1 || tab === 8 ? (
                      <>
                        <div className="row readerHead">
                          <h2>{title}</h2>
                          {zoomTools}
                        </div>
                        <Reader
                          p={p}
                          size={size}
                          at={
                            tab === 1 && recording && rows
                              ? taps.length - 1
                              : undefined
                          }
                        />
                      </>
                    ) : (
                      <>
                        <div className="row">
                          <h2>자막 편집</h2>
                          {cues.some((c) => c.review) && (
                            <small>
                              주황색 행은 검토가 필요합니다. 시간을 검토한 뒤 행
                              번호를 누르세요.
                            </small>
                          )}
                        </div>
                        {take?.board?.confirmed && (
                          <div className="syncImpactNote" role="note">
                            확정된 스토리보드가 있습니다. 자막 시간을 수정하면 스토리보드에서 장면을 다시 확정해야 하며, 기존 미디어는 유지됩니다.
                          </div>
                        )}
                        <div
                          className="preview"
                          style={{ whiteSpace: "pre-line" }}
                        >
                          {current?.text
                            ? formatCaptionText(current.text)
                            : "자막 미리보기 (긴 자막에 / 를 넣으면 줄바꿈됩니다)"}
                        </div>
                        <div className="cue head">
                          <span>순서</span>
                          <span>듣기</span>
                          <span>자막 내용</span>
                          <span>스타일</span>
                          <span>시작 (초)</span>
                          <span>끝 (초)</span>
                          <span />
                          <span />
                        </div>
                        <div className="scroll">
                          {cues.map((c, i) => (
                            <div
                              id={"cue" + i}
                              key={i}
                              title={progress.issues.get(i)}
                              className={
                                "cue " +
                                (cursor === i ? "selected" : "") +
                                (progress.issues.has(i) && !progress.pending
                                  ? " invalidCue"
                                  : "")
                              }
                            >
                              <button
                                title="이 줄부터 맞추기"
                                style={
                                  c.review
                                    ? { background: "#ffdeac" }
                                    : undefined
                                }
                                onClick={() => {
                                  choose(i);
                                  if (c.review) patch(i, { review: false });
                                  if (c.start !== null) seek(c.start);
                                }}
                              >
                                {i + 1}
                              </button>
                              <button
                                className="cuePlayBtn"
                                aria-label={(i + 1) + "행 듣기"}
                                title="이 행 낭송 듣기"
                                disabled={c.start === null}
                                onClick={() => {
                                  choose(i);
                                  if (c.start !== null) playCue(c.start, c.end);
                                }}
                              >
                                ▶
                              </button>
                              <input
                                type="text"
                                aria-label={`${i + 1}행 자막 내용`}
                                placeholder="자막 내용을 입력하세요"
                                value={c.text}
                                onFocus={() => choose(i)}
                                onChange={(e) =>
                                  patch(i, { text: e.target.value })
                                }
                              />
                              <select
                                aria-label={`${i + 1}행 표시 스타일`}
                                value={c.style ?? ""}
                                onFocus={() => choose(i)}
                                onChange={(e) =>
                                  patch(i, {
                                    style: e.target.value || undefined,
                                  })
                                }
                              >
                                <option value="">본문</option>
                                {resolveCaptionStyles(
                                  take?.mix?.captionStyles,
                                ).map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.name}
                                  </option>
                                ))}
                              </select>
                              {(["start", "end"] as const).map((k) => (
                                <input
                                  key={k}
                                  type="number"
                                  aria-label={`${i + 1}행 ${k === "start" ? "시작" : "끝"} 시각`}
                                  min="0"
                                  step=".001"
                                  value={c[k] ?? ""}
                                  onFocus={() => choose(i)}
                                  onChange={(e) => {
                                    if (e.target.value === "") {
                                      patch(i, { [k]: null });
                                      return;
                                    }
                                    const n = Number(e.target.value);
                                    if (Number.isFinite(n))
                                      patch(i, { [k]: n });
                                  }}
                                />
                              ))}
                              <button
                                title="아래에 추가"
                                onClick={() => {
                                  const next = cues.slice();
                                  next.splice(i + 1, 0, {
                                    text: "",
                                    start: null,
                                    end: null,
                                  });
                                  edit({ cues: next });
                                  choose(i + 1);
                                }}
                              >
                                ＋
                              </button>
                              <button
                                title="줄 삭제"
                                onClick={() => {
                                  edit({
                                    cues: cues.filter((_, j) => j !== i),
                                  });
                                  choose(Math.min(i, cues.length - 1));
                                }}
                              >
                                ×
                              </button>
                              {progress.issues.has(i) && !progress.pending && (
                                <div className="cueInlineError">
                                  {progress.issues.get(i)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                        {!cues.length && (
                          <button
                            onClick={() => {
                              edit({ cues: lines("새 자막") });
                              choose(0);
                            }}
                          >
                            ＋ 자막 추가
                          </button>
                        )}
                      </>
                    )}
                  </section>
                  <aside>
                    {tab === 0 || tab === 8 ? (
                      <>
                        {tab === 0 ? (
                          <>
                            <strong>원문 작성</strong>
                            <h2>낭송할 글을 준비하세요</h2>
                            <p>
                              빈 줄로 연을 구분합니다. 녹음은 줄바꿈과 관계없이
                              이어서 읽을 수 있습니다.
                            </p>
                            <Ribbon label="문서">
                              <label className="actionBtn">
                                원문 TXT 불러오기
                                <input
                                  hidden
                                  type="file"
                                  accept=".txt,text/plain"
                                  onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = "";
                                    if (!f) return;
                                    const text = (await f.text()).replace(/^\uFEFF/, "");
                                    const nextTitle =
                                      p.title.trim() ||
                                      f.name.replace(/\.txt$/i, "");
                                    update({ title: nextTitle, body: text });
                                  }}
                                />
                              </label>
                              <button
                                disabled={!p.body.trim()}
                                onClick={() =>
                                  download(
                                    title + ".txt",
                                    new Blob([p.body], {
                                      type: "text/plain;charset=utf-8",
                                    }),
                                  )
                                }
                              >
                                원문 TXT 저장 ↓
                              </button>
                            </Ribbon>
                            {zoomTools}
                          </>
                        ) : (
                          <>
                            <strong>
                              작품 분석 ·{" "}
                              {progress.guide ? "분석 완료" : "선택 사항"}
                            </strong>
                            {progress.guide && (
                              <p>
                                {[p.guide?.theme, p.guide?.speaker]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </>
                        )}
                        {tab === 8 && (
                          <GuidePanel
                            p={p}
                            apply={(guide, record) => {
                              update({ guide });
                              if (record) {
                                reset();
                                go(1);
                              }
                            }}
                          />
                        )}
                        {tab === 8 && <AIContext compact />}
                      </>
                    ) : tab === 1 ? (
                      <>
                        <div className="recordAction">
                          <Ribbon label="녹음" disabled={false}>
                            <button
                              className="record"
                              disabled={busy}
                              onClick={
                                recording
                                  ? finish
                                  : count
                                    ? () => countdown(0)
                                    : record
                              }
                            >
                              {recording
                                ? "■ 녹음 완료"
                                : count
                                  ? "취소 · " + count
                                  : "● 녹음 시작"}
                            </button>
                          </Ribbon>
                        </div>
                        <h2>마이크</h2>
                        <select
                          value={id}
                          disabled={frozen}
                          onChange={(e) => select(e.target.value)}
                        >
                          <option value="">시스템 기본 마이크</option>
                          {devices.map(
                            (d, i) =>
                              d.deviceId && (
                                <option key={d.deviceId} value={d.deviceId}>
                                  {d.label || "마이크 " + (i + 1)}
                                </option>
                              ),
                          )}
                        </select>
                        <small className="counterLabel">
                          {recording
                            ? "녹음 중"
                            : count
                              ? "곧 녹음을 시작합니다"
                              : take
                                ? "현재 테이크 길이"
                                : "녹음 길이"}
                        </small>
                        <div
                          className={"counter" + (count ? " countdown" : "")}
                          aria-live="polite"
                        >
                          {recording
                            ? clock(time)
                            : count
                              ? count
                              : clock(take?.seconds ?? 0)}
                        </div>
                        <div className="level">
                          <div
                            style={{
                              width:
                                Math.sqrt(
                                  recording ? power : Math.max(0, probe),
                                ) *
                                  100 +
                                "%",
                            }}
                          />
                        </div>
                        {!recording && (
                          <small
                            className={
                              "inputHint" +
                              (probe > 0.97 || probe === -2 ? " warn" : "")
                            }
                          >
                            {probe === -2
                              ? "마이크 권한을 허용하면 입력 레벨이 표시됩니다."
                              : probe < 0
                                ? "마이크 확인 중…"
                                : probe > 0.97
                                  ? "입력이 너무 큽니다 · 마이크와 거리를 두거나 입력 음량을 낮추세요."
                                  : probe < 0.03
                                    ? "소리를 내 보세요 · 막대가 움직이면 정상입니다."
                                    : "입력 양호"}
                          </small>
                        )}
                        {takesBlock}
                        {!!rows &&
                          (recording ? (
                            <div className="prompterBox">
                              <b>
                                {taps.length > rows
                                  ? "마지막 행 종료 · 녹음 완료를 누르세요"
                                  : taps.length
                                    ? taps.length + " / " + rows + "행 읽는 중"
                                    : "첫 행을 읽기 시작할 때 Space"}
                              </b>
                              <div>
                                <button
                                  disabled={taps.length <= 1}
                                  onClick={untap}
                                  title="↑ 또는 Backspace"
                                >
                                  ↑ 한 행 되돌리기
                                </button>
                                <button
                                  className="primary"
                                  disabled={taps.length > rows}
                                  onClick={tap}
                                  title="Space 또는 ↓"
                                >
                                  {taps.length >= rows
                                    ? "마지막 행 끝 · 녹음 완료 (Space)"
                                    : "다음 행 · Space"}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <small className="prompterHint">
                              녹음 시작과 함께 첫 행이 시작됩니다. 다음 행으로
                              넘어갈 때 Space를 누르며, 마지막 행에서 Space를
                              누르면 녹음이 자동 완료됩니다.
                            </small>
                          ))}
                        <label className="omit">
                          <input
                            type="checkbox"
                            checked={suppressKey}
                            disabled={recording || count > 0}
                            onChange={(e) => {
                              setSuppressKey(e.target.checked);
                              localStorage.setItem(
                                "nuni-suppress-key",
                                e.target.checked ? "1" : "0",
                              );
                            }}
                          />
                          스페이스바 클릭음 자동 제거
                        </label>
                        <label className="omit">
                          <input
                            type="checkbox"
                            checked={lead}
                            disabled={recording || count > 0}
                            onChange={(e) => {
                              setLead(e.target.checked);
                              localStorage.setItem(
                                "nuni-countdown",
                                e.target.checked ? "1" : "0",
                              );
                            }}
                          />
                          시작 전 3초 카운트다운
                        </label>
                        <p>
                          쉼이 길어져도 계속 녹음합니다. 완료를 누르면 새
                          테이크로 저장됩니다.
                        </p>
                      </>
                    ) : (
                      <>
                        <h2>자막 맞추기</h2>
                        <p>
                          자동으로 시간을 맞추거나 재생하며 직접 지정하세요.
                        </p>
                        <label className="omit">
                          <input
                            type="checkbox"
                            checked={!!take.omitCaptions}
                            onChange={(e) =>
                              edit({ omitCaptions: e.target.checked })
                            }
                          />
                          자막 없이 진행
                        </label>
                        <Sync
                          body={p.body}
                          take={take}
                          pause={() => audio.current?.pause()}
                          apply={(rows) => {
                            choose(0);
                            edit({ previous: cues, cues: rows });
                          }}
                          suggest={progress.pending}
                        />
                        <AIContext compact />
                        <Ribbon label="원문" disabled={false}>
                          <button onClick={reload}>원문 다시 적용</button>
                        </Ribbon>

                        {take.previous && (
                          <button
                            className="wide"
                            onClick={() => {
                              if (
                                confirm(
                                  "자동 적용 직전의 자막으로 되돌릴까요? 이후 자막 수정은 사라집니다.",
                                )
                              ) {
                                choose(0);
                                edit({
                                  cues: take.previous,
                                  previous: undefined,
                                });
                              }
                            }}
                          >
                            이전 자막 복원
                          </button>
                        )}
                        <hr />
                        <h2>들으며 시간 찍기</h2>
                        <p>
                          재생 후 각 행의 첫소리에 M을 누르세요. 앞 자막이
                          끝나고 다음 자막이 시작됩니다. 마지막 행이 끝날 때 한
                          번 더 누르세요.
                        </p>
                        <Ribbon label="시간 지정" disabled={false}>
                          <button
                            className="primary"
                            disabled={!cues.length}
                            onClick={mark}
                          >
                            {cursor < cues.length
                              ? cursor + 1 + "행 시작"
                              : "마지막 행 종료"}{" "}
                            · M
                          </button>
                          <button
                            className="wide"
                            disabled={!cursor}
                            onClick={() =>
                              patch(cursor - 1, {
                                end:
                                  Math.round(
                                    (audio.current?.currentTime ?? time) * 1000,
                                  ) / 1000,
                              })
                            }
                          >
                            앞 자막 여기서 끝내기
                          </button>
                        </Ribbon>
                        <p>
                          여백을 두려면 앞 자막을 먼저 끝내세요. 행 번호를
                          누르면 해당 행부터 다시 맞출 수 있습니다.
                        </p>
                        <Ribbon label="내보내기" disabled={false}>
                          <button
                            className="dark wide"
                            onClick={() => {
                              try {
                                if (
                                  cues.some((c) => c.review) &&
                                  !confirm(
                                    "검토 전 자막이 있습니다. 그대로 내보낼까요?",
                                  )
                                )
                                  return;
                                download(
                                  title + ".srt",
                                  new Blob(
                                    ["\uFEFF", subtitles(cues, duration)],
                                    {
                                      type: "text/plain",
                                    },
                                  ),
                                );
                              } catch (e) {
                                show((e as Error).message, {
                                  action:
                                    progress.first === undefined
                                      ? undefined
                                      : { label: "오류 행으로", run: jump },
                                });
                              }
                            }}
                          >
                            SRT 저장 ↓
                          </button>
                        </Ribbon>
                      </>
                    )}
                    {tab === 0 && takesBlock}
                    {tab < 4 && take && !frozen && (
                      <>
                        <hr />
                        <h2>선택한 음성</h2>
                        <p>{take.name}</p>
                        <div className="actionItems">
                          {tab !== 1 && (
                            <button
                              onClick={() => {
                                reset();
                                go(2);
                              }}
                            >
                              음성 편집 →
                            </button>
                          )}
                          <button
                            onClick={() => download(audioName(take), take.data)}
                          >
                            음성 저장 ↓
                          </button>
                          {tab === 0 && (
                            <button onClick={() => move(3)}>
                              자막 맞추기 →
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </aside>
                </div>
              )}
            </SurfaceError>
          </div>
          {tab < 4 && tab !== 2 && take && !frozen && (
            <footer>
              <audio
                ref={audio}
                key={p.active}
                src={take.data}
                onTimeUpdate={(e) => {
                  const cur = e.currentTarget.currentTime;
                  tick(cur);
                  if (cueStopAt.current !== null && cur >= cueStopAt.current) {
                    cueStopAt.current = null;
                    e.currentTarget.pause();
                  }
                }}
                onPlay={() => play(true)}
                onPause={() => play(false)}
              />
              <button className="play" onClick={toggle}>
                {playing ? "Ⅱ" : "▶"}
              </button>
              <div>
                <b>{clock(time)}</b>
                <br />
                <small>{clock(duration)}</small>
              </div>
              <div className="wave">
                {tab === 3 && !take.omitCaptions && duration > 0 && (
                  <div className="waveCues" aria-hidden="true">
                    {cues.map((c, i) =>
                      c.start !== null && c.end !== null && c.end > c.start ? (
                        <span
                          key={i}
                          className={
                            "waveCueSeg" +
                            (cursor === i ? " active" : "") +
                            (progress.issues.has(i) && !progress.pending
                              ? " error"
                              : "")
                          }
                          style={{
                            left: (c.start / duration) * 100 + "%",
                            width:
                              Math.max(
                                0.4,
                                ((c.end - c.start) / duration) * 100,
                              ) + "%",
                          }}
                        />
                      ) : null,
                    )}
                  </div>
                )}
                {take.peaks.map((v, i) => (
                  <div
                    key={i}
                    style={{
                      height: Math.max(3, 100 * Math.sqrt(v)) + "%",
                      background:
                        i / 230 < time / duration ? "#4264df" : "#bec8dc",
                    }}
                  />
                ))}
                <input
                  aria-label="재생 위치"
                  type="range"
                  min={0}
                  max={duration}
                  step=".001"
                  value={time}
                  onChange={(e) => seek(+e.target.value)}
                />
              </div>
            </footer>
          )}
        </div>
        <div className="workflowBar">
          <button
            disabled={frozen || !pos || !progress.access[prev]}
            onClick={() => move(prev)}
            title="Alt + ←"
          >
            ← {steps[prev] ?? "이전 단계"}
          </button>
          <span title={progress.tips[tab]}>
            {recording
              ? "녹음 중 · 녹음 완료를 눌러 저장하세요."
              : busy || editing
                ? "작업 처리 중입니다."
                : draft
                  ? "새 테이크로 적용한 뒤 이동하세요."
                  : progress.tips[tab]}
          </span>
          {tab === 3 &&
            !take.omitCaptions &&
            !progress.pending &&
            progress.first !== undefined && (
              <button className="issue" onClick={jump}>
                오류 행으로
              </button>
            )}
          {tab === 5 && !progress.complete && (
            <button disabled={frozen} onClick={() => move(6)}>
              미리보기
            </button>
          )}
          {tab === 6 && !progress.complete && (
            <button disabled={frozen} onClick={() => move(5)}>
              미디어 확인
            </button>
          )}
          <details className="keysMenu" ref={keysBox}>
            <summary title="단축키 보기 · ?">⌨ 단축키</summary>
            <dl>
              {[...(keys[tab] ?? []), ...keys.all].map(([k, v]) => (
                <React.Fragment key={k + v}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </React.Fragment>
              ))}
            </dl>
          </details>
          {tab === 7 ? null : (
            <>
              {side !== undefined && (
                <button
                  className="detour"
                  disabled={frozen || !progress.access[side]}
                  title={josa(steps[side], "은/는") + " 건너뛸 수 있습니다."}
                  onClick={() => move(side)}
                >
                  {steps[side]} · 선택
                </button>
              )}
              <button
                className="primary advance"
                title={
                  progress.advance[tab] ? "Ctrl + Enter" : progress.tips[tab]
                }
                disabled={frozen || !progress.advance[tab]}
                onClick={() => move(next)}
              >
                {tab === 0 || tab === 8 ? "다음 · " : ""}
                {steps[next]} →
              </button>
            </>
          )}
        </div>
      </main>
    </>
  );
}
// Keyboard shortcuts listed per step, then those that work everywhere.
const keys: Record<string, [string, string][]> = {
  1: [
    ["Space · ↓", "녹음 중 다음 행 (자막 시간 기록)"],
    ["↑ · Backspace", "녹음 중 한 행 되돌리기"],
  ],
  3: [
    ["Space", "재생 · 일시정지"],
    ["M", "현재 행 시작 찍기"],
  ],
  6: [
    ["Space", "재생 · 일시정지"],
    ["Ctrl + Z", "실행 취소"],
    ["Ctrl + Y", "다시 실행"],
    ["← →", "선택한 장면 경계 0.1초 이동"],
    ["Esc", "전체 화면 종료"],
  ],
  all: [
    ["Ctrl + Enter", "다음 단계"],
    ["Alt + ←", "이전 단계"],
    ["?", "단축키 목록 열기 · 닫기"],
  ],
};
// Rail headings, shown above the first step of each stage.
const groups: Record<number, string> = {
  0: "준비",
  1: "낭송",
  4: "영상",
  7: "출력",
};
const root = createRoot(document.getElementById("root")!);
function App() {
  const [work, open] = state<Session>();
  return (
    <>
      {work ? (
        <Studio key={work.id} work={work} open={open} />
      ) : (
        <Workshop start={open} />
      )}
      <Notices />
    </>
  );
}
root.render(<App />);
