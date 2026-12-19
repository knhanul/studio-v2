import { detect } from "./detect.ts";
import { notify } from "./notice";
import { ArtPicker } from "./ArtPicker";
import { type Art, looks, subjects, energies, direction } from "./art.ts";
import { Ribbon } from "./Ribbon";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  context,
  localPlan,
  ms,
  sceneCues,
  sid,
  signature,
  ratios,
  planPrompt,
  parsePlan,
  exportPlan,
  type Board,
  type Pause,
  type Scene,
} from "./board.ts";
import { clock, type Project } from "./model.ts";
import { Select, saved } from "./AssistPanel";
import { names } from "./assist";
const stamp = (t: number) => clock(t / 1000);
export function Storyboard({
  p,
  save,
  saveArt,
  selectTake,
  download,
}: {
  p: Project;
  saveArt: (a?: Art) => void;
  save: (b: Board) => void;
  selectTake: (n: number) => void;
  download: (name: string, f: Blob) => void;
}) {
  const t = p.takes[p.active];
  const c = useMemo(
    () => context(p, t),
    [p.title, p.body, p.author, p.guide, t.cues, t.seconds],
  );
  const sig = useMemo(() => signature(c), [c]),
    total = c.total,
    b = t.board,
    art = b ? b.art : t.art;
  const [pauses, setPauses] = useState<Pause[]>([]),
    [loading, load] = useState(true),
    [error, fail] = useState("");
  const [index, choose] = useState(0),
    [time, tick] = useState(0),
    [playing, play] = useState(false);
  const [style, look] = useState(
      b?.style ?? "차분한 색감, 부드러운 자연광, 같은 장소와 화풍 유지",
    ),
    [ratio, aspect] = useState(b?.ratio ?? "16:9"),
    [mode, setMode] = useState<"image" | "full-video">(b?.mode ?? "image"),
    [clipSeconds, setClipSeconds] = useState<number>(b?.clipSeconds ?? 10);
  const [history, remember] = useState<Board[]>([]);
  const [provider, select] = useState(saved),
    [key, token] = useState(""),
    [raw, answer] = useState(""),
    [status, say] = useState(""),
    [pending, wait] = useState(false),
    [suggestion, preview] = useState<Scene[]>([]);
  const dialog = useRef<HTMLDialogElement>(null),
    player = useRef<HTMLAudioElement>(null),
    limit = useRef(Infinity),
    promptBox = useRef<HTMLTextAreaElement>(null);
  const scenes = b?.scenes ?? [],
    scene = scenes[index],
    end = scenes[index + 1]?.startMs ?? total;
  const liveIndex = scenes.findIndex(
    (s, i) => s.startMs <= time && time < (scenes[i + 1]?.startMs ?? total + 1),
  );
  const live = scenes[liveIndex];
  const stale = b && b.signature !== sig;
  const confirmed = b?.confirmed && !stale;
  const prompt = useMemo(
    () =>
      key ? planPrompt(c, pauses, direction(style, art), ratio, key, mode) : "",
    [key, c, pauses, style, ratio, art, mode],
  );
  const attached = scene ? sceneCues(c, scene.startMs, end) : [];
  const current = c.captions.find((q) => q.startMs <= time && time < q.endMs);
  const missed =
    t.cues.filter((q) => q.text.trim() || q.start !== null || q.end !== null)
      .length - c.captions.length;
  useEffect(() => {
    let alive = true;
    detect(t.data)
      .then((a) => {
        if (alive) setPauses(a);
      })
      .catch(() => {
        if (alive) fail("파형 분석 실패 · 자막 시각만 사용합니다.");
      })
      .finally(() => {
        if (alive) load(false);
      });
    return () => {
      alive = false;
    };
  }, [t.data]);
  useEffect(() => {
    const a = player.current!;
    const id = setInterval(() => {
      if (!a.paused) {
        const v = Math.min(total, ms(a.currentTime));
        if (v >= limit.current) {
          a.pause();
          a.currentTime = limit.current / 1000;
          tick(limit.current);
        } else tick(v);
      }
    }, 30);
    return () => {
      clearInterval(id);
      a.pause();
    };
  }, [total]);
  function move(v: number) {
    const a = player.current!;
    a.pause();
    limit.current = Infinity;
    a.currentTime = v / 1000;
    tick(v);
  }
  function listen(start: number, until = Infinity) {
    move(start);
    limit.current = until;
    player
      .current!.play()
      .catch(() =>
        notify("오디오를 재생할 수 없습니다. 테이크를 바꿔 다시 시도하세요."),
      );
  }
  function focus(i: number) {
    choose(i);
    move(scenes[i].startMs);
  }
  function store(next: Board, undo = true) {
    if (b && undo) remember((h) => [...h.slice(-15), b]);
    save(next);
  }
  function modify(list: Scene[], at = index, undo = true) {
    if (!b) return;
    store({ ...b, scenes: list, confirmed: false }, undo);
    choose(at);
  }
  function checkpoint() {
    if (b) remember((h) => (h.at(-1) === b ? h : [...h.slice(-15), b]));
  }
  function field(delta: Partial<Scene>, undo = false) {
    modify(
      scenes.map((s, i) => (index === i ? { ...s, ...delta } : s)),
      index,
      undo,
    );
  }
  function create(list: Scene[], source: string) {
    if (
      b &&
      !confirm(
        "현재 장면 구성을 새 초안으로 바꿀까요? 이전 구성은 이 화면에서 되돌릴 수 있습니다.",
      )
    )
      return;
    store({
      scenes: mode === "full-video" ? list.map((s) => ({ ...s, kind: "video" as const })) : list,
      source,
      art,
      style,
      ratio,
      mode,
      clipSeconds: mode === "full-video" ? clipSeconds : undefined,
      signature: sig,
      confirmed: false,
    });
    choose(0);
    move(0);
    dialog.current?.close();
  }
  // Start from a draft cut at the reading's pauses; AI and hand edits refine it.
  const drafted = useRef(!!b);
  useEffect(() => {
    if (drafted.current || loading || !total || b) return;
    drafted.current = true;
    create(localPlan(c, pauses, mode), "로컬");
  }, [loading, total, b]);
  function shift(v: number) {
    if (
      !index ||
      !Number.isInteger(v) ||
      v <= scenes[index - 1].startMs ||
      v >= end
    ) {
      notify(
        "나눌 위치를 이전 장면 시작과 현재 장면 끝 사이로 옮긴 뒤 다시 누르세요.",
        { tone: "info" },
      );
      return;
    }
    field({ startMs: v }, true);
    move(v);
  }
  function split() {
    if (!scene || time <= scene.startMs || time >= end) return;
    const list = scenes.slice();
    list.splice(index + 1, 0, {
      ...scene,
      startMs: time,
      title: (scene.title + " · 후반").slice(0, 200),
    });
    move(time);
    modify(list, index + 1);
  }
  function merge() {
    if (!index) return;
    if (!confirm("앞 장면의 연출을 유지하고 현재 장면을 합칠까요?")) return;
    const list = scenes.slice();
    list.splice(index, 1);
    modify(list, index - 1);
    move(list[index - 1].startMs);
  }
  function switchMode(next: "image" | "full-video") {
    setMode(next);
    if (!b) return;
    store({
      ...b,
      mode: next,
      clipSeconds: next === "full-video" ? clipSeconds : undefined,
      scenes:
        next === "full-video"
          ? b.scenes.map((s) => ({ ...s, kind: "video" as const }))
          : b.scenes,
      confirmed: false,
    });
  }
  function check() {
    const i = scenes.findIndex((s) => !s.title.trim() || !s.visual.trim());
    if (i >= 0) {
      focus(i);
      notify(
        sid(i) + " 장면의 제목과 화면 연출을 입력해야 확정할 수 있습니다.",
      );
      return;
    }
    if (
      (stale || missed || c.captions.some((q) => q.review)) &&
      !confirm(
        "변경된 자료 또는 미검토 자막이 있습니다. 현재 전환 위치와 연출을 검토한 대로 확정할까요?",
      )
    )
      return;
    store({ ...b!, signature: sig, confirmed: true });
  }
  function parse(s: string) {
    try {
      const list = parsePlan(s, key, total);
      preview(list);
      say("시각 검증 완료 · " + list.length + "개 장면을 검토하세요.");
    } catch (e) {
      preview([]);
      say((e as Error).message);
    }
  }
  async function request() {
    wait(true);
    say("장면 구성을 기다리는 중입니다.");
    try {
      const text = await window.nuniAI!.request("board", provider, prompt);
      answer(text);
      parse(text);
    } catch (e) {
      say(String(e));
    } finally {
      wait(false);
    }
  }
  function renew() {
    select(saved());
    token(crypto.randomUUID().slice(0, 12));
    answer("");
    say("");
    preview([]);
  }
  function previous() {
    const old = history.at(-1)!;
    remember(history.slice(0, -1));
    save(old);
    look(old.style);
    aspect(old.ratio);
    choose(0);
    move(0);
  }
  const ok = scene && time > scene.startMs && time < end && scenes.length < 120;
  return (
    <div className="story">
      <audio
        ref={player}
        src={t.data}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onEnded={() => tick(total)}
      />
      <Ribbon label="대상 · 상태" disabled={false}>
        <select
          aria-label="기준 테이크"
          value={p.active}
          onChange={(e) => selectTake(+e.target.value)}
        >
          {p.takes.map((x, i) => (
            <option key={i} value={i}>
              {i + 1}. {x.name}
            </option>
          ))}
        </select>
        <span className="ribbonStat">
          {confirmed
            ? "확정됨"
            : stale
              ? "자료 변경 · 검토 필요"
              : b
                ? "초안"
                : "구성 전"}
        </span>
        <button disabled={!history.length} onClick={previous}>
          구성 되돌리기
        </button>
        <button
          className="dark"
          disabled={!confirmed}
          onClick={() =>
            download(
              (p.title || "작품") + ".storyboard.json",
              new Blob([JSON.stringify(exportPlan(b!, c), null, 2)], {
                type: "application/json",
              }),
            )
          }
        >
          장면표 저장 ↓
        </button>
      </Ribbon>
      <div className="storyAudio">
        <div className="row">
          <button
            className="play"
            onClick={() =>
              playing
                ? player.current?.pause()
                : listen(time >= total ? 0 : time)
            }
          >
            {playing ? "Ⅱ" : "▶"}
          </button>
          <b>
            {stamp(time)} / {stamp(total)}
          </b>
          <div className="liveCaption">{current?.text || " "}</div>
          <small>
            {loading ? "분석 중" : error || "쉼 후보 " + pauses.length + "곳"}
          </small>
        </div>
        <div className="track">
          {t.peaks.map((v, i) => (
            <i
              key={i}
              style={{ height: Math.max(3, Math.sqrt(v) * 95) + "%" }}
            />
          ))}
          {pauses.map((s, i) => (
            <span
              key={i}
              style={{
                left: (s.from / total) * 100 + "%",
                width: ((s.to - s.from) / total) * 100 + "%",
              }}
            />
          ))}
          <div style={{ left: (time / total) * 100 + "%" }} />
          <input
            aria-label="장면 재생 위치"
            type="range"
            min={0}
            max={total}
            step={1}
            value={time}
            onChange={(e) => move(+e.target.value)}
          />
        </div>
        {live && (
          <div className="liveScene">
            <b>
              {sid(liveIndex)} · {live.kind === "image" ? "이미지" : "동영상"}
            </b>
            <span>
              {live.title}　{live.visual}
            </span>
          </div>
        )}
        <div className="segments">
          {scenes.map((s, i) => (
            <button
              title={sid(i) + " " + s.title}
              key={i}
              onClick={() => focus(i)}
              className={
                (i === index ? "chosen " : "") +
                (time >= s.startMs && time < (scenes[i + 1]?.startMs ?? total)
                  ? "now"
                  : "")
              }
              style={{
                width:
                  (((scenes[i + 1]?.startMs ?? total) - s.startMs) / total) *
                    100 +
                  "%",
              }}
            >
              {sid(i)}
            </button>
          ))}
        </div>
      </div>
      <div className="storyCols">
        <div className="storyOptions">
          <h2>연출 방향</h2>
          <div className="lookName">
            {art
              ? [
                  looks.find((l) => l[0] === art.id)![1],
                  subjects[art.subject][0],
                  energies[art.energy][0],
                ].join(" · ")
              : "상단 영상 스타일 갤러리에서 선택 가능"}
          </div>
          <fieldset className="modeChoice" style={{ border: "1px solid var(--line, #cbd5e1)", borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>
            <legend style={{ fontSize: 12, fontWeight: 700, padding: "0 4px" }}>제작 방식</legend>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, marginBottom: 4, cursor: "pointer" }}>
              <input
                type="radio"
                name="production-mode"
                checked={mode === "image"}
                onChange={() => switchMode("image")}
              />
              <span>이미지 중심 제작 (기존 방식)</span>
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
              <input
                type="radio"
                name="production-mode"
                checked={mode === "full-video"}
                onChange={() => switchMode("full-video")}
              />
              <span>전체 동영상 제작</span>
            </label>
            {mode === "full-video" && (
              <div style={{ marginTop: 8, fontSize: 12 }}>
                <label style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "space-between" }}>
                  <span>클립 목표 길이</span>
                  <select
                    aria-label="클립 목표 길이"
                    value={clipSeconds}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setClipSeconds(v);
                      if (b) store({ ...b, clipSeconds: v, confirmed: false });
                    }}
                  >
                    {[5, 6, 8, 10, 15].map((s) => (
                      <option key={s} value={s}>{s}초</option>
                    ))}
                  </select>
                </label>
                <small style={{ display: "block", marginTop: 4, opacity: 0.78 }}>
                  기준 이미지를 만들지 않고 모든 장면을 동영상 클립으로 분할합니다.
                </small>
              </div>
            )}
          </fieldset>
          <select
            aria-label="화면 비율"
            value={ratio}
            onChange={(e) => {
              aspect(e.target.value);
              if (b) store({ ...b, ratio: e.target.value, confirmed: false });
            }}
          >
            {ratios.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <textarea
            aria-label="공통 연출"
            onFocus={checkpoint}
            maxLength={500}
            value={style}
            onChange={(e) => {
              look(e.target.value);
              if (b)
                store({ ...b, style: e.target.value, confirmed: false }, false);
            }}
          />
          <Ribbon label="구성" disabled={false}>
            <ArtPicker
              value={art}
              existing={!!b}
              contextText={[p.title, p.body, c.guide?.theme, c.guide?.direction, style]
                .filter(Boolean)
                .join(" ")}
              apply={(next) => {
                if (b) store({ ...b, art: next, confirmed: false });
                else saveArt(next);
              }}
            />
            <button
              disabled={loading || !total}
              className={b ? "" : "primary"}
              title="장면 설명과 구도를 AI로 새로 구성하거나 다듬습니다."
              onClick={() => {
                player.current?.pause();
                renew();
                dialog.current?.showModal();
              }}
            >
              AI 장면 구성
            </button>
            <button
              className="wide"
              disabled={loading || !total}
              onClick={() => create(localPlan(c, pauses, mode), "로컬")}
            >
              로컬 초안 만들기
            </button>
          </Ribbon>
          <p>
            자막 {c.captions.length}행 반영 · 검토 표시{" "}
            {c.captions.filter((q) => q.review).length}행<br />
            {c.guide ? "낭송 가이드 반영" : "저장된 낭송 가이드 없음"}
            {missed > 0 && (
              <>
                <br />
                시각이 없거나 겹치는 {missed}행 제외
              </>
            )}
          </p>
          <hr />
          <h2>쉼 후보</h2>
          <p>
            녹색은 0.35초 이상 소리가 작았던 구간입니다. 누르면 가운데로
            이동합니다.
          </p>
          <div className="quiet">
            {pauses.map((q, i) => (
              <button
                key={i}
                onClick={() => move(Math.round((q.from + q.to) / 2))}
              >
                {stamp(q.from)}　{((q.to - q.from) / 1000).toFixed(2)}초
              </button>
            ))}
          </div>
        </div>
        <div className="shotList">
          <h2>장면 {scenes.length}</h2>
          {b?.source === "로컬" && !confirmed && (
            <small className="draftNote">
              낭송의 쉼에서 나눈 초안입니다. 들으며 나누고 합친 뒤 확정하세요.
              장면 설명은 ‘AI 장면 구성’으로 보강할 수 있습니다.
            </small>
          )}
          {scenes.map((s, i) => (
            <button
              key={i}
              className={i === index ? "active" : ""}
              onClick={() => focus(i)}
            >
              <strong>
                {sid(i)}　{s.kind === "image" ? "이미지" : "동영상"}
              </strong>
              <b>{s.title || "장면명 입력"}</b>
              <small>
                {stamp(s.startMs)} ·{" "}
                {(
                  ((scenes[i + 1]?.startMs ?? total) - s.startMs) /
                  1000
                ).toFixed(2)}
                초
              </small>
            </button>
          ))}
          {!scene && (
            <p>
              {loading
                ? "낭송의 쉼을 찾아 장면 초안을 만드는 중입니다."
                : "왼쪽에서 AI 또는 로컬 초안을 선택하세요. 장면 개수는 고정되지 않습니다."}
            </p>
          )}
        </div>
        <div className="shotEdit">
          {!scene ? (
            <>
              <strong>VOICE FIRST</strong>
              <h1>어디서 장면이 바뀌면 좋을까요?</h1>
              <p>
                낭송을 들으며 쉬는 곳과 감정이 바뀌는 곳을 찾아보세요. 자막 여러
                줄이 한 장면에 들어갈 수 있습니다. 장면을 나눠도 녹음과 자막은
                그대로 유지됩니다.
              </p>
            </>
          ) : (
            <>
              <div className="row">
                <h2>
                  {sid(index)} · {b?.source}
                </h2>
                <button onClick={() => listen(scene.startMs, end)}>
                  ▶ 장면 듣기
                </button>
              </div>
              <div className="boundaries">
                <span>시작 (초)</span>
                <input
                  key={index + "-" + scene.startMs}
                  aria-label="장면 시작 초"
                  type="number"
                  step=".001"
                  disabled={!index}
                  defaultValue={scene.startMs / 1000}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const n = ms(+e.target.value);
                    e.target.value = String(scene.startMs / 1000);
                    if (n !== scene.startMs) shift(n);
                  }}
                />
                <small>끝 {stamp(end)}</small>
              </div>
              <div className="localActions">
                <button
                  disabled={!index}
                  onClick={() =>
                    listen(
                      Math.max(0, scene.startMs - 1500),
                      Math.min(total, scene.startMs + 1500),
                    )
                  }
                >
                  전환 전후 듣기
                </button>
                <button disabled={!index} onClick={() => shift(time)}>
                  현재 위치로 시작점 이동
                </button>
                <button disabled={!ok} onClick={split}>
                  여기서 분할
                </button>
                <button disabled={!index} onClick={merge}>
                  앞 장면과 합치기
                </button>
              </div>
              <div className="shotText">
                {attached.map((q) => (
                  <button key={q.id} onClick={() => move(q.startMs)}>
                    {q.text}
                    {q.review ? " · 검토" : ""}
                  </button>
                ))}
                {!attached.length && (
                  <small>이 구간과 겹치는 자막이 없습니다.</small>
                )}
              </div>
              <div className="row">
                <input
                  aria-label="장면명"
                  onFocus={checkpoint}
                  placeholder="장면명"
                  maxLength={200}
                  value={scene.title}
                  onChange={(e) => field({ title: e.target.value })}
                />
                <select
                  aria-label="미디어 유형"
                  value={scene.kind}
                  onChange={(e) =>
                    field({ kind: e.target.value as Scene["kind"] }, true)
                  }
                >
                  <option value="image">이미지</option>
                  <option value="video">동영상</option>
                </select>
              </div>
              <input
                aria-label="장면 정서"
                onFocus={checkpoint}
                maxLength={500}
                placeholder="정서와 분위기"
                value={scene.mood}
                onChange={(e) => field({ mood: e.target.value })}
              />
              <textarea
                aria-label="화면 연출"
                onFocus={checkpoint}
                maxLength={3000}
                placeholder="화면 연출 · 장소, 구도, 인물, 빛"
                value={scene.visual}
                onChange={(e) => field({ visual: e.target.value })}
              />
              <textarea
                aria-label="카메라와 움직임"
                onFocus={checkpoint}
                maxLength={3000}
                placeholder="카메라와 피사체의 움직임"
                value={scene.motion}
                onChange={(e) => field({ motion: e.target.value })}
              />
              <Ribbon label="완료" disabled={false}>
                <button
                  className="primary"
                  disabled={confirmed}
                  onClick={check}
                >
                  {confirmed ? "구성 확정됨" : "전체 장면 확정"}
                </button>
              </Ribbon>
            </>
          )}
        </div>
      </div>
      <dialog
        className="sync planDialog"
        ref={dialog}
        onCancel={(e) => {
          if (pending) e.preventDefault();
        }}
      >
        <div className="row">
          <h2>낭송 기반 AI 장면 구성</h2>
          <button disabled={pending} onClick={() => dialog.current?.close()}>
            닫기
          </button>
        </div>
        <p>
          원문과 자막, 낭송 가이드, 쉼 후보 시각, 연출 방향을 사용합니다. 녹음
          파일은 보내지 않습니다.
        </p>
        <fieldset disabled={pending}>
          <Select
            id={provider}
            set={(v) => {
              renew();
              select(v);
            }}
          />
          {window.nuniAI && (
            <button className="primary" onClick={request}>
              {names[provider]}에 장면 요청
            </button>
          )}
          <textarea
            aria-label="장면 요청문"
            ref={promptBox}
            value={prompt}
            readOnly
          />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(prompt);
                say("복사했습니다. AI 응답을 아래에 붙여넣으세요.");
              } catch {
                promptBox.current?.select();
                say("Ctrl+C를 눌러 복사하세요.");
              }
            }}
          >
            장면 요청문 복사
          </button>
          <textarea
            aria-label="장면 응답"
            value={raw}
            placeholder="AI 응답 JSON을 붙여넣으세요."
            onChange={(e) => {
              answer(e.target.value);
              preview([]);
              say("");
            }}
          />
          <button disabled={!raw.trim()} onClick={() => parse(raw)}>
            장면 검증
          </button>
        </fieldset>
        <div role="status">{status}</div>
        {suggestion.length > 0 && (
          <>
            <button
              disabled={pending}
              className="dark"
              onClick={() => create(suggestion, names[provider])}
            >
              제안 적용
            </button>
            {suggestion.map((s, i) => (
              <p key={i}>
                <b>
                  {sid(i)} · {stamp(s.startMs)} · {s.title}
                </b>
                <br />
                {s.visual}
              </p>
            ))}
          </>
        )}
      </dialog>
    </div>
  );
}
