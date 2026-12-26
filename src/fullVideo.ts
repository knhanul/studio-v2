import { assemblePrompt, direction, type Art } from "./art.ts";
import { sid, sceneCues, type Board, type Context } from "./board.ts";
import type { Asset, Library } from "./media.ts";

export type ProductionMode = "image" | "full-video";
export type Continuity = "continuous" | "independent";
export type AttemptStatus =
  | "pending"
  | "sent"
  | "uncertain"
  | "completed"
  | "failed";

export type DirectorBrief = {
  theme: string;
  audience: string;
  style: string;
  era: string;
  setting: string;
  characters: string;
  lighting: string;
  moodArc: string;
  pace: string;
  ratio: string;
};

export type ClipPlan = {
  id: string;
  sceneIndex: number;
  sceneId: string;
  clipIndex: number;
  startMs: number;
  endMs: number;
  targetSeconds: number;
  excerpt: string;
  purpose: string;
  startState: string;
  action: string;
  backgroundMotion: string;
  camera: string;
  cameraMove: string;
  lighting: string;
  endState: string;
  prevLink: string;
  nextLink: string;
  hasCharacters: boolean;
  continuity: Continuity;
  koNote: string;
  grokPrompt: string;
};

export type ClipAttempt = {
  status: AttemptStatus;
  at: number;
  attemptId: string;
  code?: string;
  message?: string;
};

export type FullVideoState = {
  clipSeconds: number;
  brief: DirectorBrief;
  clips: ClipPlan[];
  attempts: Record<string, ClipAttempt>;
  pausedReason?: string;
  testAccepted?: boolean;
  boardStamp?: string;
  /** When true (default), continuous clips auto-attach the previous clip's last frame. */
  chainLastFrame?: boolean;
};

export function boardStampOf(b: Board) {
  return JSON.stringify([
    b.ratio,
    b.style,
    b.art ?? null,
    b.clipSeconds ?? 10,
    b.scenes.map((s) => [s.startMs, s.kind, s.title, s.visual, s.motion, s.mood]),
  ]);
}

export function clipsMatchBoard(
  fv: FullVideoState,
  b: Board,
  total: number,
) {
  if (!fv.clips.length) return false;
  if (fv.clipSeconds !== (b.clipSeconds ?? 10)) return false;
  if (fv.clips[0].startMs !== 0 || fv.clips.at(-1)?.endMs !== total)
    return false;
  for (let i = 0; i < b.scenes.length; i++) {
    const sc = fv.clips.filter((c) => c.sceneIndex === i);
    const endMs = b.scenes[i + 1]?.startMs ?? total;
    if (!sc.length || sc[0].startMs !== b.scenes[i].startMs || sc.at(-1)!.endMs !== endMs)
      return false;
  }
  return fv.clips.every((c) => c.sceneIndex >= 0 && c.sceneIndex < b.scenes.length);
}

export const CLIP_SECOND_CHOICES = [5, 6, 8, 10, 15] as const;

export const freshBrief = (ratio = "16:9", style = ""): DirectorBrief => ({
  theme: "",
  audience: "일반 시청자",
  style: style || "차분한 색감, 자연스러운 빛, 회화적이고 섬세한 질감",
  era: "",
  setting: "",
  characters: "",
  lighting: "부드러운 자연광, 절제된 색 대비",
  moodArc: "",
  pace: "느리고 여운 있는 호흡",
  ratio,
});

export function cid(sceneIndex: number, clipIndex: number) {
  return sid(sceneIndex) + "-C" + String(clipIndex + 1).padStart(2, "0");
}

function guessHasCharacters(text: string, characters: string) {
  if (!characters.trim()) return false;
  return /사람|아이|소년|소녀|어머니|아버지|할머니|할아버지|그녀|그가|우리|나|당신|누구|친구|연인|제자|예수|목자|여인|남자|여자|손|발|눈물|얼굴|미소|걸|서 있|앉|바라보/.test(
    text,
  );
}

