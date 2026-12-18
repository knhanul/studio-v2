import { Ribbon } from "./Ribbon";
import { notify } from "./notice";
import { useState, useEffect, useRef, useMemo } from "react";
import { analyze, input, wav } from "./audio";
import { clock, type Project, type Take } from "./model.ts";
import { ms, splicePCM, remap, type Mode } from "./splice.ts";

type Props = {
  project: Project;
  mic: string;
  select: (id: string) => void;
  devices: MediaDeviceInfo[];
  refresh: () => void;
  setEditing: (b: boolean) => void;
  setDraft: (b: boolean) => void;
  switchTake: (i: number) => void;
  apply: (t: Take) => void;
};
type Range = [number, number];
function Seconds({
  label,
  value,
  max,
  commit,
}: {
  label: string;
  value: number;
  max: number;
  commit: (n: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      type="number"
      step=".001"
      min={0}
      max={max}
      value={typed ?? value}
      onChange={(e) => setTyped(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        if (typed !== null && typed !== "") commit(+typed);
        setTyped(null);
      }}
    />
  );
}
function Wave({
  pcm,
  rate,
  range,
  change,
  head,
  label,
}: {
  pcm: Float32Array;
  rate: number;
  range: Range;
  change: (r: Range) => void;
  head: number;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    anchor = useRef(0);
  const [zoom, setZoom] = useState<Range | null>(null);
  const [l, r] = zoom || [0, pcm.length];
  const [a, b] = range;
  useEffect(() => {
    const c = canvas.current!,
      g = c.getContext("2d")!,
      w = c.width,
      h = c.height;
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < w; i++) {
      let peak = 0;
      for (
        let j = l + Math.floor((i * (r - l)) / w);
        j < l + ((i + 1) * (r - l)) / w && j < r;
        j++
      )
        peak = Math.max(peak, Math.abs(pcm[j]));
      const size = Math.max(2, Math.sqrt(peak) * h * 0.95);
      g.fillStyle = "#486ace";
      g.fillRect(i, (h - size) / 2, 1, size);
    }
  }, [pcm, l, r]);
  const pos = (x: number) => (100 * (x - l)) / (r - l) + "%";
  function point(e: React.PointerEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(
      l,
      Math.min(
        r,
        Math.round(l + ((e.clientX - rect.left) * (r - l)) / rect.width),
      ),
    );
  }
  function drag(e: React.PointerEvent) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const j = point(e);
    change([Math.min(j, anchor.current), Math.max(j, anchor.current)]);
  }
  return (
    <div className="rangeBox">
      <div className="row">
        <b>{label}</b>
        <button
          disabled={!zoom && b - a < rate * 0.02}
          onClick={() =>
            setZoom(
              zoom
                ? null
                : [
                    Math.max(0, a - Math.round(rate * 0.35)),
                    Math.min(pcm.length, b + Math.round(rate * 0.35)),
                  ],
            )
          }
        >
          {zoom ? "전체 보기" : "선택 확대"}
        </button>
      </div>
      <div
        className="scope"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          anchor.current = point(e);
          drag(e);
        }}
        onPointerMove={drag}
        onPointerUp={drag}
      >
        <canvas width={1600} height={240} ref={canvas} />
        <div
          className="region"
          style={{ left: pos(a), width: (100 * (b - a)) / (r - l) + "%" }}
        />
        {head >= l && head <= r && (
          <div className="needle" style={{ left: pos(head) }} />
        )}
      </div>
      <div className="row">
        <small>{clock(l / rate)}</small>
        <small>{clock(r / rate)}</small>
      </div>
      <div className="bounds">
        {range.map((v, i) => (
          <span key={i}>
            {i ? "끝" : "시작"}{" "}
            <Seconds
              label={label + (i ? " 끝" : " 시작")}
              value={ms(v / rate)}
              max={ms(pcm.length / rate)}
              commit={(s) => {
                const n =
                  s >= ms(pcm.length / rate)
                    ? pcm.length
                    : Math.max(0, Math.round(s * rate));
                change(i ? [a, Math.max(a, n)] : [Math.min(n, b), b]);
              }}
            />
          </span>
        ))}
        <strong>{ms((b - a) / rate).toFixed(3)}초 선택</strong>
      </div>
    </div>
  );
}
async function decode(ctx: AudioContext, data: ArrayBuffer) {
  const buffer = await ctx.decodeAudioData(data);
  const samples = new Float32Array(buffer.length);
  for (let i = 0; i < buffer.numberOfChannels; i++) {
    const channel = buffer.getChannelData(i);
    for (let j = 0; j < samples.length; j++)
      samples[j] += channel[j] / buffer.numberOfChannels;
  }
  return samples;
}
const names = { replace: "교체", cut: "삭제", mute: "무음" };
export function Editor({
  project: p,
  mic,
  devices,
  select,
  refresh,
  setDraft,
  setEditing,
  switchTake,
  apply,
}: Props) {
  const take = p.takes[p.active];
  const [source, setSource] = useState<Float32Array>(),
    [newPCM, setNew] = useState<Float32Array>();
  const [range, setRange] = useState<Range>([0, 0]),
    [trim, setTrim] = useState<Range>([0, 0]);
  const [mode, modeSet] = useState<Mode>("replace"),
    [phase, phaseSet] = useState(""),
    [msg, info] = useState("음성 불러오는 중…");
  const [elapsed, timer] = useState(0),
    [peak, meter] = useState(0),
    [head, playhead] = useState(-1),
    [which, playing] = useState("");
  const context = useRef<AudioContext | null>(null),
    node = useRef<AudioBufferSourceNode | null>(null),
    stop = useRef<null | (() => Promise<Blob>)>(null);
  const rate = context.current?.sampleRate || 48000;
  const [a, b] = range;
  const hold = !!phase;
  function stage(s: string) {
    phaseSet(s);
    setEditing(!!s);
  }
  function halt() {
    const n = node.current;
    node.current = null;
    n?.stop();
    playing("");
    playhead(-1);
  }
  useEffect(() => {
    const ctx = (context.current = new AudioContext());
    let alive = true;
    (async () => {
      const bytes = atob(take.data.split(",")[1]);
      const arr = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
      const raw = await decode(ctx, arr.buffer);
      if (alive) {
        setSource(raw);
        info("");
      }
    })().catch(
      () =>
        alive && info("이 음성을 읽지 못했습니다. 다른 테이크를 선택하세요."),
    );
    return () => {
      alive = false;
      node.current?.stop();
      node.current = null;
      void ctx.close();
    };
  }, []);
  const valid =
    !!source &&
    b > a &&
    (mode !== "replace" || (!!newPCM && trim[1] > trim[0])) &&
    (mode !== "cut" || b - a < source.length);
  const count =
    mode === "mute" ? b - a : mode === "cut" ? 0 : trim[1] - trim[0];
  const delta = count - (b - a);
  const touched = useMemo(
    () => remap(take.cues, ms(a / rate), ms(b / rate), ms(count / rate)),
    [a, b, count, rate, take],
  );
  function render() {
    const part =
      mode === "replace" ? newPCM!.subarray(...trim) : new Float32Array(count);
    return splicePCM(source!, a, b, part, rate);
  }
  function listen(kind: string) {
    halt();
    const ctx = context.current!;
    void ctx.resume();
    const fresh = kind === "새 녹음",
      result = kind === "편집 후",
      all = kind === "전체";
    const pcm = fresh ? newPCM! : result ? render() : source!;
    const pad = kind === "편집 전" || result ? Math.round(rate * 1.5) : 0;
    const from = fresh ? trim[0] : all ? 0 : Math.max(0, a - pad);
    const end = fresh
      ? trim[1]
      : all || kind === "여기부터"
        ? pcm.length
        : Math.min(pcm.length, b + pad + (result ? delta : 0));
    if (end <= from) return;
    const audio = ctx.createBuffer(1, end - from, rate);
    audio.getChannelData(0).set(pcm.subarray(from, end));
    const n = (node.current = ctx.createBufferSource());
    n.buffer = audio;
    n.connect(ctx.destination);
    const start = ctx.currentTime;
    n.onended = () => {
      if (node.current === n) {
        node.current = null;
        playing("");
        playhead(-1);
      }
    };
    n.start();
    playing(kind);
    function frame() {
      if (node.current !== n) return;
      const j = from + (ctx.currentTime - start) * rate;
      playhead(
        !result || j < a
          ? j
          : j >= a + count
            ? j - delta
            : a + ((j - a) * (b - a)) / count,
      );
      requestAnimationFrame(frame);
    }
    frame();
  }
  async function capture() {
    if (newPCM && !confirm("현재 임시 녹음 대신 다시 녹음할까요?")) return;
    halt();
    stage("마이크 연결 중");
    timer(0);
    meter(0);
    try {
      stop.current = await input(
        mic,
        (v, t) => {
          meter(v);
          timer(t);
        },
        () => {
          void finish();
          notify(
            "마이크 연결이 끊겼습니다. 끊기기 전까지 녹음된 부분을 확인하세요.",
          );
        },
      );
      stage("녹음 중");
      refresh();
    } catch {
      stage("");
      notify(
        "마이크를 쓸 수 없습니다. 브라우저의 마이크 권한과 장치 연결을 확인하세요.",
      );
    }
  }
  async function finish() {
    const end = stop.current;
    if (!end) return;
    stop.current = null;
    stage("처리 중");
    try {
      const raw = await decode(
        context.current!,
        await (await end()).arrayBuffer(),
      );
      setNew(raw);
      setTrim([0, raw.length]);
      setDraft(true);
      modeSet("replace");
    } catch {
      notify(
        "녹음된 음성을 읽지 못했습니다. 원본은 그대로이니 다시 녹음하세요.",
      );
    } finally {
      stage("");
    }
  }
  async function commit() {
    if (!valid) return;
    halt();
    stage("저장 중");
    try {
      const blob = wav([render()], rate);
      const t = await analyze(
        blob,
        "편집 " + (p.takes.length + 1) + " · " + names[mode] + ".wav",
        "",
      );
      apply({ ...t, cues: touched, parent: p.active });
    } catch {
      notify(
        "편집본을 만들 수 없습니다. 원본은 그대로입니다. 선택 구간을 바꿔 다시 시도하세요.",
      );
    } finally {
      stage("");
    }
  }
  const next = p.takes
    .map((t, i) => (t.parent === p.active ? i : -1))
    .filter((i) => i >= 0);
  return (
    <div className="grid editor">
      <section>
        <div className="row">
          <h2>{take.name}</h2>
          <small>{clock(take.seconds)}</small>
        </div>
        <p>
          파형을 드래그해 바꿀 부분을 선택하세요. 한 지점을 클릭하고
          ‘여기부터’를 누르면 그 위치부터 들을 수 있습니다.
        </p>
        {msg && <p>{msg}</p>}
        <fieldset disabled={hold}>
          {source && (
            <Wave
              label="현재 테이크"
              pcm={source}
              rate={rate}
              range={range}
              change={(v) => {
                halt();
                setRange(v);
              }}
              head={which === "새 녹음" ? -1 : head}
            />
          )}
          <div className="transport">
            <button disabled={!source} onClick={() => listen("전체")}>
              ▶ 전체
            </button>
            <button
              disabled={!source || a >= source.length}
              onClick={() => listen("여기부터")}
            >
              ▶ 여기부터
            </button>
            <button disabled={a >= b} onClick={() => listen("선택")}>
              ▶ 선택 구간
            </button>
            <button disabled={!which} onClick={halt}>
              ■ 정지
            </button>
            <small>
              {which && which + " · " + clock(head < 0 ? 0 : head / rate)}
            </small>
          </div>
          {newPCM && mode === "replace" && (
            <>
              <Wave
                key={newPCM.length}
                label="새 녹음"
                pcm={newPCM}
                rate={rate}
                range={trim}
                change={(v) => {
                  halt();
                  setTrim(v);
                }}
                head={which === "새 녹음" ? head : -1}
              />
              <button
                disabled={trim[1] <= trim[0]}
                onClick={() => listen("새 녹음")}
              >
                ▶ 새 녹음 듣기
              </button>
              <button
                onClick={() => {
                  halt();
                  setTrim([0, newPCM.length]);
                }}
              >
                전체 사용
              </button>
            </>
          )}
        </fieldset>
        <div className="script">{p.body || "등록된 원문이 없습니다."}</div>
      </section>
      <aside>
        <h2>구간 편집</h2>
        <Ribbon label="구간 편집" disabled={false}>
          <div className="modes">
            {(["replace", "cut", "mute"] as Mode[]).map((m) => (
              <button
                key={m}
                disabled={hold}
                className={mode === m ? "active" : ""}
                onClick={() => {
                  if (mode === m) return;
                  if (
                    newPCM &&
                    !confirm("새 녹음을 버리고 편집 방식을 바꿀까요?")
                  )
                    return;
                  halt();
                  setNew(undefined);
                  modeSet(m);
                  setDraft(false);
                }}
              >
                {names[m]}
              </button>
            ))}
          </div>
        </Ribbon>
        {mode === "replace" ? (
          <>
            <select
              disabled={hold}
              value={mic}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">시스템 기본 마이크</option>
              {devices.map(
                (d, i) =>
                  d.deviceId && (
                    <option value={d.deviceId} key={d.deviceId}>
                      {d.label || "마이크 " + (i + 1)}
                    </option>
                  ),
              )}
            </select>
            {phase === "녹음 중" && (
              <>
                <div className="counter">{clock(elapsed)}</div>
                <div className="level">
                  <div style={{ width: Math.sqrt(peak) * 100 + "%" }} />
                </div>
              </>
            )}
            <button
              className="record"
              disabled={b <= a || (hold && phase !== "녹음 중")}
              onClick={phase === "녹음 중" ? finish : capture}
            >
              {phase === "녹음 중" ? "■ 부분 녹음 완료" : "● 부분 재녹음"}
            </button>
            <p>
              {newPCM
                ? "새 녹음 파형에서 실제로 넣을 부분만 선택할 수 있습니다."
                : "선택한 부분을 다시 읽으세요. 완료할 때까지 녹음합니다."}
            </p>
          </>
        ) : (
          <p>
            {mode === "cut"
              ? "선택 부분을 잘라내고 뒤의 소리를 앞으로 당깁니다. 전체 삭제는 할 수 없습니다."
              : "시간은 그대로 두고 선택한 부분의 소리만 지웁니다."}
          </p>
        )}
        <div className="compare">
          <button disabled={hold || a >= b} onClick={() => listen("편집 전")}>
            ▶ 편집 전
          </button>
          <button disabled={hold || !valid} onClick={() => listen("편집 후")}>
            ▶ 편집 후
          </button>
        </div>
        <p>
          {valid
            ? "앞뒤 1.5초 포함 · " +
              (delta > 0 ? "+" : "") +
              ms(delta / rate) +
              "초 · 자막 검토 " +
              touched.filter((c) => c.review).length +
              "행"
            : "구간을 선택한 뒤 전후를 비교하세요."}
        </p>
        <Ribbon label="적용" disabled={false}>
          <button
            className="primary"
            disabled={hold || !valid}
            onClick={commit}
          >
            새 테이크로 적용
          </button>
        </Ribbon>
        <hr />
        <Ribbon label="편집 이력" disabled={false}>
          <div className="compare">
            <button
              disabled={hold || take.parent === undefined}
              onClick={() => switchTake(take.parent!)}
            >
              ↶ 실행 취소
            </button>
            <button
              disabled={hold || !next.length}
              onClick={() => switchTake(next[next.length - 1])}
            >
              ↷ 다시 실행
            </button>
          </div>
        </Ribbon>
        <select
          aria-label="테이크 선택"
          disabled={hold}
          value={p.active}
          onChange={(e) => switchTake(+e.target.value)}
        >
          {p.takes.map((t, i) => (
            <option value={i} key={i}>
              {i + 1}. {t.name}
            </option>
          ))}
        </select>
        <p>
          원본은 유지됩니다. 임시 녹음은 적용 후에만 작품 백업에 포함됩니다.
        </p>
      </aside>
    </div>
  );
}
