import { asData, inspect } from "./mediaFile";
import { ChatPin, MusicJobButton, MusicPicker } from "./MusicPicker";
import { AIContext } from "./AssistPanel";
import { direction } from "./art.ts";
import { accent, withAccent } from "./media.ts";
import { Ribbon } from "./Ribbon";
import { useEffect, useMemo, useRef, useState } from "react";
import { context, sceneCues, signature, ms } from "./board";
import { josa } from "./korean";
import {
  accept,
  freshMedia,
  labels,
  styles,
  selected,
  tasks,
  status,
  bind,
  pack,
  type Asset,
  type Job,
  type Library,
  type Kind,
} from "./media";
import { clock, type Project } from "./model";
import { VariantPicker } from "./VariantPicker";
import { FullVideoPanel } from "./FullVideoPanel";
import { savedMediaAI, saveMediaAI } from "./AssistPanel";
import { copyText } from "./clipboard";
import { notify } from "./notice";

type Props = {
  p: Project;
  save: (m: Library) => void;
  lock: (v: boolean) => void;
  download: (s: string, d: Blob | string) => void;
  board: () => void;
  selectTake: (n: number) => void;
};
const states = {
  empty: "대기",
  blocked: "기준 이미지 필요",
  ready: "등록됨",
  review: "재검토",
};
function Viewer({ a }: { a: Asset }) {
  return a.kind === "image" ? (
    <img src={a.data} alt={a.name} />
  ) : a.kind === "video" ? (
    <video controls preload="metadata" src={a.data} />
  ) : (
    <audio controls preload="metadata" src={a.data} />
  );
}
const stamp = (a: Asset) =>
  a.kind === "image" ? a.width + " × " + a.height : a.seconds.toFixed(2) + "초";
