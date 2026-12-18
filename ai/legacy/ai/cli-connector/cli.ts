/**
 * PC 프로그램(CLI) AI 연결 공용 부분 (T-AI-08 K2, Claude T-AI-07 에서 일반화) — electron 을 쓰지 않는 순수 부분.
 * 프로그램 설정(CliToolConfig)만 다르고 찾기·실행·API 키 빼기·버전 읽기는 같다.
 *
 * - 사용자가 이 PC 에 설치하고 계정으로 로그인한 프로그램만 쓴다. 앱은 로그인을 대신 받지 않는다.
 * - API 키를 쓰지 않는다 — 실행할 때 프로그램마다 정한 API 키·다른 제공자 환경 변수를 빼고 실행한다.
 * - 셸 문자열을 만들지 않고 인자 배열로 실행한다. Windows 의 .cmd(npm 설치)만 cmd.exe 를 거치며, 그때 인자는 정해진 단순 글자만 허용한다.
 */
import {spawn, type ChildProcess} from 'node:child_process';
import {existsSync} from 'node:fs';
import {posix, win32} from 'node:path';

export type CliAuthState = 'loggedIn' | 'loggedOut' | 'apiKey' | 'otherProvider' | 'unknown';
export interface CliAuth {state: CliAuthState; method: string | null; provider: string | null}
export type CliTestReason = 'LOGIN' | 'LIMIT' | 'TIMEOUT' | 'NOT_FOUND' | 'ERROR' | 'CANCELLED';
export interface CliTestResult {ok: boolean; reason?: CliTestReason; message: string; reply?: string; durationMs?: number; /** 답 전체 (reply 는 화면용으로 짧게). 글 단계 요청(T-AI-10)이 씀 */ text?: string}
export type CliSource = 'setting' | 'path' | 'default';

/** 프로그램 하나의 설정 */
export interface CliToolConfig {
  id: 'claude' | 'codex' | 'antigravity';
  /** 「Claude Code」 「Codex CLI」 */
  program: string;
  /** 「Claude 계정」 「ChatGPT 계정」 */
  account: string;
  /** userData 아래 직접 고른 경로 파일 */
  configFile: string;
  /** 실행할 때 빼는 환경 변수 */
  apiKeyEnv: string[];
  names: {win: string[]; posix: string[]};
  /** 기본 설치 위치 후보 (Windows 는 미검증) */
  defaults(o: {win: boolean; env: NodeJS.ProcessEnv; home: string; join: (...p: string[]) => string}): string[];
  /** 로그인 상태만 읽는 명령 (없으면 probe 로) */
  authArgs?: string[];
  parseAuth?(r: Pick<RunResult, 'code' | 'stdout' | 'stderr'>): CliAuth;
  /** 에이전트 연결 확인 (Antigravity ACP, T-AI-09) — 로그인 상태도 여기서 판단. 사용량을 쓰지 않음 */
  probe?(exe: string, o: {env: NodeJS.ProcessEnv; cwd: string}): Promise<AgentProbe>;
  loginArgs: string[];
  testPrompt: string;
  /** 한 번 실행하는 시험 요청 (Claude·Codex) */
  testArgs?: string[];
  parseTest?(r: RunResult): CliTestResult;
  /** 직접 주고받는 시험 요청 (Antigravity ACP) */
  runTest?(exe: string, o: {env: NodeJS.ProcessEnv; cwd: string; prompt: string; timeoutMs: number; signal?: AbortSignal}): Promise<CliTestResult>;
  /** 직접 고른 파일이 이 프로그램인지 (--version 출력·경로) */
  looksLike: RegExp;
}

/** 에이전트 연결(ACP) 확인 결과 */
export interface AgentProbe {
  ok: boolean;
  /** 로그인이 필요하다고 답함 */
  loginNeeded: boolean;
  name: string | null;
  version: string | null;
  protocolVersion: number | null;
  /** 실패 글 (짧게) */
  error: string | null;
}

export function cleanEnv(env: NodeJS.ProcessEnv, keys: string[]): {env: NodeJS.ProcessEnv; removed: string[]} {
  const out: NodeJS.ProcessEnv = {};
  const removed: string[] = [];
  const drop = new Set(keys.map((k) => k.toUpperCase()));
  for (const [k, v] of Object.entries(env)) {
    if (drop.has(k.toUpperCase())) { if (v) removed.push(k); continue; }
    out[k] = v;
  }
  return {env: out, removed};
}

export interface FindInput {platform: NodeJS.Platform; env: NodeJS.ProcessEnv; home: string; configured?: string | null; exists?: (p: string) => boolean}

