import { useEffect, useRef, useState, useLayoutEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  weatherNames,
  weatherSize,
  preset,
  paintWeather,
  type Weather,
} from "./weather.ts";
import { type sequence, videoAt } from "./timeline.ts";
import { atmosphere, motion } from "./effects.ts";
import "./weatherPanel.css";
type Rows = ReturnType<typeof sequence>;
type Layers = Record<string, Weather>;
export function WeatherLayer({
  effect,
  ratio,
  seconds,
  index,
}: {
  effect: Weather;
  ratio: string;
  seconds: number;
  index: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [a, b] = ratio.split(":").map(Number);
  const [w, h] = weatherSize(a, b, effect);
  const frame = Math.max(0, Math.floor(seconds * 30 + 0.0001));
  const image = useMemo(() => new ImageData(w, h), [w, h]);
  useLayoutEffect(() => {
    paintWeather(image.data, w, h, effect, frame / 30, index + 1);
    canvas.current?.getContext("2d")?.putImageData(image, 0, 0);
  }, [image, frame, effect, w, h, index]);
  return (
    <canvas
      ref={canvas}
      className="weatherLayer"
      data-kind={effect.kind}
      aria-hidden="true"
      width={w}
      height={h}
    />
  );
}
export function Sample({
  previewLabel,
  overlay,
  row,
  effect,
  ratio,
  index,
}: {
  previewLabel?: string;
  overlay?: (ms: number) => React.ReactNode;
  row: Rows[number];
  effect?: Weather;
  ratio: string;
  index: number;
}) {
  const [t, tick] = useState(0),
    [playing, play] = useState(true);
  const video = useRef<HTMLVideoElement>(null),
    len = (row.end - row.start) / 1000,
    cut = row.cut,
    a = row.asset;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id = 0;
    function step(now: number) {
      const dt = now - last;
      if (dt >= 33) {
        tick((s) => (s + dt / 1000) % len);
        last = now;
      }
      id = requestAnimationFrame(step);
    }
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [len, playing]);
  useLayoutEffect(() => {
    const el = video.current;
    if (!el || !a || el.readyState < 1) return;
    const f = videoAt(t, len, a.seconds, cut.mode);
    if (
      !el.seeking &&
      Math.abs(el.currentTime - f.time) > (playing ? 0.12 : 0.002)
    )
      el.currentTime = f.time;
    el.playbackRate = f.rate;
    if (!playing || f.hold) el.pause();
    else if (el.paused) el.play().catch(() => {});
  });
  const [w, h] = ratio.split(":").map(Number);
  return (
    <>
      <div className="weatherStage">
        <div
          className="tlStage"
          style={{
            width: "min(100%, " + (100 * w) / h + "cqh)",
            aspectRatio: w + "/" + h,
          }}
        >
          {a?.kind === "video" ? (
            <video
              muted
              ref={video}
              playsInline
              src={a.data}
              style={{ objectFit: cut.fit }}
            />
          ) : a ? (
            <img
              alt={row.title}
              src={a.data}
              style={{
                objectFit: cut.fit,
                transform: motion(cut.move, t / len, cut),
                filter: atmosphere(cut, t / len),
              }}
            />
          ) : (
            <div className="tlBlank">미디어 없음</div>
          )}
          {effect && (
            <WeatherLayer
              effect={effect}
              ratio={ratio}
              seconds={t}
              index={index}
            />
          )}
          {overlay?.(row.start + t * 1000)}
        </div>
      </div>
      <div className="weatherPlay">
        <button onClick={() => play(!playing)}>
          {playing ? "일시정지" : "재생"}
        </button>
        <input
          type="range"
          aria-label={
            previewLabel ??
            (overlay ? "자막 미리보기 위치" : "환경 효과 미리보기 위치")
          }
          value={Math.round(t * 1000)}
          min="0"
          max={row.end - row.start}
          onChange={(e) => {
            play(false);
            tick(+e.target.value / 1000);
          }}
        />
        <output>
          {t.toFixed(1)} / {len.toFixed(1)}초
        </output>
      </div>
    </>
  );
}
const sliders = [
  ["density", "밀도", 1, 100],
  ["speed", "속도", 10, 200],
  ["wind", "방향", -100, 100],
  ["opacity", "불투명도", 1, 100],
] as const;
export function WeatherPanel({
  rows,
  ratio,
  index,
  layers,
  pause,
  apply,
}: {
  rows: Rows;
  ratio: string;
  index: number;
  layers?: Layers;
  pause: () => void;
  apply: (layers: Layers) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, select] = useState(0),
    [draft, set] = useState<Layers>({}),
    [open, show] = useState(false);
  const row = rows[at] ?? rows[0],
    v = draft[row.key];
  function edit(next?: Weather, all = false) {
    const copy = { ...draft };
    for (const r of all ? rows : [row]) {
      if (next) copy[r.key] = next;
      else delete copy[r.key];
    }
    set(copy);
  }
  function launch() {
    pause();
    set(layers ?? {});
    select(index);
    show(true);
    box.current!.showModal();
  }
  function close() {
    box.current?.close();
    show(false);
  }
  return (
    <>
      <button onClick={launch}>환경 효과</button>
      {createPortal(
        <dialog
          className="weatherBox"
          aria-label="환경 효과"
          ref={box}
          onClose={() => show(false)}
        >
          <div className="weatherHead">
            <h2>환경 효과</h2>
            <button onClick={close}>취소</button>
          </div>
          {open && (
            <>
              <div className="weatherWork">
                <div className="weatherLeft">
                  <select
                    aria-label="효과 장면"
                    value={at}
                    onChange={(e) => select(+e.target.value)}
                  >
                    {rows.map((r, i) => (
                      <option key={r.key} value={i}>
                        {r.id}　{r.title}　·　
                        {draft[r.key]
                          ? weatherNames[draft[r.key].kind]
                          : "없음"}
                      </option>
                    ))}
                  </select>
                  <Sample
                    key={at}
                    row={row}
                    index={at}
                    ratio={ratio}
                    effect={v}
                  />
                  <small>
                    현재 장면을 무음으로 반복합니다. 전환과 자막은 타임라인에서
                    확인하세요.
                  </small>
                </div>
                <div className="weatherRight">
                  <b>장면당 한 가지 선택</b>
                  <div className="weatherChoices">
                    <button aria-pressed={!v} onClick={() => edit()}>
                      없음
                    </button>
                    {(Object.keys(weatherNames) as Weather["kind"][]).map(
                      (kind) => (
                        <button
                          key={kind}
                          aria-pressed={v?.kind === kind}
                          onClick={() => {
                            if (v?.kind !== kind) edit(preset(kind));
                          }}
                        >
                          {weatherNames[kind]}
                        </button>
                      ),
                    )}
                  </div>
                  {v ? (
                    <>
                      {sliders.map(([k, label, min, max]) => (
                        <label key={k}>
                          {label}
                          <input
                            type="range"
                            aria-label={label}
                            min={min}
                            max={max}
                            value={v[k]}
                            disabled={v.kind === "stars" && k === "wind"}
                            onChange={(e) =>
                              edit({ ...v, [k]: +e.target.value })
                            }
                          />
                          <output>
                            {k === "wind"
                              ? v.kind === "stars"
                                ? "고정"
                                : v.wind === 0
                                  ? "중앙"
                                  : (v.wind < 0 ? "← " : "→ ") +
                                    Math.abs(v.wind)
                              : v[k] + "%"}
                          </output>
                        </label>
                      ))}
                      <button onClick={() => edit(preset(v.kind))}>
                        기본값 복원
                      </button>
                    </>
                  ) : (
                    <p>꽃잎이나 빛을 선택해 움직임을 비교하세요.</p>
                  )}
                </div>
              </div>
              <div className="weatherFoot">
                <button
                  onClick={() => {
                    if (
                      confirm(
                        v
                          ? "현재 설정을 모든 장면에 복사할까요?"
                          : "모든 장면의 환경 효과를 해제할까요?",
                      )
                    )
                      edit(v, true);
                  }}
                >
                  {v ? "모든 장면에 복사" : "모든 장면 해제"}
                </button>
                <small>
                  {rows.filter((r) => draft[r.key]).length} / {rows.length}개
                  장면 · 적용을 눌러 변경 내용을 저장하세요.
                </small>
                <button
                  className="primary"
                  onClick={() => {
                    apply(draft);
                    close();
                  }}
                >
                  환경 효과 적용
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
