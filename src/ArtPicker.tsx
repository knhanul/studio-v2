import { useState, useRef, useId, useMemo } from "react";
import {
  type Art,
  type VisualStyle,
  type PromptTarget,
  type ToneOpt,
  type LightOpt,
  type CameraOpt,
  STYLES,
  MAIN_STYLES,
  EXTRA_STYLES,
  TONES,
  LIGHTS,
  CAMERAS,
  subjects,
  energies,
  styleById,
  assemblePrompt,
  artKey,
  recommendStyles,
  previewPromptsList,
} from "./art.ts";
import "./gallery.css";

function FallbackArt({
  style,
  subject = 0,
  energy = 1,
}: {
  style: VisualStyle;
  subject?: number;
  energy?: number;
}) {
  const id = useId();
  const [sky, low, far, mid, near, accent] = style.palette
    .split(" ")
    .map((v) => "#" + v);
  const k = style.id;
  const isLive = style.category === "live";
  const isAnime = style.category === "anime";
  const isMono = !!style.monochrome;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 135"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id + "g"} x2="0%" y2="100%">
          <stop stopColor={sky} />
          <stop offset="85%" stopColor={low} />
        </linearGradient>
        <radialGradient id={id + "r"} cx="72%" cy="28%" r="55%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.85" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <filter id={id + "b"}>
          <feGaussianBlur
            stdDeviation={k === "dream" || k === "ink" ? 2.2 : 1.1}
          />
        </filter>
      </defs>

      <rect width="240" height="135" fill={`url(#${id}g)`} />

      {/* Category-specific distinct composition (not a single shared mountain) */}
      {isLive && (
        <>
          <rect
            width="240"
            height="135"
            fill={`url(#${id}r)`}
            opacity={k === "dream" ? 0.75 : 0.45}
          />
          {k === "cinema" || k === "period" ? (
            <>
              <path d="M0 92 Q70 78 145 86 T240 82 V135 H0 Z" fill={mid} />
              <path d="M0 105 Q95 94 240 108 V135 H0 Z" fill={near} />
              {k === "period" && (
                <path
                  d="M18 106 V68 L56 54 L96 68 V106 Z M26 74 H48 V98 H26 Z"
                  fill={near}
                  opacity="0.85"
                />
              )}
              {k === "cinema" && (
                <>
                  <rect x="0" y="0" width="240" height="14" fill="#090d14" />
                  <rect x="0" y="121" width="240" height="14" fill="#090d14" />
                </>
              )}
            </>
          ) : k === "nature" ? (
            <>
              <path
                d="M-4 82 L48 44 L95 66 L154 28 L210 58 L244 48 V135 H-4 Z"
                fill={far}
              />
              <path d="M0 95 Q110 86 240 96 V135 H0 Z" fill={mid} />
              <path
                d="M72 135 Q122 108 156 95 Q138 112 114 135 Z"
                fill={sky}
                opacity="0.7"
              />
            </>
          ) : (
            <>
              <path d="M0 88 Q80 76 165 86 T240 80 V135 H0 Z" fill={far} />
              <path d="M0 102 Q120 96 240 104 V135 H0 Z" fill={mid} />
              <circle
                cx="176"
                cy="38"
                r={k === "dream" ? 26 : 14}
                fill={accent}
                opacity={k === "dream" ? 0.55 : 0.8}
                filter={k === "dream" ? `url(#${id}b)` : undefined}
              />
            </>
          )}
          {k === "film" && (
            <rect
              x="6"
              y="6"
              width="228"
              height="123"
              fill="none"
              stroke={accent}
              strokeOpacity="0.4"
              strokeDasharray="3 3"
            />
          )}
        </>
      )}

      {isAnime && (
        <>
          <g fill="#ffffff" opacity={k === "cel" ? 0.92 : 0.72}>
            <circle cx="62" cy="40" r="18" />
            <circle cx="82" cy="36" r="22" />
            <circle cx="104" cy="42" r="16" />
            <circle cx="182" cy="32" r="15" />
          </g>
          <path
            d="M0 90 Q60 76 132 88 T240 82 V135 H0 Z"
            fill={far}
            stroke={k === "cel" ? near : "none"}
            strokeWidth="1"
          />
          <path
            d="M0 104 Q90 92 185 106 T240 102 V135 H0 Z"
            fill={mid}
            stroke={k === "cel" ? near : "none"}
            strokeWidth="1"
          />
          {k === "book" && (
            <g transform="translate(152 72)">
              <rect
                x="0"
                y="12"
                width="32"
                height="22"
                rx="3"
                fill={low}
                stroke={near}
                strokeWidth="1.2"
              />
              <path
                d="M-4 14 L16 -2 L36 14 Z"
                fill={accent}
                stroke={near}
                strokeWidth="1.2"
              />
              <rect x="11" y="21" width="9" height="13" rx="2" fill={near} />
            </g>
          )}
          {k === "anim3d" && (
            <ellipse
              cx="165"
              cy="96"
              rx="34"
              ry="12"
              fill={accent}
              opacity="0.45"
              filter={`url(#${id}b)`}
            />
          )}
        </>
      )}

      {!isLive && !isAnime && (
        <>
          <circle
            cx="172"
            cy="36"
            r={k === "folk" ? 22 : 16}
            fill={isMono ? "#888" : accent}
            opacity={k === "water" ? 0.75 : 0.92}
          />
          <g
            filter={
              k === "water" || k === "ink" || k === "pastel"
                ? `url(#${id}b)`
                : undefined
            }
          >
            <path d="M-5 86 Q55 46 118 72 T245 62 V135 H-5 Z" fill={far} />
            <path d="M-5 102 Q75 82 156 96 T245 88 V135 H-5 Z" fill={mid} />
          </g>
          <path
            d={`M-5 ${96 - energy * 5} Q85 112 245 104 V135 H-5 Z`}
            fill={near}
            stroke={
              k === "wood" || k === "mono" || k === "folk" ? near : "none"
            }
          />
          {(k === "oil" || k === "mono" || k === "wood" || k === "pastel") &&
            Array.from({ length: 48 }, (_, i) => (
              <path
                key={i}
                stroke={i % 2 ? low : near}
                opacity={isMono ? 0.35 : 0.28}
                strokeWidth={k === "oil" ? 2.4 : 1.1}
                d={`M${(i * 41) % 240} ${(i * 29) % 135} l${k === "wood" ? 12 : 7} -3`}
              />
            ))}
        </>
      )}

      {/* Subject framing indicator (only when subject !== 4) */}
      {subject < 3 && (
        <g
          transform={
            subject === 2
              ? "translate(115 122) scale(2.1)"
              : subject === 1
                ? "translate(86 106) scale(0.5)"
                : "translate(94 112) scale(0.95)"
          }
          opacity="0.88"
        >
          <circle cy="-24" r="4" fill={near} />
          <path d="M-4 -19 L-7 -2 H7 L4 -19 Z" fill={isMono ? mid : accent} />
        </g>
      )}
      {subject === 3 && (
        <g transform="translate(118 96)">
          <circle r="16" fill={accent} opacity="0.85" />
          <circle r="7" fill={low} />
        </g>
      )}
    </svg>
  );
}

