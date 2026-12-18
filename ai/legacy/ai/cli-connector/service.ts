/**
 * PC 프로그램(CLI) AI 연결 (T-AI-08 K2, Claude T-AI-07 에서 일반화) — 프로그램을 찾고·로그인 상태를 읽고·사람이 누를 때만 시험 요청.
 * 글 단계 자동 요청은 없다. 실제 Windows 에서는 확인되지 않았다.
 *
 * 직접 고른 실행 파일 경로는 userData/<configFile> 에 둔다. 화면이 보낸 경로를 실행하지 않도록
 * 경로는 main 의 파일 고르기 창으로만 바뀐다(nuni:settings:update 로는 못 바꿈).
 */
import {app, BrowserWindow, dialog, shell} from 'electron';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {homedir, tmpdir} from 'node:os';
import {join} from 'node:path';
import {cleanEnv, findCli, parseVersion, runCli, type AgentProbe, type CliAuth, type CliSource, type CliTestResult, type CliToolConfig} from './cli';

export interface CliStatus {
  platform: NodeJS.Platform;
  found: {path: string; source: CliSource} | null;
  /** 직접 고른 경로 (없으면 null) */
  configuredPath: string | null;
  /** 직접 고른 경로에 파일이 없어 자동으로 찾았음 */
  configuredMissing: boolean;
  version: string | null;
  versionError: string | null;
  auth: CliAuth;
  /** 에이전트 연결 확인 결과 (Antigravity ACP, T-AI-09). 그 밖의 프로그램은 없음 */
  agent?: AgentProbe | null;
  /** 실행할 때 빼는 API 키 환경 변수 이름 (값은 보이지 않음) */
  apiKeyEnv: string[];
  checkedAt: string;
}

const configPath = (t: CliToolConfig) => join(app.getPath('userData'), t.configFile);
async function readConfigured(t: CliToolConfig): Promise<string | null> {
  try { const j = JSON.parse(await readFile(configPath(t), 'utf8')) as {path?: unknown}; return typeof j.path === 'string' && j.path ? j.path : null; } catch { return null; }
}
async function writeConfigured(t: CliToolConfig, path: string | null): Promise<void> {
  await mkdir(app.getPath('userData'), {recursive: true});
  await writeFile(configPath(t), JSON.stringify({path}, null, 2) + '\n', 'utf8');
}
const find = async (t: CliToolConfig) => findCli(t, {platform: process.platform, env: process.env, home: homedir(), configured: await readConfigured(t)});
const UNKNOWN: CliAuth = {state: 'unknown', method: null, provider: null};

export async function cliStatus(t: CliToolConfig): Promise<CliStatus> {
  const configured = await readConfigured(t);
  const found = findCli(t, {platform: process.platform, env: process.env, home: homedir(), configured});
  const {env, removed} = cleanEnv(process.env, t.apiKeyEnv);
  const base = {platform: process.platform, found, configuredPath: configured, configuredMissing: !!configured && found?.source !== 'setting', apiKeyEnv: removed, checkedAt: new Date().toISOString()};
  if (!found) return {...base, version: null, versionError: null, auth: UNKNOWN};
  const v = await runCli(found.path, ['--version'], {env, timeoutMs: 15_000});
  const version = parseVersion(v.stdout);
  if (!version) return {...base, version: null, versionError: v.error ?? (v.timedOut ? '응답 없음(시간 초과)' : (v.stderr || v.stdout).trim().slice(0, 200) || `종료 코드 ${v.code}`), auth: UNKNOWN};
  if (t.probe) {
    const agent = await inTempDir(t, (cwd) => t.probe!(found.path, {env, cwd}));
    const auth: CliAuth = agent.ok ? {state: 'loggedIn', method: t.account, provider: agent.name} : agent.loginNeeded ? {state: 'loggedOut', method: null, provider: null} : UNKNOWN;
    return {...base, version, versionError: null, auth, agent};
  }
  if (!t.authArgs || !t.parseAuth) return {...base, version, versionError: null, auth: UNKNOWN};
  const a = await runCli(found.path, t.authArgs, {env, timeoutMs: 15_000});
  return {...base, version, versionError: null, auth: t.parseAuth(a)};
}