export function adaptPromptForStartFrame(
  prompt: string,
  prevClipId?: string,
): string {
  const base = prompt.trim();
  const continuationLine = prevClipId
    ? `Start seamlessly from the attached opening frame (the exact final frame of ${prevClipId}), preserving the exact subject appearance, clothing, lighting, color palette, and camera framing with no jump cut, flash, or reset.`
    : "Start seamlessly from the attached opening frame (the exact final frame of the previous clip), preserving the exact subject appearance, clothing, lighting, color palette, and camera framing with no jump cut, flash, or reset.";
  const replaced = base.replace(
    /directly from text\s*\(no reference image required\)/i,
    "continuing seamlessly from the attached opening frame",
  );
  if (/attached opening frame/i.test(replaced)) {
    return /preserving the exact subject appearance/i.test(replaced)
      ? replaced
      : `${continuationLine} ${replaced}`;
  }
  return `${continuationLine} ${replaced}`;
}

export function composeClipPrompt(
  brief: DirectorBrief,
  clip: Omit<ClipPlan, "koNote" | "grokPrompt">,
  prev?: ClipPlan,
  art?: Art,
  hasStartFrame = false,
) {
  const noPerson = art?.subject === 4 || !clip.hasCharacters;
  const styleDirective = art
    ? assemblePrompt(art, "text-to-video", {
        hasCharacters: !noPerson,
        extraStyle: brief.style,
      })
    : brief.style.trim() || "cinematic calm natural aesthetics";
  const contLine =
    clip.continuity === "continuous" && prev?.endState
      ? `이전 클립 종료 상태(${prev.endState})에서 자연스럽게 이어 시작하세요.`
      : "독립된 새로운 시선으로 장면을 열어 주세요.";
  const charLine =
    !noPerson && brief.characters.trim()
      ? `등장인물 설정 · ${brief.characters.trim()}`
      : "";

  const koParts = [
    `[목표] ${clip.targetSeconds.toFixed(1)}초 · ${brief.ratio} · ${clip.continuity === "continuous" ? "연속 장면" : "독립 장면"}`,
    clip.purpose && `연출 목적: ${clip.purpose}`,
    `시작 상태: ${clip.startState}`,
    charLine,
    `움직임/행동: ${clip.action}`,
    `배경 움직임: ${clip.backgroundMotion}`,
    `카메라: ${clip.camera} / ${clip.cameraMove}`,
    `빛과 색: ${clip.lighting}`,
    `종료 상태: ${clip.endState}`,
    clip.nextLink && `다음 연결: ${clip.nextLink}`,
  ].filter(Boolean);

  const grokParts = [
    hasStartFrame
      ? `Create a ${clip.targetSeconds.toFixed(0)}-second silent cinematic video clip in ${brief.ratio} aspect ratio, continuing seamlessly from the attached opening frame.`
      : `Create a ${clip.targetSeconds.toFixed(0)}-second silent cinematic video clip in ${brief.ratio} aspect ratio directly from text (no reference image required).`,
    hasStartFrame
      ? "Start seamlessly from the attached opening frame (the exact final frame of the previous clip), preserving the exact subject appearance, clothing, lighting, color palette, and camera framing with no jump cut, flash, or reset."
      : "",
    brief.theme.trim() ? `Theme: ${brief.theme.trim()}.` : "",
    brief.era.trim() ? `Era: ${brief.era.trim()}.` : "",
    brief.setting.trim() ? `Setting: ${brief.setting.trim()}.` : "",
    `Visual style & direction: ${styleDirective}.`,
    `Lighting & palette: ${clip.lighting || brief.lighting}.`,
    `Pace & mood: ${brief.pace || "slow, contemplative"}.`,
    clip.continuity === "continuous" && prev?.endState
      ? `Continuity: seamlessly continue from the previous shot's ending state (${prev.endState}).`
      : "",
    charLine ? `Characters (keep consistent): ${brief.characters.trim()}.` : "",
    `Opening frame: ${clip.startState}.`,
    `Main action: ${clip.action}.`,
    `Ambient motion: ${clip.backgroundMotion}.`,
    `Camera: ${clip.camera}, ${clip.cameraMove}.`,
    `Ending frame: ${clip.endState}.`,
    !clip.nextLink
      ? "Closing beat: leave a calm, lingering visual afterglow for the final 1–2 seconds as the motion gently settles instead of cutting abruptly."
      : "",
    contLine,
    "STRICT: No spoken dialogue, no voiceover, no subtitles, no on-screen text, no logos, no watermarks, no background music.",
  ].filter(Boolean);

  return {
    koNote: koParts.join("\n"),
    grokPrompt: grokParts.join(" "),
  };
}

