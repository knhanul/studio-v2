/**
 * NUNI Studio Connector — 서비스 워커 진입점 (T-AI-12). manifest 의 유일한 background.
 * Gemini·Grok·ChatGPT 서비스 워커를 각자 모듈로 불러 이름이 섞이지 않게 한다.
 * 각 부분은 지금처럼 자기 연결 프로그램(com.nuni.studio.gemini / grok / chatgpt)에 따로 연결하고,
 * 자기 메시지 종류만 처리한다(GEMINI_EVENT / Grok·ChatGPT 는 자기 작업 번호의 WEB_SEND_EVENT).
 */
import './gemini/gomo-sw.js';
import './grok/grok-sw.js';
import './chatgpt/chatgpt-sw.js';
