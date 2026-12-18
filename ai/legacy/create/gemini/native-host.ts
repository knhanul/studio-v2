import {execFileSync} from 'node:child_process';
/**
 * Gemini 처음 연결 도우미 (T-AI-02) — Native Host 등록·확인, 확장 프로그램 꺼내기, Chrome 확장 페이지 열기.
 * 앱 안에서 Gemini Native Messaging Host 등록 (Windows, HKCU — 관리자 권한 필요 없음).
 * integrations/gemini/native-host/register.mjs 의 register 와 같은 결과를 만든다:
 *   %USERPROFILE%\.nuni-studio-gemini\nuni-host.cmd (Host 실행 래퍼) + com.nuni.studio.gemini.json (Host manifest) + 레지스트리 값.
 * 다른 점: Host 를 PC 의 Node.js 대신 이 앱의 실행 파일로 돌린다(ELECTRON_RUN_AS_NODE=1) → Node.js 설치가 필요 없음.
 * 허용 확장 ID 는 확장 manifest 의 key 에서 계산한다(register.mjs 의 extension-id.mjs 와 같은 방법).
 * T-AI-12: 확장은 Gemini·Grok·ChatGPT 를 합친 「NUNI Studio Connector」 하나(integrations/connector/extension).
 *   연결 프로그램(Host)은 사이트마다 따로(integrations/<사이트>/native-host) 그대로다.
 */
import {app} from 'electron';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {execSync, spawn} from 'node:child_process';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {NATIVE_HOST_NAME} from '@nuni/creator-core/shared/gemini-protocol';
import {BRAND} from '@nuni/shared-ui';

export const HOST_DIR = join(homedir(), '.nuni-studio-gemini');
const MANIFEST_PATH = join(HOST_DIR, `${NATIVE_HOST_NAME}.json`);
const REG_KEY = `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`;

/** 배포(resources/gemini) 또는 개발(저장소 integrations/gemini) 의 gemini 폴더 */
export function findGeminiDir(): string | null {
  const candidates = [
    join(process.resourcesPath ?? '', 'gemini'),
    join(process.cwd(), 'integrations', 'gemini'),
    resolve(app.getAppPath(), 'integrations', 'gemini'),
    resolve(app.getAppPath(), '..', 'integrations', 'gemini'),
    resolve(app.getAppPath(), '..', '..', 'integrations', 'gemini'),
    resolve(app.getAppPath(), '..', '..', '..', 'integrations', 'gemini')
  ];
  return candidates.find((d) => existsSync(join(d, 'native-host', 'host.mjs'))) ?? null;
}

/** 배포(resources/connector) 또는 개발(저장소 integrations/connector) 의 합친 확장 폴더 (T-AI-12) */
export function findConnectorExtensionDir(): string | null {
  const candidates = [
    join(process.resourcesPath ?? '', 'connector'),
    join(process.cwd(), 'integrations', 'connector'),
    resolve(app.getAppPath(), 'integrations', 'connector'),
    resolve(app.getAppPath(), '..', 'integrations', 'connector'),
    resolve(app.getAppPath(), '..', '..', 'integrations', 'connector'),
    resolve(app.getAppPath(), '..', '..', '..', 'integrations', 'connector')
  ].map((d) => join(d, 'extension'));
  return candidates.find((d) => existsSync(join(d, 'manifest.json'))) ?? null;
}

/** 합친 확장의 ID (manifest key 로 계산). 세 연결 프로그램 모두 이 ID 를 허용한다 */
export function connectorExtensionId(dir: string | null = findConnectorExtensionDir()): string | null {
  if (!dir) return null;
  try { const k = (JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as {key?: string}).key; return k ? extensionIdFromKey(k) : null; } catch { return null; }
}

