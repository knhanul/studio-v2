import {execFileSync} from 'node:child_process';
/**
 * 웹 AI 연결 도우미 (T-AI-06 K1, Grok T-AI-05 에서 일반화) — Native Host 등록·확인, 확장 프로그램 꺼내기.
 * Gemini(main/create/gemini/native-host.ts)와 같은 방식이고 이름·폴더·레지스트리 키만 사이트마다 다르다:
 *   %USERPROFILE%\<hostDirName>\<wrapperFile> + <hostName>.json + HKCU\...\NativeMessagingHosts\<hostName>
 * Host 는 이 앱 실행 파일을 ELECTRON_RUN_AS_NODE=1 로 돌린다(Node.js 설치 필요 없음). Gemini 등록은 건드리지 않는다.
 * T-AI-12: 확장은 Gemini·Grok·ChatGPT 공용 「NUNI Studio Connector」 하나 — ID·폴더·꺼내기는 Gemini 도우미와 같은 것을 쓴다.
 */
import {app} from 'electron';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {execSync} from 'node:child_process';
import {join, resolve} from 'node:path';
import {bundledExtensionDir, connectorExtensionId, evaluateHost, extensionFolder, extensionStatus, parseRegValue, prepareExtension, wrapperContent, type ExtensionStatus, type HostCheck} from '../../create/gemini/native-host';
import {hostDir, type WebSiteConfig} from './site';

const manifestPath = (s: WebSiteConfig) => join(hostDir(s), `${s.hostName}.json`);
const wrapperPath = (s: WebSiteConfig) => join(hostDir(s), s.wrapperFile);
const regKey = (s: WebSiteConfig) => `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${s.hostName}`;

/** 배포(resources/<id>) 또는 개발(저장소 integrations/<id>) 의 사이트 폴더 */
export function findSiteDir(s: WebSiteConfig, extra: string[] = []): string | null {
  const candidates = [
    ...extra,
    join(process.resourcesPath ?? '', s.id),
    join(process.cwd(), 'integrations', s.id),
    resolve(app.getAppPath(), 'integrations', s.id),
    resolve(app.getAppPath(), '..', 'integrations', s.id),
    resolve(app.getAppPath(), '..', '..', 'integrations', s.id),
    resolve(app.getAppPath(), '..', '..', '..', 'integrations', s.id)
  ];
  return candidates.find((d) => existsSync(join(d, 'native-host', 'host.mjs'))) ?? null;
}

/** 이 사이트 연결 프로그램이 허용할 확장 ID — 세 사이트 모두 합친 확장 하나(T-AI-12) */
export function siteExtensionId(_s: WebSiteConfig): string | null {
  return connectorExtensionId();
}

/** Host manifest 내용 (순수 함수 — 테스트용) */
export function siteHostManifest(s: WebSiteConfig, wrapper: string, extensionId: string) {
  return {name: s.hostName, description: `NUNI Studio ${s.label} Native Messaging Host`, path: wrapper, type: 'stdio', allowed_origins: [`chrome-extension://${extensionId}/`]};
}

export function registerSiteHost(s: WebSiteConfig): {ok: boolean; message: string} {
  if (process.platform !== 'win32') return {ok: false, message: `${s.label} 연결 프로그램 등록은 Windows 에서만 할 수 있습니다.`};
  const dir = findSiteDir(s);
  if (!dir) return {ok: false, message: `${s.label} 연결 파일(${s.id}/native-host/host.mjs)을 찾지 못했습니다. 앱을 다시 설치해 주세요.`};
  const id = siteExtensionId(s);
  if (!id) return {ok: false, message: `${s.label} 확장 프로그램 정보를 읽지 못했습니다. 앱을 다시 설치해 주세요.`};
  try {
    mkdirSync(hostDir(s), {recursive: true});
    writeFileSync(wrapperPath(s), wrapperContent(process.execPath, join(dir, 'native-host', 'host.mjs')));
    writeFileSync(manifestPath(s), JSON.stringify(siteHostManifest(s, wrapperPath(s), id), null, 2));
    execFileSync('reg.exe',['add',regKey(s),'/ve','/t','REG_SZ','/d',manifestPath(s),'/f'],{stdio:'pipe',windowsHide:true});
  } catch (e) {
    return {ok: false, message: `${s.label} 연결 프로그램을 등록하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`};
  }
  return {ok: true, message: `${s.label} 연결 프로그램을 등록했습니다. Chrome 을 완전히 닫았다가 다시 연 뒤 연결 상태를 확인해 주세요.`};
}

export function checkSiteHost(s: WebSiteConfig): HostCheck {
  if (process.platform !== 'win32') return {supported: false, registered: false, current: false, reason: `${s.label} 연결은 Windows 에서만 쓸 수 있습니다.`};
  const expectedId = siteExtensionId(s);
  if (!expectedId) return {supported: true, registered: false, current: false, reason: `${s.label} 연결 파일을 찾지 못했습니다. 앱을 다시 설치해 주세요.`};
  let regValue: string | null = null;
  try { regValue = parseRegValue(execSync(`reg query "${regKey(s)}" /ve`, {encoding: 'utf8', stdio: 'pipe', windowsHide: true})); } catch { regValue = null; }
  const read = (p: string | undefined | null) => { try { return p ? readFileSync(p, 'utf8') : null; } catch { return null; } };
  const manifestText = read(regValue);
  let wrapper: string | undefined;
  try { wrapper = manifestText ? (JSON.parse(manifestText) as {path?: string}).path : undefined; } catch { wrapper = undefined; }
  return evaluateHost({regValue, manifestText, wrapperText: read(wrapper), expectedId, execPath: process.execPath, hostScriptExists: existsSync, hostName: s.hostName});
}

/** 사용자가 Chrome 에 로드할 폴더: 문서\NUNI Studio\NUNI 확장 — Gemini·Grok·ChatGPT 공용(T-AI-12) */
export function siteExtensionFolder(_s: WebSiteConfig): string {
  return extensionFolder();
}

export function bundledSiteExtensionDir(_s: WebSiteConfig): string | null {
  return bundledExtensionDir();
}

export function siteExtensionStatus(s: WebSiteConfig): ExtensionStatus {
  return extensionStatus(bundledSiteExtensionDir(s), siteExtensionFolder(s));
}

/** 같은 버전이면 그대로, 버전이 다르면 예전 폴더는 이름을 바꿔 남기고 새로 복사 (Gemini 와 같은 규칙) */
export function prepareSiteExtension(s: WebSiteConfig) {
  return prepareExtension(bundledSiteExtensionDir(s), siteExtensionFolder(s));
}