/** 빈 임시 폴더에서 실행 — 작품 폴더·파일이 보이지 않게. 끝나면 지움 */
async function inTempDir<T>(t: CliToolConfig, fn: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = mkdtempSync(join(tmpdir(), `nuni-${t.id}-test-`));
  try { return await fn(cwd); } finally { try { rmSync(cwd, {recursive: true, force: true}); } catch { /* 임시 폴더 */ } }
}

const testing = new Set<string>();
export async function cliTest(t: CliToolConfig): Promise<CliTestResult> {
  if (testing.has(t.id)) return {ok: false, reason: 'ERROR', message: '시험 요청을 이미 보내는 중입니다.'};
  const found = await find(t);
  if (!found) return {ok: false, reason: 'NOT_FOUND', message: `${t.program} 를 찾지 못했습니다. 1단계를 먼저 끝내 주세요.`};
  testing.add(t.id);
  const env = cleanEnv(process.env, t.apiKeyEnv).env;
  try {
    return await inTempDir(t, async (cwd) => {
      if (t.runTest) return t.runTest(found.path, {env, cwd, prompt: t.testPrompt, timeoutMs: 90_000});
      if (!t.testArgs || !t.parseTest) return {ok: false, reason: 'ERROR', message: '시험 요청 방법이 없습니다.'};
      return t.parseTest(await runCli(found.path, t.testArgs, {env, cwd, input: t.testPrompt, timeoutMs: 90_000}));
    });
  } finally {
    testing.delete(t.id);
  }
}

/**
 * 글 단계 요청 한 번 (T-AI-10) — 시험 요청과 같은 방식(빈 임시 폴더·API 키 빼기·도구 없음/읽기 전용), 글은 표준 입력.
 * 대기열이 한 번에 하나만 보내므로 여기서 따로 막지 않는다. signal 로 취소하면 프로그램을 끝낸다.
 */
export async function cliAsk(t: CliToolConfig, prompt: string, o: {timeoutMs: number; signal?: AbortSignal}): Promise<CliTestResult> {
  const found = await find(t);
  if (!found) return {ok: false, reason: 'NOT_FOUND', message: `${t.program} 를 찾지 못했습니다.`};
  const env = cleanEnv(process.env, t.apiKeyEnv).env;
  return inTempDir(t, async (cwd) => {
    if (t.runTest) return t.runTest(found.path, {env, cwd, prompt, timeoutMs: o.timeoutMs, signal: o.signal});
    if (!t.testArgs || !t.parseTest) return {ok: false, reason: 'ERROR', message: '요청 방법이 없습니다.'};
    return t.parseTest(await runCli(found.path, t.testArgs, {env, cwd, input: prompt, timeoutMs: o.timeoutMs, signal: o.signal}));
  });
}

/** 보내기 전 확인 (T-AI-10 R5): 설치·버전·로그인(또는 에이전트 연결). 안 되면 이유 */
export function cliNotReady(t: CliToolConfig, s: CliStatus): string | null {
  const where = `AI 작업 관리자 › ${t.id === 'claude' ? 'Claude' : t.id === 'codex' ? 'Codex' : 'Antigravity'} 에서`;
  if (!s.found) return `이 PC 에서 ${t.program} 를 찾지 못했습니다. ${where} 설치를 확인해 주세요.`;
  if (!s.version) return `${t.program} 를 실행하지 못했습니다(${s.versionError ?? '버전 확인 실패'}). ${where} 확인해 주세요.`;
  if (s.agent && !s.agent.ok) return s.agent.loginNeeded ? `${t.account} 로그인이 필요합니다. ${where} 「로그인 창 열기」로 로그인해 주세요.` : `에이전트 연결에 실패했습니다(${s.agent.error ?? '알 수 없는 오류'}). ${where} 확인해 주세요.`;
  if (s.auth.state === 'loggedOut') return `${t.program} 에 ${t.account}으로 로그인되어 있지 않습니다. ${where} 「로그인 창 열기」로 로그인해 주세요.`;
  if (s.auth.state === 'apiKey' || s.auth.state === 'otherProvider') return `${t.program} 가 ${t.account} 로그인이 아닌 방식으로 설정되어 있습니다(API 키를 쓰지 않음). ${where} 로그인을 확인해 주세요.`;
  return null;
}

