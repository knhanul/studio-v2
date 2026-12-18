/**
 * NUNI Studio Connector(Gemini·Grok·ChatGPT 합친 확장, T-AI-12) 정적 점검:
 * manifest 형식·고정 ID·권한, 세 부분이 자기 사이트에서만 돌고 서로 파일을 섞지 않음, 서비스 워커는 세 부분을 모듈로 불러옴,
 * 참조 파일·문법(모듈로도), 남은 파일 없음. 각 부분의 자세한 점검은 integrations/<사이트>/scripts/check-extension.mjs.
 * 사용: node integrations/connector/scripts/check-extension.mjs   (Chrome 실제 로드 검증은 아님 — tests/create/connector-chromium.test.mjs)
 */
import {readFileSync, existsSync, readdirSync, statSync} from 'node:fs';
import {join, resolve, relative} from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash, createPublicKey} from 'node:crypto';

export const CONNECTOR_DIR = resolve(import.meta.dirname, '..', 'extension');
export const CONNECTOR_EXTENSION_ID = 'boimnemedbachjhcnjeogdphpemdijoi';
export const PARTS = [
  {id: 'gemini', sw: 'gemini/gomo-sw.js', matches: ['https://gemini.google.com/*'], js: ['gemini/gemini-selectors.js', 'gemini/gemini-dom.js', 'gemini/content.js']},
  {id: 'grok', sw: 'grok/grok-sw.js', matches: ['https://grok.com/*'], js: ['grok/grok-selectors.js', 'web/web-dom.js', 'grok/content.js']},
  {id: 'chatgpt', sw: 'chatgpt/chatgpt-sw.js', matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*'], js: ['chatgpt/chatgpt-selectors.js', 'web/web-dom.js', 'chatgpt/content.js']}
];
export const idOfKey = (key) => {
  const der = Buffer.from(key.replace(/\s+/g, ''), 'base64');
  createPublicKey({key: der, format: 'der', type: 'spki'});
  return createHash('sha256').update(der).digest('hex').slice(0, 32).replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
};
export const connectorManifest = () => JSON.parse(readFileSync(join(CONNECTOR_DIR, 'manifest.json'), 'utf8'));

export function checkConnector() {
  const ext = CONNECTOR_DIR;
  const m = connectorManifest();
  assert.equal(m.manifest_version, 3);
  assert.equal(m.name, 'NUNI Studio Connector');
  assert.equal(idOfKey(m.key), CONNECTOR_EXTENSION_ID, '고정 확장 ID');
  for (const p of ['nativeMessaging', 'tabs', 'downloads', 'storage', 'scripting']) assert.ok(m.permissions.includes(p), `permission ${p}`);
  assert.deepEqual(m.host_permissions, PARTS.flatMap((p) => p.matches), '세 사이트 외 권한 없음');
  // 서비스 워커: 모듈 하나가 세 부분을 불러옴
  assert.deepEqual(m.background, {service_worker: 'sw.js', type: 'module'});
  const entry = readFileSync(join(ext, 'sw.js'), 'utf8');
  assert.deepEqual([...entry.matchAll(/^import '\.\/([^']+)';$/gm)].map((x) => x[1]), PARTS.map((p) => p.sw), 'sw.js 는 세 서비스 워커를 순서대로 불러옴');
  assert.doesNotMatch(entry.replace(/\/\*[\s\S]*?\*\//, '').replace(/^import .*$/gm, ''), /\S/, 'sw.js 에는 불러오기만');
  // 탭 스크립트: 사이트마다 자기 파일만
  assert.deepEqual(m.content_scripts.map((c) => ({matches: c.matches, js: c.js, run_at: c.run_at})), PARTS.map((p) => ({matches: p.matches, js: p.js, run_at: 'document_idle'})));
  for (const p of PARTS) for (const f of p.js) assert.ok(f.startsWith(`${p.id}/`) || f === 'web/web-dom.js', `${p.id} 탭 스크립트가 다른 부분 파일을 씀: ${f}`);
  // 파일: 있고 문법 맞고(서비스 워커는 모듈로도), 남은 파일 없음
  const used = new Set(['sw.js', ...PARTS.flatMap((p) => [p.sw, ...p.js])]);
  const walk = (d) => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [relative(ext, join(d, f)).replace(/\\/g, '/')]);
  const js = walk(ext).filter((f) => f.endsWith('.js'));
  assert.deepEqual(js.filter((f) => !used.has(f)), [], 'manifest·sw.js 가 참조하지 않는 JS 파일');
  for (const f of used) {
    assert.ok(existsSync(join(ext, f)), `missing ${f}`);
    const src = readFileSync(join(ext, f), 'utf8');
    // 서비스 워커 부분은 모듈(엄격 모드)로 돌므로 엄격 모드 문법으로도 확인
    if (f === 'sw.js' || PARTS.some((p) => p.sw === f)) new vm.Script(`'use strict';${src.replace(/^import .*$/gm, '')}`, {filename: f});
    else new vm.Script(src, {filename: f});
  }
  for (const p of PARTS) {
    const sw = readFileSync(join(ext, p.sw), 'utf8');
    assert.match(sw, new RegExp(`const BG_BUILD = '${m.version.replace(/\./g, '\\.')}';`), `${p.sw}: BG_BUILD 가 manifest 버전(${m.version})과 같아야 함`);
    assert.match(sw, new RegExp(`const SW_FILE = '${p.sw.replace(/[./]/g, (c) => `\\${c}`)}';`), `${p.sw}: SW_FILE`);
    const cf = /const CONTENT_FILES = \[([^\]]+)\];/.exec(sw)?.[1].split(',').map((x) => x.trim().replace(/'/g, ''));
    assert.deepEqual(cf, p.js, `${p.sw}: 다시 넣는 탭 스크립트가 manifest 와 같아야 함`);
    assert.match(sw, new RegExp(`const HOST_NAME = 'com\\.nuni\\.studio\\.${p.id}';`), `${p.sw}: 자기 연결 프로그램`);
    assert.equal((sw.match(/connectNative\(/g) || []).length, 1, `${p.sw}: connectNative 한 곳뿐`);
  }
  return m;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const m = checkConnector();
  console.log(`connector extension OK: ${m.name} v${m.version}, id ${CONNECTOR_EXTENSION_ID}, parts ${PARTS.map((p) => p.id).join('·')}`);
}
