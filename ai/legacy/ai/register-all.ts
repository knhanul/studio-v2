/**
 * 연결 프로그램 한 번에 등록 (T-AI-15 R1~R3) — 확장이 Gemini·Grok·ChatGPT 공용 하나(T-AI-12)이므로
 * 어느 카드의 「등록하기」·「다시 등록」을 눌러도 세 연결 프로그램(Native Messaging Host)을 모두 등록한다.
 * 각 등록 함수(registerNativeHost·registerSiteHost)는 그대로 부르기만 한다 — 등록 내용(폴더·파일·레지스트리 키·확장 ID)은 같음.
 */
import {registerNativeHost} from '../create/gemini/native-host';
import {registerSiteHost} from './web-connector/native-host';
import {CHATGPT_SITE, GROK_SITE} from './web-connector/site';

export interface HostRegisterResult {id: string; label: string; ok: boolean; message: string}
export interface RegisterAllResult {ok: boolean; message: string; results: HostRegisterResult[]}
export interface RegisterStep {id: string; label: string; run: () => {ok: boolean; message: string}}

/** 차례로 등록 — 하나가 실패(예외 포함)해도 나머지는 계속 (순수 함수 — 테스트용) */
export function combineRegister(steps: RegisterStep[]): RegisterAllResult {
  const results: HostRegisterResult[] = steps.map((s) => {
    try {
      const r = s.run();
      return {id: s.id, label: s.label, ok: !!r.ok, message: r.message};
    } catch (e) {
      return {id: s.id, label: s.label, ok: false, message: `${s.label} 연결 프로그램을 등록하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`};
    }
  });
  /** 「<AI> 연결 프로그램을 등록하지 못했습니다: 」처럼 앞에 붙은 말은 떼고 이유만 */
  const reason = (r: HostRegisterResult) => r.message.replace(new RegExp(`^${r.label} 연결 프로그램을 등록하지 못했습니다:\\s*`), '');
  const names = (rs: HostRegisterResult[]) => rs.map((r) => r.label).join('·');
  const done = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  // 자세한 이유는 results 에 한 줄씩 — 화면이 AI 별로 보여 줌(R2)
  const message = !failed.length
    ? `${names(done)} 연결 프로그램을 함께 등록했습니다. Chrome 을 완전히 닫았다가 다시 연 뒤 연결 상태를 확인해 주세요.`
    : `${done.length ? `${names(done)} 는 등록했고 ` : ''}${names(failed)} 는 등록하지 못했습니다 — ${failed.map((r) => `${r.label}: ${reason(r)}`).join(' / ')}`;
  return {ok: !failed.length, message, results};
}

export const registerAllHosts = (): RegisterAllResult => combineRegister([
  {id: 'gemini', label: 'Gemini', run: registerNativeHost},
  {id: 'grok', label: 'Grok', run: () => registerSiteHost(GROK_SITE)},
  {id: 'chatgpt', label: 'ChatGPT', run: () => registerSiteHost(CHATGPT_SITE)}
]);
