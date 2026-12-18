/**
 * NUNI Studio Connector — ChatGPT 부분 서비스 워커 (T-AI-06, T-AI-12: 합친 확장의 sw.js 가 모듈로 불러옴).
 * Native Messaging(com.nuni.studio.chatgpt) ↔ chatgpt.com content script 중계.
 * 연결 확인(HELLO·PING·상태)·선택자 진단(읽기만), 그리고 T-AI-11 글 단계 자동 요청 중계(SEND_PROMPT_REQUEST → 탭 → SEND_PROMPT_EVENT).
 */
const HOST_NAME = 'com.nuni.studio.chatgpt';
const PROTOCOL_VERSION = 1;
/** ChatGPT 연결 프로토콜 수준 (content.js·host.mjs·앱과 같아야 함) */
const CHATGPT_PROTOCOL = 1;
/** 이 서비스 워커 코드의 빌드 표식 — manifest 버전과 같아야 함(정적 점검) */
const BG_BUILD = '1.0.7';
const SW_FILE = 'chatgpt/chatgpt-sw.js';
const SW_STARTED_AT = new Date().toISOString();
const CONTENT_FILES = ['chatgpt/chatgpt-selectors.js', 'web/web-dom.js', 'chatgpt/content.js'];
const CHATGPT_URL = ['https://chatgpt.com/*', 'https://chat.openai.com/*'];
const NO_RECEIVER = /Receiving end does not exist|Could not establish connection/i;

function selfInfo() {
  let version = '';
  try { version = chrome.runtime.getManifest().version; } catch { /* ignore */ }
  return { protocol: CHATGPT_PROTOCOL, send: 1, version, build: BG_BUILD, file: SW_FILE, id: chrome.runtime.id || '', swStartedAt: SW_STARTED_AT };
}
console.info(`NUNI ChatGPT background protocol ${CHATGPT_PROTOCOL} build ${BG_BUILD} file ${SW_FILE} manifest ${selfInfo().version}`);

let port = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 3;

function connect() {
  if (port) return;
  try {
    port = chrome.runtime.connectNative(HOST_NAME);
    reconnectAttempts = 0;
    port.onMessage.addListener(onNativeMessage);
    port.onDisconnect.addListener(() => {
      console.error('Native host disconnected:', chrome.runtime.lastError?.message);
      port = null;
      if (reconnectAttempts < MAX_RECONNECT) { reconnectAttempts++; setTimeout(connect, 2000); }
    });
    sendToHost({ protocolVersion: PROTOCOL_VERSION, requestId: 'hello-' + Date.now(), type: 'HELLO', timestamp: new Date().toISOString(), extensionProtocol: CHATGPT_PROTOCOL, payload: { client: 'extension', ...selfInfo() } });
  } catch (e) {
    console.error('connectNative failed:', e);
  }
}

function sendToHost(msg) {
  if (!port) connect();
  if (port) { try { port.postMessage(msg); } catch (e) { console.error(e); } }
}

function envelope(type, requestId, payload) {
  return { protocolVersion: PROTOCOL_VERSION, requestId, type, timestamp: new Date().toISOString(), extensionProtocol: CHATGPT_PROTOCOL, extensionVersion: selfInfo().version, payload };
}

/** ChatGPT 탭: 마지막으로 포커스된 창의 활성 탭 → 아무 활성 탭 → 가장 최근에 본 탭 */
async function pickChatGPTTab() {
  const tabs = await chrome.tabs.query({ url: CHATGPT_URL });
  if (!tabs.length) return null;
  let focused = null;
  try { focused = (await chrome.windows.getLastFocused()).id; } catch { /* ignore */ }
  return tabs.find((t) => t.active && t.windowId === focused) || tabs.find((t) => t.active)
    || tabs.slice().sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
}

function sendToTab(tabId, message, timeoutMs = 3000) {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve({ delivered: false, error: 'timeout' }); } }, timeoutMs);
    try {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (done) return;
        done = true; clearTimeout(t);
        const err = chrome.runtime.lastError;
        resolve(err ? { delivered: false, error: err.message || String(err) } : { delivered: true, response });
      });
    } catch (e) { done = true; clearTimeout(t); resolve({ delivered: false, error: String(e?.message || e) }); }
  });
}

/** 확장을 설치하기 전부터 열려 있던 탭에는 content script 가 없으므로 한 번 넣고 다시 묻는다(읽기 전용 메시지만) */
async function deliver(tabId, message) {
  let r = await sendToTab(tabId, message);
  if (!r.delivered && NO_RECEIVER.test(r.error || '')) {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: CONTENT_FILES });
      r = await sendToTab(tabId, message);
      if (r.delivered) r.injected = true;
    } catch (e) { r = { delivered: false, error: 'INJECT_FAILED: ' + (e?.message || e) }; }
  }
  return r;
}

