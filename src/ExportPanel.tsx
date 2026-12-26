import { faces, motions } from "./lettering.ts";
import { Ribbon } from "./Ribbon";
import { useMemo, useState } from "react";
import { type Project, clock } from "./model";
import { selected } from "./media";
import { compact, plan, type Options, type Request } from "./exportPlan";
import { ReadinessBadge, useReadiness, type EncoderCheck } from "./Readiness";
declare global {
  interface Window {
    nuniExport?: {
      // Older apps answer with the path only; newer ones also save the work file.
      run: (
        req: Request,
        progress: (n: number, label: string) => void,
        backup?: string,
      ) => Promise<string | { path: string; backup: string }>;
      cancel: () => void;
      check?: (again?: boolean) => Promise<EncoderCheck>;
    };
  }
}
type Props = {
  onRendered: (backedUp: boolean) => void;
  p: Project;
  go: (n: number) => void;
  lock: (v: boolean) => void;
  selectTake: (n: number) => void;
  download: (s: string, d: Blob) => void;
};
export function ExportPanel({
  onRendered,
  p,
  go,
  lock,
  selectTake,
  download,
}: Props) {
  const t = p.takes[p.active],
    bridge = window.nuniExport;
  const [options, set] = useState<Options>({
    size: 1080,
    captions:
      !t.omitCaptions &&
      t.mix?.position !== "off" &&
      t.cues.some((c) => c.text.trim()),
    music:
      !!t.mix?.sound ||
      !!(
        t.media?.includeMusic &&
        selected(t.media, "BGM") &&
        (t.mix?.volume ?? 15) > 0
      ),
  });
  const readiness = useReadiness();
  const blocked = readiness.state.kind === "done" && !readiness.state.ok;
  const [busy, work] = useState(false),
    [percent, progress] = useState(0),
    [message, say] = useState("");
  const request = useMemo(
    () => ({ project: compact(p), options }),
    [p, options],
  );
  const check = useMemo(() => {
    try {
      return { data: plan(request) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [request]);
  const info = check.data;
  function update(x: Partial<Options>) {
    set({ ...options, ...x });
    progress(0);
    say("");
  }
  function save() {
    try {
      download(
        (p.title || "NUNI") + ".render.json",
        new Blob([JSON.stringify(request)], { type: "application/json" }),
      );
      say(
        "출력 설정 파일 저장 · MP4는 오른쪽의 MP4 저장 또는 Export-MP4.cmd로 만드세요.",
      );
    } catch {
      say("출력용 파일을 저장할 공간을 확인하세요.");
    }
  }
  async function run() {
    if (!bridge || busy || !info || blocked) return;
    work(true);
    lock(true);
    progress(0);
    say("새 MP4 파일의 저장 위치를 선택하세요.");
    try {
      const out = await bridge.run(
        request,
        (n, label) => {
          progress(n);
          say(label);
        },
        JSON.stringify(p),
      );
      const dest = typeof out === "string" ? out : out?.path;
      const copy = typeof out === "string" ? "" : out?.backup;
      if (dest) {
        onRendered(!!copy);
        progress(100);
        say(
          "저장 완료 · " +
            dest +
            (copy
              ? " · 작품 백업도 함께 저장했습니다"
              : typeof out === "string"
                ? ""
                : " · 작품 백업은 저장하지 못했습니다. 작품 백업을 따로 저장하세요."),
        );
      } else {
        progress(0);
        say("출력을 취소했습니다.");
      }
    } catch (e) {
      progress(0);
      say(String(e));
    } finally {
      work(false);
      lock(false);
    }
  }
  return (
    <div className="exportView">
      <div className="outColumns">
        <div className="outputActions">
          <Ribbon label="대상 · 확인" disabled={busy}>
            <select
              aria-label="출력 테이크"
              value={p.active}
              onChange={(e) => selectTake(+e.target.value)}
            >
              {p.takes.map((x, i) => (
                <option key={i} value={i}>
                  {x.name}
                </option>
              ))}
            </select>
            <span className="ribbonStat">{clock(t.seconds)}</span>
            <button onClick={() => go(6)}>타임라인 확인</button>
          </Ribbon>
          <fieldset disabled={busy}>
            <h2>MP4 설정</h2>
            <p>낭송 원본 · {t.board?.ratio} · 30 fps</p>
            <div className="outSizes">
              {([1080, 2160] as const).map((n) => (
                <button
                  key={n}
                  className={options.size === n ? "active" : ""}
                  aria-pressed={options.size === n}
                  onClick={() => update({ size: n })}
                >
                  {n === 1080 ? "FHD" : "4K"}
                  <small>{n}p</small>
                </button>
              ))}
            </div>
            <label>
              <input
                type="checkbox"
                checked={options.captions}
                onChange={(e) => update({ captions: e.target.checked })}
              />
              자막을 화면에 삽입
            </label>
            <label>
              <input
                type="checkbox"
                checked={options.music}
                onChange={(e) => update({ music: e.target.checked })}
              />
              {t.mix?.sound ? "배경음악 및 환경음 포함" : "배경음악 포함"}
            </label>
            <p>
              동영상 원음은 제외합니다. 배경음악의 음량과 페이드는 타임라인
              설정을 따릅니다.
            </p>
            <small>H.264 · AAC 스테레오 · 48 kHz</small>
          </fieldset>
          {info && (
            <>
              {(busy || percent > 0) && (
                <progress max="100" value={percent} />
              )}
              <div role="status" className="exportStatusLine">
                {busy || percent > 0
                  ? percent + "% · " + (message || "출력 중")
                  : message || "출력 준비 완료"}
              </div>
              <div className="localActions">
                {busy ? (
                  <button
                    onClick={() => {
                      bridge?.cancel();
                      say("취소 중입니다.");
                    }}
                  >
                    출력 취소
                  </button>
                ) : (
                  <>
                    {bridge && (
                      <button
                        className="primary"
                        disabled={
                          blocked || readiness.state.kind === "checking"
                        }
                        onClick={run}
                      >
                        MP4 저장
                      </button>
                    )}
                    <button className={bridge ? "" : "primary"} onClick={save}>
                      출력용 파일 저장 ↓
                    </button>
                  </>
                )}
              </div>
              <p>
                {bridge
                  ? "새 파일명을 선택하세요. 기존 파일은 덮어쓰지 않습니다."
                  : "HTML에서는 출력용 파일을 저장한 뒤 전체 소스의 Export-MP4.cmd로 변환하세요."}{" "}
                Node.js 24와 FFmpeg가 필요합니다.
              </p>
              <small>
                출력용 파일에는 선택한 테이크의 음성과 미디어가 포함됩니다. 이전
                버전까지 보관하려면 작품 백업을 사용하세요.
              </small>
            </>
          )}
        </div>
        <div className="outStatus">
          {info ? (
            <>
              <h2>
                {info.width} × {info.height}　·　{info.clips.length}개 장면
              </h2>
              <div className="outStrip">
                {info.clips.map((c) => (
                  <span key={c.id} style={{ flex: c.count }} title={c.title}>
                    {c.id}
                  </span>
                ))}
              </div>
              <div className="exportSceneGrid">
                {info.clips.map((c) => {
                  const asset = c.asset;
                  const sceneSec = c.count / 30;
                  const shortBy =
                    asset.kind === "video" && asset.seconds
                      ? sceneSec - asset.seconds
                      : 0;
                  return (
                    <div key={c.id} className="exportSceneCard">
                      <div className="exportThumb">
                        {asset.kind === "image" ? (
                          <img src={asset.data} alt={c.title} />
                        ) : asset.kind === "video" ? (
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
                        ) : (
                          <span>{c.id}</span>
                        )}
                      </div>
                      <div className="exportSceneMeta">
                        <b>
                          {c.id} · {c.title}
                        </b>
                        <small>
                          {asset.kind === "video" ? "동영상" : "이미지"} ·{" "}
                          {sceneSec.toFixed(1)}초
                          {asset.kind === "video" && asset.seconds
                            ? " (원본 " + asset.seconds.toFixed(1) + "초)"
                            : ""}
                        </small>
                        {shortBy > 0.3 && (
                          <small className="exportShortWarn">
                            원본이 {shortBy.toFixed(1)}초 짧음 · 부족 구간은 마지막 화면 유지
                          </small>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {info.clips.some(
                (c) =>
                  c.asset.kind === "video" &&
                  c.asset.seconds > 0 &&
                  c.count / 30 - c.asset.seconds > 0.3,
              ) && (
                <p className="alert">
                  동영상 원본 길이가 장면 길이보다 짧은 구간이 있습니다. 출력 시 부족한 시간은 마지막 프레임으로 채워지므로 필요하면 타임라인에서 장면 경계를 조정하세요.
                </p>
              )}
              <p>
                {options.captions
                  ? "자막 " + t.cues.filter((c) => c.text.trim()).length + "개"
                  : "자막 제외"}
                　·　
                {info.mix.sound && options.music
                  ? "낭송 우선 · 배경 감쇠 " + info.mix.sound.duck + "%"
                  : info.music
                    ? "BGM " + info.mix.volume + "%"
                    : "낭송만 사용"}
              </p>
              {options.captions && info.mix.lettering && (
                <p>
                  자막 디자인 · {faces[info.mix.lettering.face]} · 등장{" "}
                  {motions[info.mix.lettering.enter]} · 퇴장{" "}
                  {motions[info.mix.lettering.exit]}
                </p>
              )}
              {info.mix.weather && (
                <p>
                  환경 효과{" "}
                  {info.clips.filter((r) => info.mix.weather?.[r.key]).length}개
                  장면
                </p>
              )}
              {info.mix.transitions && (
                <p>
                  장면 전환{" "}
                  {
                    info.clips.filter(
                      (r, i) =>
                        i &&
                        info.mix.transitions?.entries[r.key] &&
                        info.mix.transitions.entries[r.key].kind !== "cut",
                    ).length
                  }
                  곳 · 시작 {(info.mix.transitions.intro / 1000).toFixed(1)}초 ·
                  끝 {(info.mix.transitions.outro / 1000).toFixed(1)}초
                </p>
              )}
              {t.cues.some((c) => c.review) && options.captions && (
                <p className="alert">
                  검토 표시가 있는 자막이 있습니다. 출력 전 확인하세요.
                </p>
              )}
              <ReadinessBadge readiness={readiness} />
            </>
          ) : (
            <>
              <h2>출력 전 확인</h2>
              <p className="alert">{check.error}</p>
              <div className="transport">
                <button onClick={() => go(3)}>자막 맞추기</button>
                <button onClick={() => go(4)}>스토리보드</button>
                <button onClick={() => go(5)}>미디어 제작</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
