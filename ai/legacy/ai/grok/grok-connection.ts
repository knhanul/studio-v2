/**
 * Grok 연결 확인 (T-AI-05 C5) — 파이프(com.nuni.studio.grok)로 Host·확장·Grok 탭 상태, PING 왕복, 선택자 진단(전송 없음).
 * T-AI-06 에서 웹 AI 공용(main/ai/web-connector/connection.ts)으로 옮겼다. Grok 상태에는 예전 이름 grokTabFound 도 그대로 둔다.
 * Grok 에 글을 보내 받는 자동 요청은 아직 없다. 실제 Windows·Chrome·Grok 에서는 확인되지 않았다.
 */
import {WEB_PROTOCOL, WebConnection, webStatusFrom, type PipeLike, type WebAiStatus} from '../web-connector/connection';
import {GROK_SITE, pipeName} from '../web-connector/site';

export type {PipeLike};
export const GROK_PROTOCOL = WEB_PROTOCOL;
export const GROK_PIPE = pipeName(GROK_SITE);

export interface GrokStatus extends WebAiStatus {
  /** = tabFound (T-AI-05 이름) */
  grokTabFound: boolean;
}

export function grokStatusFrom(input: Parameters<typeof webStatusFrom>[1]): GrokStatus {
  const s = webStatusFrom(GROK_SITE, input);
  return {...s, grokTabFound: s.tabFound};
}

export class GrokConnection extends WebConnection {
  constructor(pipe?: PipeLike) { super(GROK_SITE, pipe); }
  protected override statusFrom(input: Parameters<typeof webStatusFrom>[1]): GrokStatus { return grokStatusFrom(input); }
  override async getStatus(): Promise<GrokStatus> { return (await super.getStatus()) as GrokStatus; }
}
