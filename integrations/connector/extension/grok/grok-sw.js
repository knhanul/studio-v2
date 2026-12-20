import {conversationTab, referenceBuffer} from '../conversation.js';
/**
 * NUNI Studio Connector — Grok 부분 서비스 워커 (T-AI-05, T-AI-12: 합친 확장의 sw.js 가 모듈로 불러옴).
 * Native Messaging(com.nuni.studio.grok) ↔ grok.com content script 중계.
 * 연결 확인(HELLO·PING·상태)·선택자 진단·이미지 진단(T-AI-13, 읽기만), 장면 이미지 요청·받기(T-AI-13 2단계, chrome.downloads),
 * 장면 동영상 요청·받기(T-AI-14 3단계: 대화의 마지막 이미지 = 그 장면 기준 이미지일 때만 글 요청, mp4 받기), 그리고 T-AI-11 글 단계 자동 요청 중계(SEND_PROMPT_REQUEST → 탭 → SEND_PROMPT_EVENT).
 */
const refs=referenceBuffer();
const HOST_NAME = 'com.nuni.studio.grok';
const PROTOCOL_VERSION = 1;
/** Grok 연결 프로토콜 수준 (content.js·host.mjs·앱과 같아야 함) */
const GROK_PROTOCOL = 1;
/** 이 서비스 워커 코드의 빌드 표식 — manifest 버전과 같아야 함(정적 점검) */
const BG_BUILD = '1.1.0';
const SW_FILE = 'grok/grok-sw.js';
const SW_STARTED_AT = new Date().toISOString();
const CONTENT_FILES = ['grok/grok-selectors.js', 'web/web-dom.js', 'grok/content.js'];
const GROK_URL = 'https://grok.com/*';
const NO_RECEIVER = /Receiving end does not exist|Could not establish connection/i;

function selfInfo() {
  let version = '';
  try { version = chrome.runtime.getManifest().version; } catch { /* ignore */ }
  return { protocol: GROK_PROTOCOL, send: 1, imageProbe: 1, image: 1, video: 1, textVideo: 1, version, build: BG_BUILD, file: SW_FILE, id: chrome.runtime.id || '', swStartedAt: SW_STARTED_AT };
}
console.info(`NUNI Grok background protocol ${GROK_PROTOCOL} build ${BG_BUILD} file ${SW_FILE} manifest ${selfInfo().version}`);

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
    sendToHost({ protocolVersion: PROTOCOL_VERSION, requestId: 'hello-' + Date.now(), type: 'HELLO', timestamp: new Date().toISOString(), extensionProtocol: GROK_PROTOCOL, payload: { client: 'extension', ...selfInfo() } });
  } catch (e) {
    console.error('connectNative failed:', e);
  }
}

function sendToHost(msg) {
  if (!port) connect();
  if (port) { try { port.postMessage(msg); } catch (e) { console.error(e); } }
}

function envelope(type, requestId, payload) {
  return { protocolVersion: PROTOCOL_VERSION, requestId, type, timestamp: new Date().toISOString(), extensionProtocol: GROK_PROTOCOL, extensionVersion: selfInfo().version, payload };
}

/** Grok 탭: 마지막으로 포커스된 창의 활성 탭 → 아무 활성 탭 → 가장 최근에 본 탭 */
async function pickGrokTab() {
  const tabs = await chrome.tabs.query({ url: GROK_URL });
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
  const tabs = await chrome.tabs.query({ url: GROK_URL });
  const list = tabs.map((t) => ({ id: t.id, title: t.title || '', active: !!t.active }));
  const tab = await pickGrokTab();
  let content = { state: 'none' };
  let loginState = 'unknown';
  if (tab?.id) {
    const r = await deliver(tab.id, { type: 'PING_CONTENT' });
    if (r.delivered && r.response) {
      content = { state: Number(r.response.protocol) >= GROK_PROTOCOL ? 'ok' : 'outdated', protocol: r.response.protocol, send: Number(r.response.send) || 0, image: Number(r.response.image) || 0, video: Number(r.response.video) || 0, referenceUpload:Number(r.response.referenceUpload)||0, textVideo: Number(r.response.textVideo) || 0, hasInput: !!r.response.hasInput };
      loginState = r.response.loginState || 'unknown';
    } else content = { state: 'unknown', error: r.error || 'empty' };
  }
  return { tabs: list, selectedTabId: tab?.id ?? null, loginState, extension: selfInfo(), content, experimental: true };
}

