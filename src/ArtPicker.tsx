import { useState, useRef, useId } from "react";
import { type Art, looks, subjects, energies, artText, artKey } from "./art.ts";
import "./gallery.css";

function Sample({
  look,
  subject = 4,
  energy = 1,
}: {
  look: string[];
  subject?: number;
  energy?: number;
}) {
  const id = useId(),
    [kind, , , palette] = look,
    [sky, low, far, mid, near, accent] = palette.split(" ").map((v) => "#" + v);
  const line = ["wood", "mono", "folk", "cel"].includes(kind);
  const soft = ["water", "pastel", "ink"].includes(kind);
  const rough = [
    "oil",
    "mono",
    "wood",
    "pastel",
    "book",
    "film",
    "night",
  ].includes(kind);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 120"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id} x2="0%" y2="100%">
          <stop stopColor={sky} />
          <stop offset="80%" stopColor={low} />
        </linearGradient>
        <filter id={id + "s"}>
          <feGaussianBlur stdDeviation={kind === "ink" ? 1.6 : 1} />
        </filter>
      </defs>
      <rect width="240" height="120" fill={"url(#" + id + ")"} />
      <circle
        cx="161"
        cy="35"
        r={kind === "folk" ? 24 : 16}
        fill={
          kind === "night"
            ? accent
            : kind === "ink" || kind === "wood" || kind === "folk"
              ? accent
              : "#fff7de"
        }
      />
      <g
        stroke={line ? near : "none"}
        strokeWidth=".8"
        style={{
          filter:
            kind === "paper" ? "drop-shadow(0 -2px 2px #56254760)" : undefined,
        }}
      >
        <g filter={soft ? "url(#" + id + "s)" : undefined}>
          <path
            fill={far}
            d="M-5 70L42 38 69 53 115 24 168 61 204 47 245 65V98H-5Z"
          />
          <path
            fill={mid}
            d="M-5 55 Q35 48 98 75 Q154 67 185 58 L219 39 250 49V98H-5Z"
          />
        </g>
        <path fill={low} d="M0 77H240V120H0Z" />
        <path
          fill={near}
          d={
            "M-5 " +
            (68 - energy * 9) +
            " Q60 91 146 95 L65 104 175 124H-5Z M245 67L159 85 245 90Z"
          }
        />
      </g>
      {Array.from({ length: 14 }, (_, i) => (
        <path
          key={i}
          stroke={i % 2 ? far : mid}
          opacity=".65"
          d={`M${95 + ((i * 47) % 130)} ${79 + ((i * 7) % 40)}h${6 + (i % 7)}`}
        />
      ))}
      {rough &&
        Array.from({ length: 180 }, (_, i) => (
          <path
            key={i}
            stroke={i % 2 ? low : near}
            opacity={kind === "film" ? 0.12 : 0.35}
            strokeWidth={kind === "oil" ? 2 : 1}
            d={`M${(i * 37) % 241} ${(i * i * 43 + i * 17) % 121}l${["film", "night"].includes(kind) ? 1 : 6} -2`}
          />
        ))}
      <path
        d="M29 109 Q42 61 19 18 M33 59 Q56 27 92 29 M30 45 L2 29"
        fill="none"
        stroke={near}
        strokeWidth="4"
      />
      {Array.from({ length: 52 }, (_, i) => (
        <circle
          key={i}
          cx={((i * 67) % 101) - 6}
          cy={((i * 31) % 34) + 4}
          r={3 + (i % 6)}
          fill={i % 4 ? accent : mid}
          opacity={soft ? 0.5 : 0.93}
        />
      ))}
      {subject < 3 && (
        <g
          transform={
            subject === 2
              ? "translate(111 109) scale(2.6)"
              : subject === 1
                ? "translate(86 95) scale(.45)"
                : "translate(90 98)"
          }
        >
          <circle cy="-25" r="4" fill={near} />
          <path d="M-3 -21L-7 -3H7L3 -21Z" fill={accent} />
          <path d="M-3 -3V1M3 -3V1" stroke={near} strokeWidth="2" />
        </g>
      )}
      {subject === 3 && (
        <g transform="translate(95 86)">
          <path d="M0 0L-15 -60" stroke={near} strokeWidth="4" />
          {[0, 72, 144, 216, 288].map((x) => (
            <ellipse
              key={x}
              rx="11"
              ry="18"
              cy="-14"
              transform={"rotate(" + x + ")"}
              fill={accent}
            />
          ))}
          <circle r="7" fill={low} />
        </g>
      )}
    </svg>
  );
}
export function ArtPicker({
  value,
  apply,
  existing,
}: {
  value?: Art;
  apply: (v?: Art) => void;
  existing: boolean;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState<Art>({ id: "water", subject: 0, energy: 1 });
  const selected = looks.find((l) => l[0] === draft.id)!;
  function finish(a?: Art) {
    if ((a && artKey(a)) !== (value && artKey(value))) apply(a);
    box.current?.close();
  }
  return (
    <>
      <button
        onClick={() => {
          set(value ?? { id: "water", subject: 0, energy: 1 });
          box.current?.showModal();
        }}
      >
        화풍 갤러리
      </button>
      <dialog ref={box} className="artWindow" aria-label="화풍 갤러리">
        <div className="artTop">
          <h2>화풍 갤러리</h2>
          <button onClick={() => box.current?.close()}>취소</button>
        </div>
        <div className="artBody">
          <div className="artGrid">
            {looks.map((l) => (
              <button
                key={l[0]}
                aria-pressed={draft.id === l[0]}
                onClick={() => set({ ...draft, id: l[0] })}
              >
                <Sample look={l} />
                <span>{l[1]}</span>
              </button>
            ))}
          </div>
          <div className="artSettings">
            <Sample
              look={selected}
              subject={draft.subject}
              energy={draft.energy}
            />
            <small>구도·색감 예시 · 실제 생성 결과와 다를 수 있습니다.</small>
            <label>
              화면 구성
              <select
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
            <strong>AI에 전달할 연출 지침</strong>
            <p>{artText(draft)}</p>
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
            화풍 적용
          </button>
        </div>
      </dialog>
    </>
  );
}