function StylePreview({
  style,
  subject,
  energy,
  large = false,
}: {
  style: VisualStyle;
  subject?: number;
  energy?: number;
  large?: boolean;
}) {
  // 0: primary (./style-previews/<id>.webp for Electron & Vite),
  // 1: root standalone HTML fallback (./dist/style-previews/<id>.webp),
  // 2: SVG composition fallback with "구도 예시" badge
  const [stageById, setStageById] = useState<Record<string, number>>({});
  const stage = stageById[style.id] ?? 0;
  const src =
    stage === 0
      ? location.protocol === "file:" &&
        /NUNI-Studio-v2-.*\.html$/i.test(location.pathname)
        ? "./public/style-previews/" + style.id + ".webp"
        : style.previewAsset
      : `./dist/style-previews/${style.id}.webp`;
  return (
    <div className={"stylePreviewBox" + (large ? " large" : "")}>
      {stage < 2 ? (
        <img
          key={style.id + "-" + stage}
          src={src}
          alt={style.name}
          onError={() =>
            setStageById((m) => ({ ...m, [style.id]: (m[style.id] ?? 0) + 1 }))
          }
        />
      ) : (
        <>
          <FallbackArt style={style} subject={subject} energy={energy} />
          <em className="exampleBadge">구도 예시</em>
        </>
      )}
    </div>
  );
}

