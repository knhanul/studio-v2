/**
 * 웹 AI 연결 확인 (T-AI-06 K1, Grok T-AI-05 C5 에서 일반화) — 파이프(<hostName>)로 Host·확장·사이트 탭 상태, PING 왕복, 선택자 진단(전송 없음).
 * T-AI-11: 글 단계 자동 요청(ask) — SEND_PROMPT_REQUEST 를 보내고 확장이 알리는 SEND_PROMPT_EVENT(보냄·진행·결과·오류)를 받는다.
 * 실제 Windows·Chrome·사이트에서는 확인되지 않았다(선택자 후보).
 */
import {randomUUID} from 'node:crypto';
import {PipeClient} from '../../create/gemini/pipe-client';
import {pipeName, type WebSiteConfig} from './site';

/** 웹 AI 연결 프로토콜 수준 (각 확장의 *-sw.js·content.js·host.mjs 와 같아야 함) */
export const WEB_PROTOCOL = 1;

type Msg = {type: string; requestId?: string; payload?: Record<string, unknown>; extensionProtocol?: number; [k: string]: unknown};
type Peer = {protocol: number | null; version: string} | null;

export interface WebAiStatus {
  connected: boolean;
  extensionConnected: boolean;
  /** 사이트 탭이 열려 있음 */
  tabFound: boolean;
  loginState: 'unknown' | 'needed' | 'ready';
  message: string;
  versions: {app: number; host: Peer; extension: Peer; content: {state: string; protocol?: number; send?: number; image?: number; video?: number; textVideo?: number; referenceUpload?:number; hasInput?: boolean} | null};
  /** 자동 요청 기능이 있는 확장·탭인가 (T-AI-11, 확장 0.2.0 부터) */
  canSend: boolean;
  /** 장면 이미지 요청 기능이 있는 확장·탭인가 (T-AI-13 2단계, Grok · 확장 1.0.2 부터) */
  canImage: boolean;
  /** 장면 동영상 요청(T-AI-14 3단계 — 확장 1.0.3) */
  canVideo: boolean;
  /** 텍스트 전용 동영상 요청(전체 동영상 모드 — 확장 1.0.8) */
  canTextVideo: boolean;
  /** 확장·Host·탭 버전이 앱과 맞지 않을 때 */
  versionIssue: {code: string; message: string} | null;
  diagnosticText: string;
}

export interface PipeLike {
  ensureConnected(): Promise<boolean>;
  send(msg: unknown): Promise<void>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onMessage(h: (msg: any) => void): void;
  connections(): {pipe: string; serverError: string | null; activeConnId: number | null; hosts: unknown[]};
}

const peer = (o: unknown): Peer => {
  if (!o || typeof o !== 'object') return null;
  const r = o as {protocol?: unknown; version?: unknown};
  return {protocol: typeof r.protocol === 'number' ? r.protocol : null, version: String(r.version ?? '')};
};

