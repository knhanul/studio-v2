/**
 * Grok(grok.com) 화면 후보 선택자 (T-AI-05 C6).
 * 사용자 PC 의 「선택자 진단(전송 없음)」 결과로 실제로 확인한 것만 verified:true (2026-12-04, Windows Chrome·로그인한 grok.com,
 *   같은 날 기획 분석·스토리보드·생성 프롬프트 자동 요청 3번 모두 매끄럽게 완료).
 * - 확인됨: 입력창(div.ProseMirror · role=textbox), 응답(data-testid=assistant-message), 내 메시지(data-testid=user-message).
 * - 보내기·중지 버튼: 입력창이 비어 있거나 답을 쓰지 않을 때는 화면에 없어 진단에서 0개. 실제 전송은 성공했으므로 아래 후보 중
 *   하나는 맞지만 어느 것인지 모름 → 그대로 후보. 로그인 표시는 로그인한 화면이라 확인 못 함.
 * 확인된 것을 앞으로 옮겼습니다(진단에서 앞의 textarea 후보는 0개라 실제로 고르는 선택자는 전과 같음).
 * 순서가 우선순위입니다(앞의 것이 맞으면 그것을 씀).
 */
(function (root) {
  const SELECTORS = {
    // 질문 입력창
    composer: [
      { sel: 'div.ProseMirror[contenteditable="true"]', verified: true },
      { sel: '[contenteditable="true"][role="textbox"]', verified: true },
      { sel: 'textarea[aria-label*="Grok"]', verified: false },
      { sel: 'form textarea', verified: false },
      { sel: '[contenteditable="true"]', verified: false },
      { sel: 'textarea', verified: false } // 진단: 1개 있으나 안 보임(숨은 칸) — 맨 뒤
    ],
    // 보내기 버튼
    send: [
      { sel: 'button[type="submit"]', verified: false },
      { sel: 'button[aria-label="Submit"]', verified: false },
      { sel: 'button[aria-label*="Send"]', verified: false },
      { sel: 'button[aria-label*="제출"]', verified: false },
      { sel: 'button[aria-label*="보내기"]', verified: false }
    ],
    // Grok 응답 말풍선
    response: [
      { sel: '[data-testid="assistant-message"]', verified: true },
      { sel: '.message-bubble', verified: false },
      { sel: '[class*="message-bubble"]', verified: false },
      { sel: 'div.response-content-markdown', verified: false }
    ],
    // 내가 보낸 메시지 (보냈는지 확인 — T-AI-11)
    userMessage: [
      { sel: '[data-testid="user-message"]', verified: true },
      { sel: '.message-bubble.bg-surface-l1', verified: false },
      { sel: '[class*="items-end"] .message-bubble', verified: false }
    ],
    // 답을 쓰는 중일 때 보이는 중지 버튼 (끝났는지 판단 — T-AI-11)
    stop: [
      { sel: 'button[aria-label*="Stop"]', verified: false },
      { sel: 'button[aria-label*="중지"]', verified: false },
      { sel: 'button[aria-label*="정지"]', verified: false }
    ],
    // 로그인하지 않았을 때 보이는 것
    signIn: [
      { sel: 'a[href*="sign-in"]', verified: false },
      { sel: 'a[href*="accounts.x.ai"]', verified: false },
      { sel: 'button[data-testid="sign-in"]', verified: false }
    ]
  };
  root.NUNI_GROK_SELECTORS = { SELECTORS };
})(typeof window !== 'undefined' ? window : globalThis);