async function status() {
  const tabs = await chrome.tabs.query({ url: CHATGPT_URL });
  const list = tabs.map((t) => ({ id: t.id, title: t.title || '', active: !!t.active }));
  const tab = await pickChatGPTTab();
  let content = { state: 'none' };
  let loginState = 'unknown';
  if (tab?.id) {
    const r = await deliver(tab.id, { type: 'PING_CONTENT' });
    if (r.delivered && r.response) {
      content = { state: Number(r.response.protocol) >= CHATGPT_PROTOCOL ? 'ok' : 'outdated', protocol: r.response.protocol, send: Number(r.response.send) || 0, hasInput: !!r.response.hasInput };
      loginState = r.response.loginState || 'unknown';
    } else content = { state: 'unknown', error: r.error || 'empty' };
  }
  return { tabs: list, selectedTabId: tab?.id ?? null, loginState, extension: selfInfo(), content, experimental: true };
}

async function handleProbe(requestId) {
  const tab = await pickChatGPTTab();
  if (!tab?.id) return sendToHost(envelope('SELECTOR_PROBE_RESULT', requestId, { ok: false, message: 'ChatGPT 탭을 찾을 수 없습니다. Chrome 에서 chatgpt.com 을 열어 주세요.' }));
  const r = await deliver(tab.id, { type: 'SELECTOR_PROBE' });
  sendToHost(envelope('SELECTOR_PROBE_RESULT', requestId, r.delivered && r.response
    ? { ok: !!r.response.ok, tab: { id: tab.id, title: tab.title || '' }, extension: selfInfo(), ...(r.response.report ? { report: r.response.report } : {}), ...(r.response.message ? { message: r.response.message } : {}) }
    : { ok: false, message: r.error || 'ChatGPT 탭이 응답하지 않았습니다.' }));
}

/** T-AI-11: 글 단계 자동 요청 — 앱의 요청 ID(requestId)와 작업 ID(jobId)를 이어 둔다 */
const sending = new Map(); // jobId → { requestId, tabId }

async function handleSend(msg) {
  const p = msg.payload || {};
  const ev = (event) => sendToHost(envelope('SEND_PROMPT_EVENT', msg.requestId, { jobId: p.jobId, event }));
  const tab = await pickChatGPTTab();
  if (!tab?.id) return ev({ kind: 'error', sendState: 'not_sent', code: 'NO_TAB', message: 'ChatGPT 탭을 찾을 수 없습니다. Chrome 에서 chatgpt.com 을 열어 주세요. 보내지 않았습니다.' });
  sending.set(p.jobId, { requestId: msg.requestId, tabId: tab.id });
  const r = await deliver(tab.id, { type: 'SEND_PROMPT', jobId: p.jobId, prompt: p.prompt, timeoutMs: p.timeoutMs });
  if (!r.delivered || !r.response?.accepted) {
    sending.delete(p.jobId);
    ev({ kind: 'error', sendState: 'not_sent', code: r.delivered ? 'CONTENT_OUTDATED' : 'NO_CONTENT_SCRIPT', message: r.delivered ? 'ChatGPT 탭에 예전 확장 코드가 남아 있습니다. ChatGPT 탭을 새로고침해 주세요. 보내지 않았습니다.' : `ChatGPT 탭이 응답하지 않았습니다(${r.error || 'empty'}). 탭을 새로고침해 주세요. 보내지 않았습니다.` });
  }
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'WEB_SEND_EVENT') return;
  const s = sending.get(msg.jobId);
  if (!s || (sender.tab && sender.tab.id !== s.tabId)) return;
  sendToHost(envelope('SEND_PROMPT_EVENT', s.requestId, { jobId: msg.jobId, event: msg.event }));
  if (msg.event && (msg.event.kind === 'result' || msg.event.kind === 'error')) sending.delete(msg.jobId);
});

async function handleCancel(msg) {
  const jobId = msg.payload?.jobId;
  const s = sending.get(jobId);
  if (s) await sendToTab(s.tabId, { type: 'CANCEL_PROMPT', jobId });
}

function onNativeMessage(msg) {
  if (!msg || !msg.type) return;
  if (msg.type === 'PING') {
    sendToHost(envelope('PONG', msg.requestId || 'pong', { nonce: msg.payload?.nonce || '', from: 'extension', extension: selfInfo() }));
    return;
  }
  if (msg.type === 'CHATGPT_STATUS_REQUEST') {
    status().catch((e) => ({ tabs: [], selectedTabId: null, loginState: 'unknown', extension: selfInfo(), content: { state: 'unknown', error: String(e?.message || e) }, experimental: true }))
      .then((result) => sendToHost(envelope('CHATGPT_STATUS_RESULT', msg.requestId, result)));
    return;
  }
  if (msg.type === 'SELECTOR_PROBE_REQUEST') { void handleProbe(msg.requestId); return; }
  if (msg.type === 'SEND_PROMPT_REQUEST') { void handleSend(msg); return; }
  if (msg.type === 'CANCEL_PROMPT_REQUEST') { void handleCancel(msg); return; }
}

// 서비스 워커가 시작될 때마다 한 번. connectNative 는 이곳 한 곳뿐(Host 가 2개 뜨지 않게).
connect();