/** 받은 사실로 상태를 만든다 (순수 함수 — 테스트용) */
export function webStatusFrom(s: WebSiteConfig, input: {connected: boolean; serverError?: string | null; hostInfo: Record<string, unknown> | null; status: Record<string, unknown> | null; ms?: number; pipe?: string}): WebAiStatus {
  const L = s.label;
  const host = peer(input.hostInfo);
  const st = input.status;
  const extension = st ? peer(st.extension) : null;
  const content = st?.content && typeof st.content === 'object' ? st.content as WebAiStatus['versions']['content'] : null;
  const tabs = Array.isArray(st?.tabs) ? (st!.tabs as unknown[]).length : 0;
  const login = st?.loginState === 'ready' || st?.loginState === 'needed' ? st.loginState : 'unknown';
  let versionIssue: WebAiStatus['versionIssue'] = null;
  if (host && host.protocol !== null && host.protocol < WEB_PROTOCOL) versionIssue = {code: 'HOST_OUTDATED', message: `${L} 연결 프로그램이 예전 버전입니다. 「다시 등록」을 눌러 주세요.`};
  else if (extension && (extension.protocol ?? 0) < WEB_PROTOCOL) versionIssue = {code: 'EXTENSION_OUTDATED', message: `Chrome 의 ${L} 확장이 예전 버전입니다. 확장 폴더를 다시 꺼내고 Chrome 확장 페이지에서 ↻ 새로고침을 눌러 주세요.`};
  else if (content?.state === 'outdated') versionIssue = {code: 'CONTENT_OUTDATED', message: `${L} 탭에 예전 확장 코드가 남아 있습니다. ${L} 탭을 새로고침해 주세요.`};
  const message = !input.connected ? (input.serverError ? `연결 통로를 열지 못했습니다: ${input.serverError}` : `${L} 연결 프로그램과 연결되지 않았습니다. Chrome 이 켜져 있고 ${L} 확장이 사용 중인지 확인해 주세요.`)
    : !st ? `${L} 확장 프로그램 응답이 없습니다.`
    : versionIssue ? versionIssue.message
    : !tabs ? `${L} 탭을 찾을 수 없습니다. Chrome 에서 ${s.siteHost} 을 열어 주세요.`
    : login === 'needed' ? (s.loginOptional ? `${L} 탭이 감지되었습니다. 로그인하지 않은 것 같아요(로그인 권장).` : `${L} 탭에서 로그인해 주세요.`)
    : `${L} 탭이 감지되었습니다.`;
  const lines = [
    `[NUNI Studio ${L} 연결 진단] ${new Date().toISOString()}`,
    `앱 프로토콜: ${WEB_PROTOCOL} · 통로: ${input.pipe ?? pipeName(s)}${input.serverError ? ` (오류: ${input.serverError})` : ''}`,
    `연결 프로그램(Host): ${input.connected ? (host ? `${host.version} (protocol ${host.protocol ?? '?'})` : '연결됨 · 버전 응답 없음') : '연결 안 됨'}`,
    `확장 프로그램: ${extension ? `${extension.version} (protocol ${extension.protocol ?? '?'})${typeof input.ms === 'number' ? ` · ${input.ms}ms` : ''}` : '응답 없음'}`,
    `${L} 탭: ${tabs}개 · 탭 스크립트: ${content ? content.state : '-'}${content ? ` · 자동 요청 ${content.send ? '가능' : '없음(예전 확장)'}` : ''}${content?.hasInput !== undefined ? ` · 입력창 ${content.hasInput ? '찾음' : '못 찾음'}` : ''} · 로그인: ${login}`,
    ...(versionIssue ? [`문제: ${versionIssue.code} — ${versionIssue.message}`] : []),
    '(프롬프트·응답 내용 없음)'
  ];
  const extSend = Number((st?.extension as {send?: unknown} | undefined)?.send) || 0;
  const canSend = extSend >= 1 && (content?.send ?? 0) >= 1;
  const canImage = !!s.images && canSend && (Number((st?.extension as {image?: unknown} | undefined)?.image) || 0) >= 1 && (content?.image ?? 0) >= 1;
  if (s.images && content) lines.splice(lines.length - 1, 0, `이미지 요청: ${canImage ? '가능' : '없음(확장 1.0.2 이전이거나 탭 새로고침 필요)'}`);
  const canVideo = !!s.videos && canSend && (Number((st?.extension as {video?: unknown} | undefined)?.video) || 0) >= 1 && (content?.video ?? 0) >= 1;
  if (s.videos && content) lines.splice(lines.length - 1, 0, `동영상 요청: ${canVideo ? '가능' : '없음(확장 1.0.3 이전이거나 탭 새로고침 필요)'}`);
  const canTextVideo = !!s.textVideos && canSend && (Number((st?.extension as {textVideo?: unknown} | undefined)?.textVideo) || 0) >= 1 && (content?.textVideo ?? 0) >= 1;
  if (s.textVideos && content) lines.splice(lines.length - 1, 0, `텍스트 전용 동영상 요청: ${canTextVideo ? '가능' : '없음(확장 1.0.8 이전이거나 탭 새로고침 필요)'}`);
  return {connected: input.connected, extensionConnected: !!st, tabFound: tabs > 0, loginState: login, message, versions: {app: WEB_PROTOCOL, host, extension, content}, versionIssue, canSend, canImage, canVideo, canTextVideo, diagnosticText: lines.join('\n')};
}