/** Chrome 압축해제 확장 ID: SHA-256(DER 공개키) 앞 32 hex 를 0-f → a-p 로 */
export function extensionIdFromKey(keyB64: string): string {
  const hex = createHash('sha256').update(Buffer.from(keyB64.replace(/\s+/g, ''), 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/** Host 래퍼: 앱 실행 파일을 Node 로 돌려 host.mjs 실행 */
export function wrapperContent(execPath: string, hostScript: string): string {
  return `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${execPath}" "${hostScript}" %*\r\n`;
}

export function registerNativeHost(): {ok: boolean; message: string} {
  if (process.platform !== 'win32') return {ok: false, message: 'Native Host 등록은 Windows 에서만 할 수 있습니다.'};
  const dir = findGeminiDir();
  if (!dir) return {ok: false, message: 'Gemini 연결 파일(gemini/native-host/host.mjs)을 찾지 못했습니다. 앱을 다시 설치해 주세요.'};
  const extensionId = connectorExtensionId();
  if (!extensionId) return {ok: false, message: '확장 프로그램 정보(connector/extension/manifest.json)를 읽지 못했습니다. 앱을 다시 설치해 주세요.'};
  try {
    mkdirSync(HOST_DIR, {recursive: true});
    const wrapper = join(HOST_DIR, 'nuni-host.cmd');
    writeFileSync(wrapper, wrapperContent(process.execPath, join(dir, 'native-host', 'host.mjs')));
    writeFileSync(MANIFEST_PATH, JSON.stringify({
      name: NATIVE_HOST_NAME,
      description: 'NUNI Studio Gemini Native Messaging Host',
      path: wrapper,
      type: 'stdio',
      allowed_origins: [`chrome-extension://${extensionId}/`]
    }, null, 2));
    // register.mjs 와 같은 명령(예전 창작실에서 쓰던 형식)
    execFileSync('reg.exe',['add',REG_KEY,'/ve','/t','REG_SZ','/d',MANIFEST_PATH,'/f'],{stdio:'pipe',windowsHide:true});
  } catch (e) {
    return {ok: false, message: `Native Host 를 등록하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`};
  }
  return {ok: true, message: 'Native Host 를 등록했습니다. Chrome 을 완전히 닫았다가 다시 연 뒤 「연결 상태 확인」을 눌러 주세요.'};
}

// ── Host 등록 확인 (G4) ────────────────────────────────────────────

export interface HostCheck {
  supported: boolean;
  registered: boolean;
  /** 이 앱 실행 파일·이 앱의 host.mjs·지금 확장 ID 를 가리키는지 */
  current: boolean;
  reason: string;
}

/** reg query 출력에서 기본값(REG_SZ) 경로를 꺼낸다. 등록 때 \\ 로 두 번 쓴 경로도 한 번으로 */
export function parseRegValue(out: string): string | null {
  const m = /REG_SZ\s+(.+?)\s*$/m.exec(out);
  return m ? m[1].replace(/\\\\/g, '\\') : null;
}

/** 등록 상태 판단(순수 함수 — 테스트용) */
export function evaluateHost(input: {regValue: string | null; manifestText: string | null; wrapperText: string | null; expectedId: string; execPath: string; hostScriptExists: (p: string) => boolean; /** 기본 Gemini Host. Grok 등 다른 Host 확인에도 씀(T-AI-05) */ hostName?: string}): HostCheck {
  const no = (reason: string, registered = false): HostCheck => ({supported: true, registered, current: false, reason});
  if (!input.regValue) return no('아직 등록하지 않았습니다.');
  if (input.manifestText == null) return no('등록 정보 파일이 없습니다. 다시 등록해 주세요.', true);
  let m: {name?: string; path?: string; allowed_origins?: string[]};
  try { m = JSON.parse(input.manifestText); } catch { return no('등록 정보 파일이 손상되었습니다. 다시 등록해 주세요.', true); }
  if (m.name !== (input.hostName ?? NATIVE_HOST_NAME)) return no('다른 이름으로 등록되어 있습니다. 다시 등록해 주세요.', true);
  if (!(m.allowed_origins ?? []).includes(`chrome-extension://${input.expectedId}/`)) return no('지금 확장 프로그램이 허용되어 있지 않습니다. 다시 등록해 주세요.', true);
  if (input.wrapperText == null) return no('연결 프로그램 실행 파일이 없습니다. 다시 등록해 주세요.', true);
  const quoted = [...input.wrapperText.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  if (!/ELECTRON_RUN_AS_NODE=1/.test(input.wrapperText) || quoted[0]?.toLowerCase() !== input.execPath.toLowerCase()) return no('다른 위치(예전 설치·명령 창 등록)를 가리킵니다. 다시 등록해 주세요.', true);
  if (!quoted[1] || !input.hostScriptExists(quoted[1])) return no('연결 프로그램 파일을 찾을 수 없습니다. 다시 등록해 주세요.', true);
  return {supported: true, registered: true, current: true, reason: '등록되어 있습니다.'};
}

export function checkNativeHost(): HostCheck {
  if (process.platform !== 'win32') return {supported: false, registered: false, current: false, reason: 'Gemini 연결은 Windows 에서만 쓸 수 있습니다.'};
  const dir = findGeminiDir();
  const expectedId = dir ? connectorExtensionId() : null;
  if (!expectedId) return {supported: true, registered: false, current: false, reason: 'Gemini 연결 파일을 찾지 못했습니다. 앱을 다시 설치해 주세요.'};
  let regValue: string | null = null;
  try { regValue = parseRegValue(execSync(`reg query "${REG_KEY}" /ve`, {encoding: 'utf8', stdio: 'pipe', windowsHide: true})); } catch { regValue = null; }
  const read = (p: string | undefined | null) => { try { return p ? readFileSync(p, 'utf8') : null; } catch { return null; } };
  const manifestText = read(regValue);
  let wrapperPath: string | undefined;
  try { wrapperPath = manifestText ? (JSON.parse(manifestText) as {path?: string}).path : undefined; } catch { wrapperPath = undefined; }
  return evaluateHost({regValue, manifestText, wrapperText: read(wrapperPath), expectedId, execPath: process.execPath, hostScriptExists: existsSync});
}

// ── 확장 프로그램 꺼내기 (G1·G2) ─────────────────────────────────────

/** 사용자가 Chrome 에 로드할 폴더: 문서\NUNI Studio\NUNI 확장 (앱을 업데이트·삭제해도 남음). Gemini·Grok·ChatGPT 공용(T-AI-12) */
export const EXTENSION_FOLDER_NAME = 'NUNI 확장';
export function extensionFolder(): string {
  return join(app.getPath('documents'), BRAND.documentsFolder, EXTENSION_FOLDER_NAME);
}

function manifestVersion(dir: string): string | null {
  try { return String((JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as {version?: string}).version ?? '') || null; } catch { return null; }
}

export interface ExtensionStatus {
  available: boolean;
  folder: string;
  bundledVersion: string | null;
  /** 꺼내 둔 폴더의 버전 (없으면 null) */
  preparedVersion: string | null;
  needsUpdate: boolean;
}

export function extensionStatus(src: string | null = bundledExtensionDir(), dest = extensionFolder()): ExtensionStatus {
  const bundledVersion = src ? manifestVersion(src) : null;
  const preparedVersion = manifestVersion(dest);
  return {available: !!bundledVersion, folder: dest, bundledVersion, preparedVersion, needsUpdate: !!preparedVersion && !!bundledVersion && preparedVersion !== bundledVersion};
}

export function bundledExtensionDir(): string | null {
  return findConnectorExtensionDir();
}

const stamp = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;

/** 폴더 이름 바꾸기·덮어쓰기에 쓰는 파일 함수 (테스트에서 Windows 의 「사용 중」 오류를 흉내 내려고 바꿔 끼움) */
export interface ExtensionFs {rename: (from: string, to: string) => void; copy: (from: string, to: string) => void}
const realFs: ExtensionFs = {rename: renameSync, copy: (from, to) => cpSync(from, to, {recursive: true, force: true})};
/** Windows 에서 폴더가 열려 있을 때(탐색기 창·Chrome 에 로드된 확장·OneDrive 동기화) 이름 바꾸기가 막히는 오류 */
const isBusy = (e: unknown) => ['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(String((e as {code?: string})?.code ?? ''));

/**
 * 확장 폴더를 꺼낸다. 같은 버전이 이미 있으면 그대로 두고, 버전이 다르면 예전 폴더는 지우지 않고
 * "NUNI 확장 (이전 1.0.0 20261203-101500)" 로 남긴 뒤 새 버전을 넣는다.
 * 이름 바꾸기가 막히면(Windows 에서 폴더가 사용 중 — 2026-12-04 사용자 PC EPERM) 예전 폴더를 그 이름으로 **복사**해 두고
 * 같은 폴더에 새 파일을 덮어쓴다(Chrome 에 로드된 경로가 그대로라 ↻ 새로고침만 하면 됨). 예전 버전에만 있던 파일은 지우지 않는다.
 */
export function prepareExtension(src: string | null = bundledExtensionDir(), dest = extensionFolder(), now = new Date(), fs: ExtensionFs = realFs): {folder: string; version: string; action: 'created' | 'same' | 'updated'; previous?: string; inPlace?: boolean} {
  const version = src ? manifestVersion(src) : null;
  if (!src || !version) throw new Error('앱에 들어 있는 확장 프로그램을 찾지 못했습니다. 앱을 다시 설치해 주세요.');
  const existing = manifestVersion(dest);
  if (existing === version) return {folder: dest, version, action: 'same'};
  let previous: string | undefined;
  let inPlace = false;
  if (existsSync(dest)) {
    previous = `${dest} (이전 ${existing ?? '버전 모름'} ${stamp(now)})`;
    try {
      fs.rename(dest, previous);
    } catch (e) {
      if (!isBusy(e)) throw e;
      try { fs.copy(dest, previous); } catch (e2) {
        throw new Error(`예전 확장 폴더를 백업하지 못해 새 버전을 넣지 않았습니다(${(e2 as Error)?.message ?? e2}). 「${dest}」 탐색기 창을 닫고 잠시 뒤 다시 눌러 주세요.`);
      }
      inPlace = true;
    }
  }
  mkdirSync(dest, {recursive: true});
  try {
    fs.copy(src, dest);
  } catch (e) {
    throw new Error(`새 확장 파일을 넣지 못했습니다(${(e as Error)?.message ?? e}). 「${dest}」 탐색기 창을 닫고, OneDrive 가 동기화 중이면 끝난 뒤 다시 눌러 주세요.${previous ? ` 예전 버전은 「${previous}」에 남아 있습니다.` : ''}`);
  }
  return {folder: dest, version, action: previous ? 'updated' : 'created', ...(previous ? {previous} : {}), ...(inPlace ? {inPlace} : {})};
}

// ── Chrome 확장 페이지 열기 (G3) ─────────────────────────────────────

export function chromeCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter((x): x is string => !!x);
  return roots.map((r) => join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'));
}

/** 일반 링크 열기로는 chrome:// 가 열리지 않아 Chrome 실행 파일에 주소를 넘긴다 (Windows 동작 미검증) */
export function openChromeExtensions(): {ok: boolean; message: string} {
  const exe = process.platform === 'win32' ? chromeCandidates().find((p) => existsSync(p)) : undefined;
  if (!exe) return {ok: false, message: 'Chrome 을 찾지 못했습니다. 「주소 복사」를 눌러 Chrome 주소창에 붙여 넣어 주세요.'};
  try {
    spawn(exe, ['chrome://extensions'], {detached: true, stdio: 'ignore', windowsHide: false}).unref();
    return {ok: true, message: 'Chrome 확장 프로그램 페이지를 열었습니다. 열리지 않았다면 「주소 복사」를 눌러 주소창에 붙여 넣어 주세요.'};
  } catch (e) {
    return {ok: false, message: `Chrome 을 열지 못했습니다(${e instanceof Error ? e.message : String(e)}). 「주소 복사」를 눌러 주소창에 붙여 넣어 주세요.`};
  }
}
