import { useEffect, useState, useMemo, useRef } from "react";
import { makePrompt, receive, names, type Provider } from "./assist.ts";
import type { Word, Candidate } from "./align.ts";
import type { Take } from "./model.ts";
declare global {
  interface Window {
    nuniAI?: {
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
export function AISettings() {
  const dlg = useRef<HTMLDialogElement>(null);
  const [id, set] = useState(saved),
    [message, say] = useState(""),
    [waiting, busy] = useState(false);
  const web = ["gemini", "grok", "chatgpt"].includes(id);
  async function action(kind: string) {
    busy(true);
    say("확인 중…");
    try {
      say(await window.nuniAI!.request(kind, id));
    } catch (e) {
      say(String(e));
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          set(saved());
          say("");
          dlg.current?.showModal();
        }}
      >
        AI 연결
      </button>
      <dialog ref={dlg} className="sync">
        <div className="row">
          <h2>AI 연결</h2>
          <button onClick={() => dlg.current?.close()}>닫기</button>
        </div>
        <fieldset disabled={waiting}>
          <Select
            id={id}
            set={(v) => {
              set(v);
              say("");
            }}
          />
          <p>
            {web
              ? "기존 누니 스튜디오를 종료하고 Chrome에서 해당 AI 대화 하나를 열어 주세요. 기존 Connector가 있으면 먼저 연결 확인을 누르세요."
              : "설치한 프로그램에서 먼저 계정 로그인을 완료하세요. 실행 파일은 자동 탐색하거나 직접 선택합니다."}
          </p>
          {window.nuniAI ? (
            <div className="transport">
              <button className="dark" onClick={() => action("check")}>
                연결 확인
              </button>
              {web ? (
                <>
                  <button onClick={() => action("extension")}>
                    확장 폴더 열기
                  </button>
                  <button onClick={() => action("register")}>
                    선택한 호스트 등록
                  </button>
                </>
              ) : (
                <button onClick={() => action("pick")}>실행 파일 선택</button>
              )}
            </div>
          ) : (
            <p className="hint">
              자동 연결은 전체 소스의 Electron 앱에서 사용합니다. 여기서는
              요청문 복사와 응답 붙여넣기를 지원합니다.
            </p>
          )}
        </fieldset>
        <div role="status">{message}</div>
        <p>
          선택은 이 기기에 저장됩니다. 호스트 등록은 선택한 서비스의 기존
          Windows 등록 경로를 변경합니다. 계정 비밀번호나 브라우저 쿠키를
          가져오지 않습니다.
        </p>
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
