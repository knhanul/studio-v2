import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Mix, positions, type sequence } from "./timeline.ts";
import { formatCaptionText, type Take } from "./model.ts";
import {
  standard,
  faces,
  motions,
  frameStyle,
  type Lettering,
} from "./lettering.ts";
import { Sample } from "./WeatherPanel";
import "./letters.css";

import { looks } from "./captionLooks.ts";
export function Caption({
  mix,
  cue,
  time,
}: {
  mix: Mix;
  cue: Take["cues"][number];
  time: number;
}) {
  if (mix.position === "off" || cue.start === null || cue.end === null)
    return null;
  const v = mix.lettering;
  const f =
    v && frameStyle(v, (cue.end - cue.start) * 1000, time - cue.start * 1000);
  const shift = (v?.shadow ?? 0) / 100 + "em";
  return (
    <div
      className={"tlText " + mix.position}
      style={{
        color: mix.color,
        fontSize: mix.size + "cqmin",
        ...(v && f
          ? {
              fontFamily:
                v.face === "serif"
                  ? '"Batang","바탕","AppleMyungjo","Noto Serif CJK KR",serif'
                  : '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR",sans-serif',
              fontWeight: v.bold ? 700 : 400,
              lineHeight: 1.35,
              textShadow: v.shadow ? shift + " " + shift + " 0 #000a" : "none",
              WebkitTextStroke: mix.box ? "0" : v.outline * 0.02 + "em #000a",
              paintOrder: "stroke fill",
              opacity: f.opacity,
              filter: f.blur ? "blur(" + f.blur + "em)" : "none",
              transform:
                (mix.position === "center" ? "translateY(-50%) " : "") +
                "scale(" +
                f.scale +
                ")",
              ...(mix.position === "center"
                ? {}
                : { [mix.position]: v.margin + "%" }),
            }
          : {}),
      }}
    >
      <span
        style={{
          background: mix.box ? "#000a" : "transparent",
          whiteSpace: "pre-line",
        }}
      >
        {formatCaptionText(cue.text)}
      </span>
    </div>
  );
}
export function CaptionDesign({
  mix,
  rows,
  index,
  t,
  pause,
  apply,
}: {
  mix: Mix;
  rows: ReturnType<typeof sequence>;
  index: number;
  t: Take;
  pause: () => void;
  apply: (m: Mix) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState<Mix | null>(null),
    [at, select] = useState(0);
  const v = draft?.lettering ?? standard,
    row = rows[at] ?? rows[0];
  function edit(x: Partial<Mix>) {
    if (draft) set({ ...draft, ...x });
  }
  function update(x: Partial<Lettering>) {
    edit({ lettering: { ...v, ...x } });
  }
  function close() {
    dialog.current?.close();
    set(null);
  }
  const valid = t.cues.filter(
    (c) => c.start !== null && c.end !== null && c.text.trim(),
  );
  return (
    <>
      <button
        disabled={t.omitCaptions || !valid.length}
        onClick={() => {
          pause();
          select(index);
          set({ ...mix, lettering: mix.lettering ?? standard });
          dialog.current!.showModal();
        }}
      >
        자막 디자인
      </button>
      {createPortal(
        <dialog
          className="weatherBox typeBox"
          aria-label="자막 디자인"
          ref={dialog}
          onClose={() => set(null)}
        >
          <div className="weatherHead">
            <h2>자막 디자인</h2>
            <button onClick={close}>취소</button>
          </div>
          {draft && (
            <>
              <div className="weatherWork">
                <div className="weatherLeft">
                  <select
                    aria-label="미리보기 장면"
                    value={at}
                    onChange={(e) => select(+e.target.value)}
                  >
                    {rows.map((r, i) => (
                      <option key={r.key} value={i}>
                        {r.id}　{r.title}
                      </option>
                    ))}
                  </select>
                  <Sample
                    key={row.key}
                    row={row}
                    index={at}
                    ratio={t.board!.ratio}
                    effect={draft.weather?.[row.key]}
                    overlay={(ms) => {
                      const cue = valid.find(
                        (c) => c.start! * 1000 <= ms && ms < c.end! * 1000,
                      );
                      return cue && <Caption cue={cue} mix={draft} time={ms} />;
                    }}
                  />
                  <small>
                    {draft.position === "off"
                      ? "자막 숨김이 선택되었습니다. 위치를 변경하면 다시 표시됩니다."
                      : "현재 장면을 무음으로 반복합니다. 자막이 없는 구간에서는 글자가 보이지 않습니다."}
                  </small>
                </div>
                <div className="typeTools">
                  <strong>추천 스타일</strong>
                  <div className="typeLooks">
                    {Object.entries(looks).map(([k, l]) => (
                      <button
                        key={k}
                        onClick={() =>
                          edit({
                            ...l,
                            position:
                              draft.position === "off"
                                ? "bottom"
                                : draft.position,
                          })
                        }
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  <div className="typeGrid">
                    <label>
                      글꼴
                      <select
                        value={v.face}
                        onChange={(e) =>
                          update({ face: e.target.value as Lettering["face"] })
                        }
                      >
                        {Object.entries(faces).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      위치
                      <select
                        aria-label="위치"
                        value={draft.position}
                        onChange={(e) =>
                          edit({ position: e.target.value as Mix["position"] })
                        }
                      >
                        {Object.entries(positions).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="typeChecks">
                    <label>
                      <input
                        type="checkbox"
                        checked={v.bold}
                        onChange={(e) => update({ bold: e.target.checked })}
                      />
                      굵게
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={draft.box}
                        onChange={(e) => edit({ box: e.target.checked })}
                      />
                      검정 배경
                    </label>
                    <label>
                      글자색
                      <input
                        type="color"
                        value={draft.color}
                        onChange={(e) => edit({ color: e.target.value })}
                      />
                    </label>
                  </div>
                  {(
                    [
                      ["size", "글자 크기", 3, 9, 0.25],
                      ["margin", "상하 여백", 3, 30, 1],
                      ["outline", "외곽선", 0, 10, 1],
                      ["shadow", "그림자", 0, 12, 1],
                    ] as const
                  ).map(([key, label, min, max, step]) => {
                    const value = key === "size" ? draft.size : v[key],
                      disabled =
                        (key === "margin" && draft.position === "center") ||
                        (key === "outline" && draft.box);
                    return (
                      <label key={key}>
                        {label}
                        <input
                          aria-label={label}
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          disabled={disabled}
                          value={value}
                          onChange={(e) =>
                            key === "size"
                              ? edit({ size: +e.target.value })
                              : update({ [key]: +e.target.value })
                          }
                        />
                        <output>{disabled ? "—" : value + "%"}</output>
                      </label>
                    );
                  })}
                  <strong>애니메이션</strong>
                  <div className="typeGrid">
                    {(["enter", "exit"] as const).map((k) => (
                      <label key={k}>
                        {k === "enter" ? "등장" : "퇴장"}
                        <select
                          value={v[k]}
                          onChange={(e) => update({ [k]: e.target.value })}
                        >
                          {Object.entries(motions).map(([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <label>
                    효과 시간
                    <input
                      aria-label="효과 시간"
                      type="range"
                      min="50"
                      max="1500"
                      step="10"
                      disabled={v.enter === "none" && v.exit === "none"}
                      value={v.duration}
                      onChange={(e) => update({ duration: +e.target.value })}
                    />
                    <output>{(v.duration / 1000).toFixed(2)}초</output>
                  </label>
                </div>
              </div>
              <div className="weatherFoot">
                <button
                  onClick={() =>
                    edit({
                      size: 5,
                      position: "bottom",
                      color: "#ffffff",
                      box: true,
                      lettering: standard,
                    })
                  }
                >
                  기본값 복원
                </button>
                <small>
                  선택한 녹음의 전체 자막에 적용합니다. 짧은 자막은 효과 시간이
                  자동으로 줄어듭니다.
                </small>
                <button
                  className="primary"
                  onClick={() => {
                    apply(draft);
                    close();
                  }}
                >
                  자막 디자인 적용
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