/** 확장이 알리는 자동 요청 진행 (web-dom.js send 의 emit) */
export type WebSendEvent =
  | {kind: 'sent'; method?: string}
  | {kind: 'progress'; chars: number; images?: number}
  | {kind: 'result'; text: string; codeBlocks?: string[]; images?: WebImageFile[]; videos?: WebImageFile[]; found?: number; failed?: number}
  | {kind: 'error'; sendState: 'not_sent' | 'uncertain' | 'sent'; code: string; message: string; partialText?: string; diagnostics?: unknown};

/** 확장이 받은 이미지 파일 (T-AI-13 2단계 — 주소가 아니라 다운로드 폴더의 파일 경로) */
export interface WebImageFile {downloadPath: string; mimeType?: string; w?: number; h?: number; method?: string}

export interface WebAskResult {
  ok: boolean;
  /** 보냈는가 — not_sent 는 다시 시도해도 안전, uncertain 은 사용자 확인 */
  sendState: 'not_sent' | 'uncertain' | 'sent';
  code?: string;
  message: string;
  text?: string;
  codeBlocks?: string[];
  /** 이미지 요청(mode 'image')일 때 받은 파일 — 첫 장 = 장면 */
  images?: WebImageFile[];
  /** 동영상 요청(mode 'video')일 때 받은 파일 (T-AI-14) */
  videos?: WebImageFile[];
  partialText?: string;
  /** 단계·선택자 결과만 (프롬프트·응답 내용 없음) */
  diagnostics?: unknown;
}

export class WebConnection {
  private pending = new Map<string, {types: string[]; resolve: (m: Msg | null) => void}>();
  private streams = new Map<string, (m: Msg) => void>();
  constructor(protected readonly site: WebSiteConfig, private readonly pipe: PipeLike = new PipeClient(pipeName(site))) {
    pipe.onMessage((msg: Msg) => {
      if (msg.requestId && msg.type === 'SEND_PROMPT_EVENT') { this.streams.get(msg.requestId)?.(msg); return; }
      const e = msg.requestId ? this.pending.get(msg.requestId) : undefined;
      if (e && e.types.includes(msg.type)) { this.pending.delete(msg.requestId!); e.resolve(msg); }
    });
  }