async function handleProbe(requestId) {
  const tab = await pickGrokTab();
  if (!tab?.id) return sendToHost(envelope('SELECTOR_PROBE_RESULT', requestId, { ok: false, message: 'Grok 탭을 찾을 수 없습니다. Chrome 에서 grok.com 을 열어 주세요.' }));
  const r = await deliver(tab.id, { type: 'SELECTOR_PROBE' });
  sendToHost(envelope('SELECTOR_PROBE_RESULT', requestId, r.delivered && r.response
    ? { ok: !!r.response.ok, tab: { id: tab.id, title: tab.title || '' }, extension: selfInfo(), ...(r.response.report ? { report: r.response.report } : {}), ...(r.response.message ? { message: r.response.message } : {}) }
    : { ok: false, message: r.error || 'Grok 탭이 응답하지 않았습니다.' }));
}

/** T-AI-13 1단계: 이미지 진단 — 읽기만(입력·클릭·전송 없음). 예전 탭 스크립트는 답하지 않으므로 새로고침을 안내 */
async function handleImageProbe(requestId) {
  const tab = await pickGrokTab();
  if (!tab?.id) return sendToHost(envelope('IMAGE_PROBE_RESULT', requestId, { ok: false, message: 'Grok 탭을 찾을 수 없습니다. Chrome 에서 grok.com 을 열고 이미지를 한 번 만든 뒤 다시 눌러 주세요.' }));
  const r = await deliver(tab.id, { type: 'IMAGE_PROBE' });
  const report = r.delivered && r.response && r.response.report;
  sendToHost(envelope('IMAGE_PROBE_RESULT', requestId, report
    ? { ok: true, tab: { id: tab.id, title: tab.title || '' }, extension: selfInfo(), report }
    : { ok: false, extension: selfInfo(), message: r.delivered ? (r.response?.message || 'Grok 탭에 예전 확장 코드가 남아 있습니다. Grok 탭을 새로고침한 뒤 다시 눌러 주세요.') : `Grok 탭이 응답하지 않았습니다(${r.error || 'empty'}). 탭을 새로고침해 주세요.` }));
}

/** T-AI-11: 글 단계 자동 요청 — 앱의 요청 ID(requestId)와 작업 ID(jobId)를 이어 둔다 */
const sending = new Map(); // jobId → { requestId, tabId, mode, sceneId, projectId }

