import { ExportPanel } from "./ExportPanel";
import { Timeline } from "./Timeline";
import { Media } from "./Media";
import { Storyboard } from "./Storyboard";
import { GuidePanel, Reader } from "./GuidePanel";
import { AISettings } from "./AssistPanel";
import { Sync } from "./Sync";
import { Editor } from "./Editor";
import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  fresh,
  clock,
  lines,
  subtitles,
  validate,
  type Project,
  type Take,
  type Cue,
} from "./model.ts";
import { input, analyze } from "./audio";
import "./style.css";

const db = new Promise<IDBDatabase>((ok, no) => {
  const req = indexedDB.open("nuni-audio-2", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("draft");
  req.onsuccess = () => ok(req.result);
  req.onerror = no;
});
async function persist(p?: Project) {
  const d = await db;
  return new Promise<Project | undefined>((ok, no) => {
    const tx = d.transaction("draft", p ? "readwrite" : "readonly"),
      s = tx.objectStore("draft");
    const q = p ? s.put(p, 1) : s.get(1);
    tx.oncomplete = () => ok(p || q.result);
    tx.onabort = no;
  });
}
function download(name: string, file: Blob | string) {
  const a = document.createElement("a");
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.href = typeof file === "string" ? file : URL.createObjectURL(file);
  a.click();
  if (typeof file !== "string")
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function Studio({ initial }: { initial: Project }) {
  const [p, set] = state(initial),
    [tab, go] = state(0),
    [size, font] = state(26),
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
    stop = useRef<null | (() => Promise<Blob>)>(null);
  const take = p.takes[p.active],
    cues = take?.cues || [],
    duration = take?.seconds || 0;
  const [editing, setEditing] = state(false);
  const [draft, setDraft] = state(false);
  const frozen = busy || recording || editing;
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
  const edit = (change: Partial<Take>) =>
    update({
      takes: p.takes.map((t) => (t === take ? { ...t, ...change } : t)),
    });
  const patch = (i: number, v: Partial<Cue>) =>
    edit({ cues: cues.map((c, j) => (i === j ? { ...c, ...v } : c)) });
  const refresh = () =>
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((xs) => list(xs.filter((x) => x.kind === "audioinput")))
      .catch(() => {});
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () =>
        persist(p)
          .then(() => current && save("자동 저장됨"))
          .catch(() => current && save("저장 실패 · 백업 필요")),
      250,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [p]);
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
    if (
      (p.guide || p.title || p.author || p.body || p.takes.length) &&
      !confirm(
        "현재 작업을 교체합니다. 백업하지 않은 내용은 사라집니다. 계속할까요?",
      )
    )
      return;
    reset();
    update(next);
    go(0);
  }
  async function add(file: Blob, name: string) {
    lock(true);
    reset();
    try {
      const t = await analyze(file, name, p.body);
      update({ takes: [...p.takes, t], active: p.takes.length });
      go(1);
    } catch {
      alert(
        "음성을 읽을 수 없습니다. WAV 또는 MP3 파일을 확인하세요. 녹음 파일은 별도로 저장합니다.",
      );
      if (!(file instanceof File)) download("recovery.wav", file);
    } finally {
      lock(false);
    }
  }
  async function finish() {
    const end = stop.current;
    if (!end) return;
    stop.current = null;
    lock(true);
    rec(false);
    try {
      await add(await end(), "녹음 " + (p.takes.length + 1) + ".wav");
    } catch {
      alert("녹음 저장에 실패했습니다.");
    } finally {
      lock(false);
    }
  }
  async function record() {
    reset();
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
          alert("마이크 연결이 끊겨 녹음을 마쳤습니다.");
        },
      );
      rec(true);
      refresh();
    } catch (err) {
      console.error(String(err));
      alert(
        "마이크 연결과 녹음 권한을 확인하세요. Chrome 또는 Edge에서 열어 주세요.",
      );
    } finally {
      lock(false);
    }
  }
  function seek(s: number) {
    if (audio.current) {
      audio.current.currentTime = s;
      tick(s);
    }
  }
  function toggle() {
    const a = audio.current;
    if (a)
      a.paused ? a.play().catch(() => alert("재생할 수 없습니다.")) : a.pause();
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
  const title = p.title || "제목 없는 작품";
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
  return (
    <>
      <header>
        <b>
          <i>∿</i> NUNI <span>Studio</span>
        </b>
        <small>v2 · 0.8.1</small>
        {!frozen && <AISettings />}
        <div className="spacer" />
        <small>
          {editing
            ? "편집 작업 중"
            : draft
              ? "미적용 편집 있음"
              : busy
                ? "처리 중"
                : recording
                  ? "녹음 중"
                  : status}
        </small>
        <button disabled={frozen || draft} onClick={() => replace(fresh())}>
          ＋ 새 작품
        </button>
        <label className={frozen ? "off" : ""}>
          열기
          <input
            hidden
            type="file"
            accept=".json"
            disabled={frozen || draft}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                try {
                  replace(validate(JSON.parse(await f.text())));
                } catch {
                  alert("올바른 작품 백업 파일을 선택하세요.");
                }
            }}
          />
        </label>
        <button
          className="dark"
          disabled={frozen}
          onClick={() =>
            download(
              title + ".nuni.json",
              new Blob([JSON.stringify(p)], { type: "application/json" }),
            )
          }
        >
          작품 백업 ↓
        </button>
      </header>
      <main>
        <nav>
          {[
            "작품 준비",
            "낭송 녹음",
            "음성 편집",
            "자막 맞추기",
            "스토리보드",
            "미디어 제작",
            "타임라인",
            "영상 출력",
          ].map((x, i) => (
            <button
              key={x}
              disabled={frozen || (i >= 2 && !take)}
              className={tab === i ? "on" : ""}
              onClick={() => {
                if (i === tab || !leave()) return;
                reset();
                go(i);
              }}
            >
              <em>0{i + 1}</em>
              {x}
            </button>
          ))}
        </nav>
        {tab === 7 && take ? (
          <ExportPanel
            key={p.active}
            p={p}
            go={go}
            lock={lock}
            download={download}
            selectTake={activate}
          />
        ) : tab === 6 && take ? (
          <Timeline
            key={p.active}
            p={p}
            save={(mix) => edit({ mix })}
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
            save={(board) => edit({ board })}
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
                    placeholder="이곳에 시를 붙여 넣으세요.&#10;행과 연 사이의 빈 줄도 그대로 유지됩니다."
                    value={p.body}
                    onChange={(e) => update({ body: e.target.value })}
                  />
                  <small>
                    원문을 수정해도 기존 테이크의 자막은 유지됩니다.
                  </small>
                </>
              ) : tab === 1 ? (
                <>
                  <div className="row">
                    <h2>{title}</h2>
                    <div>
                      <button onClick={() => font(Math.max(16, size - 2))}>
                        가−
                      </button>{" "}
                      <button onClick={() => font(Math.min(60, size + 2))}>
                        가＋
                      </button>
                    </div>
                  </div>
                  <Reader p={p} size={size} />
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
                    <button onClick={reload}>원문 다시 적용</button>
                  </div>
                  <div className="preview">
                    {current?.text || "자막 미리보기"}
                  </div>
                  <div className="cue head">
                    <span>순서</span>
                    <span>자막 내용</span>
                    <span>시작 (초)</span>
                    <span>끝 (초)</span>
                    <span />
                  </div>
                  <div className="scroll">
                    {cues.map((c, i) => (
                      <div
                        id={"cue" + i}
                        key={i}
                        className={"cue " + (cursor === i ? "selected" : "")}
                      >
                        <button
                          title="이 줄부터 맞추기"
                          style={
                            c.review ? { background: "#ffdeac" } : undefined
                          }
                          onClick={() => {
                            choose(i);
                            if (c.review) patch(i, { review: false });
                            if (c.start !== null) seek(c.start);
                          }}
                        >
                          {i + 1}
                        </button>
                        <input
                          value={c.text}
                          onChange={(e) => patch(i, { text: e.target.value })}
                        />
                        {(["start", "end"] as const).map((k) => (
                          <input
                            key={k}
                            type="number"
                            min="0"
                            step=".001"
                            value={c[k] ?? ""}
                            onChange={(e) =>
                              patch(i, {
                                [k]:
                                  e.target.value === ""
                                    ? null
                                    : Number(e.target.value),
                              })
                            }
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
                            edit({ cues: cues.filter((_, j) => j !== i) });
                            choose(Math.min(i, cues.length - 1));
                          }}
                        >
                          ×
                        </button>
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
              {tab === 0 ? (
                <>
                  <strong>VOICE FIRST</strong>
                  <h1>먼저, 편하게 읽어 보세요.</h1>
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
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => {
                      reset();
                      go(1);
                    }}
                  >
                    낭송실로 이동 →
                  </button>
                </>
              ) : tab === 1 ? (
                <>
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
                  <div className="counter">
                    {recording ? clock(time) : "00:00.000"}
                  </div>
                  <div className="level">
                    <div
                      style={{
                        width: (recording ? Math.sqrt(power) * 100 : 0) + "%",
                      }}
                    />
                  </div>
                  <button
                    className="record"
                    disabled={busy}
                    onClick={recording ? finish : record}
                  >
                    {recording ? "■ 녹음 완료" : "● 녹음 시작"}
                  </button>
                  <p>
                    쉼이 길어져도 계속 녹음합니다. 완료를 누르면 새 테이크로
                    저장됩니다.
                  </p>
                </>
              ) : (
                <>
                  <Sync
                    body={p.body}
                    take={take}
                    pause={() => audio.current?.pause()}
                    apply={(rows) => {
                      choose(0);
                      edit({ previous: cues, cues: rows });
                    }}
                  />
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
                          edit({ cues: take.previous, previous: undefined });
                        }
                      }}
                    >
                      이전 자막 복원
                    </button>
                  )}
                  <hr />
                  <h2>들으며 시간 찍기</h2>
                  <p>
                    재생 후 각 행의 첫소리에 M을 누르세요. 앞 자막이 끝나고 다음
                    자막이 시작됩니다. 마지막 행이 끝날 때 한 번 더 누르세요.
                  </p>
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
                  <p>
                    여백을 두려면 앞 자막을 먼저 끝내세요. 행 번호를 누르면 해당
                    행부터 다시 맞출 수 있습니다.
                  </p>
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
                          new Blob(["\uFEFF", subtitles(cues, duration)], {
                            type: "text/plain",
                          }),
                        );
                      } catch (e) {
                        alert((e as Error).message);
                      }
                    }}
                  >
                    SRT 저장 ↓
                  </button>
                </>
              )}
              {tab !== 3 && (
                <>
                  <hr />
                  <div className="row">
                    <h2>테이크 {p.takes.length}</h2>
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
                  </div>
                  <div className="takes">
                    {p.takes.map((t, i) => (
                      <button
                        key={i}
                        className={take === t ? "active" : ""}
                        disabled={frozen}
                        onClick={() => {
                          reset();
                          update({ active: i });
                        }}
                      >
                        <span>{t.name}</span> {clock(t.seconds)}
                      </button>
                    ))}
                  </div>
                  {!take && <p>기존 WAV, MP3 파일로도 시작할 수 있어요.</p>}
                </>
              )}
            </aside>
          </div>
        )}
        {tab < 4 && tab !== 2 && take && !frozen && (
          <footer>
            <audio
              ref={audio}
              key={p.active}
              src={take.data}
              onTimeUpdate={(e) => tick(e.currentTarget.currentTime)}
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
            <button
              onClick={() => {
                reset();
                go(2);
              }}
            >
              음성 편집 →
            </button>
            <button onClick={() => download(take.name, take.data)}>
              음성 저장 ↓
            </button>
            {tab === 3 && (
              <button
                className="dark"
                onClick={() => {
                  reset();
                  go(4);
                }}
              >
                스토리보드 →
              </button>
            )}
            {tab !== 3 && (
              <button className="dark" onClick={() => go(3)}>
                자막 맞추기 →
              </button>
            )}
          </footer>
        )}
      </main>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
persist()
  .then((p) => root.render(<Studio initial={p ? validate(p) : fresh()} />))
  .catch(() => {
    alert("로컬 저장소를 열 수 없습니다. 작품 백업을 사용하세요.");
    root.render(<Studio initial={fresh()} />);
  });
