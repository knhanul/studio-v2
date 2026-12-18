/**
 * Claude Code(명령줄 프로그램 `claude`) 설정과 결과 읽기 (T-AI-07). T-AI-08 에서 찾기·실행·API 키 빼기는
 * PC 프로그램 공용(main/ai/cli-connector/cli.ts)으로 옮기고, 예전 이름(cleanEnv·findClaude 등)은 그대로 내보낸다.
 *
 * - 사용자가 이 PC 에 설치하고 Claude 계정으로 로그인한 Claude Code 만 쓴다. 앱은 로그인을 대신 받지 않는다.
 * - K2: API 키를 쓰지 않는다 — 실행할 때 API 키·다른 제공자 환경 변수를 빼고 실행한다.
 * - Windows 설치 위치 후보는 이 작업 공간(Linux)에서 확인하지 못했다 — 사용자 PC 에서 확인.
 */
import {classifyFailure, cleanEnv as cleanEnvFor, cliCandidates, findCli, type CliAuth, type CliAuthState, type CliToolConfig, type CliTestResult, type FindInput, type RunResult} from '../cli-connector/cli';

export {runCli, parseVersion, type RunResult, type FindInput} from '../cli-connector/cli';
export type {CliAuthState as ClaudeAuthState, CliAuth as ClaudeAuth, CliSource as ClaudeSource, CliTestReason as ClaudeTestReason, CliTestResult as ClaudeTestResult} from '../cli-connector/cli';

/** 넘기지 않는 환경 변수: API 키·다른 결제 경로 (K2) */
export const API_KEY_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'AWS_BEARER_TOKEN_BEDROCK'];
export const cleanEnv = (env: NodeJS.ProcessEnv) => cleanEnvFor(env, API_KEY_ENV);

const NAMES = {win: ['claude.exe', 'claude.cmd'], posix: ['claude']};
const DEFAULTS: CliToolConfig['defaults'] = ({win, env, home, join}) => win
  ? [join(home, '.local', 'bin', 'claude.exe'), env.APPDATA ? join(env.APPDATA, 'npm', 'claude.cmd') : '', join(home, '.claude', 'local', 'claude.cmd')]
  : [join(home, '.local', 'bin', 'claude'), join(home, '.claude', 'local', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude'];
export const claudeCandidates = (input: Omit<FindInput, 'configured' | 'exists'>) => cliCandidates({names: NAMES, defaults: DEFAULTS}, input);
export const findClaude = (input: FindInput) => findCli({names: NAMES, defaults: DEFAULTS}, input);

/** `claude auth status --json` 읽기. 모양이 다르면(예전 버전 등) unknown — 시험 요청으로 판단 */
export function parseAuth(r: Pick<RunResult, 'code' | 'stdout' | 'stderr'>): CliAuth {
  const text = r.stdout.trim();
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'))) as Record<string, unknown>;
    if (typeof j.loggedIn === 'boolean') {
      const method = typeof j.authMethod === 'string' ? j.authMethod : null;
      const provider = typeof j.apiProvider === 'string' ? j.apiProvider : null;
      const state: CliAuthState = !j.loggedIn ? 'loggedOut'
        : method && /api.?key/i.test(method) ? 'apiKey'
        : provider && provider !== 'firstParty' ? 'otherProvider' : 'loggedIn';
      return {state, method, provider};
    }
  } catch { /* 아래 글 판단 */ }
  const all = `${r.stdout}\n${r.stderr}`;
  if (/not logged in|please run \/login|log in/i.test(all) && r.code !== 0) return {state: 'loggedOut', method: null, provider: null};
  return {state: 'unknown', method: null, provider: null};
}

/** 시험 요청 — 도구 없음·대화 기록 저장 안 함. 글은 표준 입력으로 보낸다(인자에 글을 넣지 않음) */
export const TEST_ARGS = ['-p', '--output-format', 'json', '--tools', '', '--no-session-persistence'];
export const TEST_PROMPT = 'This is a connection test from NUNI Studio. Reply with exactly NUNI_OK and nothing else.';

export function parseTestResult(r: RunResult): CliTestResult {
  if (r.cancelled) return {ok: false, reason: 'CANCELLED', message: '취소했습니다.'};
  if (r.timedOut) return {ok: false, reason: 'TIMEOUT', message: 'Claude Code 가 제한 시간 안에 답하지 않았습니다. 잠시 뒤 다시 시도해 주세요.'};
  if (r.error) return {ok: false, reason: /ENOENT/.test(r.error) ? 'NOT_FOUND' : 'ERROR', message: `Claude Code 를 실행하지 못했습니다: ${r.error}`};
  const out = r.stdout.trim();
  let j: Record<string, unknown> | null = null;
  for (const line of [out, ...out.split('\n').reverse()]) { try { const v = JSON.parse(line); if (v && typeof v === 'object') { j = v as Record<string, unknown>; break; } } catch { /* 다음 줄 */ } }
  const text = (j && typeof j.result === 'string' ? j.result : `${r.stderr}\n${out}`).trim();
  const short = text.slice(0, 300);
  const failed = !j || j.is_error === true || (typeof j.subtype === 'string' && j.subtype !== 'success') || (r.code !== 0 && r.code !== null);
  if (failed) {
    const reason = classifyFailure(text);
    const message = reason === 'LOGIN' ? 'Claude 계정 로그인이 필요합니다. 2단계 「로그인 창 열기」로 로그인해 주세요.'
      : reason === 'LIMIT' ? 'Claude 사용 한도에 걸린 것 같습니다. 한도가 풀린 뒤 다시 시도해 주세요.'
      : 'Claude Code 가 오류로 끝났습니다. 문제 해결의 진단 정보를 확인해 주세요.';
    return {ok: false, reason, message, reply: short || undefined};
  }
  const durationMs = typeof j!.duration_ms === 'number' ? j!.duration_ms : undefined;
  return {ok: true, message: /NUNI_OK/.test(text) ? `Claude 가 답했습니다${durationMs ? ` (${(durationMs / 1000).toFixed(1)}초)` : ''}.` : 'Claude 가 답했습니다(정해진 답과 다르지만 연결은 됩니다).', reply: short, durationMs, text};
}

export const CLAUDE_TOOL: CliToolConfig = {
  id: 'claude', program: 'Claude Code', account: 'Claude 계정', configFile: 'nuni-claude.json', apiKeyEnv: API_KEY_ENV,
  names: NAMES, defaults: DEFAULTS,
  authArgs: ['auth', 'status', '--json'], parseAuth,
  loginArgs: ['auth', 'login'],
  testArgs: TEST_ARGS, testPrompt: TEST_PROMPT, parseTest: parseTestResult,
  looksLike: /claude/i
};
