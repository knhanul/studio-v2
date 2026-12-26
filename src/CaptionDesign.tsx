import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Mix, positions, type sequence } from "./timeline.ts";
import { formatCaptionText, type Take } from "./model.ts";
import {
  standard,
  faces,
  motions,
  frameStyle,
  defaultCaptionStyles,
  resolveCaptionStyles,
  resolveCueLook,
  type Lettering,
  type CaptionStyle,
  type CaptionPosition,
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
  const look = resolveCueLook(mix, cue.style);
  if (look.position === "off") return null;
  const v = look.lettering;
  const f =
    v && frameStyle(v, (cue.end - cue.start) * 1000, time - cue.start * 1000);
  const shift = (v?.shadow ?? 0) / 100 + "em";
  return (
    <div
      className={"tlText " + look.position}
      style={{
        color: look.color,
        fontSize: look.size + "cqmin",
        ...(v && f
          ? {
              fontFamily:
                v.face === "serif"
                  ? '"Batang","바탕","AppleMyungjo","Noto Serif CJK KR",serif'
                  : '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR",sans-serif',
              fontWeight: v.bold ? 700 : 400,
              lineHeight: 1.35,
              textShadow: v.shadow ? shift + " " + shift + " 0 #000a" : "none",
              WebkitTextStroke: look.box ? "0" : v.outline * 0.02 + "em #000a",
              paintOrder: "stroke fill",
              opacity: f.opacity,
              filter: f.blur ? "blur(" + f.blur + "em)" : "none",
              transform:
                (look.position === "center" ? "translateY(-50%) " : "") +
                "scale(" +
                f.scale +
                ")",
              ...(look.position === "center"
                ? {}
                : { [look.position]: v.margin + "%" }),
            }
          : {}),
      }}
    >
      <span
        style={{
          background: look.box ? "#000a" : "transparent",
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
  onCueStyle,
}: {
  mix: Mix;
  rows: ReturnType<typeof sequence>;
  index: number;
  t: Take;
  pause: () => void;
  apply: (m: Mix) => void;
  onCueStyle?: (cueIndex: number, styleId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState<Mix | null>(null),
    [at, select] = useState(0),
    [activeStyle, setActiveStyle] = useState<string>("body");
  const v = draft?.lettering ?? standard,
    row = rows[at] ?? rows[0];
  const styleList = resolveCaptionStyles(draft?.captionStyles);
  const pickedStyle =
    activeStyle === "body"
      ? null
      : (styleList.find((s) => s.id === activeStyle) ?? null);
  function edit(x: Partial<Mix>) {
    if (draft) set({ ...draft, ...x });
  }
  function update(x: Partial<Lettering>) {
    edit({ lettering: { ...v, ...x } });
  }
  function updateStyle(id: string, delta: Partial<CaptionStyle>) {
    if (!draft) return;
    const next = styleList.map((s) => (s.id === id ? { ...s, ...delta } : s));
    edit({ captionStyles: next });
  }
  function addStyle() {
    if (!draft || styleList.length >= 30) return;
    const id = "custom-" + Math.random().toString(36).slice(2, 7);
    const created: CaptionStyle = {
      id,
      name: "새 스타일 " + (styleList.length + 1),
      position: "center",
      scale: 1.15,
      color: "#ffffff",
      box: false,
      face: v.face,
      bold: true,
      outline: v.outline,
      shadow: v.shadow,
      margin: v.margin,
      enter: "fade",
      exit: "fade",
      duration: 450,
    };
    edit({ captionStyles: [...styleList, created] });
    setActiveStyle(id);
  }
  function removeStyle(id: string) {
    if (!draft) return;
    const next = styleList.filter((s) => s.id !== id);
    edit({ captionStyles: next.length ? next : defaultCaptionStyles() });
    setActiveStyle("body");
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
          setActiveStyle("body");
          set({
            ...mix,
            lettering: mix.lettering ?? standard,
            captionStyles: resolveCaptionStyles(mix.captionStyles),
          });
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
                    key={row.key + ":" + activeStyle}
                    row={row}
                    index={at}
                    ratio={t.board!.ratio}
                    effect={draft.weather?.[row.key]}
                    overlay={(ms) => {
                      const cue = valid.find(
                        (c) => c.start! * 1000 <= ms && ms < c.end! * 1000,
                      );
                      if (pickedStyle) {
                        const sampleCue = cue
                          ? { ...cue, style: pickedStyle.id }
                          : {
                              text: pickedStyle.name + " 미리보기",
                              start: row.start / 1000,
                              end: row.end / 1000,
                              style: pickedStyle.id,
                            };
                        return (
                          <Caption cue={sampleCue} mix={draft} time={ms} />
                        );
                      }
                      return cue && <Caption cue={cue} mix={draft} time={ms} />;
                    }}
                  />
                  <small>
                    {draft.position === "off"
                      ? "자막 숨김이 선택되었습니다. 위치를 변경하면 다시 표시됩니다."
                      : pickedStyle
                        ? `현재 ‘${pickedStyle.name}’ 스타일 미리보기 중입니다.`
                        : "현재 장면을 무음으로 반복합니다. 자막이 없는 구간에서는 글자가 보이지 않습니다."}
                  </small>
                  {onCueStyle && (
                    <details className="cueStyleAssign">
                      <summary>자막별 표시 스타일 지정 ({t.cues.length}행)</summary>
                      <div className="cueStyleList">
                        {t.cues.map((c, idx) => (
                          <div className="cueStyleRow" key={idx}>
                            <span>
                              {idx + 1}. {c.text.trim() || "(빈 줄)"}
                            </span>
                            <select
                              aria-label={`${idx + 1}행 표시 스타일`}
                              value={c.style ?? ""}
                              onChange={(e) => onCueStyle(idx, e.target.value)}
                            >
                              <option value="">본문 (기본)</option>
                              {styleList.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
                <div className="typeTools">
                  <strong>편집할 표시 스타일</strong>
                  <div className="typeLooks">
                    <button
                      type="button"
                      className={activeStyle === "body" ? "primary" : ""}
                      onClick={() => setActiveStyle("body")}
                    >
                      본문 (기본)
                    </button>
                    {styleList.map((st) => (
                      <button
                        type="button"
                        key={st.id}
                        className={activeStyle === st.id ? "primary" : ""}
                        onClick={() => setActiveStyle(st.id)}
                      >
                        {st.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={styleList.length >= 30}
                      onClick={addStyle}
                    >
                      ＋ 새 스타일
                    </button>
                  </div>
                  {pickedStyle ? (
                    <>
                      <div className="row" style={{ gap: 6 }}>
                        <label style={{ flex: 1 }}>
                          스타일 이름
                          <input
                            type="text"
                            maxLength={40}
                            value={pickedStyle.name}
                            onChange={(e) =>
                              updateStyle(pickedStyle.id, {
                                name: e.target.value,
                              })
                            }
                          />
                        </label>
                        {styleList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                confirm(
                                  `‘${pickedStyle.name}’ 스타일을 삭제할까요? 이 스타일을 쓰던 자막은 본문(기본)으로 표시됩니다.`,
                                )
                              )
                                removeStyle(pickedStyle.id);
                            }}
                          >
                            삭제
                          </button>
                        )}
                      </div>
                      <div className="typeGrid">
                        <label>
                          글꼴
                          <select
                            value={pickedStyle.face}
                            onChange={(e) =>
                              updateStyle(pickedStyle.id, {
                                face: e.target.value as Lettering["face"],
                              })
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
                            aria-label="스타일 위치"
                            value={pickedStyle.position}
                            onChange={(e) =>
                              updateStyle(pickedStyle.id, {
                                position: e.target.value as CaptionPosition,
                              })
                            }
                          >
                            {(["top", "center", "bottom"] as const).map((k) => (
                              <option key={k} value={k}>
                                {positions[k]}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="typeChecks">
                        <label>
                          <input
                            type="checkbox"
                            checked={pickedStyle.bold}
                            onChange={(e) =>
                              updateStyle(pickedStyle.id, {
                                bold: e.target.checked,
                              })
                            }
                          />
                          굵게
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={pickedStyle.box}
                            onChange={(e) =>
                              updateStyle(pickedStyle.id, {
                                box: e.target.checked,
                              })
                            }
                          />
                          검정 배경
                        </label>
                        <label>
                          글자색
                          <input
                            type="color"
                            value={pickedStyle.color}
                            onChange={(e) =>
                              updateStyle(pickedStyle.id, {
                                color: e.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                      <label>
                        크기 배율 (본문 대비)
                        <input
                          aria-label="크기 배율"
                          type="range"
                          min={0.6}
                          max={2}
                          step={0.05}
                          value={pickedStyle.scale}
                          onChange={(e) =>
                            updateStyle(pickedStyle.id, {
                              scale: +e.target.value,
                            })
                          }
                        />
                        <output>{Math.round(pickedStyle.scale * 100)}%</output>
                      </label>
                      {(
                        [
                          ["margin", "상하 여백", 3, 30, 1],
                          ["outline", "외곽선", 0, 10, 1],
                          ["shadow", "그림자", 0, 12, 1],
                        ] as const
                      ).map(([key, label, min, max, step]) => {
                        const value = pickedStyle[key],
                          disabled =
                            (key === "margin" &&
                              pickedStyle.position === "center") ||
                            (key === "outline" && pickedStyle.box);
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
                                updateStyle(pickedStyle.id, {
                                  [key]: +e.target.value,
                                })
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
                              value={pickedStyle[k]}
                              onChange={(e) =>
                                updateStyle(pickedStyle.id, {
                                  [k]: e.target.value as Lettering["enter"],
                                })
                              }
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
                          disabled={
                            pickedStyle.enter === "none" &&
                            pickedStyle.exit === "none"
                          }
                          value={pickedStyle.duration}
                          onChange={(e) =>
                            updateStyle(pickedStyle.id, {
                              duration: +e.target.value,
                            })
                          }
                        />
                        <output>
                          {(pickedStyle.duration / 1000).toFixed(2)}초
                        </output>
                      </label>
                    </>
                  ) : (
                    <>
                      <strong>추천 스타일 (본문)</strong>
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
                              update({
                                face: e.target.value as Lettering["face"],
                              })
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
                              edit({
                                position: e.target.value as Mix["position"],
                              })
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
                          onChange={(e) =>
                            update({ duration: +e.target.value })
                          }
                        />
                        <output>{(v.duration / 1000).toFixed(2)}초</output>
                      </label>
                    </>
                  )}
                </div>
              </div>
              <div className="weatherFoot">
                <button
                  onClick={() => {
                    edit({
                      size: 5,
                      position: "bottom",
                      color: "#ffffff",
                      box: true,
                      lettering: standard,
                      captionStyles: defaultCaptionStyles(),
                    });
                    setActiveStyle("body");
                  }}
                >
                  기본값 복원
                </button>
                <small>
                  자막별 스타일은 05 자막 맞추기나 왼쪽 목록에서 각 행마다
                  지정할 수 있습니다.
                </small>
                <button
                  className="primary"
                  onClick={() => {
                    const cleaned = (
                      draft.captionStyles ?? defaultCaptionStyles()
                    ).map((s, idx) => ({
                      ...s,
                      name: s.name.trim() || `스타일 ${idx + 1}`,
                    }));
                    apply({ ...draft, captionStyles: cleaned });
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
