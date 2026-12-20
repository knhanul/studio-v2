/**
 * Content script for grok.com (T-AI-05, T-AI-11 자동 요청).
 * 연결 확인·선택자 진단·이미지 진단(T-AI-13)은 읽기만 합니다. 글 단계 자동 요청(SEND_PROMPT)은 사람이 앱에서 누른 요청 하나만 지금 열린 대화에 보냅니다.
 * 화면 다루기는 web-dom.js(Grok·ChatGPT 공용). ⚠ 선택자는 후보이며 실제 Grok 화면에서 확인되지 않았습니다(grok-selectors.js).
 */
(function () {
  if (window.__nuniGrokContentLoaded) return; // scripting 재주입 때 중복 방지
  window.__nuniGrokContentLoaded = true;

  /** Grok 연결 프로토콜 수준 (grok-sw.js·host.mjs·앱 GROK_PROTOCOL 과 같아야 함) */
  const CONTENT_PROTOCOL = 1;
  /** 자동 요청 기능(T-AI-11). 앱은 이것이 없으면 「탭 새로고침」을 안내하고 보내지 않는다 */
  const CONTENT_SEND = 1;
  /** 이미지 진단(T-AI-13 1단계, 읽기만). 없으면 앱이 「확장·탭 새로고침」을 안내 */
  const CONTENT_IMAGE_PROBE = 1;
  /** 이미지 요청(T-AI-13 2단계): SEND_PROMPT mode 'image'·CLICK_IMAGE_DOWNLOAD. 없으면 앱이 「확장·탭 새로고침」을 안내 */
  const CONTENT_IMAGE = 1;
  /** 동영상 요청(T-AI-14 3단계): SEND_PROMPT mode 'video'(expectImage = 대화의 마지막 이미지여야 하는 주소). 없으면 앱이 「확장·탭 새로고침」을 안내 */
  const CONTENT_VIDEO = 1;
  /** 텍스트 전용 동영상 요청(전체 동영상 모드): SEND_PROMPT mode 'text-video'(기준 이미지 불필요) */
  const CONTENT_TEXT_VIDEO = 1;
  const { SELECTORS } = window.NUNI_GROK_SELECTORS;
  const dom = window.NUNI_WEB_DOM.create({ win: window, doc: document, SELECTORS, label: 'Grok', loginRequired: true });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'PING_CONTENT') {
      sendResponse({ ok: true, protocol: CONTENT_PROTOCOL, send: CONTENT_SEND, imageProbe: CONTENT_IMAGE_PROBE, image: CONTENT_IMAGE, video: CONTENT_VIDEO, textVideo: CONTENT_TEXT_VIDEO, referenceUpload:1, hasInput: dom.hasInput(), loginState: dom.loginState() });
      return true;
    }
    if (msg.type === 'SELECTOR_PROBE') {
      try { sendResponse({ ok: true, report: { protocol: CONTENT_PROTOCOL, send: CONTENT_SEND, ...dom.probe() } }); } catch (e) { sendResponse({ ok: false, message: String(e) }); }
      return true;
    }
    if (msg.type === 'IMAGE_PROBE') {
      try { sendResponse({ ok: true, report: { protocol: CONTENT_PROTOCOL, imageProbe: CONTENT_IMAGE_PROBE, ...dom.imageProbe() } }); } catch (e) { sendResponse({ ok: false, message: String(e) }); }
      return true;
    }
    if (msg.type === 'SEND_PROMPT') {
      // 바로 받았다고 답하고, 진행·결과는 따로 알린다(긴 응답)
      sendResponse({ ok: true, accepted: true, send: CONTENT_SEND });
      void dom.send({ jobId: msg.jobId, prompt: msg.prompt, timeoutMs: msg.timeoutMs, mode: msg.mode === 'image' || msg.mode === 'video' || msg.mode === 'text-video' ? msg.mode : undefined, expectImage: msg.expectImage, reference: msg.reference }, (event) => {
        try { chrome.runtime.sendMessage({ type: 'WEB_SEND_EVENT', jobId: msg.jobId, event }); } catch { /* 확장이 다시 시작됨 */ }
      });
      return true;
    }
    if (msg.type === 'CLICK_IMAGE_DOWNLOAD') {
      // 받기 대안(T-AI-13 J1): 서비스 워커가 이미지 주소로 직접 받지 못했을 때만 — 그 이미지 근처 「다운로드」 버튼 하나
      try { sendResponse(dom.clickDownload(msg.jobId, Number(msg.index) || 0)); } catch (e) { sendResponse({ ok: false, code: 'CONTENT_ERROR', message: String(e) }); }
      return true;
    }
    if (msg.type === 'CANCEL_PROMPT') {
      sendResponse({ ok: true, cancelled: dom.cancel(msg.jobId) });
      return true;
    }
  });
})();
