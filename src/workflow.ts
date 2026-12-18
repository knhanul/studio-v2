import { current } from "./guide.ts";
import { context, signature, ms } from "./board.ts";
import { tasks, freshMedia, status } from "./media.ts";
import { clock, type Project, type Cue } from "./model.ts";
export const steps = [
  "작품 준비",
  "낭송 녹음",
  "음성 편집",
  "자막 맞추기",
  "스토리보드",
  "미디어 제작",
  "타임라인",
  "영상 출력",
  "작품 분석",
];
export const order = [0, 8, 1, 2, 3, 4, 5, 6, 7];
// Steps the main path passes by: offered beside the next button instead.
export const optional = [8, 2];
function walk(tab: number, by: 1 | -1) {
  let i = order.indexOf(tab) + by;
  while (i > 0 && optional.includes(order[i])) i += by;
  return order[i] as number | undefined;
}
export const forward = (tab: number) => walk(tab, 1);
export const backward = (tab: number) => walk(tab, -1);
// The optional step right after this one, if the main path skips it.
export function detour(tab: number) {
  const n = order[order.indexOf(tab) + 1];
  return optional.includes(n) ? n : undefined;
}
export function inspectCues(cues: Cue[], seconds: number) {
  let edge = 0;
  const errors = new Map<number, string>();
  cues.forEach(({ text, start, end }, i) => {
    if (!text.trim() && start === null && end === null) return;
    const reason = !text.trim()
      ? "자막 내용이 비었습니다"
      : start === null || end === null
        ? "시작 또는 끝 시간이 없습니다"
        : ms(start) < edge
          ? "앞 자막과 시간이 겹칩니다"
          : ms(end) <= ms(start)
            ? "끝 시간을 시작보다 늦게 지정하세요"
            : ms(end) > ms(seconds)
              ? "녹음 길이를 초과했습니다"
              : "";
    if (reason) errors.set(i, reason);
    else edge = ms(end!);
  });
  return errors;
}
export function flow(p: Project) {
  const t = p.takes[p.active],
    b = t?.board,
    body = !!p.body.trim(),
    guide = !!current(p.guide, p);
  const issues = inspectCues(t?.cues ?? [], t?.seconds ?? 0);
  const first = issues.keys().next().value;
  const count = t?.cues.filter((x) => x.text.trim()).length ?? 0;
  const skipped = !!t?.omitCaptions || (!count && !issues.size);
  // No line has any time yet: a task still to do, not an error to flag.
  const pending =
    !skipped &&
    count > 0 &&
    !!t?.cues.every((c) => c.start === null && c.end === null);
  const valid = !!t && (skipped || !issues.size);
  const confirmed = !!b?.confirmed && b.signature === signature(context(p, t));
  const m = t?.media ?? freshMedia();
  const jobs = confirmed ? tasks(b!, ms(t.seconds), m) : [];
  const visual = jobs.filter((x) => x.kind !== "music");
  const ready = visual.filter((x) => status(x, m, jobs) === "ready").length;
  const complete = !!visual.length && ready === visual.length;
  const notes = [
    body ? "원문 입력 완료" : "작품 원문을 입력하세요",
    t ? clock(t.seconds) : "녹음하거나 음성을 가져오세요",
    t ? "편집 선택 사항" : "음성 필요",
    !t
      ? "음성 필요"
      : skipped
        ? "자막 생략"
        : pending
          ? "시간 지정 전 " + count + "행"
          : issues.size
            ? "시간 확인 " + issues.size + "행"
            : count + "행",
    confirmed
      ? b!.scenes.length + "장면 확정"
      : b
        ? b.confirmed
          ? "재확인 필요"
          : "초안 · 확정 필요"
        : "장면 구성 전",
    visual.length
      ? ready + " / " + visual.length + "개 화면"
      : "장면 확정 필요",
    complete ? "미리보기 가능" : "장면 확인",
    complete ? "출력 설정" : "미디어 필요",
    guide ? "가이드 적용됨" : "선택 사항",
  ];
  const access = [
    true,
    true,
    !!t,
    !!t,
    valid || !!b,
    confirmed,
    confirmed,
    confirmed,
    body,
  ];
  // Why a step is closed, and the step that opens it.
  const needVoice = {
    text: "낭송을 녹음하거나 음성을 가져오면 열립니다.",
    step: 1,
  };
  const needScenes = !t
    ? needVoice
    : !(valid || b)
      ? {
          text: "자막 시간을 확인하거나 ‘자막 없이 진행’을 선택하면 열립니다.",
          step: 3,
        }
      : {
          text: "스토리보드에서 장면을 구성하고 ‘전체 장면 확정’을 누르면 열립니다.",
          step: 4,
        };
  const locks = [
    undefined,
    undefined,
    needVoice,
    needVoice,
    needScenes.step === 4 ? undefined : needScenes,
    needScenes,
    needScenes,
    needScenes,
    { text: "작품 준비에서 원문을 입력하면 열립니다.", step: 0 },
  ].map((x, i) => (access[i] ? undefined : x));
  const done = [
    body,
    !!t,
    !!t && t.parent !== undefined,
    valid && !skipped,
    confirmed,
    complete,
    false,
    false,
    guide,
  ];
  const advance = [
    body,
    !!t,
    !!t,
    valid,
    confirmed,
    complete,
    complete && valid,
    false,
    body,
  ];
  const tips = [
    body
      ? "원문을 확인한 뒤 낭송을 녹음하세요. 작품 분석은 선택 사항입니다."
      : "원문을 입력하면 낭송 녹음으로 이동할 수 있습니다.",
    t
      ? "기준 테이크를 선택했습니다. 편집은 건너뛸 수 있습니다."
      : "마이크로 녹음하거나 음성 파일을 가져오세요.",
    "선택 구간을 편집하거나 현재 테이크로 계속하세요.",
    skipped
      ? "자막 없이 진행합니다."
      : pending
        ? "자동 자막 맞추기를 누르거나, 재생하며 각 행의 첫소리에 M을 누르세요."
        : first !== undefined
          ? first + 1 + "행 · " + issues.get(first)
          : "자막 시간 확인 완료 · " + count + "행",
    confirmed
      ? "장면 구성이 확정되었습니다."
      : "장면을 구성한 후 전체 장면 확정을 누르세요.",
    complete
      ? "필수 화면 등록 완료 · BGM은 선택 사항입니다."
      : "필수 화면 " +
        ready +
        " / " +
        visual.length +
        "개 · 빠진 장면은 미리보기로 확인할 수 있습니다.",
    !complete
      ? "미디어 제작에서 빠진 장면을 확인하세요."
      : !valid
        ? "자막 오류를 먼저 확인하세요."
        : "낭송과 화면 전환을 확인한 뒤 출력하세요.",
    "해상도와 자막, 배경음악을 확인하세요.",
    guide
      ? "가이드를 반영했습니다."
      : "가이드는 선택 사항입니다. 다음 버튼을 누르면 녹음 화면이 열립니다.",
  ];
  return {
    access,
    locks,
    done,
    advance,
    notes,
    tips,
    issues,
    first,
    pending,
    confirmed,
    complete,
    guide,
  };
}
