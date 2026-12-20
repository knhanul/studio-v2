/**
 * Claude·Codex·Antigravity(T-AI-10)·Grok·ChatGPT(T-AI-11) 글 단계 요청 — electron 을 쓰지 않는 순수 부분. 어댑터는 text-request.ts.
 */
import type {CliTestResult} from './cli-connector/cli';

export type TextProviderId = 'claude' | 'codex' | 'antigravity' | 'grok' | 'chatgpt';
export const TEXT_PROVIDERS: TextProviderId[] = ['claude', 'codex', 'antigravity', 'grok', 'chatgpt'];
/** 웹 AI(Chrome 확장) — 보냈는지가 따로 확인되고(불확실할 수 있음), 화면 선택자는 아직 「시험 중」 */
export const WEB_TEXT_PROVIDERS: TextProviderId[] = ['grok', 'chatgpt'];
export const isTextProvider = (v: unknown): v is TextProviderId => TEXT_PROVIDERS.includes(v as TextProviderId);
/** 대기열의 「10분 소식 없음 → 확인 필요」보다 짧게 */
export const TEXT_REQUEST_TIMEOUT_MS = 8 * 60 * 1000;

/** 요청 결과. 웹 AI 는 보냈는지(sendState)·오류 코드·진단(내용 없음)을 함께 준다 */
export type TextResult = CliTestResult & {sendState?: 'not_sent' | 'uncertain' | 'sent'; code?: string; codeBlocks?: string[]; partialText?: string; diagnostics?: unknown;
  /** 장면 이미지 요청(T-AI-13 2단계)에서 받은 파일 — 첫 장 = 장면, 나머지 = 보관함 */
  images?: Array<{downloadPath: string; mimeType?: string}>;
  /** 장면 동영상 요청(T-AI-14 3단계)에서 받은 파일 — 첫 개 = 장면 */
  videos?: Array<{downloadPath: string; mimeType?: string}>};
/** 장면 이미지 요청 제한 시간 (T-AI-13 J3: 3분) */
export const IMAGE_REQUEST_TIMEOUT_MS = 3 * 60 * 1000;
/** 장면 동영상 요청 제한 시간 (T-AI-14 L3: 5분 — 사용자 PC 1~2분) */
export const VIDEO_REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

export interface TextAdapter {
  label: string;
  /** 웹 AI: 보냈음이 확인되어야 「보냄」 (T-AI-11). CLI 는 프로그램 시작 = 보냄 */
  web?: boolean;
  /** 장면 이미지도 자동 요청할 수 있음 (T-AI-13 2단계 — Grok) */
  image?: boolean;
  /** 이미지 요청 전 확인. 안 되면 이유 (image 가 true 일 때) */
  checkImage?(): Promise<string | null>;
  /** 장면 동영상도 자동 요청할 수 있음 (T-AI-14 3단계 — Grok) */
  video?: boolean;
  /** 동영상 요청 전 확인. 안 되면 이유 */
  checkVideo?(): Promise<string | null>;
  /** 텍스트 전용 동영상도 자동 요청할 수 있음 (전체 동영상 모드 — Grok) */
  textVideo?: boolean;
  /** 텍스트 전용 동영상 요청 전 확인. 안 되면 이유 */
  checkTextVideo?(): Promise<string | null>;
  /** 보내기 전 확인. 안 되면 이유 */
  check(): Promise<string | null>;
  ask(prompt: string, o: {signal?: AbortSignal; timeoutMs?: number; jobId?: string; onSent?: () => void; onProgress?: (chars: number) => void; mode?: 'image' | 'video' | 'text-video'; sceneId?: string; projectId?: string; reference?:string}): Promise<TextResult>;
}

/** 답 글 안의 코드 블록(```json … ```) — 검사 함수가 후보로 씀 (R7) */
export function codeBlocksOf(text: string): string[] {
  const out: string[] = [];
  const re = /```[A-Za-z0-9_-]*[ \t]*\r?\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1].trim());
  return out;
}

/** 실패 → 대기열 오류 코드·안내 */
export function textFailure(label: string, r: TextResult): {code: string; message: string} {
  // 웹 AI: 확장이 준 코드·안내 그대로 (RESPONSE_TIMEOUT·NO_RESPONSE_NODE·CANCELLED 등)
  if (r.code === 'RESPONSE_TIMEOUT' && /이미지|동영상/.test(r.message)) return {code: 'AI_TIMEOUT', message: r.message};
  if (r.code) return {code: r.code === 'RESPONSE_TIMEOUT' ? 'AI_TIMEOUT' : r.code, message: r.code === 'RESPONSE_TIMEOUT' ? `${label} 응답이 ${TEXT_REQUEST_TIMEOUT_MS / 60000}분 안에 끝나지 않아 멈췄습니다. ${label} 화면에 답이 있으면 복사해 수동 연결로 넣거나 「다시 보내기」를 눌러 주세요.` : r.message};
  switch (r.reason) {
    case 'LOGIN': return {code: 'AI_LOGIN_REQUIRED', message: `${label} 로그인이 필요합니다. AI 작업 관리자 › ${label} 에서 로그인한 뒤 「다시 보내기」를 눌러 주세요.`};
    case 'LIMIT': return {code: 'AI_LIMIT', message: `${label} 사용 한도에 걸린 것 같습니다. 한도가 풀린 뒤 「다시 보내기」를 눌러 주세요.`};
    case 'TIMEOUT': return {code: 'AI_TIMEOUT', message: `${label} 가 ${TEXT_REQUEST_TIMEOUT_MS / 60000}분 안에 답하지 않아 멈췄습니다. 「다시 보내기」로 다시 요청할 수 있습니다.`};
    case 'CANCELLED': return {code: 'CANCELLED', message: '취소했습니다.'};
    case 'NOT_FOUND': return {code: 'AI_NOT_FOUND', message: `${label} 프로그램을 찾지 못했습니다. AI 작업 관리자 › ${label} 에서 확인해 주세요.`};
    default: return {code: 'AI_ERROR', message: `${label} 가 오류로 끝났습니다: ${r.message}${r.reply ? ` (${r.reply.slice(0, 200)})` : ''}`};
  }
}