/** 로그인 창: 새 명령 창에서 로그인 명령. 브라우저 로그인은 사용자가 직접 */
export async function cliLogin(t: CliToolConfig): Promise<{ok: boolean; message: string}> {
  const found = await find(t);
  if (!found) return {ok: false, message: `${t.program} 를 찾지 못했습니다. 1단계를 먼저 끝내 주세요.`};
  const cmd = t.loginArgs.join(' ');
  if (process.platform !== 'win32') return {ok: false, message: `터미널에서 "${found.path}" ${cmd} 을 실행해 로그인해 주세요. 끝나면 「다시 확인」을 눌러 주세요.`};
  if (/["%]/.test(found.path)) return {ok: false, message: `실행 파일 경로에 쓸 수 없는 글자가 있어 로그인 창을 열 수 없습니다. 명령 창에서 ${t.id} ${cmd} 을 실행해 주세요.`};
  const file = join(tmpdir(), `nuni-${t.id}-login.cmd`);
  const lines = [
    '@echo off', 'chcp 65001 >nul',
    ...t.apiKeyEnv.map((k) => `set "${k}="`),
    `echo NUNI Studio - ${t.account}으로 로그인합니다. 브라우저가 열리면 로그인해 주세요.`, 'echo.',
    `${/\.(cmd|bat)$/i.test(found.path) ? 'call ' : ''}"${found.path}" ${cmd}`,
    'echo.', 'echo 로그인이 끝나면 이 창을 닫고 NUNI Studio 에서 다시 확인을 눌러 주세요.', 'pause'
  ];
  writeFileSync(file, lines.join('\r\n') + '\r\n', 'utf8');
  const err = await shell.openPath(file);
  return err ? {ok: false, message: `로그인 창을 열지 못했습니다: ${err}`} : {ok: true, message: `로그인 창을 열었습니다. 브라우저에서 ${t.account}으로 로그인한 뒤 돌아와 주세요. 자동으로 다시 확인합니다.`};
}

/** 실행 파일 직접 고르기 → --version 이 되는 것만 저장 */
export async function cliPick(t: CliToolConfig, getWin: () => BrowserWindow | null): Promise<{ok: boolean; message: string; status?: CliStatus}> {
  const opts = {
    title: `${t.program} 실행 파일 선택 (${t.names.win.join(' 또는 ')})`,
    properties: ['openFile'] as Array<'openFile'>,
    filters: process.platform === 'win32' ? [{name: t.program, extensions: ['exe', 'cmd']}] : []
  };
  const w = getWin();
  const r = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
  if (r.canceled || !r.filePaths[0]) return {ok: false, message: '선택하지 않았습니다.'};
  const p = r.filePaths[0];
  const v = await runCli(p, ['--version'], {env: cleanEnv(process.env, t.apiKeyEnv).env, timeoutMs: 15_000});
  if (!parseVersion(v.stdout) || !t.looksLike.test(`${v.stdout}${p}`)) return {ok: false, message: `고른 파일이 ${t.program} 가 아닌 것 같습니다(버전을 읽지 못함). 다른 파일을 골라 주세요.`};
  await writeConfigured(t, p);
  return {ok: true, message: `${t.program} 경로를 저장했습니다: ${p}`, status: await cliStatus(t)};
}

export async function cliForgetPath(t: CliToolConfig): Promise<CliStatus> {
  await writeConfigured(t, null);
  return cliStatus(t);
}

/** 프로그램 하나의 처리 함수 5개. 채널 이름은 각 프로그램 파일(claude-service·codex-service·antigravity-service)에서 글자 그대로 적어 등록한다 */
export function cliHandlers(t: CliToolConfig, getWin: () => BrowserWindow | null) {
  return {
    status: async () => cliStatus(t),
    test: async () => cliTest(t),
    login: async () => cliLogin(t),
    pick: async () => cliPick(t, getWin),
    forgetPath: async () => cliForgetPath(t)
  };
}
