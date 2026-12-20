import { ChatPin, MusicJobButton, MusicPicker } from "./MusicPicker";
import { AIContext } from "./AssistPanel";
import { useEffect, useMemo, useRef, useState } from "react";
import { context, ms } from "./board.ts";
import {
  accept,
  bind,
  freshMedia,
  pack,
  selected,
  tasks,
  type Asset,
  type Library,
} from "./media.ts";
import {
  CLIP_SECOND_CHOICES,
  adaptPromptForStartFrame,
  boardStampOf,
  clipsMatchBoard,
  composeClipPrompt,
  freshFullVideo,
  fullVideoSummary,
  planClips,
  trialClips,
  trialPrompt,
  type ClipPlan,
  type DirectorBrief,
  type FullVideoState,
} from "./fullVideo.ts";
import { extractLastFrame } from "./mediaFile.ts";
import { clock, type Project } from "./model.ts";
import { Ribbon } from "./Ribbon";
import { savedMediaAI, saveMediaAI } from "./AssistPanel";
import { copyText } from "./clipboard";
import { notify } from "./notice";

type Props = {
  p: Project;
  save: (m: Library) => void;
  lock: (v: boolean) => void;
  download: (s: string, d: Blob | string) => void;
  board: () => void;
  selectTake: (n: number) => void;
};

const asData = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(Error("파일 읽기 실패"));
    r.onload = () => resolve(String(r.result));
    r.readAsDataURL(file);
  });

async function inspectVideo(data: string) {
  if (
    !accept("video")
      .split(",")
      .some((t) => data.startsWith("data:" + t + ";base64,"))
  )
    throw Error("지원하지 않는 동영상 파일입니다. " + accept("video"));
  return new Promise<{ width: number; height: number; seconds: number }>(
    (resolve, reject) => {
      const el = document.createElement("video");
      const timer = setTimeout(() => bad(), 12000);
      function bad() {
        clearTimeout(timer);
        reject(Error("재생할 수 없는 동영상입니다. 형식과 코덱을 확인하세요."));
      }
      el.onloadedmetadata = () => {
        clearTimeout(timer);
        if (!Number.isFinite(el.duration) || el.duration <= 0 || !el.videoWidth)
          return bad();
        resolve({
          width: el.videoWidth,
          height: el.videoHeight,
          seconds: el.duration,
        });
      };
      el.onerror = bad;
      el.preload = "metadata";
      el.src = data;
    },
  );
}

const attemptLabel = (s?: string) =>
  ({
    pending: "대기",
    sent: "전송됨 · 응답 대기",
    uncertain: "결과 확인 필요",
    completed: "완료",
    failed: "실패",
  })[s ?? "pending"] ?? "대기";

const isPauseError = (msg: string) =>
  /로그인|LOGIN_REQUIRED|한도|LIMIT|사용량|결제|제한|RESTRICTED|CONTENT_OUTDATED|NO_INPUT|SEND_UNCERTAIN|RESPONSE_TIMEOUT/i.test(
    msg,
  );

