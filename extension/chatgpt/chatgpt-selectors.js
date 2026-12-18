/**
 * ChatGPT(chatgpt.com) 화면 후보 선택자 (T-AI-06).
 * ⚠ 이 작업 공간에서는 로그인한 ChatGPT 화면을 볼 수 없어 모두 후보(verified:false)입니다.
 *   사용자 PC 의 「선택자 진단(전송 없음)」 결과를 받아 고치고, 실제로 확인한 것만 verified:true 로 바꿉니다.
 * 순서가 우선순위입니다(앞의 것이 맞으면 그것을 씀).
 */
(function (root) {
  const SELECTORS = {
    // 질문 입력창 (ProseMirror 입력칸 또는 예전 textarea)
    composer: [
      { sel: '#prompt-textarea[contenteditable="true"]', verified: false },
      { sel: '#prompt-textarea', verified: false },
      { sel: 'div.ProseMirror[contenteditable="true"]', verified: false },
      { sel: 'form textarea', verified: false },
      { sel: '[contenteditable="true"][role="textbox"]', verified: false }
    ],
    // 보내기 버튼
    send: [
      { sel: 'button[data-testid="send-button"]', verified: false },
      { sel: '#composer-submit-button', verified: false },
      { sel: 'button[aria-label*="Send"]', verified: false },
      { sel: 'button[aria-label*="보내기"]', verified: false },
      { sel: 'button[aria-label*="전송"]', verified: false }
    ],
    // ChatGPT 응답
    response: [
      { sel: '[data-message-author-role="assistant"]', verified: false },
      { sel: 'article[data-testid^="conversation-turn"] .markdown', verified: false },
      { sel: 'div.markdown', verified: false },
      // 새 화면 후보(대화 한 턴 묶음). 다 안 맞으면 web-dom.js 가 「내 메시지 뒤의 새 덩어리」로 찾음
      { sel: '[data-turn="assistant"]', verified: false }
    ],
    // 내가 보낸 메시지 (보냈는지 확인 — T-AI-11)
    userMessage: [
      { sel: '[data-message-author-role="user"]', verified: false },
      { sel: 'article[data-testid^="conversation-turn"] [data-message-author-role="user"]', verified: false },
      { sel: '[data-turn="user"]', verified: false },
      // 사용자 진단(2026-12-06): 새 화면의 내 메시지 클래스
      { sel: '.rich-text-user-turn', verified: false },
      { sel: '.text-user-message', verified: false }
    ],
    // 답을 쓰는 중일 때 보이는 중지 버튼 (끝났는지 판단 — T-AI-11)
    stop: [
      { sel: 'button[data-testid="stop-button"]', verified: false },
      { sel: 'button[aria-label*="Stop"]', verified: false },
      { sel: 'button[aria-label*="중지"]', verified: false },
      { sel: 'button[aria-label*="스트리밍"]', verified: false },
      { sel: 'button[data-testid*="stop"]', verified: false }
    ],
    // 로그인하지 않았을 때 보이는 것 (ChatGPT 는 로그인 없이도 입력창이 보일 수 있음 — 로그인 권장 안내만)
    signIn: [
      { sel: 'button[data-testid="login-button"]', verified: false },
      { sel: 'a[href*="auth/login"]', verified: false },
      { sel: 'button[data-testid="signup-button"]', verified: false }
    ]
  };
  root.NUNI_CHATGPT_SELECTORS = { SELECTORS };
})(typeof window !== 'undefined' ? window : globalThis);
