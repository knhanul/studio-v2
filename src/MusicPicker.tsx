import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { accept, bind, selected, tasks, status, type Library } from "./media";
import type { Board } from "./board";
import { asData, inspect } from "./mediaFile";
import { copyText } from "./clipboard";
import { notify } from "./notice";

export function MusicJobButton({
  m,
  total,
  onClick,
}: {
  m: Library;
  total: number;
  onClick: () => void;
}) {
  const active = selected(m, "BGM");
  const state = !m.includeMusic
    ? "사용 안 함"
    : active
      ? `사용 중 · ${active.seconds.toFixed(1)}초`
      : `미등록 · 제작하기 (${(total / 1000).toFixed(1)}초)`;
  return (
    <button type="button" className="bgmJob" onClick={onClick}>
      <span className="jobThumb">♫</span>
      <span>
        <b>BGM 배경음악</b>
        <small className={active && m.includeMusic ? "ready" : "empty"}>
          {state}
        </small>
      </span>
    </button>
  );
}

export function ChatPin({ busy }: { busy: boolean }) {
  const [hint, set] = useState("");
  if (!window.nuniAI) return null;
  return (
    <div className="chatPin">
      <small>
        {hint ||
          "첫 요청 때 이 AI의 대화 탭 하나만 열어 두세요. 이후 같은 탭과 대화 주소를 확인합니다."}
      </small>
      <button
        disabled={busy}
        onClick={() => {
          if (!window.nuniAI?.setChannel) return;
          if (
            confirm(
              "작업 대화 지정을 초기화할까요? 다음 전송 전에 사용할 AI 대화 탭 하나만 열어 두세요.",
            )
          ) {
            window.nuniAI.setChannel(crypto.randomUUID());
            set("다음 전송 시 열려 있는 대화 탭 하나를 사용합니다.");
          }
        }}
      >
        대화 다시 지정
      </button>
    </div>
  );
}

