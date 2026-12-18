/**
 * Content script for chatgpt.com (T-AI-06, T-AI-11 자동 요청).
 * 연결 확인·선택자 진단은 읽기만 합니다. 글 단계 자동 요청(SEND_PROMPT)은 사람이 앱에서 누른 요청 하나만 지금 열린 대화에 보냅니다.
 * 화면 다루기는 web-dom.js(Grok·ChatGPT 공용). ⚠ 선택자는 후보이며 실제 ChatGPT 화면에서 확인되지 않았습니다(chatgpt-selectors.js).
 */
(function () {
  if (window.__nuniChatGPTContentLoaded) return; // scripting 재주입 때 중복 방지
  window.__nuniChatGPTContentLoaded = true;

  /** ChatGPT 연결 프로토콜 수준 (chatgpt-sw.js·host.mjs·앱 CHATGPT_PROTOCOL 과 같아야 함) */
  const CONTENT_PROTOCOL = 1;
  /** 자동 요청 기능(T-AI-11). 앱은 이것이 없으면 「탭 새로고침」을 안내하고 보내지 않는다 */
  const CONTENT_SEND = 1;
  const { SELECTORS } = window.NUNI_CHATGPT_SELECTORS;
  const dom = window.NUNI_WEB_DOM.create({ win: window, doc: document, SELECTORS, label: 'ChatGPT', loginRequired: false });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'PING_CONTENT') {
      sendResponse({ ok: true, protocol: CONTENT_PROTOCOL, send: CONTENT_SEND, hasInput: dom.hasInput(), loginState: dom.loginState() });
      return true;
    }
    if (msg.type === 'SELECTOR_PROBE') {
      try { sendResponse({ ok: true, report: { protocol: CONTENT_PROTOCOL, send: CONTENT_SEND, ...dom.probe() } }); } catch (e) { sendResponse({ ok: false, message: String(e) }); }
      return true;
    }
    if (msg.type === 'SEND_PROMPT') {
      // 바로 받았다고 답하고, 진행·결과는 따로 알린다(긴 응답)
      sendResponse({ ok: true, accepted: true, send: CONTENT_SEND });
      void dom.send({ jobId: msg.jobId, prompt: msg.prompt, timeoutMs: msg.timeoutMs }, (event) => {
        try { chrome.runtime.sendMessage({ type: 'WEB_SEND_EVENT', jobId: msg.jobId, event }); } catch { /* 확장이 다시 시작됨 */ }
      });
      return true;
    }
    if (msg.type === 'CANCEL_PROMPT') {
      sendResponse({ ok: true, cancelled: dom.cancel(msg.jobId) });
      return true;
    }
  });
})();
