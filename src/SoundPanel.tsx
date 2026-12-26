import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import { Select, saved } from "./AssistPanel";
import { names } from "./assist.ts";
import type { Mix, sequence } from "./timeline.ts";
import type { Take } from "./model.ts";
import {
  freshSound,
  beds,
  ambiences,
  plain,
  recommend,
  soundRequest,
  parseSound,
  type Sound,
  type Layer,
} from "./sound.ts";
import { useSound } from "./soundPreview.ts";
import "./soundPanel.css";
type Props = {
  rows: ReturnType<typeof sequence>;
  index: number;
  title: string;
  t: Take;
  mix: Mix;
  bg?: string;
  pause: () => void;
  save: (m: Mix) => void;
};
export function SoundPanel({
  rows,
  index,
  title,
  t,
  mix,
  bg,
  pause,
  save,
}: Props) {
  const box = useRef<HTMLDialogElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const [draft, set] = useState<Mix>(),
    [at, pick] = useState(0),
    [provider, select] = useState(saved),
    [manual, show] = useState(false),
    [raw, write] = useState(""),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const preview = useSound(t.data, bg, rows, draft ?? mix, !!draft);
  const row = rows[at] ?? rows[0],
    s = draft?.sound ?? freshSound(),
    layer = s.scenes[row.key] ?? plain();
  const moods = t.board!.scenes.map((x) => x.mood);
  const request = draft ? soundRequest(title, rows, moods, !!bg) : null;
  function change(x: Partial<Sound>) {
    if (draft) set({ ...draft, sound: { ...s, ...x } });
  }
  function edit(x: Partial<Layer>) {
    change({ scenes: { ...s.scenes, [row.key]: { ...layer, ...x } } });
  }
  function close() {
    audio.current?.pause();
    box.current?.close();
    set(undefined);
  }
  function applyReply(value: string) {
    try {
      change({ scenes: parseSound(value, request!.key, rows, !!bg) });
      show(false);
      say("추천을 불러왔습니다. 들어본 뒤 적용하세요.");
    } catch (e) {
      say("응답을 확인하세요. " + (e as Error).message);
      show(true);
    }
  }
  function range(
    label: string,
    value: number,
    max: number,
    update: (n: number) => void,
    unit = "%",
    min = 0,
  ) {
    return (
      <label>
        {label}
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          step={unit === "ms" ? 50 : 1}
          value={value}
          onChange={(e) => update(+e.target.value)}
        />
        <output>
          {value}
          {unit}
        </output>
      </label>
    );
  }
  function listen() {
    const a = audio.current;
    if (!a) return;
    a.currentTime = row.start / 1000;
    a.play().catch(() => say("재생 버튼을 다시 눌러 주세요."));
  }
  return (
    <>
      <button
        onClick={() => {
          pause();
          pick(index);
          select(saved());
          show(false);
          say("");
          write("");
          set({ ...mix, sound: mix.sound ?? freshSound() });
          box.current!.showModal();
        }}
      >
        음향 연출
      </button>
      {createPortal(
        <dialog
          className="soundBox"
          aria-label="음향 연출"
          ref={box}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) close();
          }}
        >
          {draft && (
            <>
              <div className="soundBar">
                <h2>음향 연출</h2>
                <small>낭송과 자막 시간은 그대로 유지됩니다.</small>
                <button disabled={busy} onClick={close}>
                  취소
                </button>
              </div>
              <fieldset className="soundActions" disabled={busy}>
                <button
                  onClick={() => {
                    change({
                      scenes: Object.fromEntries(
                        rows.map((r, i) => [
                          r.key,
                          recommend(
                            r.title + " " + t.board!.scenes[i].visual,
                            moods[i],
                            !!bg,
                          ),
                        ]),
                      ),
                    });
                    say("전체 장면의 음악과 환경음을 추천했습니다.");
                    show(false);
                  }}
                >
                  로컬 추천
                </button>
                {window.nuniAI && (
                  <>
                    <Select id={provider} set={select} />
                    <button
                      onClick={async () => {
                        wait(true);
                        say("AI 응답 대기 중");
                        try {
                          const v = await window.nuniAI!.request(
                            "sound",
                            provider,
                            request!.prompt,
                          );
                          write(v);
                          applyReply(v);
                        } catch (e) {
                          say(String(e));
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      {names[provider]}에 추천 요청
                    </button>
                  </>
                )}
                <button onClick={() => show(!manual)}>
                  {manual ? "설정으로" : "요청문 · 응답 입력"}
                </button>
                <small>
                  작품명과 장면 설명·시간을 사용합니다. 음성 파일은 전송하지
                  않습니다.
                </small>
              </fieldset>
              {manual ? (
                <div className="soundManual">
                  <label>
                    AI 요청문
                    <textarea
                      readOnly
                      value={request!.prompt}
                      onClick={(e) => e.currentTarget.select()}
                    />
                  </label>
                  <label>
                    AI 응답
                    <textarea
                      value={raw}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <button disabled={busy} onClick={() => applyReply(raw)}>
                    응답 검증
                  </button>
                </div>
              ) : (
                <div className="soundWork">
                  <div className="soundList">
                    {rows.map((r, i) => {
                      const x = s.scenes[r.key] ?? plain();
                      return (
                        <button
                          key={r.key}
                          aria-pressed={i === at}
                          onClick={() => {
                            pick(i);
                            if (audio.current)
                              audio.current.currentTime = r.start / 1000;
                          }}
                        >
                          <b>
                            {r.id}　{r.title}
                          </b>
                          <small>
                            {x.bed === "main" && !bg
                              ? "BGM 미등록"
                              : beds[x.bed]}{" "}
                            · {ambiences[x.ambient]}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                  <div className="soundColumn">
                    <strong>{row.id}　장면 음향</strong>
                    <label>
                      배경음악
                      <select
                        aria-label="장면 음악"
                        value={layer.bed}
                        onChange={(e) =>
                          edit({ bed: e.target.value as Layer["bed"] })
                        }
                      >
                        {Object.entries(beds).map(([k, v]) => (
                          <option value={k} key={k}>
                            {k === "main" && !bg ? "미등록 · 무음" : v}
                          </option>
                        ))}
                      </select>
                    </label>
                    {range("상대 음량", layer.level, 100, (n) =>
                      edit({ level: n }),
                    )}
                    <label>
                      환경음
                      <select
                        aria-label="장면 환경음"
                        value={layer.ambient}
                        onChange={(e) =>
                          edit({ ambient: e.target.value as Layer["ambient"] })
                        }
                      >
                        {Object.entries(ambiences).map(([k, v]) => (
                          <option value={k} key={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    {range("환경 음량", layer.amount, 100, (n) =>
                      edit({ amount: n }),
                    )}
                    <button
                      onClick={() =>
                        change({
                          scenes: Object.fromEntries(
                            rows.map((r) => [r.key, layer]),
                          ),
                        })
                      }
                    >
                      이 설정을 모든 장면에 복사
                    </button>
                    <small>
                      등록 BGM은 원래 시간에 맞춰 이어집니다. 내장 악기와
                      환경음은 합성음입니다.
                    </small>
                  </div>
                  <div className="soundColumn">
                    <strong>전체 녹음 · 낭송 우선</strong>
                    {range("기본 음악", draft.volume, 100, (n) =>
                      set({ ...draft, volume: n }),
                    )}
                    {range("낭송 중 감쇠", s.duck, 100, (n) =>
                      change({ duck: n }),
                    )}
                    {range(
                      "복귀 시간",
                      s.restore,
                      2000,
                      (n) => change({ restore: n }),
                      "ms",
                      100,
                    )}
                    <label className="soundCheck">
                      <input
                        type="checkbox"
                        checked={s.normalize}
                        onChange={(e) =>
                          change({ normalize: e.target.checked })
                        }
                      />
                      낭송 음량 자동 보정
                    </label>
                    <label className="soundCheck">
                      <input
                        type="checkbox"
                        checked={!!s.cleanVoice}
                        onChange={(e) =>
                          change({ cleanVoice: e.target.checked })
                        }
                      />
                      입술소리·잔잡음 자동 정리
                    </label>
                    <small>
                      음악과 환경음을 말할 때 {s.duck}% 낮춥니다. 짧은 쉼은
                      유지하며 큰 소리는 부드럽게 제한합니다.
                    </small>
                  </div>
                </div>
              )}
              <div className="soundPlay">
                <button disabled={!preview.url} onClick={listen}>
                  {row.id}부터 듣기
                </button>
                <audio ref={audio} controls src={preview.url} />
                <div>
                  <small>
                    {preview.error ??
                      (preview.curve
                        ? "배경 음량 변화 · 낮은 곳이 감쇠 구간"
                        : "음향 준비 중…")}
                  </small>
                  {preview.curve && (
                    <svg
                      viewBox="0 0 300 42"
                      preserveAspectRatio="none"
                      aria-label="배경 음량 변화"
                    >
                      <polyline
                        points={Array.from(
                          { length: 301 },
                          (_, i) =>
                            i +
                            "," +
                            (40 -
                              38 *
                                preview.curve![
                                  Math.floor(
                                    (i * (preview.curve!.length - 1)) / 300,
                                  )
                                ]),
                        ).join(" ")}
                        fill="none"
                        stroke="#146cbd"
                        strokeWidth="2"
                      />
                    </svg>
                  )}
                </div>
              </div>
              <div className="soundBar">
                <button
                  disabled={busy}
                  onClick={() => {
                    save({ ...mix, sound: undefined });
                    close();
                  }}
                >
                  음향 연출 해제
                </button>
                <small role="status">
                  {msg ||
                    "추천은 전체 장면에 표시됩니다. 적용 전까지 저장되지 않습니다."}
                </small>
                <button
                  className="primary"
                  disabled={busy || manual || !preview.url}
                  onClick={() => {
                    save(draft);
                    close();
                  }}
                >
                  음향 적용
                </button>
              </div>
            </>
          )}
        </dialog>,
        document.getElementById("root")!,
      )}
    </>
  );
}