async function handleSend(msg) {
  const p = msg.payload || {};
  const ev = (event) => sendToHost(envelope('SEND_PROMPT_EVENT', msg.requestId, { jobId: p.jobId, event }));
  let tab;
  try {tab=await conversationTab("Grok",p.projectId,GROK_URL,pickGrokTab)}
  catch(e){return ev({kind:"error",sendState:"not_sent",code:"CHAT_CHANGED",message:e.message})}
  if (!tab?.id) return ev({ kind: 'error', sendState: 'not_sent', code: 'NO_TAB', message: 'Grok 탭을 찾을 수 없습니다. Chrome 에서 grok.com 을 열어 주세요. 보내지 않았습니다.' });
  const mode = p.mode === 'image' || p.mode === 'video' || p.mode === 'text-video' ? p.mode : undefined;
  if (mode) {
    // 예전 탭 스크립트(이미지·동영상·텍스트 전용 동영상 요청을 모름)는 글 요청처럼 보내 버리므로, 보내기 전에 확인한다
    const ping = await deliver(tab.id, { type: 'PING_CONTENT' });
    if(p.referenceParts && !ping.response?.referenceUpload)return ev({kind:"error",sendState:"not_sent",code:"TAB_OLD",message:"Grok 탭을 새로고침하세요. 전송하지 않았습니다."});
    const capKey = mode === 'text-video' ? 'textVideo' : mode;
    if (!ping.delivered || !Number(ping.response?.[capKey])) return ev({ kind: 'error', sendState: 'not_sent', code: 'CONTENT_OUTDATED', message: `Grok 탭에 ${mode === 'text-video' ? '텍스트 전용 동영상' : mode === 'video' ? '동영상' : '이미지'} 요청을 모르는 예전 확장 코드가 남아 있습니다. Connector 1.0.8 이상으로 업데이트하고 Grok 탭을 새로고침해 주세요. 보내지 않았습니다.` });
  }
  let expectImage;
  const reference=p.referenceParts?refs.take(msg.requestId,p.referenceParts):null;
  if(p.referenceParts&&!reference)return ev({kind:"error",code:"REFERENCE_MISSING",sendState:"not_sent",message:"기준 이미지가 온전히 전달되지 않아 중단했습니다."});
  if (mode === 'video' && !reference) {
    // T-AI-14 L1: 「위 이미지」가 그 장면 기준 이미지여야 함 — 이 확장이 그 장면 이미지를 받을 때 기억한 주소 (기존 이미지 기반 video만 유지)
    expectImage = await sceneImage(p.projectId, p.sceneId);
    if (!expectImage) return ev({ kind: 'error', sendState: 'not_sent', code: 'REF_IMAGE_UNKNOWN', message: `이 장면 기준 이미지를 Grok 자동 요청으로 만든 기록이 없습니다(직접 연결했거나 확장 1.0.3 이전에 만든 이미지). 기준 이미지 카드에서 「기준 이미지 재생성」으로 Grok 에서 다시 만든 뒤 바로 동영상을 요청하거나, 동영상 프롬프트를 복사해 직접 만들어 연결해 주세요. 보내지 않았습니다.` });
  }
  sending.set(p.jobId, { requestId: msg.requestId, tabId: tab.id, mode, sceneId: p.sceneId, projectId: p.projectId });
  const r = await deliver(tab.id, { type: 'SEND_PROMPT', jobId: p.jobId, prompt: p.prompt, timeoutMs: p.timeoutMs, mode, reference, ...(expectImage ? { expectImage } : {}) });
  if (!r.delivered || !r.response?.accepted) {
    sending.delete(p.jobId);
    ev({ kind: 'error', sendState: 'not_sent', code: r.delivered ? 'CONTENT_OUTDATED' : 'NO_CONTENT_SCRIPT', message: r.delivered ? 'Grok 탭에 예전 확장 코드가 남아 있습니다. Grok 탭을 새로고침해 주세요. 보내지 않았습니다.' : `Grok 탭이 응답하지 않았습니다(${r.error || 'empty'}). 탭을 새로고침해 주세요. 보내지 않았습니다.` });
  }
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'WEB_SEND_EVENT') return;
  const s = sending.get(msg.jobId);
  if (!s || (sender.tab && sender.tab.id !== s.tabId)) return;
  const fwd = (event) => sendToHost(envelope('SEND_PROMPT_EVENT', s.requestId, { jobId: msg.jobId, event }));
  if (s.mode === 'image' && msg.event && msg.event.kind === 'result') {
    // T-AI-13 2단계: 이미지 주소는 앱에 넘기지 않고 여기서 받아 파일 경로만 알림
    sending.delete(msg.jobId);
    void fetchImages(msg.jobId, s, msg.event.images || []).then(fwd, (e) => fwd({ kind: 'error', sendState: 'sent', code: 'DOWNLOAD_FAILED', message: `Grok 이미지를 받지 못했습니다(${String(e?.message || e)}). ${MANUAL_IMAGE_GUIDE}` }));
    return;
  }
  if ((s.mode === 'video' || s.mode === 'text-video') && msg.event && msg.event.kind === 'result') {
    // T-AI-14 3단계 / 전체 동영상 모드: 동영상 주소도 앱에 넘기지 않고 여기서 받아 파일 경로만 알림
    sending.delete(msg.jobId);
    void fetchVideo(s, msg.event.videos || []).then(fwd, (e) => fwd({ kind: 'error', sendState: 'sent', code: 'DOWNLOAD_FAILED', message: `Grok 동영상을 받지 못했습니다(${String(e?.message || e)}). ${MANUAL_VIDEO_GUIDE}` }));
    return;
  }
  fwd(msg.event);
  if (msg.event && (msg.event.kind === 'result' || msg.event.kind === 'error')) sending.delete(msg.jobId);
});

