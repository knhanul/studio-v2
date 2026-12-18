/**
 * 합친 확장(T-AI-12) 안의 Grok·ChatGPT 부분 정적 점검 — 예전 사이트별 확장 점검(T-AI-05·06·11)을 옮김:
 * 프로토콜·빌드 표식, 자기 연결 프로그램만, 화면을 바꾸는 코드는 web/web-dom.js 에만, Enter 로 보내지 않음, 선택자 형식.
 */
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {CONNECTOR_DIR, checkConnector} from './check-extension.mjs';

/** @param {{id: string, label: string, protoConst: string, selectorsGlobal: string, otherHosts: string[]}} site */
export async function checkWebPart(site) {
  const m = checkConnector();
  const part = join(CONNECTOR_DIR, site.id);
  const sw = readFileSync(join(part, `${site.id}-sw.js`), 'utf8');
  const content = readFileSync(join(part, 'content.js'), 'utf8');
  const host = readFileSync(resolve(import.meta.dirname, '../..', site.id, 'native-host/host.mjs'), 'utf8');
  const proto = Number(new RegExp(`const ${site.protoConst} = (\\d+);`).exec(sw)?.[1]);
  assert.ok(proto >= 1, site.protoConst);
  assert.match(content, new RegExp(`const CONTENT_PROTOCOL = ${proto};`), 'content.js CONTENT_PROTOCOL');
  assert.match(host, new RegExp(`const HOST_PROTOCOL = ${proto};`), 'host.mjs HOST_PROTOCOL');
  assert.match(host, new RegExp(`const HOST_NAME = 'com\\.nuni\\.studio\\.${site.id}';`));
  assert.match(host, new RegExp(`\\.nuni-studio-${site.id}`));
  for (const o of site.otherHosts) assert.doesNotMatch(host, new RegExp(`\\.nuni-studio-${o}|com\\.nuni\\.studio\\.${o}`), `${o} Host 이름·로그 폴더를 쓰면 안 됨`);
  // T-AI-11: 화면을 바꾸는 코드(입력·클릭)는 web-dom.js 한 곳에만. content.js·서비스 워커에는 없어야 함
  for (const [f, src] of [['content.js', content], [`${site.id}-sw.js`, sw]]) {
    assert.doesNotMatch(src, /\.click\(\)|execCommand\(|dispatchEvent\(|\.value\s*=(?!=)/, `${f}: 화면을 바꾸는 코드는 web-dom.js 에만`);
  }
  const webDom = readFileSync(join(CONNECTOR_DIR, 'web', 'web-dom.js'), 'utf8');
  assert.doesNotMatch(webDom, /key:\s*'Enter'|KeyboardEvent/, 'Enter 키로 보내지 않음');
  assert.match(content, /const CONTENT_SEND = 1;/, '자동 요청 기능 표식');
  for (const t of ['SEND_PROMPT_REQUEST', 'SEND_PROMPT_EVENT', 'CANCEL_PROMPT_REQUEST']) assert.ok(sw.includes(`'${t}'`), `서비스 워커 ${t}`);
  assert.ok(sw.includes("'web/web-dom.js'"), '다시 넣을 때 web-dom.js 도');
  // T-AI-13 1단계: Grok 만 이미지 진단(읽기만). ChatGPT 에는 아직 없음
  assert.equal(sw.includes("'IMAGE_PROBE_REQUEST'") && content.includes("'IMAGE_PROBE'"), site.id === 'grok', `${site.id}: 이미지 진단은 Grok 만`);
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(join(part, `${site.id}-selectors.js`), 'utf8'), ctx);
  const sel = ctx[site.selectorsGlobal].SELECTORS;
  const all = Object.values(sel).flat();
  const {JSDOM} = await import('jsdom');
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  for (const s of all) { try { doc.querySelectorAll(s.sel); } catch { throw new Error(`잘못된 CSS 셀렉터: ${s.sel}`); } }
  for (const k of ['composer', 'send', 'response', 'userMessage', 'stop', 'signIn']) assert.ok(sel[k]?.length, `선택자 ${k}`);
  const verified = all.filter((s) => s.verified).length;
  console.log(`${site.id} part OK: ${m.name} v${m.version}, protocol ${proto}, ${all.length} selectors (verified on real ${site.label}: ${verified}, unverified: ${all.length - verified})`);
}
