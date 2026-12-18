/**
 * 에이전트 연결(ACP, Agent Client Protocol) 클라이언트 (T-AI-09) — electron 을 쓰지 않는 순수 부분.
 * 에이전트 프로그램을 하위 프로세스로 실행하고 표준 입출력으로 한 줄에 하나씩 JSON-RPC 2.0 을 주고받는다.
 *
 * 안전(K4): 앱은 파일 읽기·쓰기·터미널을 제공하지 않는다고 알리고(clientCapabilities 모두 false),
 * 에이전트가 권한을 물으면(session/request_permission) 모두 거절(cancelled)한다. 그 밖의 요청은 「지원 안 함」.
 * 근거: 공개 ACP 규격(initialize·session/new·session/prompt·session/update·session/request_permission·session/cancel).
 * 실제 Antigravity(`agy acp`)와 주고받아 보지는 못했다.
 */
import type {ChildProcess} from 'node:child_process';
import {spawnCli} from '../cli-connector/cli';

export const ACP_PROTOCOL_VERSION = 1;
export class AcpError extends Error {
  constructor(message: string, readonly code: number | null, readonly data?: unknown) { super(message); }
}
export interface AcpLog {
  /** 에이전트가 물은 권한 요청 수 (모두 거절) */
  permissionsDenied: number;
  /** 앱이 지원하지 않아 거절한 요청 이름 */
  refused: string[];
  stderr: string;
}

type Pending = {resolve: (v: any) => void; reject: (e: Error) => void};
const MAX_STDERR = 16 * 1024;

export class AcpConnection {
  private next = 1;
  private pending = new Map<number, Pending>();
  private buf = '';
  private closed = false;
  private closeError: Error | null = null;
  readonly log: AcpLog = {permissionsDenied: 0, refused: [], stderr: ''};
  onUpdate: (params: any) => void = () => undefined;

  constructor(private child: ChildProcess) {
    child.stdout?.on('data', (d: Buffer) => this.feed(d.toString('utf8')));
    child.stderr?.on('data', (d: Buffer) => { if (this.log.stderr.length < MAX_STDERR) this.log.stderr += d.toString('utf8'); });
    child.stdin?.on('error', () => undefined);
    child.on('error', (e: Error) => this.fail(e));
    child.on('close', (code: number | null) => this.fail(new AcpError(`에이전트가 끝났습니다(종료 코드 ${code})${this.log.stderr.trim() ? `: ${this.log.stderr.trim().slice(0, 300)}` : ''}`, null)));
  }

  private fail(e: Error) {
    if (this.closed) return;
    this.closed = true;
    this.closeError = e;
    for (const p of this.pending.values()) p.reject(e);
    this.pending.clear();
  }

  private send(msg: object) {
    if (this.closed) return;
    this.child.stdin?.write(JSON.stringify({jsonrpc: '2.0', ...msg}) + '\n', 'utf8');
  }

  private feed(text: string) {
    this.buf += text;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line.startsWith('{')) continue;
      let m: any;
      try { m = JSON.parse(line); } catch { continue; }
      this.handle(m);
    }
  }

  private handle(m: any) {
    if (m.id !== undefined && m.method === undefined) {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.error) p.reject(new AcpError(String(m.error.message ?? 'error'), typeof m.error.code === 'number' ? m.error.code : null, m.error.data));
      else p.resolve(m.result);
      return;
    }
    if (m.method === 'session/update') { try { this.onUpdate(m.params); } catch { /* 화면 갱신 실패는 무시 */ } return; }
    if (m.id === undefined) return; // 그 밖의 알림은 무시
    if (m.method === 'session/request_permission') {
      this.log.permissionsDenied++;
      this.send({id: m.id, result: {outcome: {outcome: 'cancelled'}}});
      return;
    }
    this.log.refused.push(String(m.method));
    this.send({id: m.id, error: {code: -32601, message: `NUNI Studio 는 ${m.method} 를 지원하지 않습니다.`}});
  }

  request<T = any>(method: string, params: object, timeoutMs: number): Promise<T> {
    if (this.closed) return Promise.reject(this.closeError ?? new AcpError('연결이 끝났습니다.', null));
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new AcpError(`응답 없음(시간 초과): ${method}`, null, 'TIMEOUT')); }, timeoutMs);
      this.pending.set(id, {resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); }});
      this.send({id, method, params});
    });
  }

  notify(method: string, params: object) { this.send({method, params}); }

  close() {
    try { this.child.stdin?.end(); } catch { /* 이미 닫힘 */ }
    const c = this.child;
    setTimeout(() => { if (c.exitCode === null && !c.killed) c.kill(); }, 1500).unref?.();
    this.fail(new AcpError('연결을 닫았습니다.', null));
  }
}

export function startAcp(exe: string, args: string[], opts: {env: NodeJS.ProcessEnv; cwd: string; platform?: NodeJS.Platform}): AcpConnection {
  return new AcpConnection(spawnCli(exe, args, opts));
}

/** initialize — 앱은 파일·터미널 기능을 제공하지 않음 */
export function acpInitialize(c: AcpConnection, clientVersion: string, timeoutMs: number) {
  return c.request<{protocolVersion?: number; agentInfo?: {name?: string; title?: string; version?: string}; authMethods?: Array<{id: string; name?: string}>}>('initialize', {
    protocolVersion: ACP_PROTOCOL_VERSION,
    clientCapabilities: {fs: {readTextFile: false, writeTextFile: false}, terminal: false},
    clientInfo: {name: 'nuni-studio', title: 'NUNI Studio', version: clientVersion}
  }, timeoutMs);
}

/** 로그인이 필요하다는 오류인가 (ACP auth_required = -32000, 또는 글) */
export const isAuthError = (e: unknown) => e instanceof AcpError && (e.code === -32000 || /auth|log ?in|sign ?in|credential|unauthori[sz]ed|401/i.test(e.message));
