/**
 * 웹 AI 연결(Chrome 확장 + Native Host + 파이프) 사이트 설정 (T-AI-06 K1).
 * Grok(T-AI-05)에서 이름이 박혀 있던 것을 사이트 설정으로 묶었다. Gemini 연결은 이 설정을 쓰지 않는다(그대로).
 * 연결 프로그램(Host)은 AI 마다 따로 — 이름·파이프·로그 폴더가 다르다. Chrome 확장은 셋이 같이 쓰는 「NUNI Studio Connector」 하나(T-AI-12).
 */
import {homedir} from 'node:os';
import {join} from 'node:path';

export interface WebSiteConfig {
  /** 'grok' | 'chatgpt' — 저장소 integrations/<id>, 배포 resources/<id> */
  id: string;
  /** 화면 이름 (Grok, ChatGPT) */
  label: string;
  /** Native Messaging Host 이름 (com.nuni.studio.<id>) */
  hostName: string;
  /** %USERPROFILE%\<hostDirName> — Host 등록 파일·로그 */
  hostDirName: string;
  /** Host 실행 래퍼 파일 이름 */
  wrapperFile: string;
  /** 테스트용 파이프 환경 변수 */
  pipeEnv: string;
  /** 확장에 상태를 묻는 메시지 종류 (<X>_STATUS_REQUEST / _RESULT) */
  statusType: string;
  statusResultType: string;
  /** 안내에 쓰는 사이트 주소 (grok.com) */
  siteHost: string;
  /** 로그인하지 않아도 쓸 수 있는 사이트(ChatGPT) — 로그인 버튼이 보여도 연결 확인을 막지 않는다(K5) */
  loginOptional?: boolean;
  /** 장면 이미지 자동 요청(T-AI-13 2단계) — Grok 만 */
  images?: boolean;
  /** 장면 동영상 자동 요청 (T-AI-14 3단계 — 대화의 마지막 이미지로 글 요청, mp4 받기) */
  videos?: boolean;
  /** 텍스트 전용 동영상 자동 요청 (전체 동영상 모드 — 기준 이미지 없이 텍스트만으로 mp4 받기) */
  textVideos?: boolean;
}

export const hostDir = (s: WebSiteConfig) => join(homedir(), s.hostDirName);
export const pipeName = (s: WebSiteConfig) => process.env[s.pipeEnv] || (process.platform === 'win32' ? `\\\\.\\pipe\\${s.hostName}` : `/tmp/${s.hostName}.sock`);

export const GROK_SITE: WebSiteConfig = {
  id: 'grok', label: 'Grok', hostName: 'com.nuni.studio.grok', hostDirName: '.nuni-studio-grok', wrapperFile: 'nuni-grok-host.cmd',
  pipeEnv: 'NUNI_GROK_PIPE', statusType: 'GROK_STATUS_REQUEST', statusResultType: 'GROK_STATUS_RESULT', siteHost: 'grok.com',
  images: true,
  videos: true,
  textVideos: true
};

export const CHATGPT_SITE: WebSiteConfig = {
  id: 'chatgpt', label: 'ChatGPT', hostName: 'com.nuni.studio.chatgpt', hostDirName: '.nuni-studio-chatgpt', wrapperFile: 'nuni-chatgpt-host.cmd',
  pipeEnv: 'NUNI_CHATGPT_PIPE', statusType: 'CHATGPT_STATUS_REQUEST', statusResultType: 'CHATGPT_STATUS_RESULT', siteHost: 'chatgpt.com',
  loginOptional: true
};