export function MusicPicker({
  m,
  b,
  total,
  save,
  busy,
  working,
  openRef,
}: {
  m: Library;
  b: Board;
  total: number;
  save: (m: Library) => void;
  busy: boolean;
  working: (v: boolean) => void;
  openRef?: MutableRefObject<(() => void) | null>;
}) {
  const dlg = useRef<HTMLDialogElement>(null),
    player = useRef<HTMLAudioElement>(null);
  const [msg, say] = useState("");
  const [mode, choose] = useState<"gemini" | "manual" | "file">(() =>
    window.nuniAI ? "gemini" : "manual",
  );
  const library = { ...m, includeMusic: true };
  const jobs = tasks(b, total, library);
  const job = jobs.find((j) => j.kind === "music")!;
  const active = selected(m, "BGM");
  const tracks = m.assets.filter((a) => a.kind === "music");
  function open() {
    say("");
    dlg.current?.showModal();
  }
  useEffect(() => {
    if (!openRef) return;
    openRef.current = open;
    return () => {
      openRef.current = null;
    };
  }, [openRef]);
  async function copyPrompt(extraHint = "") {
    if (await copyText(job.prompt)) {
      const text =
        extraHint ||
        "배경음악 요청문을 클립보드에 복사했습니다. Suno·Udio·Gemini 등에 붙여넣어 음악을 제작한 뒤 파일을 가져오세요.";
      say(text);
      notify("배경음악 요청문을 클립보드에 복사했습니다.", { tone: "info" });
    } else {
      say("복사가 차단되었습니다. 아래 '음악 요청문 검토 및 수정'에서 직접 복사하세요.");
    }
  }
  async function add(file?: File) {
    if (busy || (!file && (!window.nuniAI || mode !== "gemini"))) return;
    working(true);
    say(file ? "음악 파일 확인 중…" : "Gemini 음악 응답 대기 중…");
    try {
      const data = file
        ? await asData(file)
        : await window.nuniAI!.request("music", "gemini", job.prompt);
      const meta = await inspect(data, "music");
      const name =
        file?.name ??
        "BGM-" +
          (tracks.length + 1) +
          "." +
          data.split(";")[0].split("/")[1].replace("mpeg", "mp3");
      save(
        bind(library, job, {
          id: crypto.randomUUID(),
          job: "BGM",
          kind: "music",
          data,
          name,
          from: file ? "파일" : "gemini",
          basis: job.basis,
          prompt: job.prompt,
          reference: "",
          ...meta,
        }),
      );
      say("배경음악을 적용했습니다. 이전 곡은 보관함에 남습니다.");
    } catch (e) {
      say(String(e));
    } finally {
      working(false);
    }
  }
  return (
    <>
      <button
        className="musicPickerButton"
        disabled={busy}
        onClick={open}
      >
        ♫ 배경음악 제작 ·{" "}
        {m.includeMusic ? (active ? "사용 중" : "미등록") : "사용 안 함"}
      </button>
      <dialog
        ref={dlg}
        className="sync musicPicker"
        onClose={() => player.current?.pause()}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="row">
          <h2>배경음악 제작 및 선택</h2>
          <button disabled={busy} onClick={() => dlg.current?.close()}>
            닫기
          </button>
        </div>
        <p>
          이미지와 영상의 AI 선택은 그대로 유지됩니다. 음악은 일괄 제작에
          포함되지 않습니다.
        </p>
        <fieldset disabled={busy}>
          <label>
            <input
              type="checkbox"
              checked={m.includeMusic}
              onChange={(e) => save({ ...m, includeMusic: e.target.checked })}
            />{" "}
            배경음악 사용
          </label>
          {active && (
            <>
              <p>
                {m.includeMusic ? "적용 중" : "보관 중"} · {active.name} ·{" "}
                {active.seconds.toFixed(1)}초
              </p>
              <audio controls ref={player} src={active.data} />
              <div className="actionItems">
                <a download={active.name} href={active.data}>
                  음악 파일 저장
                </a>
                {status(job, library, jobs) === "review" && (
                  <button
                    onClick={() => {
                      save(bind(library, job, active));
                      say("현재 음악을 유지합니다.");
                    }}
                  >
                    변경된 장면에 이 곡 유지
                  </button>
                )}
              </div>
            </>
          )}
          {tracks.length > 0 && (
            <>
              <h3>음악 보관함</h3>
              <select
                aria-label="음악 보관함"
                value={active?.id ?? ""}
                onChange={(e) => {
                  const asset = tracks.find((a) => a.id === e.target.value);
                  if (asset) {
                    save(bind(library, job, asset));
                    say("보관함의 곡을 적용했습니다.");
                  }
                }}
              >
                {!active && <option value="">곡 선택</option>}
                {tracks.map((a, i) => (
                  <option key={a.id} value={a.id}>
                    {i + 1}. {a.name} · {a.seconds.toFixed(1)}초
                  </option>
                ))}
              </select>
            </>
          )}
          <h3>배경음악 제작 · 가져오기</h3>
          <div className="musicModes" role="tablist" aria-label="배경음악 제작 방식">
            {window.nuniAI && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === "gemini"}
                className={mode === "gemini" ? "active" : ""}
                onClick={() => {
                  choose("gemini");
                  say("");
                }}
              >
                Gemini 자동 요청
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={mode === "manual"}
              className={mode === "manual" ? "active" : ""}
              onClick={() => {
                choose("manual");
                void copyPrompt();
              }}
            >
              다른 AI (복사 후 가져오기)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "file"}
              className={mode === "file" ? "active" : ""}
              onClick={() => {
                choose("file");
                say("");
              }}
            >
              내 음악 파일 가져오기
            </button>
          </div>
          {mode !== "file" && (
            <>
              <p>음악 분위기와 악기를 입력하세요.</p>
              <textarea
                aria-label="BGM 방향"
                value={m.music}
                onChange={(e) => save({ ...m, music: e.target.value })}
              />
              <details>
                <summary>음악 요청문 검토 및 수정</summary>
                <textarea
                  aria-label="음악 요청문"
                  value={job.prompt}
                  onChange={(e) =>
                    save({
                      ...m,
                      edits: { ...m.edits, [job.basis]: e.target.value },
                    })
                  }
                />
                <button
                  onClick={() => {
                    const edits = { ...m.edits };
                    delete edits[job.basis];
                    save({ ...m, edits });
                  }}
                >
                  요청문 기본값 복원
                </button>
              </details>
              {mode === "gemini" ? (
                <div className="musicActionRow">
                  <button
                    className="primary"
                    disabled={!job.prompt.trim()}
                    onClick={() => add()}
                  >
                    Gemini에 음악 요청
                  </button>
                  <button
                    type="button"
                    disabled={!job.prompt.trim()}
                    onClick={() => void copyPrompt()}
                  >
                    요청문 복사
                  </button>
                </div>
              ) : (
                <button
                  className="primary"
                  disabled={!job.prompt.trim()}
                  onClick={() => void copyPrompt()}
                >
                  음악 요청문 복사
                </button>
              )}
            </>
          )}
          {mode !== "gemini" && (
            <p>
              <input
                aria-label="음악 파일 선택"
                type="file"
                accept={accept("music")}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void add(f);
                }}
              />
            </p>
          )}
          <small>
            새 곡을 가져오거나 선택하면 바로 적용되며 배경음악 사용이 켜집니다.
          </small>
        </fieldset>
        {msg && (
          <p className="musicStatus" role="status">
            {msg}
          </p>
        )}
      </dialog>
    </>
  );
}
