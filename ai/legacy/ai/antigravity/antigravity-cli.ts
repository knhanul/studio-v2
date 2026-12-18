/**
 * Antigravity CLI(`agy`) 설정과 에이전트 연결(ACP) 확인·시험 요청 (T-AI-09).
 * 찾기·버전·API 키 빼기·직접 고른 경로·로그인 창은 PC 프로그램 공용(cli-connector).
 *
 * 근거: 공식 문서 요약(검색 결과) — `agy acp` 가 ACP 서버(표준 입출력 JSON-RPC, ACP 버전 1), 처음 한 번 `agy` 또는 `agy acp --login` 으로 로그인.
 * 공식 문서 사이트는 이 작업 공간에서 열리지 않았고, Antigravity 를 실행해 보지 못했다. Windows 설치 위치 후보는 미검증.
 */
import {classifyFailure, type AgentProbe, type CliTestResult, type CliToolConfig} from '../cli-connector/cli';
import {AcpError, acpInitialize, isAuthError, startAcp, type AcpConnection} from '../acp/acp-client';

/** 넘기지 않는 환경 변수 (K7) — Google 계정 구독 그대로. ANTIGRAVITY_API_KEY 는 공개 프로젝트에서만 본 이름 */
export const ANTIGRAVITY_API_KEY_ENV = ['ANTIGRAVITY_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY'];
export const ACP_ARGS = ['acp'];
export const ANTIGRAVITY_TEST_PROMPT = 'This is a connection test from NUNI Studio. Do not use any tools, do not run any commands and do not read or write any files. Reply with exactly NUNI_OK and nothing else.';
const CLIENT_VERSION = '0.1.0';
const short = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 300);

/** initialize + session/new 까지 (사용량을 쓰지 않음). 열린 연결과 세션을 돌려줌 */
async function openSession(exe: string, o: {env: NodeJS.ProcessEnv; cwd: string}, timeoutMs: number): Promise<{c: AcpConnection; probe: AgentProbe; sessionId: string | null; modes: any}> {
  const c = startAcp(exe, ACP_ARGS, o);
  const probe: AgentProbe = {ok: false, loginNeeded: false, name: null, version: null, protocolVersion: null, error: null};
  try {
    const init = await acpInitialize(c, CLIENT_VERSION, timeoutMs);
    probe.name = init?.agentInfo?.title ?? init?.agentInfo?.name ?? null;
    probe.version = init?.agentInfo?.version ?? null;
    probe.protocolVersion = typeof init?.protocolVersion === 'number' ? init.protocolVersion : null;
    const s = await c.request<{sessionId?: string; modes?: any}>('session/new', {cwd: o.cwd, mcpServers: []}, timeoutMs);
    if (!s?.sessionId) throw new AcpError('세션 번호를 받지 못했습니다.', null);
    probe.ok = true;
    return {c, probe, sessionId: s.sessionId, modes: s.modes};
  } catch (e) {
    probe.loginNeeded = isAuthError(e);
    probe.error = short(e instanceof Error ? e.message : String(e));
    return {c, probe, sessionId: null, modes: null};
  }
}

/** 에이전트 연결 확인 (2단계) — 시작·initialize·session/new 만, 요청은 보내지 않음 */
export async function antigravityProbe(exe: string, o: {env: NodeJS.ProcessEnv; cwd: string}): Promise<AgentProbe> {
  const {c, probe} = await openSession(exe, o, 20_000);
  c.close();
  return probe;
}