function warnings(a: Asset, j: Job, ratio: string) {
  const [w, h] = ratio.split(":").map(Number);
  const alerts = [];
  if (a.height && Math.abs(a.width / a.height - w / h) > 0.04)
    alerts.push("화면 비율이 " + ratio + "와 다릅니다.");
  if (a.seconds && Math.abs(a.seconds - (j.end - j.start) / 1000) > 0.2)
    alerts.push(
      "목표보다 " +
        Math.abs(a.seconds - (j.end - j.start) / 1000).toFixed(2) +
        "초 " +
        (ms(a.seconds) < j.end - j.start ? "짧습니다." : "깁니다."),
    );
  return alerts.join(" ");
}
export function Media(props: Props) {
  const { p, board } = props,
    t = p.takes[p.active];
  const b = t.board;
  if (!b?.confirmed || b.signature !== signature(context(p, t)))
    return (
      <div className="mediaGate">
        <strong>MEDIA</strong>
        <h2>먼저 장면 구성을 확정하세요.</h2>
        <p>
          기준 테이크의 스토리보드가 필요합니다. 이전 파일은 작품 백업에
          유지됩니다.
        </p>
        <button className="dark" onClick={board}>
          스토리보드로 이동
        </button>
      </div>
    );
  if (b.mode === "full-video")
    return <FullVideoPanel {...props} key={p.active + "-fv"} />;
  return <StudioMedia {...props} key={p.active} />;
}
function StudioMedia({ p, save, lock, download, board, selectTake }: Props) {
  const t = p.takes[p.active],
    b = t.board!,
    total = ms(t.seconds),
    m = t.media ?? freshMedia();
  const jobs = tasks(b, total, m);
  const visuals = jobs.filter((q) => q.kind !== "music");
  const [target, pick] = useState(""),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const [imageAI, setImageAI] = useState<"gemini" | "grok">(savedMediaAI);
  useEffect(() => {
    const sync = () => setImageAI(savedMediaAI());
    window.addEventListener("nuni-ai-select", sync);
    return () => window.removeEventListener("nuni-ai-select", sync);
  }, []);
  const [stop, setStop] = useState(false),
    stopping = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null),
    promptBox = useRef<HTMLTextAreaElement>(null),
    openMusic = useRef<(() => void) | null>(null),
    reciteAudio = useRef<HTMLAudioElement>(null),
    reciteStopAt = useRef(0);
  const [reciting, setReciting] = useState(false);
  const [groupByScene, setGroupByScene] = useState(false);
  const [dragging, setDragging] = useState(false);
  const j = visuals.find((x) => x.key === target) ?? visuals[0];
  const a = selected(m, j.key),
    reference = j.ref ? selected(m, j.ref) : undefined;
  const phase = status(j, m, jobs),
    done = visuals.filter((x) => status(x, m, jobs) === "ready").length;
  const provider = imageAI;
  const ctx = useMemo(() => context(p, t), [p, t]);
  const jCues = useMemo(
    () => sceneCues(ctx, j.start, j.end),
    [ctx, j.start, j.end],
  );
  const nextPending = useMemo(
    () =>
      visuals.find((q) => {
        const st = status(q, m, jobs);
        return q.key !== j.key && (st === "empty" || st === "review");
      }) ??
      visuals.find((q) => {
        const st = status(q, m, jobs);
        return st === "empty" || st === "review";
      }),
    [visuals, m, jobs, j.key],
  );
  const displayVisuals = useMemo(() => {
    if (!groupByScene) return visuals;
    return visuals.slice().sort((x, y) => {
      if (x.start !== y.start) return x.start - y.start;
      return x.kind === y.kind ? 0 : x.kind === "image" ? -1 : 1;
    });
  }, [visuals, groupByScene]);
  useEffect(() => {
    reciteAudio.current?.pause();
    setReciting(false);
  }, [j.key, p.active]);
  useEffect(() => {
    const id = setInterval(() => {
      const el = reciteAudio.current;
      if (el && !el.paused && el.currentTime >= reciteStopAt.current) {
        el.pause();
      }
    }, 40);
    return () => clearInterval(id);
  }, []);
  function toggleRecite() {
    const el = reciteAudio.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    reciteStopAt.current = j.end / 1000;
    el.currentTime = j.start / 1000;
    el.play().catch(() => {});
  }
  function reset() {
    say("");
    setStop(false);
    stopping.current = false;
  }
  function selectJob(key: string) {
    pick(key);
    reset();
  }
  function working(v: boolean) {
    wait(v);
    lock(v);
  }
  async function record(
    lib: Library,
    q: Job,
    data: string,
    name: string,
    from: string,
  ) {
    const meta = await inspect(data, q.kind);
    const asset: Asset = {
      id: crypto.randomUUID(),
      kind: q.kind,
      job: q.key,
      data,
      name,
      from,
      prompt: q.prompt,
      basis: q.basis,
      reference: "",
      ...meta,
    };
    const result = bind(lib, q, asset);
    save(result);
    return result;
  }
  async function add(file: File) {
    reset();
    working(true);
    try {
      await record(m, j, await asData(file), file.name, "파일");
      say("등록했습니다. 작품 백업으로 원본도 보관하세요.");
    } catch (e) {
      say(String(e));
    } finally {
      working(false);
    }
  }
  async function generate(batch = false) {
    reset();
    working(true);
    let lib = m,
      n = 0;
    try {
      for (const q of batch ? visuals : [j]) {
        const state = status(q, lib, jobs);
        if (batch && (state === "ready" || state === "review")) continue;
        if (state === "blocked") {
          if (batch) continue;
          throw Error("먼저 기준 이미지를 확인하세요.");
        }
        if (!q.prompt.trim()) throw Error("요청문이 비어 있습니다.");
        if (stopping.current) break;
        pick(q.key);
        const id = imageAI;
        const ref = q.ref ? selected(lib, q.ref)?.data : undefined;
        say(
          q.label +
            " · " +
            (id === "gemini" ? "Gemini" : "Grok") +
            " 응답을 기다리는 중입니다.",
        );
        const data = await window.nuniAI!.request(q.kind, id, q.prompt, ref);
        const ext = data
          .split(";")[0]
          .split("/")[1]
          ?.replace("mpeg", "mp3")
          .replace("quicktime", "mov");
        lib = await record(
          lib,
          q,
          data,
          q.key + "-" + (lib.assets.length + 1) + "." + ext,
          id,
        );
        n++;
      }
      say(
        (stopping.current ? "후속 작업 중지 · " : "") +
          n +
          "개 파일을 등록했습니다. 각 결과를 미리보기로 확인하세요.",
      );
    } catch (e) {
      const text =
        String(e) +
        " · 자동 재시도하지 않습니다. 해당 AI 대화와 다운로드 폴더를 확인하세요.";
      say(text);
      notify(text);
    } finally {
      working(false);
      setStop(false);
    }
  }
  function useAsset(x: Asset) {
    if (
      x.job !== j.key &&
      !confirm("이 파일을 현재 작업에도 사용하시겠습니까?")
    )
      return;
    if (
      (x.basis !== j.basis ||
        x.prompt !== j.prompt ||
        x.reference !== (j.ref ? m.chosen[j.ref] : "")) &&
      !confirm(
        "현재 연출과 기준 이미지를 확인했나요? 이 파일을 현재 작업의 결과로 사용합니다.",
      )
    )
      return;
    save(bind(m, j, x.job === j.key ? x : { ...x, id: crypto.randomUUID() }));
    say("선택한 버전으로 변경했습니다.");
    dialog.current?.close();
  }
  async function copy(text: string) {
    if (await copyText(text)) {
      say("요청문을 복사했습니다.");
      notify("요청문을 클립보드에 복사했습니다.", { tone: "info" });
    } else {
      promptBox.current?.select();
      say("복사가 차단되었습니다. 해당 요청문을 직접 선택해 복사하세요.");
      notify("복사가 차단되었습니다. 텍스트를 직접 선택해 복사하세요.");
    }
  }
  function remove(x: Asset) {
    if (!confirm(x.name + " 파일을 이 작품에서 삭제할까요?")) return;
    const chosen = { ...m.chosen };
    if (chosen[x.job] === x.id) delete chosen[x.job];
    save({ ...m, chosen, assets: m.assets.filter((v) => v.id !== x.id) });
  }
  function resetMedia() {
    if (
      !confirm(
        "배경음악을 제외한 미디어 선택과 편집 프롬프트를 초기화하고 처음부터 다시 제작할까요? 이미 생성된 파일은 보관함에 유지됩니다.",
      )
    )
      return;
    save({
      ...m,
      chosen: m.chosen.BGM ? { BGM: m.chosen.BGM } : {},
      edits: Object.fromEntries(
        Object.entries(m.edits).filter(([key]) => key.startsWith('["music"')),
      ),
    });
    pick(jobs[0]?.key ?? "");
    say("미디어 제작 상태를 초기화했습니다. 처음부터 다시 생성할 수 있습니다.");
  }
  const providerLabel = provider === "grok" ? "Grok" : "Gemini";
  const sameProvider =
    !a ||
    a.from === "파일" ||
    a.from.toLowerCase().includes(provider);
  return (
    <div className="production">
      <audio
        ref={reciteAudio}
        src={t.data}
        onPlay={() => setReciting(true)}
        onPause={() => setReciting(false)}
        onEnded={() => setReciting(false)}
      />
      <div className="mediaTopBar">
        <div className="mediaTopProgress">
          <div className="jobMeter">
            <span style={{ width: (done / Math.max(1, visuals.length)) * 100 + "%" }} />
          </div>
          <div className="mediaNotice" role="status">
            <strong>
              {done} / {visuals.length} 완료
            </strong>
            {" · "}
            {msg ||
              "이미지부터 제작하세요. 동영상은 해당 장면의 기준 이미지를 사용합니다."}
          </div>
        </div>
        <div className="mediaTopActions">
          {nextPending && (
            <button
              type="button"
              disabled={busy}
              onClick={() => selectJob(nextPending.key)}
            >
              다음 미완료 장면 →
            </button>
          )}
          {window.nuniAI && (
            <button
              type="button"
              className="primary"
              disabled={busy || !visuals.some((q) => status(q, m, jobs) === "empty")}
              onClick={() => generate(true)}
            >
              남은 미디어 일괄 제작
            </button>
          )}
        </div>
      </div>
      <div className="mediaGrid">
        <fieldset disabled={busy} className="jobList">
          <div className="jobListHead">
            <h2>{groupByScene ? "장면별 목록" : "제작 순서"}</h2>
            <div className="jobViewSwitch" role="group" aria-label="목록 보기 방식">
              <button
                type="button"
                className={!groupByScene ? "active" : ""}
                onClick={() => setGroupByScene(false)}
              >
                제작 순
              </button>
              <button
                type="button"
                className={groupByScene ? "active" : ""}
                onClick={() => setGroupByScene(true)}
              >
                장면별
              </button>
            </div>
          </div>
          {displayVisuals.map((q, i) => {
            const file = selected(m, q.key),
              s = status(q, m, jobs);
            const firstCue = sceneCues(ctx, q.start, q.end)[0]?.text;
            return (
              <button
                key={q.key}
                className={q === j ? "active" : ""}
                onClick={() => selectJob(q.key)}
              >
                <span className="jobThumb">
                  {file && q.kind === "image" ? (
                    <img src={file.data} alt="" />
                  ) : file && q.kind === "video" ? (
                    <video muted preload="metadata" src={file.data} />
                  ) : q.kind === "music" ? (
                    "♫"
                  ) : q.kind === "video" ? (
                    "▶"
                  ) : (
                    String(i + 1).padStart(2, "0")
                  )}
                </span>
                <span className="jobMeta">
                  <span className="jobTitle">{q.label}</span>
                  <small className={s}>
                    {states[s]} · {((q.end - q.start) / 1000).toFixed(1)}초
                  </small>
                  {firstCue && (
                    <span className="jobCuePreview">{firstCue}</span>
                  )}
                </span>
              </button>
            );
          })}
          <MusicJobButton
            m={m}
            total={total}
            onClick={() => openMusic.current?.()}
          />
        </fieldset>
        <fieldset disabled={busy} className="jobMain">
          <div className="row">
            <h2>{j.label}</h2>
            <small>
              {b.ratio} · {clock(j.start / 1000)} – {clock(j.end / 1000)} (
              {((j.end - j.start) / 1000).toFixed(1)}초)
            </small>
          </div>
          <div className="recitationCard">
            <div className="recitationHead">
              <strong>
                낭송 자막 · {clock(j.start / 1000)} – {clock(j.end / 1000)}
              </strong>
              <button
                type="button"
                className="reciteListenBtn"
                onClick={toggleRecite}
              >
                {reciting ? "Ⅱ 일시정지" : "▶ 이 장면 낭송 듣기"}
              </button>
            </div>
            {jCues.length > 0 ? (
              <div className="recitationLines">
                {jCues.map((q) => (
                  <span key={q.id}>{q.text}</span>
                ))}
              </div>
            ) : (
              <small>이 구간에 연결된 자막이 없습니다.</small>
            )}
          </div>
          <div
            className={"screen" + (dragging ? " dragging" : "")}
            onDragOver={(e) => {
              if (phase === "blocked" || busy) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (phase === "blocked" || busy) return;
              const f = e.dataTransfer.files?.[0];
              if (f) void add(f);
            }}
          >
            {a ? (
              <Viewer key={a.id} a={a} />
            ) : reference ? (
              <>
                <img src={reference.data} alt="기준 이미지" />
                <span>기준 이미지</span>
              </>
            ) : (
              <div className="screenEmpty">
                <p>
                  {phase === "blocked"
                    ? "기준 이미지를 먼저 등록하세요."
                    : "아직 등록된 " +
                      labels[j.kind] +
                      "가 없습니다. 파일을 끌어다 놓거나 직접 가져오세요."}
                </p>
                {phase !== "blocked" && (
                  <label className="actionBtn primaryDropBtn">
                    파일 가져오기
                    <input
                      hidden
                      type="file"
                      accept={accept(j.kind)}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) void add(f);
                      }}
                    />
                  </label>
                )}
              </div>
            )}
          </div>
          {a && (
            <>
              <div className="row mediaFileMeta">
                <small>
                  {a.name} · {stamp(a)} ·{" "}
                  <b>
                    이 파일:{" "}
                    {a.from === "파일"
                      ? "직접 가져온 파일"
                      : a.from.toLowerCase() === "grok"
                        ? "Grok으로 생성"
                        : a.from.toLowerCase() === "gemini"
                          ? "Gemini로 생성"
                          : josa(a.from, "으로/로") + " 생성"}
                  </b>
                  {!sameProvider && (
                    <span className="aiMismatchNote">
                      {" "}
                      (현재 선택 AI: {providerLabel} · 재생성 시 적용)
                    </span>
                  )}
                </small>
                <button onClick={() => download(a.name, a.data)}>
                  파일 저장 ↓
                </button>
              </div>
              {warnings(a, j, b.ratio) && (
                <div className="alert">{warnings(a, j, b.ratio)}</div>
              )}
            </>
          )}
          {phase === "review" && (
            <div className="alert">
              연출 또는 기준 이미지가 달라졌습니다.{" "}
              <button onClick={() => useAsset(a!)}>이 결과 유지</button>
            </div>
          )}
          {j.ref && (
            <div className="transport">
              <button onClick={() => selectJob(j.ref)}>기준 이미지 보기</button>
              {reference && (
                <button
                  onClick={() => download(reference.name, reference.data)}
                >
                  기준 이미지 저장 ↓
                </button>
              )}
            </div>
          )}
          <div className="row">
            <b>생성 요청문</b>
            <div className="inlineBtns">
              <button onClick={() => copy(j.prompt)}>요청문 복사</button>
              <button
                onClick={() => {
                  const edits = { ...m.edits };
                  delete edits[j.basis];
                  save({ ...m, edits });
                }}
              >
                기본값 복원
              </button>
            </div>
          </div>
          <textarea
            ref={promptBox}
            aria-label="생성 요청문"
            value={j.prompt}
            onChange={(e) =>
              save({ ...m, edits: { ...m.edits, [j.basis]: e.target.value } })
            }
          />
          {window.nuniAI ? (
            <small>
              전송 전 각 요청을 확인합니다. 일괄 제작 시 재검토 항목은
              건너뜁니다.
            </small>
          ) : (
            <p>
              단독 HTML에서는 요청문을 복사해 AI에서 생성한 뒤 파일을
              가져오세요. 자동 연결은 Electron에서 사용할 수 있습니다.
            </p>
          )}
        </fieldset>
        <div className="mediaActions">
          <div className="stopQueue">
            {" "}
            {busy && (
              <button
                disabled={stop}
                onClick={() => {
                  stopping.current = true;
                  setStop(true);
                }}
              >
                {stop ? "현재 작업 후 중지" : "후속 작업 중지"}
              </button>
            )}
          </div>
          <div className="mediaAiRow">
            <select
              aria-label="이미지 및 동영상 AI"
              value={imageAI}
              disabled={busy}
              onChange={(e) => {
                const v = e.target.value as "gemini" | "grok";
                setImageAI(v);
                saveMediaAI(v);
              }}
            >
              <option value="gemini">Gemini</option>
              <option value="grok">Grok</option>
            </select>
            <AIContext provider={provider} locked={busy} compact />
          </div>
          <fieldset disabled={busy}>
            <h2>{j.label}</h2>
            <div className="localActions">
              {window.nuniAI && (
                <button
                  className="primary"
                  disabled={phase === "blocked" || !j.prompt.trim()}
                  onClick={() => generate()}
                >
                  {provider === "grok" ? "Grok" : "Gemini"}에 {labels[j.kind]}{" "}
                  요청
                </button>
              )}
              <label
                className={"actionBtn" + (phase === "blocked" ? " off" : "")}
              >
                {a ? "파일 교체" : "파일 가져오기"}
                <input
                  hidden
                  disabled={phase === "blocked"}
                  type="file"
                  accept={accept(j.kind)}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) add(f);
                  }}
                />
              </label>
              {m.assets.length > 0 && (
                <button onClick={() => dialog.current?.showModal()}>
                  보관함에서 선택
                </button>
              )}
            </div>
          </fieldset>
          <ChatPin busy={busy} />
          <MusicPicker
            m={m}
            b={b}
            total={total}
            save={save}
            busy={busy}
            working={working}
            openRef={openMusic}
          />
          <Ribbon label="대상 · 진행" disabled={busy}>
            <select
              aria-label="제작 테이크"
              value={p.active}
              onChange={(e) => selectTake(+e.target.value)}
            >
              {p.takes.map((v, i) => (
                <option key={i} value={i}>
                  {v.name}
                </option>
              ))}
            </select>
            <span className="ribbonStat">
              {done} / {visuals.length} 완료
            </span>
            <button onClick={board}>장면표</button>
            <button onClick={() => dialog.current?.showModal()}>
              보관함 {m.assets.length}
            </button>
            <button
              onClick={() =>
                download(
                  (p.title || "작품") + ".media.json",
                  new Blob(
                    [
                      JSON.stringify(
                        {
                          format: "nuni.media.v1",
                          ratio: b.ratio,
                          durationMs: total,
                          jobs: pack(jobs, m),
                        },
                        null,
                        2,
                      ),
                    ],
                    { type: "application/json" },
                  ),
                )
              }
            >
              작업표 저장 ↓
            </button>
          </Ribbon>
          {window.nuniAI && (
            <Ribbon label="일괄 제작" disabled={busy}>
              <button
                className="primary"
                disabled={!visuals.some((q) => status(q, m, jobs) === "empty")}
                onClick={() => generate(true)}
              >
                미등록 이미지·동영상 순서대로 요청
              </button>
            </Ribbon>
          )}
          <VariantPicker
            b={b}
            m={m}
            save={save}
            busy={busy}
            working={working}
          />
          <fieldset disabled={busy} className="artDirection">
            <h2>공통 화풍</h2>
            <p>
              {direction(b.style, b.art) || "장면표에 설정한 화풍이 없습니다."}
            </p>
            <div className="presets">
              {!b.art &&
                styles(b).map((v, i) => (
                  <button
                    key={v.name}
                    title={v.desc}
                    className={accent(b, m) === v.desc ? "active" : ""}
                    onClick={() => save(withAccent(b, m, v.desc))}
                  >
                    {!i && v.score ? "추천 · " : ""}
                    {v.name}
                  </button>
                ))}
            </div>
            <textarea
              aria-label="추가 화풍"
              value={accent(b, m)}
              placeholder="색감, 질감, 인물 특징 등"
              onChange={(e) => save(withAccent(b, m, e.target.value))}
            />
            <hr />
            <p>
              작품 백업에는 보관함의 원본 파일이 포함됩니다. 긴 영상은 저장
              공간을 많이 사용합니다.
            </p>
            <details className="dangerMore">
              <summary>더 보기 (초기화)</summary>
              <p>배경음악을 제외한 선택 미디어와 편집 요청문을 초기화합니다. 원본 파일은 보관함에 남습니다.</p>
              <button type="button" className="dangerBtn" onClick={resetMedia}>
                처음부터 다시
              </button>
            </details>
          </fieldset>
        </div>
      </div>
      <dialog ref={dialog} className="sync mediaArchive">
        <div className="row">
          <h2>파일 보관함</h2>
          <button onClick={() => dialog.current?.close()}>닫기</button>
        </div>
        <p>
          현재 선택한 {j.label}에 사용할 버전을 고르세요. 작품에서 삭제해도 PC
          원본은 유지됩니다.
        </p>
        {m.assets
          .slice()
          .reverse()
          .map((x) => (
            <div className="archived" key={x.id}>
              <Viewer a={x} />
              <div>
                <b>{x.name}</b>
                <small>
                  {x.job} · {x.from} · {stamp(x)}
                </small>
                <div className="transport">
                  <button onClick={() => download(x.name, x.data)}>저장</button>
                  <button
                    disabled={x.kind !== j.kind || phase === "blocked"}
                    onClick={() => useAsset(x)}
                  >
                    사용
                  </button>
                  <button onClick={() => remove(x)}>삭제</button>
                </div>
              </div>
            </div>
          ))}
      </dialog>
    </div>
  );
}