  /**
   * 글 단계 요청 하나 (T-AI-11). 지금 열린 사이트 탭의 대화에 넣고 보내 응답을 받는다.
   * onSent: 보냈음이 확인되면 한 번. 취소(signal)는 확장에 수집 중단을 알리고 바로 끝낸다(사이트 화면의 생성은 그대로).
   */
  async ask(prompt: string, o: {jobId: string; timeoutMs: number; signal?: AbortSignal; onSent?: () => void; onProgress?: (chars: number) => void; /** T-AI-13: 장면 이미지 요청, T-AI-14: 장면 동영상 요청, text-video: 텍스트 전용 동영상 */ mode?: 'image' | 'video' | 'text-video'; sceneId?: string; projectId?: string; reference?:string}): Promise<WebAskResult> {
    const L = this.site.label;
    if (!(await this.pipe.ensureConnected().catch(() => false))) return {ok: false, sendState: 'not_sent', code: 'HOST_NOT_CONNECTED', message: `${L} 연결 프로그램과 연결되지 않았습니다. 보내지 않았습니다.`};
    const requestId = randomUUID();
    let sent = false;
    return new Promise<WebAskResult>((resolve) => {
      let done = false;
      const finish = (r: WebAskResult) => {
        if (done) return;
        done = true; clearTimeout(timer); this.streams.delete(requestId);
        o.signal?.removeEventListener('abort', onAbort);
        resolve(r);
      };
      // 확장 쪽 제한(timeoutMs)보다 조금 길게 — 확장이 꺼져 소식이 끊긴 경우
      const timer = setTimeout(() => finish({ok: false, sendState: sent ? 'sent' : 'uncertain', code: 'RESPONSE_TIMEOUT', message: `${L} 응답이 제한 시간 안에 오지 않았습니다.`}), o.timeoutMs + 30_000);
      const onAbort = () => {
        void this.pipe.send({protocolVersion: 1, requestId: randomUUID(), type: 'CANCEL_PROMPT_REQUEST', timestamp: new Date().toISOString(), payload: {jobId: o.jobId}}).catch(() => undefined);
        finish({ok: false, sendState: sent ? 'sent' : 'not_sent', code: 'CANCELLED', message: sent ? `앱에서 중단했습니다. ${L} 화면의 생성은 직접 확인해 주세요.` : '취소했습니다.'});
      };
      if (o.signal?.aborted) { onAbort(); return; }
      o.signal?.addEventListener('abort', onAbort);
      this.streams.set(requestId, (msg) => {
        const ev = (msg.payload as {event?: WebSendEvent} | undefined)?.event;
        if (!ev) return;
        if (ev.kind === 'sent') { if (!sent) { sent = true; o.onSent?.(); } return; }
        if (ev.kind === 'progress') { o.onProgress?.(ev.chars); return; }
        if (ev.kind === 'result') { finish({ok: true, sendState: 'sent', message: `${L} 가 답했습니다.`, text: ev.text, codeBlocks: ev.codeBlocks ?? [], ...(Array.isArray(ev.images) ? {images: ev.images.filter((i) => i && typeof i.downloadPath === 'string' && i.downloadPath)} : {}), ...(Array.isArray(ev.videos) ? {videos: ev.videos.filter((i) => i && typeof i.downloadPath === 'string' && i.downloadPath)} : {})}); return; }
        if (ev.kind === 'error') finish({ok: false, sendState: ev.sendState, code: ev.code, message: ev.message, partialText: ev.partialText, diagnostics: ev.diagnostics});
      });
      const dispatch=async()=>{
        const parts:string[]=[];
        if(o.reference) for(let i=0;i<o.reference.length;i+=480000) parts.push(o.reference.slice(i,i+480000));
        for(let index=0;index<parts.length;index++){
          if(done)return;
          await this.pipe.send({protocolVersion:1,requestId,type:'NUNI_REFERENCE_PART',timestamp:new Date().toISOString(),payload:{index,total:parts.length,part:parts[index]}});
        }
        if(done)return;
        await this.pipe.send({protocolVersion: 1, requestId, type: 'SEND_PROMPT_REQUEST', timestamp: new Date().toISOString(), payload: {jobId: o.jobId, prompt, timeoutMs: o.timeoutMs,projectId:o.projectId,referenceParts:parts.length, ...(o.mode ? {mode: o.mode, ...(o.sceneId ? {sceneId: o.sceneId} : {}), } : {})}});
      }; void dispatch()
        .catch((e) => finish({ok: false, sendState: 'not_sent', code: 'HOST_NOT_CONNECTED', message: `${L} 연결 프로그램에 보내지 못했습니다: ${e instanceof Error ? e.message : String(e)}`}));
    });
  }

