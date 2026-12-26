import { useSyncExternalStore } from "react";
import {
  advice,
  labels,
  createMonitor,
  browserAI,
  type Status,
} from "./connection";
import { useEffect, useState, useMemo, useRef } from "react";
import { makePrompt, receive, names, type Provider } from "./assist.ts";
import type { Word, Candidate } from "./align.ts";
import type { Take } from "./model.ts";
declare global {
  interface Window {
    nuniAI?: {
      setChannel?:(key:string)=>void;
      request: (
        action: string,
        id: string,
        prompt?: string,
        audio?: string,
      ) => Promise<string>;
    };
  }
}
export const saved = () => {
  const id = localStorage.getItem("nuni-v2-ai") || "gemini";
  return (Object.hasOwn(names, id) ? id : "gemini") as Provider;
};
export const savedMediaAI = (): "gemini" | "grok" => {
  const v = localStorage.getItem("nuni-v2-media-ai");
  if (v === "gemini" || v === "grok") return v;
  const base = saved();
  return base === "grok" ? "grok" : "gemini";
};
export const saveMediaAI = (v: "gemini" | "grok") => {
  localStorage.setItem("nuni-v2-media-ai", v);
  localStorage.setItem("nuni-v2-ai",v);
  window.dispatchEvent(new Event("nuni-ai-select"));
};
export function Select({
  id,
  set,
}: {
  id: Provider;
  set: (v: Provider) => void;
}) {
  return (
    <select
      aria-label="연결할 AI"
      value={id}
      onChange={(e) => {
        const val = e.target.value;
        localStorage.setItem("nuni-v2-ai", val);
        if (val === "gemini" || val === "grok")
          localStorage.setItem("nuni-v2-media-ai", val);
        window.dispatchEvent(new Event("nuni-ai-select"));
        set(val as Provider);
      }}
    >
      {Object.entries(names).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}
const monitor = createMonitor((id) => window.nuniAI!.request("check", id));
const manual: Status = { phase: "manual", detail: "", at: 0 };
function useProvider() {
  const [id, set] = useState(saved);
  useEffect(() => {
    const sync = () => set(saved());
    window.addEventListener("nuni-ai-select", sync);
    return () => window.removeEventListener("nuni-ai-select", sync);
  }, []);
  return id;
}
function useConnection(id: Provider) {
  return useSyncExternalStore(monitor.subscribe, () =>
    window.nuniAI ? monitor.get(id) : manual,
  );
}
function Signal({ id, status }: { id: Provider; status: Status }) {
  return (
    <span aria-live="polite" className="signal" data-phase={status.phase}>
      {names[id]} · {labels[status.phase]}
    </span>
  );
}
export function AIContext({
  provider,
  locked = false,
  compact = false,
}: {
  provider?: Provider;
  locked?: boolean;
  compact?: boolean;
}) {
  const base = useProvider(),
    id = provider ?? base,
    status = useConnection(id);
  const open = () =>
    window.dispatchEvent(new CustomEvent("nuni-open-ai", { detail: id }));
  if (compact) {
    return (
      <div className="aiContext compact" title={status.phase !== "ok" ? advice(id, status) : undefined}>
        <Signal id={id} status={status} />
        {window.nuniAI && !locked && (
          <div className="actionItems">
            {status.phase !== "ok" && (
              <button
                disabled={status.phase === "checking"}
                onClick={() => monitor.check(id, true)}
              >
                재확인
              </button>
            )}
            <button onClick={open}>연결</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="aiContext">
      <Signal id={id} status={status} />
      {status.phase !== "ok" && <p>{advice(id, status)}</p>}
      {window.nuniAI && !locked && (
        <div className="actionItems">
          {status.phase !== "ok" && (
            <button
              disabled={status.phase === "checking"}
              onClick={() => monitor.check(id, true)}
            >
              다시 확인
            </button>
          )}
          <button onClick={open}>연결 설정</button>
        </div>
      )}
    </div>
  );
}
export function AISettings({ locked = false }: { locked?: boolean }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const base = useProvider(),
    current = useConnection(base);
  const [target, setTarget] = useState<Provider | null>(null);
  const id = target ?? base,
    status = useConnection(id);
  const [message, say] = useState(""),
    [waiting, busy] = useState(false);
  const web = browserAI(id);
  useEffect(() => {
    if (!window.nuniAI || locked) return;
    const refresh = () => {
      if (!dlg.current?.open) void monitor.check(base);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [base, locked]);
  useEffect(() => {
    function open(e: Event) {
      if (locked || waiting) return;
      const requested = (e as CustomEvent<Provider>).detail;
      setTarget(requested === base ? null : requested);
      say("");
      dlg.current?.showModal();
    }
    window.addEventListener("nuni-open-ai", open);
    return () => window.removeEventListener("nuni-open-ai", open);
  }, [base, locked, waiting]);
  async function action(kind: string) {
    say("");
    busy(true);
    try {
      if (kind === "check") await monitor.check(id, true);
      else {
        const result = await window.nuniAI!.request(kind, id);
        if (kind === "register") monitor.put(id, "registered", result);
        else {
          say(result);
          if (kind === "pick") monitor.put(id, "unknown");
        }
      }
    } catch (e) {
      say(String(e));
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <button
        className="aiBadge"
        disabled={locked}
        title={
          locked ? "작업이 끝난 후 연결을 변경할 수 있습니다" : "AI 연결 설정"
        }
        onClick={() => {
          setTarget(null);
          say("");
          dlg.current?.showModal();
        }}
      >
        <Signal id={base} status={current} />
      </button>
      <dialog
        ref={dlg}
        className="sync connectionDialog"
        onClose={() => {
          setTarget(null);
          say("");
        }}
      >
        <div className="row">
          <h2>AI 연결</h2>
          <button onClick={() => dlg.current?.close()}>닫기</button>
        </div>
        <fieldset disabled={waiting || locked}>
          {target ? (
            <p>이 작업에서 사용하는 AI입니다. 기본 AI는 {names[base]}입니다.</p>
          ) : (
            <Select
              id={base}
              set={(v) => {
                say("");
                if (window.nuniAI && browserAI(v)) void monitor.check(v, true);
              }}
            />
          )}
          <div className="aiContext" role="status">
            <Signal id={id} status={status} />
            {!!status.at && status.phase !== "checking" && (
              <small>　{new Date(status.at).toLocaleTimeString("ko-KR")}</small>
            )}
            <p>{advice(id, status)}</p>
            {status.detail && (
              <details>
                <summary>진단 결과</summary>
                <p>{status.detail}</p>
              </details>
            )}
            {window.nuniAI && (
              <button
                className="primary"
                disabled={status.phase === "checking"}
                onClick={() => action("check")}
              >
                다시 확인
              </button>
            )}
          </div>
          {window.nuniAI && (
            <details
              key={id}
              open={status.phase === "offline" || status.phase === "limited"}
            >
              <summary>
                {web ? "확장 프로그램 및 호스트 설정" : "실행 파일 설정"}
              </summary>
              {web ? (
                <>
                  <p>
                    확장 폴더를 Chrome 확장 관리에서 불러오세요. 호스트 등록은
                    이 서비스의 기존 Windows 등록 경로를 변경합니다.
                  </p>
                  <div className="actionItems">
                    <button onClick={() => action("extension")}>
                      확장 폴더 열기
                    </button>
                    <button
                      disabled={status.phase === "checking"}
                      onClick={() => action("register")}
                    >
                      선택한 호스트 등록
                    </button>
                  </div>
                </>
              ) : (
                <button onClick={() => action("pick")}>실행 파일 선택</button>
              )}
            </details>
          )}
          <p role="status">{message}</p>
        </fieldset>
      </dialog>
    </>
  );
}
export function AssistPanel({
  take,
  body,
  words,
  accept,
  disabled,
}: {
  take: Take;
  body: string;
  words: Word[];
  accept: (r: Candidate[]) => void;
  disabled: boolean;
}) {
  const [id, set] = useState(saved),
    [audio, mode] = useState(true),
    [reply, put] = useState(""),
    [message, say] = useState(""),
    [sending, wait] = useState(false);
  useEffect(() => {
    const change = () => {
      if (!sending) {
        set(saved());
        put("");
        say("");
      }
    };
    window.addEventListener("nuni-ai-select", change);
    return () => window.removeEventListener("nuni-ai-select", change);
  }, [sending]);
  const direct = id === "gemini" && audio;
  const data = direct ? [] : words;
  const key = useMemo(
    () => crypto.randomUUID().slice(0, 12),
    [take.data, body, id, direct, words],
  );
  const prompt = useMemo(
    () => makePrompt(body, take.seconds, data, key),
    [key],
  );
  const req = useRef<HTMLTextAreaElement>(null);
  const activeKey = useRef(key);
  activeKey.current = key;
  useEffect(() => {
    put("");
    say("");
  }, [key]);
  const valid = !!body.trim() && (direct || words.length > 0);
  function check(raw: string) {
    try {
      accept(receive(raw, key, body, take.seconds, data));
      say("검증 완료 · 아래에서 결과를 확인하세요.");
    } catch (e) {
      say(String(e));
    }
  }
  async function ask() {
    wait(true);
    say("연결 확인 및 응답 대기 중…");
    try {
      const raw = await window.nuniAI!.request(
        "ask",
        id,
        prompt,
        direct ? take.data : undefined,
      );
      if (activeKey.current !== key) return;
      put(raw);
      check(raw);
    } catch (e) {
      say(String(e) + " · 다시 보내기 전에 해당 대화를 확인하세요.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="assist">
      <summary>구독 AI로 원문 맞추기 · {names[id]}</summary>
      <fieldset disabled={disabled || sending}>
        <Select
          id={id}
          set={(v) => {
            set(v);
            put("");
            say("");
          }}
        />
        {id === "gemini" && (
          <select
            aria-label="Gemini 입력"
            value={audio ? "audio" : "words"}
            onChange={(e) => {
              mode(e.target.value === "audio");
              put("");
              say("");
            }}
          >
            <option value="audio">원문과 녹음 파일</option>
            <option value="words">원문과 단어별 인식 결과</option>
          </select>
        )}
        <p>
          {!body.trim()
            ? "먼저 작품 원문을 입력하세요."
            : direct
              ? "Gemini에 원문과 음성을 전달합니다. 직접 연결 시 새 대화 하나만 열어 두세요. 수동으로 진행하려면 음성을 저장하고 Gemini에 첨부한 뒤 요청문을 붙여넣으세요."
              : words.length
                ? "원문과 인식된 단어 및 시각만 보냅니다. 음성은 첨부하지 않습니다."
                : "먼저 한국어 음성인식을 실행하거나 단어별 인식 JSON을 불러오세요."}
        </p>
        {valid && (
          <>
            {window.nuniAI && (
              <button className="primary" onClick={ask}>
                {names[id]}에 요청
              </button>
            )}
            <div className="transport">
              {direct && (
                <button
                  onClick={() => {
                    const a = document.createElement("a");
                    a.href = take.data;
                    a.download = take.name;
                    a.click();
                  }}
                >
                  첨부용 음성 저장
                </button>
              )}
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(prompt);
                    say("요청문 복사 완료");
                  } catch {
                    req.current?.select();
                    say("Ctrl+C로 복사하세요.");
                  }
                }}
              >
                요청문 복사
              </button>
            </div>
            <textarea
              ref={req}
              aria-label="AI 요청문"
              readOnly
              value={prompt}
            />
            <textarea
              placeholder="AI 응답 JSON을 여기에 붙여넣으세요."
              value={reply}
              onChange={(e) => put(e.target.value)}
            />
            <button disabled={!reply.trim()} onClick={() => check(reply)}>
              응답 검증
            </button>
          </>
        )}
      </fieldset>
      <div role="status">{message}</div>
    </details>
  );
}