// ── T-AI-13 2단계: 이미지 받기 ──
const MANUAL_IMAGE_GUIDE = 'Grok 화면에서 이미지를 받아 「파일 가져오기」나 「최근 다운로드에서 선택」으로 장면에 연결해 주세요. 자동으로 다시 보내지 않습니다.';
/** 한 요청에서 받을 최대 장수(첫 장 = 장면, 나머지 = 보관함) */
const MAX_IMAGES = 4;
const DOWNLOAD_MS = 60000;
function koreaStamp(d = new Date()) {
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}${pad(k.getUTCMonth() + 1)}${pad(k.getUTCDate())}_${pad(k.getUTCHours())}${pad(k.getUTCMinutes())}${pad(k.getUTCSeconds())}`;
}
const extOf = (url) => { try { return (/\.(jpe?g|png|webp)$/i.exec(new URL(url).pathname) || [])[1]?.toLowerCase().replace('jpeg', 'jpg') || 'jpg'; } catch { return 'jpg'; } };
const safe = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);

/** 다운로드 하나가 끝날 때까지 (완료 → 파일 경로·형식) */
function waitDownload(id, ms = DOWNLOAD_MS) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(t); chrome.downloads.onChanged.removeListener(on); resolve(r); };
    const look = () => chrome.downloads.search({ id }, (items) => {
      const it = items && items[0];
      if (it && it.state === 'complete') finish({ ok: true, downloadPath: it.filename, mimeType: it.mime });
      else if (it && it.state === 'interrupted') finish({ ok: false, error: it.error || 'interrupted' });
    });
    const on = (d) => { if (d.id === id && d.state && (d.state.current === 'complete' || d.state.current === 'interrupted')) look(); };
    const t = setTimeout(() => finish({ ok: false, error: 'timeout' }), ms);
    chrome.downloads.onChanged.addListener(on);
    look();
  });
}
/** 이미지 주소로 바로 받기 (J1 추천: 화면 클릭 없음, 권한 추가 없음) */
function directDownload(url, filename) {
  return new Promise((resolve) => {
    try {
      chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false }, (id) => {
        if (chrome.runtime.lastError || !id) return resolve({ ok: false, error: chrome.runtime.lastError?.message || 'no id' });
        waitDownload(id).then(resolve);
      });
    } catch (e) { resolve({ ok: false, error: String(e?.message || e) }); }
  });
}
/** 받기 대안: 그 이미지 근처 「다운로드」 버튼을 누르고, 곧 생기는 이미지 다운로드를 짝지음 */
function buttonDownload(jobId, tabId, index) {
  return new Promise((resolve) => {
    let done = false; let id = null;
    const finish = (r) => { if (done) return; done = true; clearTimeout(t); chrome.downloads.onCreated.removeListener(on); resolve(r); };
    const since = Date.now() - 1000;
    const on = (item) => {
      if (id !== null) return;
      const started = Date.parse(item.startTime || '') || Date.now();
      if (started < since || !(/^image\//i.test(item.mime || '') || /\.(jpe?g|png|webp)$/i.test(item.filename || '') || /grok\.com/i.test(item.url || ''))) return;
      id = item.id;
      waitDownload(id).then((r) => finish({ ...r, method: 'button' }));
    };
    const t = setTimeout(() => finish({ ok: false, error: 'DOWNLOAD_NOT_STARTED' }), 20000);
    chrome.downloads.onCreated.addListener(on);
    sendToTab(tabId, { type: 'CLICK_IMAGE_DOWNLOAD', jobId, index }).then((r) => {
      if (!r.delivered || !r.response?.ok) finish({ ok: false, error: r.response?.code || r.error || 'click failed' });
    });
  });
}
/** 새 응답의 이미지들을 받아 {kind:'result', images:[{downloadPath,mimeType,w,h,method}]} 로. 첫 장을 못 받으면 실패 */
async function fetchImages(jobId, s, images) {
  const list = images.slice(0, MAX_IMAGES);
  if (!list.length) return { kind: 'error', sendState: 'sent', code: 'IMAGE_NOT_GENERATED', message: `Grok 응답에서 이미지를 찾지 못했습니다. ${MANUAL_IMAGE_GUIDE}` };
  const stamp = koreaStamp();
  const out = []; const failed = [];
  for (let i = 0; i < list.length; i++) {
    const im = list[i];
    const name = `Grok_Generated_${s.sceneId ? safe(s.sceneId) + '_' : ''}${stamp}${list.length > 1 ? '_' + (i + 1) : ''}.${extOf(im.url)}`;
    let r = await directDownload(im.url, name);
    if (r.ok) r.method = 'direct';
    else if (i === 0) r = await buttonDownload(jobId, s.tabId, 0);
    if (r.ok && r.downloadPath) out.push({ downloadPath: r.downloadPath, mimeType: r.mimeType, w: im.w, h: im.h, method: r.method });
    else { failed.push(String(r.error || 'failed')); if (i === 0) break; }
  }
  if (!out.length) return { kind: 'error', sendState: 'sent', code: 'DOWNLOAD_FAILED', message: `Grok 이미지는 나왔지만 받지 못했습니다(${failed.join(', ')}). ${MANUAL_IMAGE_GUIDE}`, diagnostics: { stage: 'download', failed, count: list.length } };
  // T-AI-14 L1: 첫 장(장면 이미지) 주소를 확장 안에만 기억 — 나중에 그 장면 동영상을 「위 이미지」로 요청할 때 대화의 마지막 이미지인지 확인
  if (s.sceneId) await rememberSceneImage(s.projectId, s.sceneId, list[0].url);
  return { kind: 'result', text: '', codeBlocks: [], images: out, found: images.length, ...(failed.length ? { failed: failed.length } : {}) };
}

// ── T-AI-14 3단계: 장면 이미지 기억·동영상 받기 ──
const MANUAL_VIDEO_GUIDE = 'Grok 화면에서 동영상을 눌러 뜨는 화면의 「다운로드」로 받은 뒤 「동영상 연결」이나 「최근 다운로드에서 선택」으로 장면에 연결해 주세요. 자동으로 다시 보내지 않습니다.';
const SCENE_IMAGES_KEY = 'nuniGrokSceneImages';
const MAX_SCENE_IMAGES = 200;
/** 주소에서 쿼리를 뺀 부분(같은 이미지인지 비교용) */
const imageKey = (url) => { try { const u = new URL(url); return u.origin + u.pathname; } catch { return ''; } };
async function rememberSceneImage(projectId, sceneId, url) {
  const key = `${projectId || ''}|${sceneId}`; const path = imageKey(url);
  if (!path) return;
  try {
    const all = (await chrome.storage.local.get(SCENE_IMAGES_KEY))[SCENE_IMAGES_KEY] || {};
    all[key] = { path, at: Date.now() };
    const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(0, MAX_SCENE_IMAGES);
    await chrome.storage.local.set({ [SCENE_IMAGES_KEY]: Object.fromEntries(keys.map((k) => [k, all[k]])) });
  } catch { /* 기억 못 해도 이미지는 받음 — 동영상 요청 때 「기록 없음」으로 안내 */ }
}
async function sceneImage(projectId, sceneId) {
  if (!sceneId) return '';
  try { return ((await chrome.storage.local.get(SCENE_IMAGES_KEY))[SCENE_IMAGES_KEY] || {})[`${projectId || ''}|${sceneId}`]?.path || ''; } catch { return ''; }
}
/** 새 응답의 동영상(첫 개)을 주소로 받아 {kind:'result', videos:[{downloadPath,mimeType,w,h,method}]} 로 (L2: 버튼 대안 없음) */
async function fetchVideo(s, videos) {
  const v = videos[0];
  if (!v) return { kind: 'error', sendState: 'sent', code: 'VIDEO_NOT_GENERATED', message: `Grok 응답에서 동영상을 찾지 못했습니다. ${MANUAL_VIDEO_GUIDE}` };
  const ext = (() => { try { return (/\.(mp4|webm|mov)$/i.exec(new URL(v.url).pathname) || [])[1]?.toLowerCase() || 'mp4'; } catch { return 'mp4'; } })();
  const r = await directDownload(v.url, `Grok_Video_${s.sceneId ? safe(s.sceneId) + '_' : ''}${koreaStamp()}.${ext}`);
  if (!r.ok || !r.downloadPath) return { kind: 'error', sendState: 'sent', code: 'DOWNLOAD_FAILED', message: `Grok 동영상은 나왔지만 받지 못했습니다(${String(r.error || 'failed')}). ${MANUAL_VIDEO_GUIDE}`, diagnostics: { stage: 'download-video', error: String(r.error || '') } };
  return { kind: 'result', text: '', codeBlocks: [], videos: [{ downloadPath: r.downloadPath, mimeType: r.mimeType, w: v.w, h: v.h, method: 'direct' }], found: videos.length };
}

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
  if (msg.type === 'GROK_STATUS_REQUEST') {
    status().catch((e) => ({ tabs: [], selectedTabId: null, loginState: 'unknown', extension: selfInfo(), content: { state: 'unknown', error: String(e?.message || e) }, experimental: true }))
      .then((result) => sendToHost(envelope('GROK_STATUS_RESULT', msg.requestId, result)));
    return;
  }
  if (msg.type === 'SELECTOR_PROBE_REQUEST') { void handleProbe(msg.requestId); return; }
  if (msg.type === 'IMAGE_PROBE_REQUEST') { void handleImageProbe(msg.requestId); return; }
  if(msg.type==="NUNI_REFERENCE_PART"){refs.push(msg.requestId,msg.payload||{});return;}
  if (msg.type === 'SEND_PROMPT_REQUEST') { void handleSend(msg); return; }
  if (msg.type === 'CANCEL_PROMPT_REQUEST') { void handleCancel(msg); return; }
}

// 서비스 워커가 시작될 때마다 한 번. connectNative 는 이곳 한 곳뿐(Host 가 2개 뜨지 않게).
connect();
