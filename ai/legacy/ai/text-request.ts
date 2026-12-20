/**
 * Claude·Codex·Antigravity(T-AI-10)·Grok·ChatGPT(T-AI-11) 글 단계 요청 어댑터 (T-AI-03 남은 일).
 * 요청 대기열(analysis-service)이 provider 가 claude·codex·antigravity 인 작업을 보낼 때 쓴다.
 * 보내기 전 연결 확인(R5) → 프로그램 실행(시험 요청과 같은 방식, 8분 제한 R6) → 답 글 전체를 돌려준다.
 * 사람이 시작한 요청만 오고(R4), 대기열이 모든 AI 합쳐 한 번에 하나만 보낸다. electron 을 쓰는 부분 — 순수 부분은 text-request-core.ts.
 */
import {cliAsk, cliNotReady, cliStatus} from './cli-connector/service';
import type {CliToolConfig} from './cli-connector/cli';
import {IMAGE_REQUEST_TIMEOUT_MS, TEXT_REQUEST_TIMEOUT_MS, VIDEO_REQUEST_TIMEOUT_MS, type TextAdapter, type TextProviderId} from './text-request-core';
import {CLAUDE_TOOL} from './claude/claude-cli';
import {CODEX_TOOL} from './codex/codex-cli';
import {ANTIGRAVITY_TOOL} from './antigravity/antigravity-cli';
import {sharedWebConnection} from './web-connector/ipc';
import {CHATGPT_SITE, GROK_SITE, type WebSiteConfig} from './web-connector/site';
import type {WebAiStatus, WebConnection} from './web-connector/connection';
import {GrokConnection} from './grok/grok-connection';