  private async request(type: string, payload: Record<string, unknown>, timeoutMs: number, expect: string[]): Promise<Msg | null> {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.pending.delete(requestId); resolve(null); }, timeoutMs);
      this.pending.set(requestId, {types: expect, resolve: (m) => { clearTimeout(t); resolve(m); }});
      this.pipe.send({protocolVersion: 1, requestId, type, timestamp: new Date().toISOString(), payload}).catch(() => { clearTimeout(t); this.pending.delete(requestId); resolve(null); });
    });
  }

  protected statusFrom(input: Parameters<typeof webStatusFrom>[1]): WebAiStatus { return webStatusFrom(this.site, input); }

  async getStatus(): Promise<WebAiStatus> {
    const c = () => this.pipe.connections();
    const connected = await this.pipe.ensureConnected().catch(() => false);
    if (!connected) return this.statusFrom({connected: false, serverError: c().serverError, hostInfo: null, status: null, pipe: c().pipe});
    const hostRes = await this.request('HOST_INFO_REQUEST', {}, 1500, ['HOST_INFO_RESULT']);
    const t0 = Date.now();
    const st = await this.request(this.site.statusType, {}, 5000, [this.site.statusResultType]);
    return this.statusFrom({connected: true, serverError: c().serverError, hostInfo: hostRes?.payload ?? null, status: st?.payload ?? null, ms: Date.now() - t0, pipe: c().pipe});
  }

  /** 앱 → Host → 확장 → 앱 왕복. 사이트 화면에는 아무것도 입력하지 않는다 */
  async ping(): Promise<{ok: boolean; roundtripMs?: number; message: string}> {
    const L = this.site.label;
    if (!(await this.pipe.ensureConnected().catch(() => false))) return {ok: false, message: `${L} 연결 프로그램과 연결되지 않았습니다.`};
    const nonce = randomUUID().slice(0, 8);
    const t0 = Date.now();
    const r = await this.request('PING', {nonce}, 5000, ['PONG']);
    // Host 도 PING 에 PONG 으로 답하므로(from: native-host) 확장의 답만 성공으로 본다
    const from = (r?.payload as {from?: string} | undefined)?.from;
    if (!r) return {ok: false, message: `${L} 확장 프로그램이 응답하지 않았습니다(5초).`};
    if (from !== 'extension') return {ok: false, message: `연결 프로그램만 응답했습니다. Chrome 의 ${L} 확장이 켜져 있는지 확인해 주세요.`};
    const ms = Date.now() - t0;
    return {ok: true, roundtripMs: ms, message: `${L} 확장과 연결을 확인했습니다 (왕복 ${ms}ms). ${L} 화면에는 아무것도 입력하지 않았습니다.`};
  }

  /** 선택자 진단 — 읽기만(입력·전송 없음) */
  async probe(): Promise<Record<string, unknown>> {
    const L = this.site.label;
    if (!(await this.pipe.ensureConnected().catch(() => false))) return {ok: false, message: `${L} 연결 프로그램과 연결되지 않았습니다.`};
    const r = await this.request('SELECTOR_PROBE_REQUEST', {}, 8000, ['SELECTOR_PROBE_RESULT']);
    return r?.payload ?? {ok: false, message: `${L} 확장 프로그램이 응답하지 않았습니다(8초).`};
  }

  /** 이미지 진단 (T-AI-13 1단계) — 읽기만(입력·클릭·전송 없음). 지금은 Grok 만 IPC 로 연다. 예전 확장(1.0.0)은 이 요청을 모르므로 답이 없다 */
  async imageProbe(): Promise<Record<string, unknown>> {
    const L = this.site.label;
    if (!(await this.pipe.ensureConnected().catch(() => false))) return {ok: false, message: `${L} 연결 프로그램과 연결되지 않았습니다.`};
    const r = await this.request('IMAGE_PROBE_REQUEST', {}, 8000, ['IMAGE_PROBE_RESULT']);
    return r?.payload ?? {ok: false, message: `${L} 확장 프로그램이 이미지 진단에 응답하지 않았습니다(8초). 확장이 예전 버전(1.0.0)일 수 있습니다 — 2단계 「확장 프로그램 폴더 열기」로 새 버전(1.0.1)을 꺼내 Chrome 확장 페이지에서 ↻ 새로고침하고 ${L} 탭도 새로고침해 주세요.`};
  }
}
