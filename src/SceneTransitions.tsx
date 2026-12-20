import { WeatherLayer } from "./WeatherPanel";
import type { Weather } from "./weather.ts";
import { useState, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  joins,
  straight,
  transitionAt,
  emptyTransitions,
  type Join,
  type Transitions,
} from "./transitions.ts";
import { videoAt, type sequence } from "./timeline.ts";
import { motion, atmosphere } from "./effects.ts";
import "./sceneTransitions.css";
type Rows = ReturnType<typeof sequence>;
function frames(r: Rows[number], last: boolean) {
  return (
    (last ? Math.ceil(r.end * 0.03) : Math.round(r.end * 0.03)) -
    Math.round(r.start * 0.03)
  );
}
const masks = new Map<number, string>();
function noise(f: number) {
  const q = Math.round(60 * f);
  if (!masks.has(q)) {
    const el = document.createElement("canvas");
    el.width = el.height = 96;
    const ctx = el.getContext("2d")!;
    const pixels = ctx.createImageData(96, 96);
    let seed = 17;
    for (let i = 3; i < pixels.data.length; i += 4) {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0;
      pixels.data[i] = (seed >>> 0) / 4294967296 >= q / 60 ? 255 : 0;
    }
    ctx.putImageData(pixels, 0, 0);
    masks.set(q, "url(" + el.toDataURL() + ")");
  }
  return masks.get(q);
}
function LastFrame({
  row,
  videoUrls,
}: {
  row: Rows[number];
  videoUrls?: Map<string, string>;
}) {
  const a = row.asset,
    cut = row.cut;
  if (!a) return null;
  const length = (row.end - row.start) / 1000;
  if (a.kind === "video") {
    const frame = videoAt(
      Math.max(0, length - 1 / 30),
      length,
      a.seconds,
      cut.mode,
    );
    return (
      <video
        key={a.id}
        muted
        playsInline
        preload="auto"
        src={videoUrls?.get(a.id) ?? a.data}
        style={{ objectFit: cut.fit }}
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = frame.time;
        }}
      />
    );
  }
  return (
    <img
      alt=""
      src={a.data}
      style={{
        objectFit: cut.fit,
        transform: motion(cut.move, 1, cut),
        filter: atmosphere(cut, 1),
      }}
    />
  );
}
export function TransitionOverlay({
  rows,
  index,
  time,
  settings,
  weather,
  ratio,
  videoUrls,
}: {
  weather?: Record<string, Weather>;
  ratio: string;
  rows: Rows;
  index: number;
  time: number;
  settings?: Transitions;
  videoUrls?: Map<string, string>;
}) {
  if (!settings) return null;
  const r = rows[index],
    last = index === rows.length - 1,
    count = frames(r, last);
  const { intro, outro, kind, overlap } = transitionAt(
    settings,
    r.key,
    index,
    last,
    count,
  );
  const n = Math.max(0, time * 0.03 - Math.round(r.start * 0.03));
  const black =
    intro && n < intro
      ? 1 - n / intro
      : outro
        ? Math.max(0, 1 - (count - 1 - n) / outro)
        : 0;
  if (black > 0)
    return (
      <div
        className="joinLayer"
        style={{ background: "black", opacity: Math.min(1, black) }}
      />
    );
  if (!overlap || n >= overlap || !rows[index - 1]?.asset || !r.asset)
    return null;
  const f = n / overlap,
    style: CSSProperties = {};
  const dip = kind === "fadeblack" || kind === "fadewhite";
  if (kind === "fade") style.opacity = 1 - f;
  if (kind === "wipeleft") style.clipPath = "inset(0 " + 100 * f + "% 0 0)";
  if (kind === "wiperight") style.clipPath = "inset(0 0 0 " + 100 * f + "%)";
  if (kind === "dissolve") style.maskImage = noise(f);
  return (
    <>
      {(!dip || f < 0.5) && (
        <div className="joinLayer" style={style}>
          <LastFrame row={rows[index - 1]} videoUrls={videoUrls} />
          {weather?.[rows[index - 1].key] && (
            <WeatherLayer
              ratio={ratio}
              effect={weather[rows[index - 1].key]}
              index={index - 1}
              seconds={Math.max(0, frames(rows[index - 1], false) - 1) / 30}
            />
          )}
        </div>
      )}
      {dip && (
        <div
          className="joinLayer"
          style={{
            background: kind === "fadeblack" ? "black" : "white",
            opacity: 1 - Math.abs(2 * f - 1),
          }}
        />
      )}
    </>
  );
}
function Duration({
  value,
  name,
  set,
  off = false,
}: {
  value: number;
  name: string;
  set: (v: number) => void;
  off?: boolean;
}) {
  return (
    <label className="joinDuration">
      {name}
      <input
        type="range"
        aria-label={name}
        min={off ? 0 : 100}
        max={3000}
        step={100}
        value={value}
        onChange={(e) => set(+e.target.value)}
      />
      <output>{value ? (value / 1000).toFixed(1) + "초" : "없음"}</output>
    </label>
  );
}
function Kind({
  value,
  name,
  set,
}: {
  value: Join["kind"];
  name: string;
  set: (v: Join["kind"]) => void;
}) {
  return (
    <select
      aria-label={name}
      value={value}
      onChange={(e) => set(e.target.value as Join["kind"])}
    >
      {Object.entries(joins).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  );
}
export function SceneTransitions({
  rows,
  settings,
  index,
  pause,
  apply,
}: {
  rows: Rows;
  settings?: Transitions;
  index: number;
  pause: () => void;
  apply: (s: Transitions, preview?: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, edit] = useState(emptyTransitions),
    [all, setAll] = useState<Join>({ kind: "fade", ms: 500 });
  function save(ms?: number) {
    dialog.current?.close();
    apply(draft, ms);
  }
  function set(key: string, v: Join) {
    edit({ ...draft, entries: { ...draft.entries, [key]: v } });
  }
  function open() {
    pause();
    edit(settings ?? emptyTransitions());
    dialog.current!.showModal();
    requestAnimationFrame(() =>
      dialog.current
        ?.querySelector("[data-active=true]")
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <>
      <button className="joinLaunch" onClick={open}>
        장면 전환
      </button>
      {createPortal(
        <dialog className="joinWindow" aria-label="장면 전환" ref={dialog}>
          <div className="joinTop">
            <h2>장면 전환</h2>
            <button onClick={() => dialog.current?.close()}>취소</button>
          </div>
          <div className="joinBody">
            <div className="joinRow">
              <Duration
                name="시작 페이드 인"
                value={draft.intro}
                off
                set={(intro) => edit({ ...draft, intro })}
              />
              <button onClick={() => save(0)}>시작부터 재생</button>
            </div>
            {rows.length > 1 && (
              <div className="joinRow joinAll">
                <b>모든 경계</b>
                <Kind
                  name="일괄 전환"
                  value={all.kind}
                  set={(kind) => setAll({ ...all, kind })}
                />
                <Duration
                  name="일괄 길이"
                  value={all.ms}
                  set={(ms) => setAll({ ...all, ms })}
                />
                <button
                  onClick={() =>
                    edit({
                      ...draft,
                      entries: Object.fromEntries(
                        rows.slice(1).map((r) => [r.key, all]),
                      ),
                    })
                  }
                >
                  목록에 일괄 지정
                </button>
              </div>
            )}
            {rows.map((r, i) => {
              if (!i) return null;
              const v = draft.entries[r.key] ?? straight;
              const actual = transitionAt(
                draft,
                r.key,
                i,
                false,
                frames(r, i === rows.length - 1),
              ).overlap;
              return (
                <div className="joinRow" data-active={index === i} key={r.key}>
                  <div className="joinTitle">
                    <b>
                      {rows[i - 1].id} → {r.id}
                    </b>
                    <small title={r.title}>{r.title}</small>
                  </div>
                  <Kind
                    name={r.id + " 전환"}
                    value={v.kind}
                    set={(kind) => set(r.key, { ...v, kind })}
                  />
                  {v.kind !== "cut" ? (
                    <Duration
                      name={r.id + " 길이"}
                      value={v.ms}
                      set={(ms) => set(r.key, { ...v, ms })}
                    />
                  ) : (
                    <small>겹침 없음</small>
                  )}
                  {v.kind !== "cut" && actual < Math.round(v.ms * 0.03) && (
                    <small>실제 {(actual / 30).toFixed(2)}초</small>
                  )}
                  <button
                    aria-label={r.id + " 적용 후 재생"}
                    onClick={() => save(Math.max(0, r.start - 600))}
                  >
                    적용 후 재생
                  </button>
                </div>
              );
            })}
            <div className="joinRow">
              <Duration
                name="끝 페이드 아웃"
                value={draft.outro}
                off
                set={(outro) => edit({ ...draft, outro })}
              />
              <button
                onClick={() =>
                  save(
                    Math.max(0, rows[rows.length - 1].end - draft.outro - 1000),
                  )
                }
              >
                끝부분 재생
              </button>
            </div>
          </div>
          <div className="joinBottom">
            <button onClick={() => edit(emptyTransitions())}>
              모두 초기화
            </button>
            <small>
              새 장면 시작부터 앞 장면의 마지막 화면을 겹칩니다. 최대 길이는
              해당 장면의 절반입니다.
              <br />
              재생 버튼은 설정을 적용합니다. 낭송과 자막 시간은 유지됩니다.
            </small>
            <button className="primary" onClick={() => save()}>
              전환 적용
            </button>
          </div>
        </dialog>,
        document.getElementById("root")!,
      )}
    </>
  );
}
