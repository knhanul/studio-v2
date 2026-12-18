/**
 * 웹 AI 연결 IPC (T-AI-06 K1) — 채널 nuni:<id>:* (셸 서비스, Creator 에 없던 기능). Grok·ChatGPT 가 같이 쓴다.
 * 연결 통로(파이프)는 화면에서 처음 상태를 물을 때 연다.
 */
import {shell} from 'electron';
import {openChromeExtensions} from '../../create/gemini/native-host';
import {checkSiteHost, prepareSiteExtension, siteExtensionStatus} from './native-host';
import {registerAllHosts} from '../register-all';
import {WebConnection} from './connection';
import type {WebSiteConfig} from './site';

/**
 * 사이트 하나의 처리 함수 8개. 채널 이름은 각 사이트 파일(grok-service·chatgpt-service)에서 글자 그대로 적어 등록한다
 * (IPC 허용 목록 검사가 등록한 채널을 소스에서 읽으므로 이름을 만들어 쓰지 않음).
 */
/**
 * 사이트마다 연결 하나 (연결 통로 서버는 사이트마다 하나뿐이어야 함). 연결 확인 화면과 자동 요청(T-AI-11)이 같은 것을 쓴다.
 */
const shared = new Map<string, WebConnection>();
export function sharedWebConnection(site: WebSiteConfig, make: () => WebConnection = () => new WebConnection(site)): WebConnection {
  let c = shared.get(site.id);
  if (!c) { c = make(); shared.set(site.id, c); }
  return c;
}

export function webConnectorHandlers(site: WebSiteConfig, make: () => WebConnection = () => new WebConnection(site)) {
  const c = () => sharedWebConnection(site, make);
  return {
    status: async () => c().getStatus(),
    ping: async () => c().ping(),
    probe: async () => c().probe(),
    imageProbe: async () => c().imageProbe(),
    registerHost: async () => registerAllHosts(), // T-AI-15: 세 연결 프로그램 함께
    checkHost: async () => checkSiteHost(site),
    extensionStatus: async () => siteExtensionStatus(site),
    prepareExtension: async () => {
      const r = prepareSiteExtension(site);
      const err = await shell.openPath(r.folder);
      return {...r, opened: !err};
    },
    openChromeExtensions: async () => openChromeExtensions()
  };
}