export function planClips(
  b: Board,
  c: Context,
  clipSeconds = 10,
  existingBrief?: DirectorBrief,
  prevClips?: ClipPlan[],
): ClipPlan[] {
  const stepMs = Math.max(2000, Math.min(15000, Math.round(clipSeconds * 1000)));
  const brief = existingBrief ?? {
    ...freshBrief(b.ratio, direction(b.style, b.art)),
    theme: c.guide?.theme ?? "",
    moodArc: c.guide?.direction ?? "",
  };
  const oldById = new Map((prevClips ?? []).map((x) => [x.id, x]));
  const result: ClipPlan[] = [];

  b.scenes.forEach((s, sceneIndex) => {
    const sceneEnd = b.scenes[sceneIndex + 1]?.startMs ?? c.total;
    const durationMs = sceneEnd - s.startMs;
    const count = Math.max(1, Math.ceil(durationMs / stepMs));
    const sceneId = sid(sceneIndex);

    // Split scene evenly unless cue boundaries sit close to the split point.
    const cuts = [s.startMs];
    const cues = sceneCues(c, s.startMs, sceneEnd);
    for (let k = 1; k < count; k++) {
      const ideal = s.startMs + Math.round((durationMs * k) / count);
      const minBound = cuts[cuts.length - 1] + 1500;
      const maxBound = sceneEnd - (count - k) * 1500;
      const nearCue = cues
        .map((q) => q.endMs)
        .filter((t) => t >= minBound && t <= maxBound)
        .sort((a, z) => Math.abs(a - ideal) - Math.abs(z - ideal))[0];
      const chosen =
        nearCue !== undefined && Math.abs(nearCue - ideal) <= stepMs * 0.25
          ? nearCue
          : Math.max(minBound, Math.min(maxBound, ideal));
      cuts.push(chosen);
    }
    cuts.push(sceneEnd);

    for (let clipIndex = 0; clipIndex < count; clipIndex++) {
      const id = cid(sceneIndex, clipIndex);
      const startMs = cuts[clipIndex];
      const endMs = cuts[clipIndex + 1];
      const targetSeconds = Math.max(0.1, (endMs - startMs) / 1000);
      const excerpt = sceneCues(c, startMs, endMs)
        .map((q) => q.text)
        .join(" ")
        .trim();
      const prev = result.at(-1);
      const old = oldById.get(id);
      const continuity: Continuity =
        old?.continuity ??
        (b.pace === "long"
          ? result.length > 0
            ? "continuous"
            : "independent"
          : clipIndex > 0
            ? "continuous"
            : "independent");
      const baseText = [excerpt, s.visual, s.title].filter(Boolean).join(" ");
      const hasCharacters =
        old?.hasCharacters ?? guessHasCharacters(baseText, brief.characters);

      const core: Omit<ClipPlan, "koNote" | "grokPrompt"> = {
        id,
        sceneIndex,
        sceneId,
        clipIndex,
        startMs,
        endMs,
        targetSeconds,
        excerpt,
        purpose: old?.purpose || s.mood || s.title,
        startState:
          old?.startState ||
          (clipIndex > 0 && prev
            ? prev.endState
            : s.visual || s.title || "고요한 도입 화면"),
        action:
          old?.action ||
          s.motion ||
          (excerpt ? `${excerpt.slice(0, 80)}의 정서를 담은 절제된 움직임` : "부드럽고 잔잔한 움직임"),
        backgroundMotion:
          old?.backgroundMotion || "바람·빛·입자가 느리게 흐르는 자연스러운 환경 움직임",
        camera:
          old?.camera ||
          (clipIndex % 3 === 0
            ? "wide establishing shot"
            : clipIndex % 3 === 1
              ? "medium contemplative shot"
              : "gentle close-up shot"),
        cameraMove:
          old?.cameraMove ||
          (clipIndex % 2 === 0 ? "slow push-in" : "subtle pan with steady horizon"),
        lighting: old?.lighting || brief.lighting || "soft natural diffused light",
        endState:
          old?.endState ||
          (clipIndex + 1 < count
            ? `${s.title}의 여운이 유지된 안정적인 구도`
            : `${s.title}의 감정이 가라앉는 고요한 마무리 구도`),
        prevLink: prev ? prev.id : "",
        nextLink: clipIndex + 1 < count ? cid(sceneIndex, clipIndex + 1) : "",
        hasCharacters,
        continuity,
      };
      const built = composeClipPrompt(brief, core, prev, b.art);
      result.push({
        ...core,
        koNote: old?.koNote || built.koNote,
        grokPrompt: old?.grokPrompt || built.grokPrompt,
      });
    }
  });

  return result;
}