const LABEL: Record<TextProviderId, string> = {claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', grok: 'Grok', chatgpt: 'ChatGPT'};

export function makeTextAdapter(id: TextProviderId, t: CliToolConfig): TextAdapter {
  return {
    label: LABEL[id],
    async check() {
      try { return cliNotReady(t, await cliStatus(t)); } catch (e) { return `${t.program} 상태를 확인하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`; }
    },
    ask: (prompt, o) => cliAsk(t, prompt, {timeoutMs: o.timeoutMs ?? TEXT_REQUEST_TIMEOUT_MS, signal: o.signal})
  };
}

/** 웹 AI 보내기 전 확인 (T-AI-11 W4): 연결 프로그램·확장·탭·자동 요청 기능·로그인(Grok). 안 되면 이유 */
export function webNotReady(site: WebSiteConfig, s: WebAiStatus): string | null {
  const L = site.label;
  const where = `AI 작업 관리자 › ${L} 에서`;
  if (!s.connected || !s.extensionConnected) return `${s.message} ${where} 연결을 확인해 주세요.`;
  if (s.versionIssue) return s.versionIssue.message;
  if (!s.tabFound) return `Chrome 에서 ${site.siteHost} 을 열어 주세요(지금 열린 대화에 보냅니다).`;
  if (!s.canSend) return `${L} 확장이 자동 요청을 지원하지 않는 예전 버전입니다(NUNI Studio Connector 1.0.0 이상 필요). ${where} 2단계 「확장 프로그램 폴더 열기」로 「NUNI 확장」 폴더를 꺼내 Chrome 확장 페이지에 넣고(예전 ${L} Connector 는 삭제), ${L} 탭도 새로고침해 주세요.`;
  if (!site.loginOptional && s.loginState === 'needed') return `${L} 탭에서 로그인해 주세요.`;
  if (s.versions.content && s.versions.content.hasInput === false) return `${L} 화면에서 입력칸을 찾지 못했습니다(화면이 바뀌었을 수 있음). ${where} 「선택자 진단」 결과를 복사해 보내 주시고, 지금은 수동 연결을 써 주세요.`;
  return null;
}

/** 장면 이미지 요청 전 확인 (T-AI-13 2단계): 글 요청 확인 + 이미지 요청 기능(확장 1.0.2·탭 새로고침) */
export function webImageNotReady(site: WebSiteConfig, s: WebAiStatus): string | null {
  const why = webNotReady(site, s);
  if (why) return why;
  if (!s.canImage) return `${site.label} 확장이 장면 이미지 요청을 지원하지 않는 예전 버전입니다(NUNI Studio Connector 1.0.2 필요). AI 작업 관리자 › ${site.label} 에서 2단계 「확장 프로그램 폴더 열기」로 새 버전을 꺼내 Chrome 확장 페이지에서 ↻ 새로고침하고, ${site.label} 탭도 새로고침해 주세요.`;
  return null;
}

/** 장면 동영상 요청 전 확인 (T-AI-14 3단계): 글 요청 확인 + 동영상 요청 기능(확장 1.0.3·탭 새로고침) */
export function webVideoNotReady(site: WebSiteConfig, s: WebAiStatus): string | null {
  const why = webNotReady(site, s);
  if (why) return why;
  if (site.id==="grok" && !s.versions.content?.referenceUpload) return "Grok 기준 이미지 전송에는 NUNI Studio Connector 1.1.0이 필요합니다. 새 확장 폴더를 로드하고 Grok 탭을 새로고침하세요.";
  if (!s.canVideo) return `${site.label} 확장이 장면 동영상 요청을 지원하지 않는 예전 버전입니다(NUNI Studio Connector 1.0.3 필요). AI 작업 관리자 › ${site.label} 에서 2단계 「확장 프로그램 폴더 열기」로 새 버전을 꺼내 Chrome 확장 페이지에서 ↻ 새로고침하고, ${site.label} 탭도 새로고침해 주세요.`;
  return null;
}

/** 텍스트 전용 동영상 요청 전 확인 (전체 동영상 모드): 글 요청 확인 + textVideo 기능(확장 1.0.8·탭 새로고침) */
export function webTextVideoNotReady(site: WebSiteConfig, s: WebAiStatus): string | null {
  const why = webNotReady(site, s);
  if (why) return why;
  if (!s.canTextVideo) return `${site.label} 확장이 텍스트 전용 동영상 요청을 지원하지 않는 예전 버전입니다(NUNI Studio Connector 1.0.8 이상 필요). AI 연결에서 「확장 폴더 열기」로 새 버전을 꺼내 Chrome 확장 페이지에서 ↻ 새로고침하고, ${site.label} 탭도 새로고침해 주세요.`;
  return null;
}

export function makeWebAdapter(site: WebSiteConfig, conn: () => WebConnection): TextAdapter {
  const checkWith = (fn: typeof webNotReady) => async () => {
    try { return fn(site, await conn().getStatus()); } catch (e) { return `${site.label} 연결 상태를 확인하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`; }
  };
  return {
    label: site.label,
    web: true,
    ...(site.images ? {image: true, checkImage: checkWith(webImageNotReady)} : {}),
    ...(site.videos ? {video: true, checkVideo: checkWith(webVideoNotReady)} : {}),
    ...(site.textVideos ? {textVideo: true, checkTextVideo: checkWith(webTextVideoNotReady)} : {}),
    check: checkWith(webNotReady),
    async ask(prompt, o) {
      const media = o.mode === 'image' || o.mode === 'video' || o.mode === 'text-video' ? o.mode : null;
      const limit = media === 'video' || media === 'text-video' ? VIDEO_REQUEST_TIMEOUT_MS : media === 'image' ? IMAGE_REQUEST_TIMEOUT_MS : TEXT_REQUEST_TIMEOUT_MS;
      const r = await conn().ask(prompt, {jobId: o.jobId ?? '', timeoutMs: o.timeoutMs ?? limit, signal: o.signal, onSent: o.onSent, onProgress: o.onProgress, projectId:o.projectId, ...(media ? {mode: media, sceneId: o.sceneId, reference:o.reference} : {})});
      return {ok: r.ok, message: r.message, text: r.text, codeBlocks: r.codeBlocks, sendState: r.sendState, code: r.code, partialText: r.partialText, diagnostics: r.diagnostics, reply: r.partialText?.slice(0, 300), ...(r.images ? {images: r.images} : {}), ...(r.videos ? {videos: r.videos} : {})};
    }
  };
}

export function textAdapters(): Record<TextProviderId, TextAdapter> {
  return {
    claude: makeTextAdapter('claude', CLAUDE_TOOL), codex: makeTextAdapter('codex', CODEX_TOOL), antigravity: makeTextAdapter('antigravity', ANTIGRAVITY_TOOL),
    // 연결 확인 화면(grok-service·chatgpt-service)과 같은 연결(같은 통로)
    grok: makeWebAdapter(GROK_SITE, () => sharedWebConnection(GROK_SITE, () => new GrokConnection())),
    chatgpt: makeWebAdapter(CHATGPT_SITE, () => sharedWebConnection(CHATGPT_SITE))
  };
}
