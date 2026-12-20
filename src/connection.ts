import type { Provider } from "./assist.ts";
export type Phase =
  | "manual"
  | "unknown"
  | "checking"
  | "ok"
  | "limited"
  | "offline"
  | "registered"
  | "busy";
export type Status = { phase: Phase; detail: string; at: number };
export const labels: Record<Phase, string> = {
  manual: "수동 모드",
  unknown: "확인 필요",
  checking: "확인 중",
  ok: "연결됨",
  limited: "일부 기능 제한",
  offline: "연결 필요",
  registered: "등록 후 확인 필요",
  busy: "요청 진행 중",
};
export const browserAI = (id: Provider) =>
  ["grok", "gemini", "chatgpt"].includes(id);
export function advice(id: Provider, status: Status) {
  const { phase, detail } = status;
  if (phase === "manual")
    return "단독 HTML에서는 요청문을 복사하고 결과를 붙여넣거나 파일로 가져오세요.";
  if (phase === "registered")
    return "등록 완료 · 연결 확인 전입니다. Chrome을 완전히 종료하고 다시 열어 AI 대화에 접속한 뒤 다시 확인하세요.";
  if (phase === "checking")
    return "작품을 보내지 않고 연결 상태만 확인하고 있습니다.";
  if (phase === "busy") return "현재 AI 작업이 끝나면 다시 확인하세요.";
  if (phase === "ok")
    return "기본 연결을 확인했습니다. 미디어 기능은 요청 종류에 따라 달라집니다.";
  if (!browserAI(id))
    return "실행 파일 경로와 로그인을 확인한 뒤 다시 확인하세요.";
  if (phase === "limited")
    return "텍스트 연결은 정상입니다. 음성을 보내려면 Connector를 업데이트하고 Gemini 탭을 새로고침하세요.";
  if (/시간 초과/.test(detail))
    return "응답이 늦어 상태를 확인하지 못했습니다. 잠시 후 다시 확인하세요.";
  if (/Native Host|연결 프로그램|확장/.test(detail))
    return "Chrome 확장 관리에서 NUNI Studio Connector를 확인하고 AI 탭을 새로고침하세요. 계속 실패하면 아래 연결 설정을 확인하세요.";
  return "Chrome에서 해당 AI에 로그인하고 대화 탭 하나를 연 뒤 다시 확인하세요.";
}
export function createMonitor(
  request: (id: Provider) => Promise<string>,
  timeout = 10000,
) {
  const listeners = new Set<() => void>(),
    states = new Map<Provider, Status>();
  const empty: Status = { phase: "unknown", detail: "", at: 0 };
  const get = (id: Provider) => states.get(id) ?? empty;
  function put(id: Provider, phase: Phase, detail = "") {
    states.set(id, { phase, detail, at: Date.now() });
    listeners.forEach((fn) => fn());
  }
  async function check(id: Provider, force = false) {
    const previous = get(id);
    if (
      previous.phase === "checking" ||
      (!force &&
        (!browserAI(id) ||
          previous.phase === "registered" ||
          Date.now() - previous.at < 30000))
    )
      return;
    put(id, "checking");
    const token = get(id);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        request(id),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(Error("연결 확인 시간 초과")),
            timeout,
          );
        }),
      ]);
      if (get(id) === token)
        put(
          id,
          result.startsWith("기본 연결됨")
            ? "limited"
            : result.includes("확인 완료")
              ? "ok"
              : "unknown",
          result,
        );
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      if (get(id) === token)
        put(
          id,
          detail.includes("다른 AI 요청")
            ? "busy"
            : detail.includes("시간 초과")
              ? "unknown"
              : "offline",
          detail,
        );
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    get,
    put,
    check,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