export function freshFullVideo(
  b: Board,
  c: Context,
  clipSeconds = 10,
): FullVideoState {
  const brief: DirectorBrief = {
    ...freshBrief(b.ratio, direction(b.style, b.art)),
    theme: c.guide?.theme ?? "",
    moodArc: c.guide?.direction ?? "",
  };
  return {
    clipSeconds,
    brief,
    clips: planClips(b, c, clipSeconds, brief),
    attempts: {},
    boardStamp: boardStampOf(b),
    chainLastFrame: true,
  };
}

export function trialPrompt(ratio: string, clipSeconds: number) {
  const len = Math.max(4, Math.min(10, Math.round(clipSeconds)));
  return `기준 이미지를 따로 만들거나 요구하지 말고 텍스트에서 직접 동영상 두 개를 만들어 주세요. 각각 ${len}초, ${ratio}, 푸른 새벽빛의 잔잔한 수채화 분위기입니다. A는 안개가 걷히는 호수 전경에서 카메라가 천천히 전진합니다. B는 같은 호숫가의 갈대 끝에 맺힌 이슬이 바람에 흔들리는 근접 장면입니다. 글자와 대사는 넣지 마세요. A와 B를 독립된 영상으로 만든 뒤 A → B 순서로 잘라내거나 겹치지 않고 연결해 재생 가능한 단일 동영상 파일로 제공해 주세요. 이 환경에서 병합이 불가능하면 두 원본을 각각 제공하고 가능한 범위를 알려 주세요.`;
}

export function trialClips(ratio: string, clipSeconds: number): ClipPlan[] {
  const len = Math.max(4, Math.min(10, Math.round(clipSeconds)));
  const brief = freshBrief(
    ratio,
    "푸른 새벽빛의 잔잔한 수채화 분위기, 부드러운 번짐, 자연스러운 종이 질감",
  );
  const aCore: Omit<ClipPlan, "koNote" | "grokPrompt"> = {
    id: "TEST-A",
    sceneIndex: 0,
    sceneId: "TEST",
    clipIndex: 0,
    startMs: 0,
    endMs: len * 1000,
    targetSeconds: len,
    excerpt: "시험 클립 A · 안개가 걷히는 새벽 호수 전경",
    purpose: "구독 텍스트 전용 동영상 생성 확인 (전경)",
    startState: "푸른 새벽빛 아래 옅은 안개가 내려앉은 잔잔한 호수 전경",
    action: "물결이 거의 없이 고요하게 숨 쉬고 안개가 천천히 걷힘",
    backgroundMotion: "먼 산 능선 위로 새벽빛이 은은하게 번짐",
    camera: "wide shot",
    cameraMove: "very slow forward dolly",
    lighting: "soft blue dawn light, delicate watercolor washes",
    endState: "안개가 옅어지며 호숫가 갈대 실루엣이 살짝 보이는 구도",
    prevLink: "",
    nextLink: "TEST-B",
    hasCharacters: false,
    continuity: "independent",
  };
  const aBuilt = composeClipPrompt(brief, aCore);
  const aClip: ClipPlan = { ...aCore, ...aBuilt };

  const bCore: Omit<ClipPlan, "koNote" | "grokPrompt"> = {
    id: "TEST-B",
    sceneIndex: 0,
    sceneId: "TEST",
    clipIndex: 1,
    startMs: len * 1000,
    endMs: len * 2000,
    targetSeconds: len,
    excerpt: "시험 클립 B · 갈대 끝 이슬 근접 장면",
    purpose: "구독 텍스트 전용 동영상 생성 확인 (근접)",
    startState: "같은 푸른 새벽 호숫가의 갈대 끝에 맺힌 투명한 이슬방울 근접",
    action: "가벼운 새벽바람에 갈대와 이슬이 미세하게 흔들림",
    backgroundMotion: "배경의 흐릿한 호수 수면에 새벽빛이 부드럽게 반짝임",
    camera: "close-up shot",
    cameraMove: "steady subtle handheld breathing motion",
    lighting: "soft blue dawn backlight illuminating the dew drop",
    endState: "바람이 잦아들고 이슬이 고요히 빛나는 마무리",
    prevLink: "TEST-A",
    nextLink: "",
    hasCharacters: false,
    continuity: "continuous",
  };
  const bBuilt = composeClipPrompt(brief, bCore, aClip);
  return [aClip, { ...bCore, ...bBuilt }];
}

