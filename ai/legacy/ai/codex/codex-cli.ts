/**
 * Codex CLI(명령줄 프로그램 `codex`) 설정과 결과 읽기 (T-AI-08). 찾기·실행·API 키 빼기는 PC 프로그램 공용(cli-connector).
 *
 * 근거: 공개 소스 openai/codex — `codex login status` 글(표준 오류, 로그인 안 됨이면 종료 코드 1),
 * `codex exec --json` 의 JSONL 이벤트(thread.started·turn.completed·turn.failed·item.completed(agent_message)·error).
 * 이 작업 공간에서 Codex 를 실행해 보지는 못했다. Windows 설치 위치 후보는 미검증.
 */
import {classifyFailure, type CliAuth, type CliToolConfig, type CliTestResult, type RunResult} from '../cli-connector/cli';

/** 넘기지 않는 환경 변수 (K3). CODEX_API_KEY·CODEX_ACCESS_TOKEN 은 소스 요약에서만 본 이름 — 빼 두는 것은 해가 없음 */
export const CODEX_API_KEY_ENV = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_BASE_URL'];

/** `codex login status` 읽기 */
export function parseCodexAuth(r: Pick<RunResult, 'code' | 'stdout' | 'stderr'>): CliAuth {
  const all = `${r.stdout}\n${r.stderr}`;
  if (/Logged in using ChatGPT/i.test(all)) return {state: 'loggedIn', method: 'ChatGPT', provider: null};
  if (/API key configured/i.test(all)) return {state: 'apiKey', method: 'API key', provider: null};
  if (/Not logged in/i.test(all)) return {state: 'loggedOut', method: null, provider: null};
  const other = all.match(/Logged in using ([^\r\n]+)/i);
  if (other) return {state: 'otherProvider', method: other[1].trim(), provider: other[1].trim()};
  return {state: 'unknown', method: null, provider: null};
}

/** 시험 요청 — 읽기 전용 샌드박스·세션 저장 안 함·Git 폴더 밖 허용, 글은 표준 입력(`-`) (K5). 도구를 끄는 옵션은 없음 */
export const CODEX_TEST_ARGS = ['exec', '--json', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '--color', 'never', '-'];
export const CODEX_TEST_PROMPT = 'This is a connection test from NUNI Studio. Do not run any commands or read any files. Reply with exactly NUNI_OK and nothing else.';

/** `codex exec --json` 의 JSONL 읽기: 마지막 agent_message 가 답, turn.failed·error 는 실패 */
export function parseCodexTest(r: RunResult): CliTestResult {
  if (r.cancelled) return {ok: false, reason: 'CANCELLED', message: '취소했습니다.'};
  if (r.timedOut) return {ok: false, reason: 'TIMEOUT', message: 'Codex CLI 가 제한 시간 안에 답하지 않았습니다. 잠시 뒤 다시 시도해 주세요.'};
  if (r.error) return {ok: false, reason: /ENOENT/.test(r.error) ? 'NOT_FOUND' : 'ERROR', message: `Codex CLI 를 실행하지 못했습니다: ${r.error}`};
  let reply: string | null = null;
  let failure: string | null = null;
  let events = 0;
  for (const line of r.stdout.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    let e: Record<string, any>;
    try { e = JSON.parse(t); } catch { continue; }
    events++;
    if (e.type === 'item.completed' && e.item?.type === 'agent_message' && typeof e.item.text === 'string') reply = e.item.text;
    else if (e.type === 'turn.failed') failure = String(e.error?.message ?? 'turn failed');
    else if (e.type === 'error') failure = String(e.message ?? 'error');
  }
  if (failure || reply === null) {
    const text = (failure ?? `${r.stderr}\n${r.stdout}`).trim();
    const reason = classifyFailure(text);
    const message = reason === 'LOGIN' ? 'ChatGPT 계정 로그인이 필요합니다. 2단계 「로그인 창 열기」로 로그인해 주세요.'
      : reason === 'LIMIT' ? 'ChatGPT(Codex) 사용 한도에 걸린 것 같습니다. 한도가 풀린 뒤 다시 시도해 주세요.'
      : events ? 'Codex CLI 가 오류로 끝났습니다. 문제 해결의 진단 정보를 확인해 주세요.' : 'Codex CLI 가 알아볼 수 있는 답을 주지 않았습니다. 문제 해결의 진단 정보를 확인해 주세요.';
    return {ok: false, reason, message, reply: text.slice(0, 300) || undefined};
  }
  const short = reply.trim().slice(0, 300);
  return {ok: true, message: /NUNI_OK/.test(reply) ? 'Codex 가 답했습니다.' : 'Codex 가 답했습니다(정해진 답과 다르지만 연결은 됩니다).', reply: short, text: reply};
}

export const CODEX_TOOL: CliToolConfig = {
  id: 'codex', program: 'Codex CLI', account: 'ChatGPT 계정', configFile: 'nuni-codex.json', apiKeyEnv: CODEX_API_KEY_ENV,
  names: {win: ['codex.exe', 'codex.cmd'], posix: ['codex']},
  // Windows 기본 위치는 공개 자료에서 확인하지 못함 — npm 전역 설치 위치만 후보, 나머지는 PATH·「직접 찾기」
  defaults: ({win, env, home, join}) => win
    ? [env.APPDATA ? join(env.APPDATA, 'npm', 'codex.cmd') : '', join(home, '.local', 'bin', 'codex.exe')]
    : [join(home, '.local', 'bin', 'codex'), '/usr/local/bin/codex', '/opt/homebrew/bin/codex'],
  authArgs: ['login', 'status'], parseAuth: parseCodexAuth,
  loginArgs: ['login'],
  testArgs: CODEX_TEST_ARGS, testPrompt: CODEX_TEST_PROMPT, parseTest: parseCodexTest,
  looksLike: /codex/i
};