/** 시험 요청 (3단계) — 읽기 전용 모드가 있으면 그 모드로, 권한 요청은 모두 거절, 답 조각을 모아 NUNI_OK 확인 */
export async function antigravityTest(exe: string, o: {env: NodeJS.ProcessEnv; cwd: string; prompt: string; timeoutMs: number; signal?: AbortSignal}): Promise<CliTestResult> {
  const started = Date.now();
  const {c, probe, sessionId, modes} = await openSession(exe, o, 30_000);
  // 사람이 취소하면 연결을 닫고 프로그램을 끝냄 (T-AI-10)
  let cancelled = false;
  const onAbort = () => { cancelled = true; c.close(); };
  if (o.signal?.aborted) onAbort(); else o.signal?.addEventListener('abort', onAbort);
  try {
    if (cancelled) return {ok: false, reason: 'CANCELLED', message: '취소했습니다.'};
    if (!probe.ok || !sessionId) {
      return probe.loginNeeded
        ? {ok: false, reason: 'LOGIN', message: 'Google 계정 로그인이 필요합니다. 2단계 「로그인 창 열기」로 로그인해 주세요.', reply: probe.error ?? undefined}
        : {ok: false, reason: /시간 초과/.test(probe.error ?? '') ? 'TIMEOUT' : 'ERROR', message: `에이전트 연결(agy acp)에 실패했습니다: ${probe.error}`};
    }
    // 읽기 전용(plan) 모드가 있으면 바꿔 둠 — 없거나 실패해도 권한 요청 거절로 막힘
    const plan = Array.isArray(modes?.availableModes) ? modes.availableModes.find((m: any) => /plan|read.?only|ask/i.test(`${m?.id} ${m?.name}`)) : null;
    if (plan?.id) await c.request('session/set_mode', {sessionId, modeId: plan.id}, 10_000).catch(() => undefined);
    let reply = '';
    c.onUpdate = (p) => {
      const u = p?.update;
      if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text' && typeof u.content.text === 'string') reply += u.content.text;
    };
    let stopReason: string;
    try {
      const r = await c.request<{stopReason?: string}>('session/prompt', {sessionId, prompt: [{type: 'text', text: o.prompt}]}, Math.max(5_000, o.timeoutMs - (Date.now() - started)));
      stopReason = String(r?.stopReason ?? 'end_turn');
    } catch (e) {
      if (cancelled) return {ok: false, reason: 'CANCELLED', message: '취소했습니다.'};
      if (e instanceof AcpError && e.data === 'TIMEOUT') {
        c.notify('session/cancel', {sessionId});
        return {ok: false, reason: 'TIMEOUT', message: 'Antigravity 가 제한 시간 안에 답하지 않았습니다. 잠시 뒤 다시 시도해 주세요.'};
      }
      const text = e instanceof Error ? e.message : String(e);
      const reason = isAuthError(e) ? 'LOGIN' : classifyFailure(text);
      const message = reason === 'LOGIN' ? 'Google 계정 로그인이 필요합니다. 2단계 「로그인 창 열기」로 로그인해 주세요.'
        : reason === 'LIMIT' ? 'Antigravity 사용 한도에 걸린 것 같습니다. 한도가 풀린 뒤 다시 시도해 주세요.'
        : 'Antigravity 가 오류로 끝났습니다. 문제 해결의 진단 정보를 확인해 주세요.';
      return {ok: false, reason, message, reply: short(text) || undefined};
    }
    const durationMs = Date.now() - started;
    const denied = c.log.permissionsDenied ? ` (에이전트의 권한 요청 ${c.log.permissionsDenied}건은 거절함)` : '';
    if (!reply.trim()) return {ok: false, reason: 'ERROR', message: `Antigravity 가 빈 답으로 끝났습니다(${stopReason}).${denied}`, durationMs};
    return {ok: true, message: `${/NUNI_OK/.test(reply) ? 'Antigravity 가 답했습니다' : 'Antigravity 가 답했습니다(정해진 답과 다르지만 연결은 됩니다)'} (${(durationMs / 1000).toFixed(1)}초).${denied}`, reply: short(reply), durationMs, text: reply};
  } finally {
    o.signal?.removeEventListener('abort', onAbort);
    c.close();
  }
}

export const ANTIGRAVITY_TOOL: CliToolConfig = {
  id: 'antigravity', program: 'Antigravity CLI', account: 'Google 계정', configFile: 'nuni-antigravity.json', apiKeyEnv: ANTIGRAVITY_API_KEY_ENV,
  names: {win: ['agy.exe', 'agy.cmd'], posix: ['agy']},
  // 기본 설치 위치는 공식 문서로 확인하지 못함 — 흔한 위치만 후보, 나머지는 PATH·「직접 찾기」
  defaults: ({win, env, home, join}) => win
    ? [env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Programs', 'agy', 'agy.exe') : '', join(home, '.local', 'bin', 'agy.exe'), env.APPDATA ? join(env.APPDATA, 'npm', 'agy.cmd') : '']
    : [join(home, '.local', 'bin', 'agy'), '/usr/local/bin/agy', '/opt/homebrew/bin/agy'],
  probe: antigravityProbe,
  loginArgs: ['acp', '--login'],
  testPrompt: ANTIGRAVITY_TEST_PROMPT,
  runTest: antigravityTest,
  looksLike: /agy|antigravity/i
};
