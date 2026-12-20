import test from "node:test";
import assert from "node:assert/strict";
import { createMonitor, advice } from "../src/connection.ts";
test("Only check web services automatically, coalesce checks and preserve limited capability", async () => {
  const calls = [];
  const m = createMonitor(async (id) => {
    calls.push(id);
    return "기본 연결됨 · 음성 확인 필요";
  });
  await Promise.all([m.check("gemini"), m.check("gemini"), m.check("codex")]);
  assert.deepEqual(calls, ["gemini"]);
  assert.equal(m.get("gemini").phase, "limited");
  assert.match(advice("gemini", m.get("gemini")), /음성/);
});
test("Late responses stay scoped to the selected service and cannot undo registration", async () => {
  let resolve;
  const m = createMonitor((id) =>
    id === "grok"
      ? new Promise((r) => (resolve = r))
      : Promise.resolve("연결 확인 완료"),
  );
  const pending = m.check("grok");
  await m.check("chatgpt");
  m.put("grok", "registered");
  resolve("연결 확인 완료");
  await pending;
  assert.equal(m.get("chatgpt").phase, "ok");
  assert.equal(m.get("grok").phase, "registered");
});
test("Busy, offline and recovered status are distinct", async () => {
  const errors = ["다른 AI 요청이 진행 중입니다.", "Native Host 연결 안 됨"];
  const m = createMonitor(async () => {
    if (errors.length) throw Error(errors.shift());
    return "연결 확인 완료";
  });
  for (const phase of ["busy", "offline", "ok"]) {
    await m.check("grok", true);
    assert.equal(m.get("grok").phase, phase);
  }
});
test("Timeout and standalone HTML advice", async () => {
  const m = createMonitor(() => new Promise(() => {}), 5);
  await m.check("gemini");
  assert.equal(m.get("gemini").phase, "unknown");
  assert.match(advice("grok", { phase: "manual" }), /HTML/);
});
