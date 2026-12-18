import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useLayoutEffect,
  memo,
} from "react";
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
  save: (m: Mix) => void;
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
function Player({ p, t, save, go, selectTake }: Props & { t: Take }) {
  const b = t.board!,
    total = ms(t.seconds),
    mix = useMemo(() => t.mix ?? defaults(), [t.mix]);
  const rows = useMemo(
    () => sequence(b, total, mix, t.media),
    [b, total, mix, t.media],
  );
  const bg = t.media?.includeMusic ? selected(t.media, "BGM") : undefined;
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
  const cue = t.cues.find(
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
  const pct = (n: number) => (n * 100) / total + "%";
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
    if (time >= total) seek(0);
    warn("");
    el.play().catch(() => warn("낭송 파일을 재생할 수 없습니다."));
  }
  useEffect(() => {
    const v = voice.current!,
      bgm = music.current;
    let raf = 0;
    function refresh() {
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
      play(false);
      setTime(v.ended ? total : Math.min(total, ms(v.currentTime)));
      bgm?.pause();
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
      bgm?.pause();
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
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const x = (time / total) * el.scrollWidth;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 2)
      el.scrollLeft = x - el.clientWidth * 0.25;
  }, [time, total]);

  const [w, h] = b.ratio.split(":").map(Number);
  const missing = rows.filter((r) => r.note);
  return (
    <div className="timeline">
      <audio ref={voice} src={t.data} preload="auto" />
      {bg && (
        <audio
          ref={music}
          src={bg.data}
          loop={mix.repeat}
          preload="auto"
          onSeeked={align}
          onLoadedMetadata={align}
          onError={() => warn("BGM 재생 불가")}
        />
      )}
      <div className="storyBar">
        <div>
          <strong>TIMELINE</strong>
          <h2>
            {p.title || "제목 없는 작품"} · {b.ratio}
          </h2>
        </div>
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
        <button onClick={() => go(5)}>
          미디어 제작{missing.length ? " · 확인 " + missing.length : ""}
        </button>
      </div>
      {error && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      <div className="tlLayout">
        <div className="tlPanel">
          <div className="tlMonitor">
            <div
              className="tlStage"
              style={{
                aspectRatio: w + "/" + h,
                width: "min(100%, " + (w / h) * 41 + "vh)",
              }}
            >
              {a?.kind === "video" ? (
                <video
                  muted
                  playsInline
                  key={a.id}
                  ref={video}
                  preload="auto"
                  loop={row.cut.mode === "loop"}
                  onSeeked={align}
                  onLoadedMetadata={align}
                  onError={() =>
                    warn("영상 재생 불가 · 미디어 제작에서 파일을 확인하세요.")
                  }
                  src={a.data}
                  style={{ objectFit: row.cut.fit }}
                />
              ) : a ? (
                <img
                  src={a.data}
                  alt={row.title}
                  style={{
                    objectFit: row.cut.fit,
                    transform: motion(row.cut.move, local / duration),
                  }}
                />
              ) : (
                <div className="tlBlank">
                  {row.id} · {row.title}
                  <small>미디어 없음</small>
                </div>
              )}
              {cue && mix.position !== "off" && (
                <div
                  className={"tlText " + mix.position}
                  style={{ color: mix.color, fontSize: mix.size + "cqmin" }}
                >
                  <span
                    style={{ background: mix.box ? "#000a" : "transparent" }}
                  >
                    {cue.text}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="tlControls">
            <button
              aria-label="이전 장면"
              disabled={!i}
              onClick={() => seek(rows[i - 1].start)}
            >
              ◀
            </button>
            <button className="primary" onClick={toggle}>
              {playing ? "Ⅱ 일시정지" : "▶ 재생"}
            </button>
            <button
              aria-label="다음 장면"
              disabled={i === rows.length - 1}
              onClick={() => seek(rows[i + 1].start)}
            >
              ▶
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
          <div ref={scroll} className="tlScroll">
            <div
              className="tlTracks"
              style={{ minWidth: Math.max(350, rows.length * 62) }}
            >
              <div className="tlShots">
                {rows.map((r, j) => (
                  <button
                    key={r.key}
                    title={r.title + " " + r.note}
                    className={i === j ? "chosen" : ""}
                    style={{ width: pct(r.end - r.start) }}
                    onClick={() => seek(r.start)}
                  >
                    {r.id}{" "}
                    {r.note ? "· 확인" : r.asset?.kind === "video" ? "▶" : ""}
                  </button>
                ))}
              </div>
              <div className="tlCues">
                {t.cues.map((c, j) =>
                  c.start !== null && c.end !== null ? (
                    <button
                      key={j}
                      title={c.text}
                      style={{
                        left: pct(ms(c.start)),
                        width: pct(ms(c.end - c.start)),
                      }}
                      onClick={() => seek(ms(c.start!))}
                    >
                      {c.text}
                    </button>
                  ) : null,
                )}
              </div>
              <button
                className="tlAudio"
                aria-label="낭송 파형"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  seek(Math.round(((e.clientX - r.left) / r.width) * total));
                }}
              >
                <Wave peaks={t.peaks} />
              </button>
              {bg && (
                <div
                  className="tlMusic"
                  style={{
                    width: mix.repeat
                      ? "100%"
                      : pct(Math.min(total, ms(length))),
                  }}
                >
                  ♫ {bg.name} · {mix.volume}%
                </div>
              )}
              <div className="tlHead" style={{ left: pct(time) }} />
            </div>
          </div>
        </div>
        <div className="tlPanel tlTools">
          <h2>
            {row.id}　{row.title}
          </h2>
          <small>
            {clock(row.start / 1000)} – {clock(row.end / 1000)} ·{" "}
            {duration.toFixed(2)}초
          </small>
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
          {a?.kind === "image" && (
            <label>
              사진 효과
              <select
                value={row.cut.move}
                onChange={(e) => cut({ move: e.target.value as Cut["move"] })}
              >
                {Object.entries(moves).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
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
              </small>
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