export function ArtPicker({
  value,
  apply,
  existing,
  contextText = "",
}: {
  value?: Art;
  apply: (v?: Art) => void;
  existing: boolean;
  contextText?: string;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const initialDraft = (): Art =>
    value ?? {
      id: "cinema",
      subject: 0,
      energy: 1,
      tone: "auto",
      light: "auto",
      camera: "auto",
    };
  const [draft, set] = useState<Art>(initialDraft);
  const [showDetail, setShowDetail] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [showAssets, setShowAssets] = useState(false);
  const [previewTarget, setPreviewTarget] =
    useState<PromptTarget>("text-to-video");
  const [copied, setCopied] = useState("");

  const selected = styleById(draft.id) ?? STYLES[1];
  const recs = useMemo(() => recommendStyles(contextText), [contextText]);

  function open(id?: string) {
    const start = initialDraft();
    set(start);
    if (id) pickStyle(id);
    setShowAssets(false);
    setCopied("");
    box.current?.showModal();
  }

  function cancel() {
    set(initialDraft());
    box.current?.close();
  }

  function finish(a?: Art) {
    const next = a ? { ...a, v: 2 as const } : undefined;
    if (
      (next && artKey(next)) !== (value && artKey(value)) ||
      next?.v !== value?.v
    )
      apply(next);
    box.current?.close();
  }

  function pickStyle(id: string) {
    const st = styleById(id);
    set((prev) => ({
      ...prev,
      id,
      tone: st?.monochrome
        ? "bw"
        : prev.tone === "bw" && !st?.monochrome
          ? "auto"
          : prev.tone,
    }));
  }

  async function copyPreviewPrompts() {
    const text = previewPromptsList()
      .map(
        (x, i) => `${i + 1}. [${x.id}] ${x.name} (${x.assetPath})\n${x.prompt}`,
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("18종 대표 이미지 프롬프트를 복사했습니다.");
    } catch {
      setCopied("복사가 차단되었습니다. 아래 목록에서 직접 복사하세요.");
    }
  }

  return (
    <>
      <div className="visualChoice">
        <div className="visualHeading">
          <h2>
            전체 장면의 화풍 <small>비교 예시</small>
          </h2>
          <button className="galleryLink" onClick={() => open()}>
            영상 스타일 갤러리 <span>18종 ›</span>
          </button>
        </div>
        <p>
          {value
            ? "적용 중 · " +
              (styleById(value.id)?.name ?? value.id) +
              " · " +
              subjects[value.subject][0] +
              " · " +
              energies[value.energy][0]
            : "추천 예시를 누른 뒤 갤러리에서 ‘스타일 적용’을 선택하세요."}
        </p>
        <div className="visualSamples" aria-label="화풍 비교용 예시 이미지">
          {Array.from(
            new Set([...(value ? [value.id] : []), ...recs.map((r) => r.id)]),
          )
            .slice(0, 3)
            .map((id) => {
              const st = styleById(id);
              if (!st) return null;
              return (
                <button
                  key={id}
                  title={st.summary}
                  aria-label={st.name + " 스타일 살펴보기"}
                  className={id === value?.id ? "appliedLook" : ""}
                  onClick={() => open(id)}
                >
                  <StylePreview style={st} />
                  <span>
                    {id === value?.id ? "✓ " : ""}
                    {st.name}
                  </span>
                </button>
              );
            })}
        </div>
      </div>
      <dialog
        ref={box}
        className="artWindow"
        aria-label="영상 스타일 갤러리"
        onCancel={(e) => {
          e.preventDefault();
          cancel();
        }}
      >
        <div className="artTop">
          <div className="artTopLeft">
            <h2>영상 스타일 갤러리 (18종)</h2>
          </div>
          <div className="inlineBtns">
            <button onClick={() => setShowAssets((v) => !v)}>
              {showAssets ? "갤러리로 돌아가기" : "대표 이미지 안내"}
            </button>
            <button onClick={cancel}>취소</button>
          </div>
        </div>

        <div className="artBody">
          <div className="artLeftPane">
            {showAssets ? (
              <div className="assetPromptPane">
                <div className="row">
                  <strong>18종 대표 이미지 교체 경로 및 생성 프롬프트</strong>
                  <button onClick={copyPreviewPrompts}>
                    전체 프롬프트 복사
                  </button>
                </div>
                <small>
                  <code>public/style-previews/&lt;id&gt;.webp</code> 경로에
                  이미지를 넣으면 카드와 확대 미리보기에 자동 적용됩니다.
                  {copied && ` · ${copied}`}
                </small>
                <div className="assetPromptList">
                  {previewPromptsList().map((x, i) => (
                    <div key={x.id} className="assetPromptRow">
                      <b>
                        {i + 1}. {x.name} ({x.id})
                      </b>
                      <small>{x.assetPath}</small>
                      <p>{x.prompt}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="recStrip" aria-label="자동 추천 스타일">
                  <strong>자동 추천</strong>
                  <div className="recList">
                    {recs.map((r) => (
                      <button
                        key={r.id}
                        className={draft.id === r.id ? "active" : ""}
                        onClick={() => pickStyle(r.id)}
                        title={r.reason}
                      >
                        <b>{r.name}</b>
                        <small>{r.reason}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="artSectionLabel">
                  기본 스타일 · 실사 / 회화 / 애니메이션 (12)
                </div>
                <div className="artGrid">
                  {MAIN_STYLES.map((st) => (
                    <button
                      key={st.id}
                      aria-pressed={draft.id === st.id}
                      onClick={() => pickStyle(st.id)}
                    >
                      <StylePreview style={st} />
                      <span>{st.name}</span>
                    </button>
                  ))}
                </div>
                <div className="artSectionLabel">추가 스타일 (6)</div>
                <div className="artGrid">
                  {EXTRA_STYLES.map((st) => (
                    <button
                      key={st.id}
                      aria-pressed={draft.id === st.id}
                      onClick={() => pickStyle(st.id)}
                    >
                      <StylePreview style={st} />
                      <span>{st.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="artSettings">
            <StylePreview
              style={selected}
              subject={draft.subject}
              energy={draft.energy}
              large
            />
            <div className="styleMeta">
              <strong>{selected.name}</strong>
              <small>{selected.summary}</small>
            </div>

            <label>
              화면 구성
              <select
                aria-label="화면 구성"
                value={draft.subject}
                onChange={(e) => set({ ...draft, subject: +e.target.value })}
              >
                {subjects.map(([name], i) => (
                  <option key={i} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <strong>역동성</strong>
            <div className="energy">
              {energies.map(([name], i) => (
                <button
                  key={name}
                  aria-pressed={draft.energy === i}
                  onClick={() => set({ ...draft, energy: i })}
                >
                  {name}
                </button>
              ))}
            </div>

            <details
              open={showDetail}
              onToggle={(e) => setShowDetail(e.currentTarget.open)}
            >
              <summary>세부 연출 (색감 · 조명 · 카메라)</summary>
              <div className="detailGroup">
                <label>
                  색감
                  <select
                    aria-label="색감"
                    value={selected.monochrome ? "bw" : (draft.tone ?? "auto")}
                    disabled={!!selected.monochrome}
                    onChange={(e) =>
                      set({ ...draft, tone: e.target.value as ToneOpt })
                    }
                  >
                    {TONES.map((t) => (
                      <option
                        key={t.id}
                        value={t.id}
                        disabled={!!selected.monochrome && t.id !== "bw"}
                      >
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                {selected.monochrome && (
                  <small className="monoNote">
                    흑백 드로잉에서는 유채색 지시가 비활성화됩니다.
                  </small>
                )}
                <label>
                  조명
                  <select
                    aria-label="조명"
                    value={draft.light ?? "auto"}
                    onChange={(e) =>
                      set({ ...draft, light: e.target.value as LightOpt })
                    }
                  >
                    {LIGHTS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  카메라
                  <select
                    aria-label="카메라"
                    value={draft.camera ?? "auto"}
                    onChange={(e) =>
                      set({ ...draft, camera: e.target.value as CameraOpt })
                    }
                  >
                    {CAMERAS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>

            <details
              open={showPrompt}
              onToggle={(e) => setShowPrompt(e.currentTarget.open)}
            >
              <summary>실제 전달문 보기</summary>
              <div className="targetSwitch">
                {(
                  [
                    ["storyboard", "스토리보드"],
                    ["still-image", "정지 이미지"],
                    ["text-to-video", "텍스트→영상"],
                    ["ref-to-video", "기준→영상"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    aria-pressed={previewTarget === k}
                    onClick={() => setPreviewTarget(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <p>{assemblePrompt(draft, previewTarget)}</p>
            </details>
          </div>
        </div>

        <div className="artFoot">
          <button disabled={!value} onClick={() => finish()}>
            선택 해제
          </button>
          <small>
            {existing
              ? "변경하면 장면 재확정과 기존 미디어 검토가 필요합니다."
              : "현재 테이크의 모든 장면에 적용합니다."}
          </small>
          <button className="primary" onClick={() => finish(draft)}>
            스타일 적용
          </button>
        </div>
      </dialog>
    </>
  );
}