export function FullVideoPanel({
  p,
  save,
  lock,
  download,
  board,
  selectTake,
}: Props) {
  const t = p.takes[p.active];
  const b = t.board!;
  const total = ms(t.seconds);
  const ctx = useMemo(
    () => context(p, t),
    [p.title, p.body, p.author, p.guide, t.cues, t.seconds],
  );
  const m = t.media ?? freshMedia();
  const currentStamp = useMemo(() => boardStampOf(b), [b]);
  const boardChanged =
    !!m.fullVideo &&
    ((!!m.fullVideo.boardStamp && m.fullVideo.boardStamp !== currentStamp) ||
      !clipsMatchBoard(m.fullVideo, b, total));
  const fv: FullVideoState = useMemo(
    () =>
      !m.fullVideo || boardChanged
        ? freshFullVideo(b, ctx, b.clipSeconds ?? 10)
        : m.fullVideo,
    [m.fullVideo, boardChanged, b, ctx],
  );
  const clips = fv.clips;
  const jobs = useMemo(
    () => tasks(b, total, { ...m, fullVideo: fv }),
    [b, total, m, fv],
  );
  const summary = useMemo(
    () => fullVideoSummary(fv, m, total, b.scenes.length),
    [fv, m, total, b.scenes.length],
  );

  const [target, pick] = useState(clips[0]?.id ?? "");
  const openMusic = useRef<(() => void) | null>(null);
  const [msg, say] = useState("");
  const [videoAI, setVideoAI] = useState<"gemini" | "grok">(savedMediaAI);
  const aiLabel = videoAI === "grok" ? "Grok" : "Gemini";
  const [aiState, setAiState] = useState("미확인");
  useEffect(() => {
    const sync = () => {
      setVideoAI(savedMediaAI());
      setAiState("미확인");
    };
    window.addEventListener("nuni-ai-select", sync);
    return () => window.removeEventListener("nuni-ai-select", sync);
  }, []);
  const [busy, wait] = useState(false);
  const [stop, setStop] = useState(false);
  const stopping = useRef(false);
  const archiveDialog = useRef<HTMLDialogElement>(null);
  const trialDialog = useRef<HTMLDialogElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const previewAudio = useRef<HTMLAudioElement>(null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [briefOpen, setBriefOpen] = useState(false);
  const [lastFrames, setLastFrames] = useState<Record<string, string>>({});

  const chainLastFrame = fv.chainLastFrame !== false;
  const activeClip = clips.find((c) => c.id === target) ?? clips[0];
  const activeIdx = activeClip
    ? clips.findIndex((c) => c.id === activeClip.id)
    : -1;
  const prevClip = activeIdx > 0 ? clips[activeIdx - 1] : undefined;
  const prevAsset = prevClip ? selected(m, prevClip.id) : undefined;
  const willChainFrame =
    !!activeClip &&
    activeClip.continuity === "continuous" &&
    chainLastFrame &&
    !!prevClip;
  const activeStartFrame = prevAsset ? lastFrames[prevAsset.id] : undefined;
  const activeAsset = activeClip ? selected(m, activeClip.id) : undefined;
  const activeAttempt = activeClip ? fv.attempts[activeClip.id] : undefined;
  const activeJob = activeClip
    ? jobs.find((j) => j.key === activeClip.id)
    : undefined;

  // Auto-extract the previous clip's final frame for continuous preview & chaining.
  useEffect(() => {
    if (!willChainFrame || !prevAsset || lastFrames[prevAsset.id]) return;
    let alive = true;
    extractLastFrame(prevAsset.data)
      .then((frame) => {
        if (alive)
          setLastFrames((prev) =>
            prev[prevAsset.id] ? prev : { ...prev, [prevAsset.id]: frame },
          );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [willChainFrame, prevAsset?.id, prevAsset?.data]);

  // Ensure initial fullVideo state is persisted and auto-reset clip plan when storyboard changes.
  useEffect(() => {
    if (!m.fullVideo) {
      save({ ...m, fullVideo: fv });
    } else if (boardChanged) {
      const nextChosen = { ...m.chosen };
      for (const k of Object.keys(nextChosen)) {
        if (k !== "BGM") delete nextChosen[k];
      }
      save({ ...m, chosen: nextChosen, fullVideo: fv });
      if (fv.clips[0]) pick(fv.clips[0].id);
      say(
        "스토리보드 변경을 반영해 클립 계획을 처음부터 다시 구성했습니다. 이전 파일은 보관함에 유지됩니다.",
      );
    } else if (!m.fullVideo.boardStamp) {
      save({ ...m, fullVideo: { ...m.fullVideo, boardStamp: currentStamp } });
    }
  }, [m.fullVideo, boardChanged, currentStamp]);

  function resetAll() {
    if (
      !confirm(
        "현재 스토리보드 기준으로 미디어 제작을 처음부터 다시 시작할까요? 이미 생성된 파일은 보관함에 유지됩니다.",
      )
    )
      return;
    const fresh = freshFullVideo(b, ctx, b.clipSeconds ?? 10);
    const nextChosen = { ...m.chosen };
    for (const k of Object.keys(nextChosen)) {
      if (k !== "BGM") delete nextChosen[k];
    }
    save({ ...m, chosen: nextChosen, fullVideo: fresh });
    if (fresh.clips[0]) pick(fresh.clips[0].id);
    say("미디어 제작 상태를 초기화했습니다. 처음부터 다시 생성할 수 있습니다.");
  }

  function working(v: boolean) {
    wait(v);
    lock(v);
  }

  function updateFv(next: FullVideoState, nextLib: Library = m) {
    save({ ...nextLib, fullVideo: next });
  }

  function updateBrief(delta: Partial<DirectorBrief>) {
    const brief = { ...fv.brief, ...delta };
    const nextClips = clips.map((c, i) => {
      const built = composeClipPrompt(brief, c, clips[i - 1], b.art);
      return { ...c, ...built };
    });
    updateFv({ ...fv, brief, clips: nextClips });
  }

  function setAllContinuous() {
    const nextClips = clips.map((c, i) => {
      const continuity: "continuous" | "independent" =
        i === 0 ? "independent" : "continuous";
      const next = { ...c, continuity };
      const built = composeClipPrompt(fv.brief, next, clips[i - 1], b.art);
      return { ...next, ...built };
    });
    updateFv({ ...fv, chainLastFrame: true, clips: nextClips });
    say(
      "2번 클립부터 모두 '이전 클립과 연속'으로 설정하고 마지막 프레임 자동 이어쓰기를 켰습니다.",
    );
  }

  function replan(clipSeconds = fv.clipSeconds) {
    if (
      !confirm(
        `목표 ${clipSeconds}초 기준으로 클립 계획을 다시 나눌까요? 이미 생성된 동영상 파일은 보관함에 유지됩니다.`,
      )
    )
      return;
    const nextClips = planClips(b, ctx, clipSeconds, fv.brief, clips);
    updateFv({ ...fv, clipSeconds, clips: nextClips, pausedReason: undefined });
    if (nextClips[0]) pick(nextClips[0].id);
    say(`클립 ${nextClips.length}개로 계획을 갱신했습니다.`);
  }

  function updateClip(id: string, delta: Partial<ClipPlan>, rebuild = false) {
    const nextClips = clips.map((c, i) => {
      if (c.id !== id) return c;
      const merged = { ...c, ...delta };
      if (!rebuild) return merged;
      const built = composeClipPrompt(fv.brief, merged, clips[i - 1], b.art);
      return { ...merged, ...built };
    });
    updateFv({ ...fv, clips: nextClips });
  }

  async function checkAI() {
    if (!window.nuniAI) {
      setAiState("단독 HTML (수동 모드)");
      say(
        "자동 연결은 Electron 앱에서만 사용할 수 있습니다. 프롬프트를 복사해 원하는 동영상 AI에서 직접 제작 후 파일을 가져오세요.",
      );
      return;
    }
    working(true);
    try {
      const res = await window.nuniAI.request("check-text-video", videoAI);
      setAiState(
        res.includes("완료") ? `${aiLabel} 연결됨` : "업데이트/확인 필요",
      );
      say(res);
    } catch (e) {
      setAiState(`${aiLabel} 연결 안 됨`);
      say(String(e));
    } finally {
      working(false);
    }
  }

  async function recordVideo(
    lib: Library,
    state: FullVideoState,
    clip: ClipPlan,
    data: string,
    name: string,
    from: string,
  ) {
    const meta = await inspectVideo(data);
    const basis = JSON.stringify([
      clip.id,
      "video",
      clip.grokPrompt,
      clip.sceneId,
    ]);
    const asset: Asset = {
      id: crypto.randomUUID(),
      kind: "video",
      job: clip.id,
      data,
      name,
      from,
      prompt: clip.grokPrompt,
      basis,
      reference: "",
      ...meta,
    };
    const job = jobs.find((j) => j.key === clip.id) ?? {
      key: clip.id,
      scene: clip.sceneId,
      kind: "video" as const,
      start: clip.startMs,
      end: clip.endMs,
      label: clip.id + " 동영상",
      ref: "",
      basis,
      prompt: clip.grokPrompt,
    };
    const nextLib = bind(lib, job, asset);
    const nextState: FullVideoState = {
      ...state,
      pausedReason: undefined,
      attempts: {
        ...state.attempts,
        [clip.id]: {
          status: "completed",
          at: Date.now(),
          attemptId: crypto.randomUUID(),
          message: `${meta.seconds.toFixed(2)}초 등록`,
        },
      },
    };
    const merged: Library = { ...nextLib, fullVideo: nextState };
    save(merged);
    return { lib: merged, state: nextState };
  }

  async function addFile(clip: ClipPlan, file: File) {
    working(true);
    try {
      await recordVideo(m, fv, clip, await asData(file), file.name, "파일");
      say(`${clip.id} 동영상을 등록했습니다. 작품 백업으로 원본도 보관하세요.`);
    } catch (e) {
      say(String(e));
    } finally {
      working(false);
    }
  }

  async function runQueue(targetClips: ClipPlan[], forceRegen = false) {
    if (!window.nuniAI) {
      say(
        "Electron 앱에서만 자동 요청을 보낼 수 있습니다. 프롬프트 복사와 파일 가져오기를 이용해 주세요.",
      );
      return;
    }
    stopping.current = false;
    setStop(false);
    working(true);
    let lib = m;
    let state = fv;
    let doneCount = 0;

    try {
      for (const clip of targetClips) {
        if (stopping.current) break;
        const already = selected(lib, clip.id);
        const att = state.attempts[clip.id];
        if (!forceRegen && already && already.seconds > 0) continue;
        if (!forceRegen && att?.status === "uncertain") {
          const reason = `${clip.id} 요청 결과가 불분명합니다. ${aiLabel} 탭에서 생성 여부를 먼저 확인하세요.`;
          state = {
            ...state,
            pausedReason: reason,
          };
          updateFv(state, lib);
          say(reason);
          break;
        }
        pick(clip.id);
        const attemptId = crypto.randomUUID();
        state = {
          ...state,
          attempts: {
            ...state.attempts,
            [clip.id]: { status: "sent", at: Date.now(), attemptId },
          },
        };
        updateFv(state, lib);

        const idxInAll = state.clips.findIndex((c) => c.id === clip.id);
        const prevC = idxInAll > 0 ? state.clips[idxInAll - 1] : undefined;
        const prevA = prevC ? selected(lib, prevC.id) : undefined;
        const useChain =
          clip.continuity === "continuous" &&
          state.chainLastFrame !== false &&
          !!prevC &&
          !!prevA?.data;

        try {
          let data: string;
          let sourceTag = `${videoAI}-text-video`;
          if (useChain && prevA && prevC) {
            say(
              `${clip.id} · ${prevC.id} 마지막 프레임을 추출해 ${aiLabel}에 연속 동영상 생성을 요청 중입니다...`,
            );
            const startFrame =
              lastFrames[prevA.id] || (await extractLastFrame(prevA.data));
            setLastFrames((prev) =>
              prev[prevA.id] ? prev : { ...prev, [prevA.id]: startFrame },
            );
            const chainedPrompt = adaptPromptForStartFrame(
              clip.grokPrompt,
              prevC.id,
            );
            data = await window.nuniAI.request(
              "video",
              videoAI,
              chainedPrompt,
              startFrame,
            );
            sourceTag = `${videoAI}-chain-video`;
          } else {
            say(
              `${clip.id} · ${aiLabel}에 텍스트 전용 동영상 생성을 요청 중입니다...`,
            );
            data = await window.nuniAI.request(
              "text-video",
              videoAI,
              clip.grokPrompt,
            );
          }
          const ext =
            data.split(";")[0].split("/")[1]?.replace("quicktime", "mov") ||
            "mp4";
          const res = await recordVideo(
            lib,
            state,
            clip,
            data,
            `${clip.id}-${lib.assets.length + 1}.${ext}`,
            sourceTag,
          );
          lib = res.lib;
          state = res.state;
          doneCount++;
        } catch (e) {
          const errMsg = e instanceof Error ? e.message : String(e);
          const uncertain = /UNCERTAIN|TIMEOUT|불확실|시간 초과/i.test(errMsg);
          const failedStatus = uncertain ? "uncertain" : "failed";
          state = {
            ...state,
            pausedReason: isPauseError(errMsg) ? errMsg : undefined,
            attempts: {
              ...state.attempts,
              [clip.id]: {
                status: failedStatus,
                at: Date.now(),
                attemptId,
                message: errMsg,
              },
            },
          };
          updateFv(state, lib);
          const notice = `${clip.id} 중단 (${failedStatus === "uncertain" ? "결과 확인 필요 · 재전송 금지" : "실패"}): ${errMsg}`;
          say(notice);
          notify(notice);
          break;
        }
      }
      if (!stopping.current && doneCount > 0) {
        say(
          `${doneCount}개 동영상 클립을 등록했습니다. 미리보기로 순서와 길이를 확인하세요.`,
        );
      } else if (stopping.current) {
        say(
          `일시정지됨 · 지금까지 ${doneCount}개 등록했습니다. '이어 만들기'로 남은 항목만 계속할 수 있습니다.`,
        );
      }
    } finally {
      working(false);
      setStop(false);
    }
  }

  async function runTrial() {
    trialDialog.current?.close();
    if (!window.nuniAI) {
      say(
        "단독 HTML에서는 시험 프롬프트를 복사해 원하는 동영상 AI에서 직접 시험하세요.",
      );
      return;
    }
    const tests = trialClips(fv.brief.ratio, fv.clipSeconds);
    working(true);
    let savedCount = 0;
    try {
      for (const tc of tests) {
        say(
          `${tc.id} · ${aiLabel} 시험 동영상 생성을 요청 중입니다 (기준 이미지 없음)...`,
        );
        const data = await window.nuniAI.request(
          "text-video",
          videoAI,
          tc.grokPrompt,
        );
        download(`${tc.id}-${videoAI}-trial.mp4`, data);
        savedCount++;
      }
      say(
        `시험 동영상 ${savedCount}개 생성·저장 완료. 실제 파일 길이와 A→B 경계, 화풍 일관성을 확인하세요.`,
      );
    } catch (e) {
      say(`시험 제작 중단 (${savedCount}/2 완료): ${String(e)}`);
    } finally {
      working(false);
    }
  }

  async function copy(text: string) {
    if (await copyText(text)) {
      say("프롬프트를 복사했습니다.");
      notify("프롬프트를 클립보드에 복사했습니다.", { tone: "info" });
    } else {
      say("복사가 차단되었습니다. 텍스트를 직접 선택해 복사하세요.");
      notify("복사가 차단되었습니다. 텍스트를 직접 선택해 복사하세요.");
    }
  }

  function useAsset(clip: ClipPlan, x: Asset) {
    if (x.kind !== "video") return;
    if (x.job !== clip.id && !confirm("이 동영상을 현재 클립에도 사용할까요?"))
      return;
    const basis = JSON.stringify([
      clip.id,
      "video",
      clip.grokPrompt,
      clip.sceneId,
    ]);
    const job = jobs.find((j) => j.key === clip.id) ?? {
      key: clip.id,
      scene: clip.sceneId,
      kind: "video" as const,
      start: clip.startMs,
      end: clip.endMs,
      label: clip.id + " 동영상",
      ref: "",
      basis,
      prompt: clip.grokPrompt,
    };
    const nextLib = bind(
      m,
      job,
      x.job === clip.id ? x : { ...x, id: crypto.randomUUID() },
    );
    updateFv(
      {
        ...fv,
        attempts: {
          ...fv.attempts,
          [clip.id]: {
            status: "completed",
            at: Date.now(),
            attemptId: crypto.randomUUID(),
            message: "보관함에서 선택",
          },
        },
      },
      nextLib,
    );
    archiveDialog.current?.close();
    say(`${clip.id} 영상을 선택한 버전으로 교체했습니다.`);
  }

  const remainingClips = clips.filter((c) => !selected(m, c.id));
  const failedClips = clips.filter(
    (c) => fv.attempts[c.id]?.status === "failed",
  );
  const completedPairs = clips
    .map((c) => ({ clip: c, asset: selected(m, c.id) }))
    .filter((x): x is { clip: ClipPlan; asset: Asset } => !!x.asset);

  return (
    <div className="production">
      {/* Top stats summary */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
          gap: 8,
          padding: "8px 14px",
          fontSize: 12,
          borderBottom: "1px solid var(--line, #cbd5e1)",
        }}
      >
        <div>
          <small style={{ opacity: 0.7 }}>전체 낭송 시간</small>
          <div>
            <b>{(summary.totalDurationMs / 1000).toFixed(1)}초</b>
          </div>
        </div>
        <div>
          <small style={{ opacity: 0.7 }}>스토리보드 장면</small>
          <div>
            <b>{summary.sceneCount}개</b>
          </div>
        </div>
        <div>
          <small style={{ opacity: 0.7 }}>생성 예정 / 완료</small>
          <div>
            <b>
              {summary.plannedCount} / {summary.completedCount}개
            </b>
          </div>
        </div>
        <div>
          <small style={{ opacity: 0.7 }}>확보 시간</small>
          <div>
            <b>{(summary.securedMs / 1000).toFixed(1)}초</b>
          </div>
        </div>
        <div>
          <small style={{ opacity: 0.7 }}>부족 시간</small>
          <div
            style={{ color: summary.shortfallMs > 0 ? "#c2410c" : "#15803d" }}
          >
            <b>{(summary.shortfallMs / 1000).toFixed(1)}초</b>
          </div>
        </div>
        <div>
          <small style={{ opacity: 0.7 }}>전체 진행률</small>
          <div>
            <b>{summary.progressPct.toFixed(0)}%</b>
          </div>
        </div>
        <div>
          <small style={{ opacity: 0.7 }}>영상 기능 확인</small>
          <div>
            <b>{aiState}</b>
          </div>
        </div>
      </div>

      <div className="jobMeter">
        <span style={{ width: summary.progressPct + "%" }} />
      </div>

      <div className="mediaNotice" role="status">
        {msg ||
          fv.pausedReason ||
          "기준 이미지 없이 선택한 AI(Gemini · Grok) 또는 프롬프트 복사로 모든 클립을 순차 생성합니다."}
      </div>

      <div className="mediaGrid">
        {/* Left: Clip list */}
        <fieldset disabled={busy} className="jobList">
          <h2>클립 순서 ({clips.length})</h2>
          {clips.map((c) => {
            const file = selected(m, c.id);
            const att = fv.attempts[c.id];
            const isShort =
              file &&
              Math.round(file.seconds * 1000) + 150 < c.endMs - c.startMs;
            const badge = file
              ? isShort
                ? "길이 부족"
                : "완료"
              : attemptLabel(att?.status);
            return (
              <button
                key={c.id}
                className={c.id === activeClip?.id ? "active" : ""}
                onClick={() => pick(c.id)}
              >
                <span className="jobThumb">
                  {file ? (
                    <video muted preload="metadata" src={file.data} />
                  ) : (
                    "▶"
                  )}
                </span>
                <span>
                  <b>{c.id}</b>
                  <small>
                    {clock(c.startMs / 1000)}~{clock(c.endMs / 1000)} ·{" "}
                    {c.targetSeconds.toFixed(1)}초
                    {file ? ` / 실제 ${file.seconds.toFixed(1)}초` : ""} ·{" "}
                    {badge}
                  </small>
                </span>
              </button>
            );
          })}
          <MusicJobButton
            m={m}
            total={total}
            onClick={() => openMusic.current?.()}
          />
        </fieldset>

        {/* Center: Clip detail & preview */}
        {activeClip && (
          <fieldset disabled={busy} className="jobPreview">
            <div className="row">
              <h2>
                {activeClip.id} ({activeClip.sceneId}) · 목표{" "}
                {activeClip.targetSeconds.toFixed(1)}초
              </h2>
              <small>
                {activeAsset
                  ? `실제 ${activeAsset.seconds.toFixed(2)}초 · ${activeAsset.width}×${activeAsset.height}`
                  : attemptLabel(activeAttempt?.status)}
              </small>
            </div>

            <div className="viewerBox">
              {activeAsset ? (
                <video controls preload="metadata" src={activeAsset.data} />
              ) : (
                <p>
                  {activeAttempt?.status === "uncertain"
                    ? `이전 요청 결과가 불확실합니다. ${aiLabel} 탭을 확인한 뒤 파일을 가져오거나 직접 확인하세요.`
                    : "아직 등록된 동영상이 없습니다."}
                </p>
              )}
            </div>

            {activeAsset &&
              Math.round(activeAsset.seconds * 1000) + 150 <
                activeClip.endMs - activeClip.startMs && (
                <div className="alert">
                  실제 길이({activeAsset.seconds.toFixed(2)}초)가 목표(
                  {activeClip.targetSeconds.toFixed(2)}초)보다 부족합니다. 정지
                  화면으로 자동 연장하지 않으므로 재생성하거나 파일을
                  교체하세요.
                </div>
              )}

            {activeClip.excerpt && (
              <p style={{ fontSize: 13, opacity: 0.9 }}>
                <b>낭송 원문:</b> {activeClip.excerpt}
              </p>
            )}

            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <label
                style={{
                  display: "flex",
                  gap: 4,
                  alignItems: "center",
                  fontSize: 12,
                }}
              >
                <input
                  type="checkbox"
                  checked={activeClip.hasCharacters}
                  onChange={(e) =>
                    updateClip(
                      activeClip.id,
                      { hasCharacters: e.target.checked },
                      true,
                    )
                  }
                />
                <span>인물 설정 포함</span>
              </label>
              <select
                aria-label="연속성 방식"
                value={activeClip.continuity}
                onChange={(e) =>
                  updateClip(
                    activeClip.id,
                    {
                      continuity: e.target.value as
                        | "continuous"
                        | "independent",
                    },
                    true,
                  )
                }
              >
                <option value="independent">독립 장면</option>
                <option value="continuous">이전 클립과 연속</option>
              </select>
              <label
                style={{
                  display: "flex",
                  gap: 4,
                  alignItems: "center",
                  fontSize: 12,
                }}
                title="연속 장면 생성 시 이전 클립의 마지막 프레임을 자동으로 추출해 시작 화면으로 첨부합니다."
              >
                <input
                  type="checkbox"
                  checked={chainLastFrame}
                  onChange={(e) =>
                    updateFv({ ...fv, chainLastFrame: e.target.checked })
                  }
                />
                <span>마지막 프레임 자동 이어쓰기</span>
              </label>
              {clips.length > 1 && (
                <button
                  type="button"
                  onClick={setAllContinuous}
                  title="2번 클립부터 모두 이전 클립과 연속으로 연결합니다."
                >
                  전체 연속으로
                </button>
              )}
            </div>

            {willChainFrame && prevClip && (
              <div className="lastFrameBar">
                {activeStartFrame ? (
                  <>
                    <img
                      src={activeStartFrame}
                      alt={`${prevClip.id} 마지막 프레임`}
                    />
                    <div className="lastFrameInfo">
                      <b>
                        연속 이어쓰기 활성 · {prevClip.id} 끝 프레임에서 이어
                        생성
                      </b>
                      <small>
                        생성 시 이 이미지가 시작 화면으로 자동 첨부되어 인물과
                        배경이 끊김 없이 이어집니다.
                      </small>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        download(
                          `${prevClip.id}-last-frame.png`,
                          activeStartFrame,
                        )
                      }
                    >
                      마지막 프레임 저장 ↓
                    </button>
                  </>
                ) : (
                  <small>
                    {prevAsset
                      ? `이전 클립(${prevClip.id}) 마지막 프레임을 추출하는 중입니다…`
                      : `이전 클립(${prevClip.id})이 완성되면 마지막 프레임을 자동 추출해 시작 화면으로 이어서 생성합니다.`}
                  </small>
                )}
              </div>
            )}

            <div className="row">
              <b>한국어 연출 설명</b>
            </div>
            <textarea
              aria-label="한국어 연출 설명"
              value={activeClip.koNote}
              onChange={(e) =>
                updateClip(activeClip.id, { koNote: e.target.value })
              }
            />

            <div className="row">
              <b>
                AI 전달 프롬프트 (
                {willChainFrame && prevAsset
                  ? "마지막 프레임 연속 이어쓰기 · 대사/자막/BGM 제외"
                  : "텍스트 전용 · 대사/자막/BGM 제외"}
                )
              </b>
              <div className="inlineBtns">
                <button
                  onClick={() =>
                    copy(
                      willChainFrame && prevAsset && prevClip
                        ? adaptPromptForStartFrame(
                            activeClip.grokPrompt,
                            prevClip.id,
                          )
                        : activeClip.grokPrompt,
                    )
                  }
                >
                  프롬프트 복사
                </button>
                <button onClick={() => updateClip(activeClip.id, {}, true)}>
                  기본값 복원
                </button>
              </div>
            </div>
            <textarea
              aria-label="AI 전달 프롬프트"
              value={activeClip.grokPrompt}
              onChange={(e) =>
                updateClip(activeClip.id, { grokPrompt: e.target.value })
              }
            />
          </fieldset>
        )}

        {/* Right: Quick guide / fallback */}
        <div className="mediaActions">
          <div className="stopQueue">
            {" "}
            {busy && (
              <button
                disabled={stop}
                onClick={() => {
                  stopping.current = true;
                  setStop(true);
                }}
              >
                {stop ? "정지 예약" : "일시정지"}
              </button>
            )}
          </div>
          <AIContext provider={videoAI} locked={busy} />
          <ChatPin busy={busy} />
          <MusicPicker
            m={m}
            b={b}
            total={total}
            save={save}
            busy={busy}
            working={working}
            openRef={openMusic}
          />
          {activeClip && (
            <fieldset disabled={busy}>
              <h2>{activeClip.id} · 클립 제작</h2>
              <div className="localActions">
                {window.nuniAI && (
                  <button
                    className="primary"
                    onClick={() => runQueue([activeClip], !!activeAsset)}
                  >
                    {activeAsset ? "재생성 (이전 버전 보존)" : "개별 생성"}
                  </button>
                )}
                <label className="actionBtn">
                  {activeAsset ? "파일 교체" : "파일 가져오기"}
                  <input
                    hidden
                    type="file"
                    accept={accept("video")}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) addFile(activeClip, f);
                    }}
                  />
                </label>
                <button onClick={() => archiveDialog.current?.showModal()}>
                  이전 결과 선택
                </button>
              </div>
            </fieldset>
          )}
          <Ribbon label="대상 · 진행" disabled={busy}>
            <select
              aria-label="제작 테이크"
              value={p.active}
              onChange={(e) => selectTake(+e.target.value)}
            >
              {p.takes.map((v, i) => (
                <option key={i} value={i}>
                  {v.name}
                </option>
              ))}
            </select>
            <span className="ribbonStat">
              {summary.completedCount} / {summary.plannedCount} 완료
            </span>
            <button onClick={board}>장면표</button>
            <button onClick={() => archiveDialog.current?.showModal()}>
              보관함 {m.assets.length}
            </button>
            <button
              onClick={() =>
                download(
                  (p.title || "작품") + ".fullvideo.media.json",
                  new Blob(
                    [
                      JSON.stringify(
                        {
                          format: "nuni.media.v1",
                          mode: "full-video",
                          ratio: b.ratio,
                          durationMs: total,
                          clipSeconds: fv.clipSeconds,
                          brief: fv.brief,
                          jobs: pack(jobs, { ...m, fullVideo: fv }),
                        },
                        null,
                        2,
                      ),
                    ],
                    { type: "application/json" },
                  ),
                )
              }
            >
              작업표 저장 ↓
            </button>
            <button onClick={() => setBriefOpen((v) => !v)}>
              {briefOpen ? "공통 연출 닫기" : "공통 연출 설정"}
            </button>
            <button onClick={resetAll}>처음부터 다시</button>
          </Ribbon>
          {window.nuniAI && (
            <Ribbon label="AI 일괄 제작" disabled={false}>
              <select
                aria-label="동영상 제작 AI"
                disabled={busy}
                value={videoAI}
                onChange={(e) => {
                  const v = e.target.value as "gemini" | "grok";
                  setVideoAI(v);
                  saveMediaAI(v);
                  setAiState("미확인");
                }}
              >
                <option value="gemini">Gemini</option>
                <option value="grok">Grok</option>
              </select>
              <button disabled={busy} onClick={checkAI}>
                영상 기능 확인
              </button>
              <button
                disabled={busy}
                onClick={() => trialDialog.current?.showModal()}
              >
                시험 영상 (2클립)
              </button>
              <button
                className="primary"
                disabled={busy || !remainingClips.length}
                onClick={() => runQueue(remainingClips, false)}
              >
                {summary.completedCount ? "이어 만들기" : "전체 영상 생성"} (
                {remainingClips.length})
              </button>
              {failedClips.length > 0 && (
                <button
                  disabled={busy}
                  onClick={() => runQueue(failedClips, true)}
                >
                  실패 재시도 ({failedClips.length})
                </button>
              )}
              <button
                disabled={busy || !completedPairs.length}
                onClick={() => {
                  setPreviewIdx(0);
                  previewDialog.current?.showModal();
                }}
              >
                전체 미리보기
              </button>
            </Ribbon>
          )}
          {briefOpen && (
            <div
              style={{
                margin: "0 14px 10px",
                padding: 12,
                border: "1px solid var(--line, #cbd5e1)",
                borderRadius: 8,
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: 8,
                fontSize: 12,
              }}
            >
              {(
                [
                  ["theme", "작품 주제·메시지"],
                  ["audience", "대상 시청자"],
                  ["style", "전체 화풍"],
                  ["era", "시대적 배경"],
                  ["setting", "공간적 배경"],
                  ["characters", "주요 등장인물 외형·복장"],
                  ["lighting", "공통 색감·조명"],
                  ["moodArc", "감정 변화·전개"],
                  ["pace", "영상 속도·분위기"],
                ] as const
              ).map(([k, label]) => (
                <label
                  key={k}
                  style={{ display: "flex", flexDirection: "column", gap: 3 }}
                >
                  <span>{label}</span>
                  <input
                    value={fv.brief[k]}
                    onChange={(e) => updateBrief({ [k]: e.target.value })}
                  />
                </label>
              ))}
              <label
                style={{ display: "flex", flexDirection: "column", gap: 3 }}
              >
                <span>클립 목표 길이</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <select
                    value={fv.clipSeconds}
                    onChange={(e) => replan(Number(e.target.value))}
                  >
                    {CLIP_SECOND_CHOICES.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}초
                      </option>
                    ))}
                  </select>
                  <button onClick={() => replan(fv.clipSeconds)}>
                    클립 재계산
                  </button>
                </div>
              </label>
            </div>
          )}

          <fieldset disabled={busy} className="artDirection">
            <h2>전체 동영상 제작 안내</h2>
            <p style={{ fontSize: 12, lineHeight: 1.5 }}>
              • 기준 이미지 생성 단계를 생략하고 텍스트만으로 모든 장면을
              동영상으로 제작합니다(이미지 작업 0건).
              <br />• 오른쪽에서 <b>Gemini</b> 또는 <b>Grok</b>을 선택해 자동
              요청하거나, 프롬프트를 복사해 원하는 외부 동영상 AI에서 생성 후
              <b> 파일 가져오기</b>로 등록할 수 있습니다.
              <br />• 생성 동영상의 자체 음성은 최종 출력 시 자동 음소거됩니다.
            </p>
            <hr />
            <h2>현재 상태 요약</h2>
            <p style={{ fontSize: 12 }}>
              미완료: {summary.missingClipIds.length}개
              <br />
              길이 부족: {summary.shortClipIds.length}개
              {activeJob && (
                <>
                  <br />
                  선택 작업: {activeJob.key}
                </>
              )}
            </p>
          </fieldset>
        </div>
      </div>

      {/* Archive dialog */}
      <dialog ref={archiveDialog} className="sync mediaArchive">
        <div className="row">
          <h2>동영상 보관함</h2>
          <button onClick={() => archiveDialog.current?.close()}>닫기</button>
        </div>
        <p>
          {activeClip?.id}에 사용할 버전을 고르세요. 재생성해도 이전 버전은
          보관함에 남습니다.
        </p>
        {m.assets
          .filter((x) => x.kind === "video")
          .slice()
          .reverse()
          .map((x) => (
            <div className="archived" key={x.id}>
              <video controls preload="metadata" src={x.data} />
              <div>
                <b>{x.name}</b>
                <small>
                  {x.job} · {x.from} · {x.seconds.toFixed(2)}초
                </small>
                <div className="transport">
                  <button onClick={() => download(x.name, x.data)}>저장</button>
                  {activeClip && (
                    <button onClick={() => useAsset(activeClip, x)}>
                      사용
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
      </dialog>

      {/* 2-clip verification trial dialog */}
      <dialog ref={trialDialog} className="sync">
        <div className="row">
          <h2>시험 영상 제작 (2클립)</h2>
          <button onClick={() => trialDialog.current?.close()}>닫기</button>
        </div>
        <p style={{ fontSize: 13 }}>
          예상 요청 수: <b>2건</b> (텍스트 전용 동영상 A → B · 선택 AI:{" "}
          <b>{aiLabel}</b>). 구독 사용량이 차감될 수 있으며 별도 API 키는
          사용하지 않습니다.
        </p>
        <textarea
          readOnly
          style={{ width: "100%", minHeight: 110 }}
          value={trialPrompt(fv.brief.ratio, fv.clipSeconds)}
        />
        <div className="transport" style={{ marginTop: 10 }}>
          <button
            onClick={() => copy(trialPrompt(fv.brief.ratio, fv.clipSeconds))}
          >
            시험 지시문 복사
          </button>
          <button className="primary" onClick={runTrial}>
            {aiLabel}으로 2클립 시험 시작
          </button>
        </div>
      </dialog>

      {/* Sequence preview dialog */}
      <dialog ref={previewDialog} className="sync" style={{ maxWidth: 820 }}>
        <div className="row">
          <h2>완료 클립 전체 미리보기</h2>
          <button
            onClick={() => {
              previewAudio.current?.pause();
              previewDialog.current?.close();
            }}
          >
            닫기
          </button>
        </div>
        {completedPairs[previewIdx] && (
          <>
            <p style={{ fontSize: 12 }}>
              {previewIdx + 1} / {completedPairs.length} ·{" "}
              {completedPairs[previewIdx].clip.id} (
              {completedPairs[previewIdx].asset.seconds.toFixed(2)}초)
            </p>
            <video
              key={completedPairs[previewIdx].asset.id}
              src={completedPairs[previewIdx].asset.data}
              controls
              muted
              autoPlay
              style={{ width: "100%", maxHeight: 420, background: "#000" }}
              onEnded={() => {
                if (previewIdx + 1 < completedPairs.length)
                  setPreviewIdx((i) => i + 1);
              }}
            />
            <div className="transport" style={{ marginTop: 8 }}>
              <button
                disabled={previewIdx <= 0}
                onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
              >
                이전 클립
              </button>
              <button
                disabled={previewIdx + 1 >= completedPairs.length}
                onClick={() =>
                  setPreviewIdx((i) =>
                    Math.min(completedPairs.length - 1, i + 1),
                  )
                }
              >
                다음 클립
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
