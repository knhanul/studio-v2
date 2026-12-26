import { TrackEditor } from "./TrackEditor";
import { audioPresets, freshSound } from "./sound.ts";
import { SoundPanel } from "./SoundPanel";
import { useSound } from "./soundPreview.ts";
import { Caption, CaptionDesign } from "./CaptionDesign";
import { WeatherLayer, WeatherPanel } from "./WeatherPanel";
import { weatherNames } from "./weather.ts";
import { SceneTransitions, TransitionOverlay } from "./SceneTransitions";
import { EffectDirector } from "./EffectDirector";
import { paths, tones, curves, atmosphere } from "./effects.ts";
import { Ribbon } from "./Ribbon";
import { useState, useRef, useEffect, useMemo, useLayoutEffect } from "react";
import { clock, type Project, type Take } from "./model";
import { context, signature, ms } from "./board";
import { selected } from "./media";
import {
  sequence,
  defaults,
  motion,
  modes,
  moves,
  positions,
  gain,
  videoAt,
  type Mix,
  type Cut,
} from "./timeline";
type Props = {
  p: Project;
  lock: (v: boolean) => void;
  save: (m: Mix) => void;
  onCueStyle?: (cueIndex: number, styleId: string) => void;
  go: (n: number) => void;
  selectTake: (n: number) => void;
};
export function Timeline(props: Props) {
  const { p, go } = props,
    t = p.takes[p.active],
    b = t.board;
  if (!b?.confirmed || b.signature !== signature(context(p, t)))
    return (
      <div className="mediaGate">
        <strong>TIMELINE</strong>
        <h2>현재 낭송의 장면표를 먼저 확정하세요.</h2>
        <button className="dark" onClick={() => go(4)}>
          스토리보드로 이동
        </button>
      </div>
    );
  return <Player {...props} t={t} />;
}
function toBlobUrl(dataUrl: string) {
  if (!dataUrl.startsWith("data:")) return dataUrl;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return dataUrl;
  const mime = dataUrl.slice(5, comma).split(";")[0] || "video/mp4";
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}
function Player({
  p,
  t,
  save: commit,
  onCueStyle,
  lock,
  go,
  selectTake,
}: Props & { t: Take }) {
  const b = t.board!,
    total = ms(t.seconds),
    mix = useMemo(() => t.mix ?? defaults(), [t.mix]);
  const rows = useMemo(
    () => sequence(b, total, mix, t.media),
    [b, total, mix, t.media],
  );
  // Cache Blob URLs for video clips so switching/preloading never re-decodes base64.
  const blobCache = useRef(new Map<string, { data: string; url: string }>());
  const videoUrls = useMemo(() => {
    const map = new Map<string, string>();
    const live = new Set<string>();
    for (const r of rows) {
      if (r.asset?.kind !== "video") continue;
      live.add(r.asset.id);
      const cached = blobCache.current.get(r.asset.id);
      if (cached && cached.data === r.asset.data) {
        map.set(r.asset.id, cached.url);
      } else {
        if (cached?.url.startsWith("blob:")) URL.revokeObjectURL(cached.url);
        const url = toBlobUrl(r.asset.data);
        blobCache.current.set(r.asset.id, { data: r.asset.data, url });
        map.set(r.asset.id, url);
      }
    }
    for (const [id, entry] of blobCache.current.entries()) {
      if (!live.has(id)) {
        if (entry.url.startsWith("blob:")) URL.revokeObjectURL(entry.url);
        blobCache.current.delete(id);
      }
    }
    return map;
  }, [rows]);
  useEffect(() => {
    return () => {
      for (const entry of blobCache.current.values()) {
        if (entry.url.startsWith("blob:")) URL.revokeObjectURL(entry.url);
      }
      blobCache.current.clear();
    };
  }, []);
  // Auto-enable gentle crossfade (0.5s) once for full-video projects without transitions.
  const autoJoined = useRef(false);
  useEffect(() => {
    if (
      autoJoined.current ||
      b.mode !== "full-video" ||
      t.mix?.transitions ||
      rows.length < 2
    )
      return;
    autoJoined.current = true;
    commit({
      ...mix,
      transitions: {
        intro: 300,
        outro: 600,
        entries: Object.fromEntries(
          rows.slice(1).map((r) => [r.key, { kind: "fade" as const, ms: 500 }]),
        ),
      },
    });
  }, [b.mode, t.mix?.transitions, rows.length]);
  const bg = t.media?.includeMusic ? selected(t.media, "BGM") : undefined;
  const [mute, silence] = useState(0),
    [zoom, scale] = useState(1),
    [loop, setLoop] = useState(false),
    [large, expand] = useState(false);
  const monitor = useRef<HTMLDivElement>(null),
    cycle = useRef<{ start: number; end: number } | null>(null);
  const past = useRef<Mix[]>([]),
    future = useRef<Mix[]>([]);
  const sound = useSound(t.data, bg?.data, rows, mix, !!mix.sound, mute);
  const voice = useRef<HTMLAudioElement>(null),
    video = useRef<HTMLVideoElement>(null),
    music = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(0),
    [playing, play] = useState(false),
    [error, warn] = useState("");
  const i = Math.max(0, rows.filter((x) => x.start <= time).length - 1),
    row = rows[i],
    a = row.asset;
  const duration = (row.end - row.start) / 1000,
    local = (time - row.start) / 1000;
  const cue =
    !t.omitCaptions &&
    t.cues.find(
      (c) =>
        c.start !== null &&
        c.end !== null &&
        ms(c.start) <= time &&
        time < ms(c.end),
    );
  const length = bg?.seconds ?? 0;
  const frame =
    a?.kind === "video"
      ? videoAt(local, duration, a.seconds, row.cut.mode)
      : undefined;
  useLayoutEffect(() => {
    cycle.current = loop ? { start: row.start, end: row.end } : null;
  }, [loop, row.start, row.end]);
  const group = useRef<{ el: Element; at: number } | null>(null);
  function save(next: Mix) {
    const el = document.activeElement,
      now = performance.now();
    const continuous = el?.matches("input[type=range],input[type=color]");
    if (
      !continuous ||
      !group.current ||
      group.current.el !== el ||
      now - group.current.at > 450
    ) {
      past.current = [...past.current.slice(-49), mix];
    }
    group.current = continuous && el ? { el, at: now } : null;
    future.current = [];
    commit(next);
  }
  function history(redo: boolean) {
    const from = redo ? future : past,
      to = redo ? past : future;
    const next = from.current.pop();
    if (!next) return;
    voice.current?.pause();
    group.current = null;
    to.current.push(mix);
    commit(next);
  }
  const hideTimer = useRef<number | undefined>(undefined);
  function wake() {
    const el = monitor.current;
    if (!el) return;
    el.classList.remove("quietView");
    clearTimeout(hideTimer.current);
    if (large && playing)
      hideTimer.current = window.setTimeout(
        () => el.classList.add("quietView"),
        2000,
      );
  }
  useEffect(() => {
    wake();
    return () => clearTimeout(hideTimer.current);
  }, [large, playing]);
  async function fullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (large) {
      expand(false);
      return;
    }
    try {
      await monitor.current!.requestFullscreen();
    } catch {
      expand(true);
    }
  }
  useEffect(() => {
    const onFull = () => expand(document.fullscreenElement === monitor.current);
    document.addEventListener("fullscreenchange", onFull);
    return () => document.removeEventListener("fullscreenchange", onFull);
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]") || e.altKey) return;
      if (e.key === "Escape" && large) {
        expand(false);
        return;
      }
      if (
        (e.target as Element).matches(
          "textarea,input:not([type=range]),[contenteditable=true]",
        )
      )
        return;
      if ((e.ctrlKey || e.metaKey) && ["KeyZ", "KeyY"].includes(e.code)) {
        e.preventDefault();
        history(e.shiftKey || e.code === "KeyY");
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        e.code === "Space" &&
        !(e.target as Element).matches("button,select")
      ) {
        e.preventDefault();
        if (!e.repeat) toggle();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function repeatScene() {
    if (!loop && time >= row.end) seek(row.start);
    setLoop(!loop);
  }
  const change = (x: Partial<Mix>) => save({ ...mix, ...x });
  const cut = (x: Partial<Cut>) =>
    change({
      cuts: { ...mix.cuts, [row.key]: { ...row.cut, start: row.start, ...x } },
    });
  function seek(v: number) {
    const next = Math.max(0, Math.min(total, v));
    if (voice.current) voice.current.currentTime = next / 1000;
    setTime(next);
  }
  function toggle() {
    const el = voice.current!;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (mix.sound && !sound.url) return;
    if (time >= total) seek(loop ? row.start : 0);
    warn("");
    el.play().catch(() => warn("낭송 파일을 재생할 수 없습니다."));
  }
  useEffect(() => {
    const v = voice.current!;
    let raf = 0;
    function refresh() {
      const span = cycle.current;
      if (span && !v.paused && ms(v.currentTime) >= span.end) {
        v.currentTime = span.start / 1000;
      }
      setTime(Math.min(total, ms(v.currentTime)));
      if (!v.paused) raf = requestAnimationFrame(refresh);
    }
    function start() {
      cancelAnimationFrame(raf);
      play(true);
      refresh();
    }
    function pause() {
      cancelAnimationFrame(raf);
      if (v.ended && cycle.current) {
        v.currentTime = cycle.current.start / 1000;
        setTime(cycle.current.start);
        v.play().catch(() => play(false));
        return;
      }
      play(false);
      setTime(v.ended ? total : Math.min(total, ms(v.currentTime)));
      music.current?.pause();
      video.current?.pause();
    }
    v.addEventListener("playing", start);
    v.addEventListener("pause", pause);
    v.addEventListener("ended", pause);
    v.addEventListener("waiting", pause);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener("playing", start);
      v.removeEventListener("pause", pause);
      v.removeEventListener("ended", pause);
      v.removeEventListener("waiting", pause);
      v.pause();
      music.current?.pause();
    };
  }, [t.data, total]);
  function sync(
    el: HTMLMediaElement | null,
    target: number,
    rate: number,
    run: boolean,
  ) {
    if (!el || el.readyState < 1 || el.error) return;
    if (el.playbackRate !== rate) el.playbackRate = rate;
    if (!el.seeking && Math.abs(el.currentTime - target) > (run ? 0.12 : 0.002))
      el.currentTime = target;
    if (!run) el.pause();
    else if (el.paused && !el.ended)
      el.play().catch((e) => {
        if (e.name !== "AbortError")
          warn("미디어 재생 실패 · 파일 형식을 확인하세요.");
      });
  }
  function align() {
    if (frame)
      sync(
        video.current,
        frame.time,
        frame.rate,
        playing && !frame.hold && time < total,
      );
    if (music.current && length > 0) {
      const s = time / 1000;
      music.current.volume = gain(s, t.seconds, length, mix);
      sync(
        music.current,
        mix.repeat ? s % length : Math.min(s, length),
        1,
        playing && time < total && (mix.repeat || s < length),
      );
    }
  }
  useLayoutEffect(align);
  const [w, h] = b.ratio.split(":").map(Number);
  const missing = rows.filter((r) => r.note);
  // Keep previous, current, and next video clips mounted & preloaded so clip boundaries never flash black.
  const stageVideos = useMemo(() => {
    const out: { row: (typeof rows)[number]; active: boolean; next: boolean }[] =
      [];
    const seen = new Set<string>();
    for (const idx of [i, i + 1, i - 1]) {
      const r = rows[idx];
      if (!r?.asset || r.asset.kind !== "video" || seen.has(r.asset.id))
        continue;
      seen.add(r.asset.id);
      out.push({ row: r, active: idx === i, next: idx === i + 1 });
    }
    return out;
  }, [rows, i]);
  return (
    <div className="timeline">
      <audio
        ref={voice}
        muted={!mix.sound && !!(mute & 1)}
        src={mix.sound ? sound.url : t.data}
        onLoadedMetadata={() => {
          if (voice.current) voice.current.currentTime = time / 1000;
        }}
        preload="auto"
      />
      {mix.sound && sound.error && <small role="alert">{sound.error}</small>}
      {bg && !mix.sound && (
        <audio
          ref={music}
          muted={!!(mute & 2)}
          src={bg.data}
          loop={mix.repeat}
          preload="auto"
          onSeeked={align}
          onLoadedMetadata={align}
          onError={() => warn("BGM 재생 불가")}
        />
      )}
      {error && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      <div className="tlLayout">
        <div className="tlPanel editSurface">
          <div
            ref={monitor}
            onPointerMove={wake}
            onFocusCapture={wake}
            className={"tlMonitor" + (large ? " largeView" : "")}
            onDoubleClick={fullscreen}
          >
            <div
              className="tlStage"
              style={{
                aspectRatio: w + "/" + h,
                width: "min(100%, " + (100 * w) / h + "cqh)",
              }}
            >
              {a?.kind === "video" ? (
                stageVideos.map(({ row: vr, active, next }) => {
                  const va = vr.asset!;
                  const src = videoUrls.get(va.id) ?? va.data;
                  return (
                    <video
                      muted
                      playsInline
                      key={va.id}
                      ref={
                        active
                          ? video
                          : (el) => {
                              if (el) {
                                if (!el.paused) el.pause();
                                if (next && el.readyState >= 1 && el.currentTime > 0.05) {
                                  try {
                                    el.currentTime = 0;
                                  } catch {}
                                }
                              }
                            }
                      }
                      preload="auto"
                      loop={active && row.cut.mode === "loop"}
                      onSeeked={active ? align : undefined}
                      onLoadedMetadata={active ? align : undefined}
                      onError={
                        active
                          ? () =>
                              warn(
                                "영상 재생 불가 · 미디어 제작에서 파일을 확인하세요.",
                              )
                          : undefined
                      }
                      src={src}
                      style={{
                        objectFit: vr.cut.fit,
                        position: active ? undefined : "absolute",
                        inset: active ? undefined : 0,
                        opacity: active ? 1 : 0,
                        pointerEvents: active ? undefined : "none",
                        zIndex: active ? 1 : 0,
                      }}
                    />
                  );
                })
              ) : a ? (
                <img
                  src={a.data}
                  alt={row.title}
                  style={{
                    objectFit: row.cut.fit,
                    transform: motion(row.cut.move, local / duration, row.cut),
                    filter: atmosphere(row.cut, local / duration),
                  }}
                />
              ) : (
                <div className="tlBlank">
                  {row.id} · {row.title}
                  <small>미디어 없음</small>
                </div>
              )}
              {a && mix.weather?.[row.key] && (
                <WeatherLayer
                  effect={mix.weather[row.key]}
                  ratio={b.ratio}
                  seconds={local}
                  index={i}
                />
              )}
              <TransitionOverlay
                weather={mix.weather}
                ratio={b.ratio}
                rows={rows}
                index={i}
                time={time}
                settings={mix.transitions}
                videoUrls={videoUrls}
              />
              {cue && <Caption cue={cue} mix={mix} time={time} />}
            </div>
            {large && (
              <div
                className="largeControls"
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <button onClick={toggle}>
                  {playing ? "일시정지" : "재생"}
                </button>
                <input
                  aria-label="전체 화면 재생 위치"
                  type="range"
                  min={0}
                  max={total}
                  value={time}
                  onChange={(e) => seek(+e.target.value)}
                />
                <output>
                  {clock(time / 1000)} / {clock(t.seconds)}
                </output>
                <button onClick={fullscreen}>전체 화면 종료</button>
              </div>
            )}
          </div>
          <div className="localActions tlControls">
            <button
              aria-label="이전 장면"
              title="이전 장면"
              disabled={!i}
              onClick={() => seek(rows[i - 1].start)}
            >
              |◀
            </button>
            <button
              className="primary"
              disabled={!!mix.sound && !sound.url}
              onClick={toggle}
            >
              {playing ? "Ⅱ 일시정지" : "▶ 재생"}
            </button>
            <button
              aria-label="다음 장면"
              title="다음 장면"
              disabled={i === rows.length - 1}
              onClick={() => seek(rows[i + 1].start)}
            >
              ▶|
            </button>
            <output>
              {clock(time / 1000)} / {clock(t.seconds)}
            </output>
            <button onClick={() => seek(0)}>처음으로</button>
          </div>
          <input
            aria-label="낭송 재생 위치"
            type="range"
            min={0}
            max={total}
            value={time}
            onChange={(e) => seek(+e.target.value)}
          />
          <div className="trackBar">
            <button
              title="Ctrl+Z"
              disabled={!past.current.length}
              onClick={() => history(false)}
            >
              ↶ 실행 취소
            </button>
            <button
              title="Ctrl+Y"
              disabled={!future.current.length}
              onClick={() => history(true)}
            >
              ↷ 다시 실행
            </button>
            <button aria-pressed={loop} onClick={repeatScene}>
              {loop ? row.id + " 반복 중" : "장면 반복"}
            </button>
            <button onClick={fullscreen}>전체 화면</button>
            <div className="grow" />
            <small>
              {mix.sound && !sound.url
                ? "음향 준비 중"
                : "경계 드래그 · ♪ 미리듣기"}
            </small>
            <button
              aria-label="시간축 축소"
              disabled={zoom <= 1}
              onClick={() => scale(zoom / 2)}
            >
              −
            </button>
            <output>{zoom * 100}%</output>
            <button
              aria-label="시간축 확대"
              disabled={zoom >= 16}
              onClick={() => scale(zoom * 2)}
            >
              ＋
            </button>
            <button onClick={() => scale(1)}>맞춤</button>
          </div>
          <TrackEditor
            rows={rows}
            mix={mix}
            t={t}
            time={time}
            total={total}
            active={i}
            seek={seek}
            pause={() => voice.current?.pause()}
            move={(r, start) => {
              voice.current?.pause();
              save({
                ...mix,
                cuts: { ...mix.cuts, [r.key]: { ...r.cut, start } },
              });
              seek(start);
            }}
            zoom={zoom}
            mute={mute}
            silence={(n) => {
              voice.current?.pause();
              silence(n);
            }}
            bg={bg?.name}
            length={length}
          />
        </div>
        <div className="tlPanel tlTools">
          <h2>영상 연출 · {b.ratio}</h2>
          <p>테이크를 선택하고 음향, 자막, 장면 효과를 조정하세요.</p>
          <div className="timelineActions">
            <select
              aria-label="편집 테이크"
              value={p.active}
              onChange={(e) => selectTake(+e.target.value)}
            >
              {p.takes.map((x, j) => (
                <option key={j} value={j}>
                  {x.name}
                </option>
              ))}
            </select>
            <SoundPanel
              rows={rows}
              t={t}
              title={p.title}
              mix={mix}
              bg={bg?.data}
              index={i}
              pause={() => voice.current?.pause()}
              save={save}
            />
            <CaptionDesign
              rows={rows}
              index={i}
              mix={mix}
              t={t}
              pause={() => voice.current?.pause()}
              apply={save}
              onCueStyle={onCueStyle}
            />
            <WeatherPanel
              rows={rows}
              index={i}
              ratio={b.ratio}
              layers={mix.weather}
              pause={() => voice.current?.pause()}
              apply={(weather) => change({ weather })}
            />
            <SceneTransitions
              rows={rows}
              settings={mix.transitions}
              index={i}
              pause={() => voice.current?.pause()}
              apply={(transitions, preview) => {
                change({ transitions });
                if (preview !== undefined) {
                  seek(preview);
                  voice.current
                    ?.play()
                    .catch(() => warn("재생 버튼을 눌러 주세요."));
                }
              }}
            />
            <EffectDirector
              p={p}
              rows={rows}
              mix={mix}
              save={save}
              lock={lock}
              pause={() => voice.current?.pause()}
            />
            <button onClick={() => go(5)}>
              미디어 제작{missing.length ? " · 확인 " + missing.length : ""}
            </button>
          </div>
          <h2>
            {row.id}　{row.title}
          </h2>
          <small>
            {clock(row.start / 1000)} – {clock(row.end / 1000)} ·{" "}
            {duration.toFixed(2)}초
          </small>
          <Ribbon
            disabled={a?.kind !== "image"}
            label={
              row.id +
              (a?.kind === "image"
                ? " · 이미지 연출"
                : " · 이미지 장면에서 사용")
            }
          >
            <div className="photoTools">
              <select
                value={row.cut.move}
                aria-label="사진 효과"
                title="카메라 움직임"
                onChange={(e) => cut({ move: e.target.value as Cut["move"] })}
              >
                {[...new Set(Object.values(paths).map((p) => p.group))].map(
                  (group) => (
                    <optgroup key={group} label={group}>
                      {Object.entries(paths)
                        .filter(([, p]) => p.group === group)
                        .map(([k, p]) => (
                          <option key={k} value={k}>
                            {p.label}
                          </option>
                        ))}
                    </optgroup>
                  ),
                )}
              </select>
              <select
                aria-label="빛과 초점"
                title="빛과 초점"
                value={row.cut.tone ?? "none"}
                onChange={(e) => cut({ tone: e.target.value as Cut["tone"] })}
              >
                {Object.entries(tones).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                aria-label="속도 변화"
                title="속도 변화"
                value={row.cut.curve ?? "linear"}
                onChange={(e) => cut({ curve: e.target.value as Cut["curve"] })}
              >
                {Object.entries(curves).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <label>
                강도{" "}
                <input
                  aria-label="효과 강도"
                  type="range"
                  min={25}
                  max={150}
                  step={5}
                  value={row.cut.strength ?? 100}
                  onChange={(e) => cut({ strength: +e.target.value })}
                />
                {row.cut.strength ?? 100}%
              </label>
              <button
                onClick={() =>
                  cut({
                    move: "still",
                    tone: "none",
                    curve: "linear",
                    strength: 100,
                  })
                }
              >
                효과 초기화
              </button>
            </div>
          </Ribbon>

          {a?.kind === "image" && (
            <p className="effectSummary">
              {moves[row.cut.move]} · {tones[row.cut.tone ?? "none"]} ·{" "}
              {row.cut.strength ?? 100}%
            </p>
          )}
          {mix.weather?.[row.key] && (
            <p className="effectSummary">
              환경 · {weatherNames[mix.weather[row.key].kind]}
            </p>
          )}
          {row.note && <p className="alert">{row.note}</p>}
          {i > 0 && (
            <>
              <div className="tlShift">
                <span>화면 시작</span>
                {[-100, 100].map((d) => (
                  <button
                    key={d}
                    disabled={
                      playing ||
                      (d < 0 ? row.start <= row.min : row.start >= row.max)
                    }
                    onClick={() => {
                      const start = Math.max(
                        row.min,
                        Math.min(row.max, row.start + d),
                      );
                      cut({ start });
                      seek(start);
                    }}
                  >
                    {d < 0 ? "−" : "+"}0.1초
                  </button>
                ))}
              </div>
              <small>일시정지 후 조절하세요. 낭송과 자막은 유지됩니다.</small>
            </>
          )}
          {a && (
            <label>
              화면 맞춤
              <select
                value={row.cut.fit}
                onChange={(e) => cut({ fit: e.target.value as Cut["fit"] })}
              >
                <option value="cover">화면 채우기</option>
                <option value="contain">전체 보기</option>
              </select>
            </label>
          )}
          {frame && a && (
            <>
              <label>
                영상 길이
                <select
                  value={row.cut.mode}
                  onChange={(e) => cut({ mode: e.target.value as Cut["mode"] })}
                >
                  {Object.entries(modes).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <small>
                원본 {a.seconds.toFixed(2)}초 · {frame.rate.toFixed(2)}배속 ·
                무음{" "}
                {row.cut.mode !== "loop" &&
                  (a.seconds / frame.rate < duration
                    ? "· 끝 화면 유지"
                    : a.seconds / frame.rate > duration + 0.001
                      ? "· 뒷부분 자르기"
                      : "")}
              </small>
            </>
          )}
          <button
            disabled={playing}
            onClick={() => {
              const cuts = { ...mix.cuts };
              delete cuts[row.key];
              change({ cuts });
              seek(b.scenes[i].startMs);
            }}
          >
            이 장면 설정 초기화
          </button>
          <h3>전체 자막</h3>
          <label>
            위치
            <select
              value={mix.position}
              onChange={(e) =>
                change({ position: e.target.value as Mix["position"] })
              }
            >
              {Object.entries(positions).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            크기
            <input
              type="range"
              min="3"
              max="9"
              step=".25"
              value={mix.size}
              onChange={(e) => change({ size: +e.target.value })}
            />
          </label>
          <div className="tlShift">
            <label>
              글자색
              <input
                type="color"
                value={mix.color}
                onChange={(e) => change({ color: e.target.value })}
              />
            </label>
            <label>
              배경
              <input
                type="checkbox"
                checked={mix.box}
                onChange={(e) => change({ box: e.target.checked })}
              />
            </label>
          </div>
          <h3>배경음악</h3>
          {bg ? (
            <>
              <small>
                {bg.name} · {length.toFixed(1)}초
                {mix.sound
                  ? ` · 덕킹 ${mix.sound.duck}%`
                  : " · 출력 시 자동 덕킹(75%)·음성 보정 적용"}
              </small>
              <div className="localActions">
                {audioPresets.map((preset) => (
                  <button
                    key={preset.label}
                    className={
                      mix.volume === preset.volume &&
                      mix.sound?.duck === preset.duck
                        ? "primary"
                        : ""
                    }
                    onClick={() =>
                      change({
                        volume: preset.volume,
                        sound: {
                          ...(mix.sound ?? freshSound()),
                          duck: preset.duck,
                          normalize: preset.normalize,
                          cleanVoice: preset.cleanVoice,
                        },
                      })
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <label className="omit">
                <input
                  type="checkbox"
                  checked={!!mix.sound?.cleanVoice}
                  onChange={(e) =>
                    change({
                      sound: {
                        ...(mix.sound ?? freshSound()),
                        cleanVoice: e.target.checked,
                      },
                    })
                  }
                />
                입술소리·잔잡음 자동 정리
              </label>
              {(["volume", "fadeIn", "fadeOut"] as const).map((k, j) => (
                <label key={k}>
                  {["음량", "페이드 인", "페이드 아웃"][j]} {mix[k]}
                  {j ? "초" : "%"}
                  <input
                    aria-label={["음량", "페이드 인", "페이드 아웃"][j]}
                    type="range"
                    min="0"
                    max={j ? 30 : 100}
                    step={j ? 0.5 : 1}
                    value={mix[k]}
                    onChange={(e) => change({ [k]: +e.target.value })}
                  />
                </label>
              ))}
              <label>
                짧은 음악 반복
                <input
                  type="checkbox"
                  checked={mix.repeat}
                  onChange={(e) => change({ repeat: e.target.checked })}
                />
              </label>
            </>
          ) : (
            <button onClick={() => go(5)}>미디어 제작에서 BGM 등록</button>
          )}
        </div>
      </div>
    </div>
  );
}
