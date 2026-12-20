import { Ribbon } from "./Ribbon";
import { AssistPanel } from "./AssistPanel";
import { parseWords, type Word } from "./align.ts";
import { useState, useRef, useEffect } from "react";
import { rough, fillGaps, match, type Candidate } from "./align.ts";
import { clock, type Take, type Cue } from "./model.ts";
declare global {
  interface Window {
    nuniSpeech?: {
      recognize: (data: Uint8Array, model: string) => Promise<unknown>;
      cancel: () => void;
    };
  }
}
const local = location.origin === "http://127.0.0.1:18763";
const ready = !!window.nuniSpeech || local;
function bytes(data: string) {
  const raw = atob(data.split(",")[1]);
  const a = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
  return a;
}
export function Sync({
  body,
  take,
  apply,
  pause,
  suggest = false,
}: {
  body: string;
  take: Take;
  apply: (c: Cue[]) => void;
  pause: () => void;
  // No line has a time yet: offer the one-click estimate up front.
  suggest?: boolean;
}) {
  const [words, setWords] = useState<Word[]>([]);
  const modal = useRef<HTMLDialogElement>(null),
    player = useRef<HTMLAudioElement>(null),
    stopAt = useRef(0),
    task = useRef<AbortController | null>(null);
  const [model, setModel] = useState("base"),
    [rows, setRows] = useState<Candidate[]>([]),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [only, filter] = useState(false),
    [which, playing] = useState(-1);
  function stop() {
    player.current?.pause();
    playing(-1);
  }
  function close() {
    stop();
    if (task.current) {
      task.current.abort();
      window.nuniSpeech?.cancel();
      task.current = null;
    }
    setBusy(false);
    modal.current?.close();
  }
  useEffect(() => {
    const t = setInterval(() => {
      const a = player.current;
      if (a && !a.paused && a.currentTime >= stopAt.current) stop();
    }, 35);
    return () => {
      clearInterval(t);
      task.current?.abort();
    };
  }, []);
  async function fill() {
    stop();
    setBusy(true);
    const ctx = new AudioContext();
    try {
      const buf = await ctx.decodeAudioData(bytes(take.data).buffer);
      const next = fillGaps(rows, buf.getChannelData(0), buf.sampleRate);
      if (modal.current?.open) {
        setRows(next);
        setMsg(
          "빈 구간 중 " +
            next.filter((c) => c.note === "빈 구간 추정").length +
            "행을 파형으로 추정했습니다. 직접 지정할 행은 " +
            next.filter((c) => c.start === null).length +
            "행입니다.",
        );
      }
    } catch {
      setMsg("파형을 읽을 수 없습니다.");
    } finally {
      await ctx.close();
      setBusy(false);
    }
  }
  async function run(type: "ai" | "rough" | "json", file?: File) {
    if (!body.trim()) {
      setMsg("먼저 작품 준비에 원문을 입력하세요.");
      return;
    }
    stop();
    setBusy(true);
    setRows([]);
    filter(false);
    const abort = (task.current = new AbortController());
    setMsg(
      type === "ai"
        ? "한국어 인식 중입니다. 최초 사용 시 모델을 내려받습니다."
        : "원문과 시간을 대조하고 있습니다.",
    );
    try {
      let result: Candidate[];
      if (type === "rough") {
        const ctx = new AudioContext();
        try {
          const buf = await ctx.decodeAudioData(bytes(take.data).buffer);
          result = rough(body, buf.getChannelData(0), buf.sampleRate);
        } finally {
          await ctx.close();
        }
      } else {
        let raw: unknown;
        if (file) raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
        else {
          const data = bytes(take.data);
          if (data.length > 150 * 1024 ** 2)
            throw Error("150MB 이하의 녹음을 선택하세요.");
          if (window.nuniSpeech)
            raw = await window.nuniSpeech.recognize(data, model);
          else {
            const r = await fetch("/recognize", {
              method: "POST",
              headers: {
                "X-Nuni-Request": "transcribe",
                "X-Nuni-Model": model,
              },
              body: data,
              signal: abort.signal,
            });
            if (!r.ok)
              throw Error(
                r.status === 409
                  ? "앞선 인식이 끝나면 다시 시도하세요."
                  : "음성인식 실패 · 실행 창에서 모델과 설치 상태를 확인하세요.",
              );
            raw = await r.json();
          }
        }
        result = match(body, raw, take.seconds);
        if (!abort.signal.aborted) setWords(parseWords(raw, take.seconds));
      }
      if (!abort.signal.aborted) {
        setRows(result);
        setMsg(
          type === "rough"
            ? "파형 추정 · 소리가 나는 구간과 글자 수로 배분했습니다. 모든 행을 검토하세요."
            : "원문 대조 · " +
                result.length +
                "행 중 " +
                result.filter((c) => c.start === null).length +
                "행은 직접 지정해야 합니다.",
        );
      }
    } catch (e) {
      if (!abort.signal.aborted)
        setMsg(e instanceof Error ? e.message : "인식하지 못했습니다.");
    } finally {
      if (!abort.signal.aborted) {
        task.current = null;
        setBusy(false);
      }
    }
  }
  function hear(i: number) {
    const a = player.current!;
    if (which === i) {
      stop();
      return;
    }
    const prev = rows
        .slice(0, i)
        .reverse()
        .find((c) => c.end !== null),
      next = rows.slice(i + 1).find((c) => c.start !== null);
    const l = rows[i].start ?? prev?.end ?? 0,
      r = rows[i].end ?? next?.start ?? take.seconds;
    a.currentTime = Math.max(0, l - 0.3);
    stopAt.current = Math.min(take.seconds, r + 0.3);
    playing(i);
    a.play().catch(() => {
      stop();
      setMsg("재생할 수 없습니다.");
    });
  }
  const count = rows.filter((c) => c.review).length;
  const [quickMsg, tell] = useState(""),
    [quickBusy, hold] = useState(false);
  async function quick() {
    if (!body.trim()) return tell("먼저 작품 준비에 원문을 입력하세요.");
    pause();
    hold(true);
    tell("녹음의 소리 구간을 찾고 있습니다.");
    const ctx = new AudioContext();
    try {
      const buf = await ctx.decodeAudioData(bytes(take.data).buffer);
      const found = rough(body, buf.getChannelData(0), buf.sampleRate);
      tell("");
      apply(
        found.map(({ text, start, end, review }) => ({
          text,
          start,
          end,
          review,
        })),
      );
    } catch (e) {
      tell(
        (e instanceof Error && /음성|소리/.test(e.message)
          ? e.message + " "
          : "") + "재생하며 M 키로 직접 지정하세요.",
      );
    } finally {
      await ctx.close();
      hold(false);
    }
  }
  return (
    <>
      <Ribbon label="자동 맞춤" disabled={false}>
        <button
          className="primary"
          onClick={() => {
            pause();
            setRows([]);
            setMsg("");
            filter(false);
            modal.current?.showModal();
          }}
        >
          자동 자막 맞추기
        </button>
      </Ribbon>
      {suggest ? (
        <div className="syncSuggest">
          <b>자막 시간이 아직 없습니다</b>
          <p>
            녹음의 소리 구간으로 각 행의 시작과 끝을 추정해 채웁니다. 추정한
            행은 주황색으로 표시되니 들으며 확인하세요.
          </p>
          <button className="primary" disabled={quickBusy} onClick={quick}>
            소리 구간으로 자동 맞추기
          </button>
          {ready && (
            <button
              disabled={quickBusy}
              onClick={() => {
                pause();
                setRows([]);
                setMsg("");
                filter(false);
                modal.current?.showModal();
              }}
            >
              음성인식으로 정밀하게 맞추기
            </button>
          )}
          {quickMsg && <small role="status">{quickMsg}</small>}
        </div>
      ) : (
        <p>
          {ready
            ? "한국어 음성인식 · 원문 대조"
            : "소리 구간으로 시간 추정 · 인식 결과 파일 불러오기"}
        </p>
      )}
      <dialog
        ref={modal}
        className="sync"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="row">
          <h2>원문에 자막 시간 맞추기</h2>
          <button onClick={close}>{busy ? "분석 창 닫기" : "닫기"}</button>
        </div>
        <p>
          {take.name} · {clock(take.seconds)}　원문 행과 문장부호를 유지합니다.
          적용하면 이 테이크의 기존 자막이 교체됩니다.
        </p>
        {ready ? (
          <div className="row">
            <select
              disabled={busy}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              <option value="tiny">Tiny · 빠른 확인</option>
              <option value="base">Base · 기본</option>
              <option value="small">Small · 정밀 비교용</option>
            </select>
            <button
              className="primary"
              disabled={busy}
              onClick={() => run("ai")}
            >
              한국어 음성인식
            </button>
          </div>
        ) : (
          <p className="hint">
            PC 음성인식은 압축 파일의 Run-NUNI-AI.cmd로 실행하세요. 단독
            HTML에서는 구독 AI 응답 붙여넣기, 파형 추정 및 JSON 불러오기를
            지원합니다.
          </p>
        )}
        <div className="transport">
          <button disabled={busy} onClick={() => run("rough")}>
            파형으로 추정
          </button>
          <label>
            인식 JSON 불러오기
            <input
              type="file"
              hidden
              accept=".json"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) run("json", f);
              }}
            />
          </label>
        </div>
        <AssistPanel
          key={take.name + take.seconds}
          take={take}
          body={body}
          words={words}
          disabled={busy}
          accept={(r) => {
            stop();
            setRows(r);
            filter(false);
            setMsg("AI 대조 결과 · 적용 전 원문과 시각을 확인하세요.");
          }}
        />
        <div role="status">{msg}</div>
        {rows.length > 0 && (
          <>
            {rows.some((c) => c.start === null) && (
              <button className="wide" disabled={busy} onClick={fill}>
                빈 구간만 파형으로 추정
              </button>
            )}
            <div className="row">
              <button onClick={() => filter(!only)}>
                {only ? "전체 보기" : "검토할 행만 보기 (" + count + ")"}
              </button>
              <button
                disabled={busy || !rows.some((c) => c.start !== null)}
                className="dark"
                onClick={() => {
                  close();
                  apply(
                    rows.map(({ text, start, end, review }) => ({
                      text,
                      start,
                      end,
                      review,
                    })),
                  );
                }}
              >
                자막에 적용
              </button>
            </div>
            <div className="results">
              {rows.map((c, i) =>
                only && !c.review ? null : (
                  <div className="result" key={i}>
                    <button onClick={() => hear(i)}>
                      {which === i ? "■" : "▶"} {i + 1}
                    </button>
                    <div>
                      <input
                        type="text"
                        className="resultText"
                        aria-label={`${i + 1}행 자막 내용`}
                        value={c.text}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, j) =>
                              j === i ? { ...r, text: e.target.value } : r,
                            ),
                          )
                        }
                      />
                      {c.heard && <small>인식　{c.heard}</small>}
                      <small>
                        {c.start === null || c.end === null
                          ? "앞뒤 구간 듣기"
                          : clock(c.start) + " – " + clock(c.end)}
                      </small>
                    </div>
                    <button
                      disabled={c.start === null}
                      className={c.review ? "flag" : ""}
                      onClick={() =>
                        setRows(
                          rows.map((r, j) =>
                            j === i ? { ...r, review: !r.review } : r,
                          ),
                        )
                      }
                    >
                      {c.review
                        ? c.note === "일치"
                          ? "검토 필요"
                          : c.note
                        : "✓ 확인"}
                    </button>
                  </div>
                ),
              )}
            </div>
          </>
        )}
        <audio ref={player} preload="none" src={take.data} onEnded={stop} />
      </dialog>
    </>
  );
}