export function fullVideoSummary(
  fv: FullVideoState | undefined,
  lib: Library,
  totalMs: number,
  sceneCount: number,
) {
  const clips = fv?.clips ?? [];
  let completedCount = 0;
  let securedMs = 0;
  let shortfallMs = 0;
  const missingClipIds: string[] = [];
  const shortClipIds: string[] = [];

  for (const c of clips) {
    const asset: Asset | undefined = lib.assets.find(
      (a) => a.id === lib.chosen[c.id] && a.job === c.id && a.kind === "video",
    );
    const targetMs = Math.max(0, c.endMs - c.startMs);
    if (!asset || asset.seconds <= 0) {
      missingClipIds.push(c.id);
      shortfallMs += targetMs;
      continue;
    }
    completedCount++;
    const actualMs = Math.round(asset.seconds * 1000);
    securedMs += Math.min(targetMs, actualMs);
    if (actualMs + 150 < targetMs) {
      shortfallMs += targetMs - actualMs;
      shortClipIds.push(c.id);
    }
  }

  return {
    totalDurationMs: totalMs,
    sceneCount,
    plannedCount: clips.length,
    completedCount,
    securedMs,
    shortfallMs,
    progressPct: clips.length ? (completedCount / clips.length) * 100 : 0,
    missingClipIds,
    shortClipIds,
  };
}

export function validateFullVideo(fv: FullVideoState) {
  const str = (x: unknown) => typeof x === "string";
  if (
    !fv ||
    !Number.isFinite(fv.clipSeconds) ||
    fv.clipSeconds < 2 ||
    fv.clipSeconds > 30 ||
    !fv.brief ||
    typeof fv.brief !== "object" ||
    !Array.isArray(fv.clips) ||
    !fv.attempts ||
    typeof fv.attempts !== "object" ||
    Array.isArray(fv.attempts)
  )
    throw Error("전체 동영상 설정 오류");
  const b = fv.brief;
  if (
    ![
      b.theme,
      b.audience,
      b.style,
      b.era,
      b.setting,
      b.characters,
      b.lighting,
      b.moodArc,
      b.pace,
      b.ratio,
    ].every(str)
  )
    throw Error("전체 동영상 공통 연출 설정 오류");
  for (const c of fv.clips) {
    if (
      !c ||
      ![
        c.id,
        c.sceneId,
        c.excerpt,
        c.purpose,
        c.startState,
        c.action,
        c.backgroundMotion,
        c.camera,
        c.cameraMove,
        c.lighting,
        c.endState,
        c.prevLink,
        c.nextLink,
        c.koNote,
        c.grokPrompt,
      ].every(str) ||
      !Number.isInteger(c.sceneIndex) ||
      !Number.isInteger(c.clipIndex) ||
      !Number.isSafeInteger(c.startMs) ||
      !Number.isSafeInteger(c.endMs) ||
      c.endMs <= c.startMs ||
      !Number.isFinite(c.targetSeconds) ||
      typeof c.hasCharacters !== "boolean" ||
      !["continuous", "independent"].includes(c.continuity)
    )
      throw Error("전체 동영상 클립 계획 오류");
  }
  for (const att of Object.values(fv.attempts)) {
    if (
      !att ||
      !["pending", "sent", "uncertain", "completed", "failed"].includes(
        att.status,
      ) ||
      !Number.isFinite(att.at) ||
      !str(att.attemptId)
    )
      throw Error("전체 동영상 작업 상태 오류");
  }
  return fv;
}
