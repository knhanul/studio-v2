import { memo, useState, useRef, useLayoutEffect } from "react";
import type { Mix, sequence } from "./timeline.ts";
import { beds, ambiences, plain } from "./sound.ts";
import { clock, type Take } from "./model.ts";
type Rows = ReturnType<typeof sequence>;
type Row = Rows[number];
const Wave = memo(({ peaks }: { peaks: number[] }) => (
  <svg
    className="tlWave"
    viewBox={"0 0 " + peaks.length + " 100"}
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {peaks.map((v, i) => (
      <rect key={i} x={i} y={49 - v * 48} width=".75" height={2 + 96 * v} />
    ))}
  </svg>
));
const Thumb = memo(({ asset }: { asset: Row["asset"] }) =>
  asset?.kind === "video" ? (
    <video
      muted
      playsInline
      preload="metadata"
      src={asset.data}
      onLoadedMetadata={(e) => {
        const el = e.currentTarget;
        el.currentTime = Math.min(0.1, el.duration / 2);
      }}
    />
  ) : asset ? (
    <img loading="lazy" alt="" draggable={false} src={asset.data} />
  ) : null,
);
type Props = {
  rows: Rows;
  mix: Mix;
  t: Take;
  time: number;
  total: number;
  active: number;
  seek: (ms: number) => void;
  pause: () => void;
  move: (r: Row, start: number) => void;
  zoom: number;
  mute: number;
  silence: (n: number) => void;
  bg?: string;
  length: number;
};
export function TrackEditor({
  rows,
  mix,
  t,
  time,
  total,
  active,
  seek,
  pause,
  move,
  zoom,
  mute,
  silence,
  bg,
  length,
}: Props) {
  const scroll = useRef<HTMLDivElement>(null),
    tracks = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    i: number;
    start: number;
    offset: number;
    ptr: number;
  } | null>(null);
  const pct = (v: number) => (v / total) * 100 + "%";
  const position = (x: number) => {
    const bounds = tracks.current!.getBoundingClientRect();
    return Math.round(((x - bounds.left) * total) / bounds.width);
  };
  const starts = rows.map((r, i) => (drag?.i === i ? drag.start : r.start));
  const width = (i: number) => pct((starts[i + 1] ?? total) - starts[i]);
  const [panelWidth, setPanelWidth] = useState(700);
  useLayoutEffect(() => {
    const obs = new ResizeObserver(([entry]) =>
      setPanelWidth(entry.contentRect.width),
    );
    obs.observe(scroll.current!);
    return () => obs.disconnect();
  }, []);
  const rough = (total * 78) / Math.max(1, panelWidth * zoom);
  const step =
    [
      100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000,
      300000, 600000, 1200000, 3600000,
    ].find((x) => x >= rough) ?? Math.ceil(rough / 60000) * 60000;
  const lastZoom = useRef(zoom);
  useLayoutEffect(() => {
    const e = scroll.current!;
    const x = (time / total) * tracks.current!.clientWidth;
    if (
      lastZoom.current !== zoom ||
      x < e.scrollLeft ||
      x > e.scrollLeft + e.clientWidth - 1
    )
      e.scrollLeft = Math.max(0, x - e.clientWidth * 0.38);
    lastZoom.current = zoom;
  }, [time, total, zoom]);
  function bound(r: Row, n: number) {
    const j = rows.indexOf(r);
    const min = Math.max(r.min, rows[j - 1].start + 34);
    const max = Math.min(r.max, r.end - 34);
    return max < min ? r.start : Math.max(min, Math.min(max, Math.round(n)));
  }
  function resize(e: React.PointerEvent<HTMLDivElement>, finish: boolean) {
    if (!drag || e.pointerId !== drag.ptr) return;
    const r = rows[drag.i],
      start = bound(r, position(e.clientX) + drag.offset);
    if (finish) {
      setDrag(null);
      if (start !== r.start) move(r, start);
    } else setDrag({ ...drag, start });
  }
  const layers = rows.map((r) => mix.sound?.scenes[r.key] ?? plain());
  return (
    <div className="laneGrid">
      <div className="laneLabels">
        <b>시간</b>
        <b>장면</b>
        <b>자막</b>
        {["낭송", "음악", "환경음"].map((label, j) => {
          const bit = 1 << j;
          return (
            <button
              key={bit}
              className={mute & bit ? "silenced" : ""}
              aria-label={label + " 미리듣기 음소거"}
              aria-pressed={!!(mute & bit)}
              title={label + " 미리듣기만 켜기/끄기 · 출력에는 영향 없음"}
              onClick={() => silence(mute ^ bit)}
            >
              {label}
              <span>{mute & bit ? "×" : "♪"}</span>
            </button>
          );
        })}
      </div>
      <div ref={scroll} className="tlScroll">
        <div
          className="tlTracks"
          ref={tracks}
          style={{
            width: zoom * 100 + "%",
            minWidth: 240,
          }}
        >
          <button
            className="timeRuler"
            aria-label="시간 눈금"
            onClick={(e) => seek(position(e.clientX))}
          >
            {Array.from({ length: Math.ceil(total / step) }, (_, i) => (
              <span key={i} style={{ left: pct(i * step) }}>
                {clock((i * step) / 1000).slice(0, step < 1000 ? -2 : -4)}
              </span>
            ))}
          </button>
          <div className="tlShots">
            {rows.map((r, j) => (
              <button
                key={r.key}
                title={r.title + " · " + clock(starts[j] / 1000)}
                className={j === active ? "chosen" : ""}
                style={{ width: width(j) }}
                onClick={() => seek(r.start)}
              >
                <Thumb asset={r.asset} />
                <span>
                  <b>
                    {r.id}
                    {r.asset?.kind === "video" ? " ▶" : ""}
                    {r.note ? " · 확인" : ""}
                    {j > 0 &&
                    mix.transitions?.entries[r.key] &&
                    mix.transitions.entries[r.key].kind !== "cut"
                      ? " ◩"
                      : ""}
                  </b>
                  <small>
                    {((starts[j + 1] ?? total) - starts[j]) / 1000}초
                  </small>
                </span>
              </button>
            ))}
          </div>
          {rows.map(
            (r, j) =>
              j > 0 && (
                <div
                  key={r.key}
                  className="cutGrip"
                  role="slider"
                  aria-label={r.id + " 시작 경계"}
                  aria-valuemin={r.min}
                  aria-valuemax={r.max}
                  aria-valuenow={starts[j]}
                  aria-valuetext={clock(starts[j] / 1000)}
                  title={r.id + " 시작 · 드래그 또는 ← → 0.1초"}
                  tabIndex={0}
                  style={{ left: pct(starts[j]) }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setDrag(null);
                      return;
                    }
                    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                    e.preventDefault();
                    const start = bound(
                      r,
                      r.start + (e.key === "ArrowRight" ? 100 : -100),
                    );
                    if (start !== r.start) move(r, start);
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || !e.isPrimary) return;
                    pause();
                    e.currentTarget.focus();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag({
                      i: j,
                      start: r.start,
                      offset: r.start - position(e.clientX),
                      ptr: e.pointerId,
                    });
                  }}
                  onPointerMove={(e) => resize(e, false)}
                  onPointerUp={(e) => resize(e, true)}
                  onLostPointerCapture={() => setDrag(null)}
                  onPointerCancel={() => setDrag(null)}
                >
                  {drag?.i === j && (
                    <output
                      style={{ left: drag.start > total * 0.75 ? -76 : 6 }}
                    >
                      {clock(drag.start / 1000)}
                    </output>
                  )}
                </div>
              ),
          )}
          <div className="tlCues">
            {!t.omitCaptions &&
              t.cues.map((c, j) => {
                if (c.start === null || c.end === null) return null;
                const isCur = time >= c.start * 1000 && time < c.end * 1000;
                return (
                  <button
                    key={j}
                    className={isCur ? "activeCue" : ""}
                    title={(j + 1) + "행 (" + clock(c.start) + "–" + clock(c.end) + "): " + c.text}
                    style={{
                      left: pct(c.start * 1000),
                      width: pct((c.end - c.start) * 1000),
                    }}
                    onClick={() => seek(Math.round(c.start! * 1000))}
                  >
                    {c.text}
                  </button>
                );
              })}
          </div>
          <button
            className="tlAudio"
            aria-label="낭송 파형"
            style={{ opacity: mute & 1 ? 0.35 : 1 }}
            onClick={(e) => seek(position(e.clientX))}
          >
            <Wave peaks={t.peaks} />
          </button>
          {[false, true].map((env) => (
            <div
              key={String(env)}
              className={env ? "bedRow envRow" : "bedRow"}
              style={{ opacity: mute & (env ? 4 : 2) ? 0.4 : 1 }}
            >
              {layers.map((l, i) => {
                const name = env
                  ? ambiences[l.ambient]
                  : l.bed === "main"
                    ? (bg ?? "없음")
                    : beds[l.bed];
                const level = env
                  ? l.amount
                  : Math.round((l.level * mix.volume) / 100);
                const empty = env
                  ? l.ambient === "none"
                  : l.bed === "none" ||
                    (l.bed === "main" &&
                      (!bg || (!mix.repeat && starts[i] >= length * 1000)));
                const label = empty ? "—" : name + " · " + level + "%";
                return (
                  <button
                    key={rows[i].key}
                    style={{ width: width(i) }}
                    className={empty ? "unused" : ""}
                    title={label}
                    onClick={() => seek(rows[i].start)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="tlHead" style={{ left: pct(time) }} />
        </div>
      </div>
    </div>
  );
}