/** 찾을 위치 (순서가 우선순위): PATH → 기본 위치 */
export function cliCandidates(tool: Pick<CliToolConfig, 'names' | 'defaults'>, {platform, env, home}: Omit<FindInput, 'configured' | 'exists'>): Array<{path: string; source: CliSource}> {
  const win = platform === 'win32';
  const P = win ? win32 : posix;
  const pathVar = env.PATH ?? env.Path ?? Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  const dirs = pathVar.split(win ? ';' : ':').map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  const names = win ? tool.names.win : tool.names.posix;
  const out: Array<{path: string; source: CliSource}> = [];
  for (const d of dirs) for (const n of names) out.push({path: P.join(d, n), source: 'path'});
  for (const p of tool.defaults({win, env, home, join: (...x) => P.join(...x)})) if (p) out.push({path: p, source: 'default'});
  return out;
}

export function findCli(tool: Pick<CliToolConfig, 'names' | 'defaults'>, input: FindInput): {path: string; source: CliSource} | null {
  const exists = input.exists ?? existsSync;
  if (input.configured && exists(input.configured)) return {path: input.configured, source: 'setting'};
  const seen = new Set<string>();
  for (const c of cliCandidates(tool, input)) {
    const key = input.platform === 'win32' ? c.path.toLowerCase() : c.path;
    if (seen.has(key)) continue;
    seen.add(key);
    if (exists(c.path)) return c;
  }
  return null;
}

export interface RunResult {code: number | null; stdout: string; stderr: string; timedOut: boolean; error?: string; /** 사람이 취소해 끝냄 (T-AI-10) */ cancelled?: boolean}

const SAFE_ARG = /^[A-Za-z0-9_.:=\/-]*$/;
const MAX_OUT = 1024 * 1024;

/** 프로그램 시작. Windows .cmd/.bat 은 cmd.exe /s /c 로(인자는 SAFE_ARG 만), 그 밖에는 직접. 잘못된 인자·경로는 예외 */
export function spawnCli(exe: string, args: string[], opts: {env: NodeJS.ProcessEnv; cwd?: string; platform?: NodeJS.Platform}): ChildProcess {
  const platform = opts.platform ?? process.platform;
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(exe)) {
    for (const a of args) if (!SAFE_ARG.test(a)) throw new Error(`허용하지 않는 인자: ${a}`);
    if (/["%]/.test(exe)) throw new Error('실행 파일 경로에 쓸 수 없는 글자가 있습니다.');
    const line = [`"${exe}"`, ...args.map((a) => (a === '' ? '""' : a))].join(' ');
    return spawn(opts.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], {cwd: opts.cwd, env: opts.env, windowsHide: true, windowsVerbatimArguments: true});
  }
  return spawn(exe, args, {cwd: opts.cwd, env: opts.env, windowsHide: true});
}

/** 한 번 실행하고 끝날 때까지 출력 모으기 */
export function runCli(exe: string, args: string[], opts: {env: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs: number; platform?: NodeJS.Platform; signal?: AbortSignal}): Promise<RunResult> {
  return new Promise((resolveRun) => {
    let child: ChildProcess;
    try {
      child = spawnCli(exe, args, opts);
    } catch (e) {
      resolveRun({code: null, stdout: '', stderr: '', timedOut: false, error: e instanceof Error ? e.message : String(e)});
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let done = false;
    const onAbort = () => { child.kill(); finish({code: null, stdout, stderr, timedOut: false, cancelled: true}); };
    const finish = (r: RunResult) => { if (!done) { done = true; clearTimeout(timer); opts.signal?.removeEventListener('abort', onAbort); resolveRun(r); } };
    const timer = setTimeout(() => { timedOut = true; child.kill(); finish({code: null, stdout, stderr, timedOut}); }, opts.timeoutMs);
    if (opts.signal?.aborted) { onAbort(); return; }
    opts.signal?.addEventListener('abort', onAbort);
    child.stdout?.on('data', (d: Buffer) => { if (stdout.length < MAX_OUT) stdout += d.toString('utf8'); });
    child.stderr?.on('data', (d: Buffer) => { if (stderr.length < MAX_OUT) stderr += d.toString('utf8'); });
    child.on('error', (e: Error) => finish({code: null, stdout, stderr, timedOut, error: e.message}));
    child.on('close', (code: number | null) => finish({code, stdout, stderr, timedOut}));
    child.stdin?.on('error', () => undefined);
    if (opts.input !== undefined) child.stdin?.end(opts.input, 'utf8'); else child.stdin?.end();
  });
}

export function parseVersion(out: string): string | null {
  return out.match(/(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/)?.[1] ?? null;
}

/** 실패 글 → 로그인 필요·한도·기타 */
export function classifyFailure(text: string): CliTestReason {
  return /log ?in|logged|invalid api key|authenticat|unauthori[sz]ed|401|oauth/i.test(text) ? 'LOGIN' : /rate.?limit|usage limit|limit reached|quota|429/i.test(text) ? 'LIMIT' : 'ERROR';
}
