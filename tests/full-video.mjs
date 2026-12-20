import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { context, localPlan, signature, validateBoard } from "../src/board.ts";
import { freshMedia, tasks, status, bind, validateLibrary } from "../src/media.ts";
import {
  adaptPromptForStartFrame,
  freshFullVideo,
  planClips,
  composeClipPrompt,
  freshBrief,
  fullVideoSummary,
  trialPrompt,
  trialClips,
  validateFullVideo,
} from "../src/fullVideo.ts";
import { plan } from "../src/exportPlan.ts";
import { defaults, sequence } from "../src/timeline.ts";

const makeProject = (seconds, title = "테스트 작품") => ({
  version: 2,
  title,
  author: "누니",
  body: "흰 눈이 천천히 내린다\n고요한 새벽 호수 위로",
  active: 0,
  takes: [
    {
      name: "take-1",
      data: "data:audio/wav;base64,UklGRg==",
      seconds,
      peaks: [0.1, 0.2, 0.3],
      cues: [
        { text: "흰 눈이 천천히 내린다", start: 0.5, end: Math.min(seconds * 0.4, 4) },
        { text: "고요한 새벽 호수 위로", start: Math.min(seconds * 0.5, 5), end: Math.min(seconds * 0.9, 9) },
      ],
    },
  ],
});

test("legacy image mode keeps image jobs unchanged", () => {
  const p = makeProject(20);
  const c = context(p, p.takes[0]);
  const b = {
    scenes: localPlan(c, []),
    style: "차분한 수채화",
    ratio: "16:9",
    source: "로컬",
    signature: signature(c),
    confirmed: true,
  };
  validateBoard(b, c.total);
  const m = freshMedia();
  const jobs = tasks(b, c.total, m);
  assert.ok(jobs.some((j) => j.kind === "image"));
  assert.equal(b.mode, undefined);
});

test("full-video mode creates zero image jobs and splits scenes into clips", () => {
  const p = makeProject(60);
  const c = context(p, p.takes[0]);
  const b = {
    mode: "full-video",
    clipSeconds: 10,
    scenes: localPlan(c, [], "full-video"),
    style: "푸른 새벽 수채화",
    ratio: "16:9",
    source: "로컬",
    signature: signature(c),
    confirmed: true,
  };
  validateBoard(b, c.total);
  assert.ok(b.scenes.every((s) => s.kind === "video"));

  const fv = freshFullVideo(b, c, 10);
  validateFullVideo(fv);
  const m = { ...freshMedia(), includeMusic: false, fullVideo: fv };
  validateLibrary(m);

  const jobs = tasks(b, c.total, m);
  assert.equal(jobs.filter((j) => j.kind === "image").length, 0);
  assert.ok(jobs.length >= 6);
  assert.ok(jobs.every((j) => j.kind === "video" && j.ref === ""));
  assert.equal(jobs[0].start, 0);
  assert.equal(jobs.at(-1).end, c.total);
  for (let i = 1; i < jobs.length; i++) {
    assert.equal(jobs[i].start, jobs[i - 1].end);
  }
});

test("character omission and strict no-dialogue/subtitle/music prompts", () => {
  const brief = {
    ...freshBrief("16:9", "수채화"),
    characters: "파란 코트를 입은 소녀",
  };
  const base = {
    id: "S01-C01",
    sceneIndex: 0,
    sceneId: "S01",
    clipIndex: 0,
    startMs: 0,
    endMs: 10000,
    targetSeconds: 10,
    excerpt: "빈 호수",
    purpose: "풍경",
    startState: "안개 낀 호수",
    action: "물결이 잔잔하다",
    backgroundMotion: "안개가 걷힌다",
    camera: "wide shot",
    cameraMove: "slow push-in",
    lighting: "soft dawn",
    endState: "맑아진 호수",
    prevLink: "",
    nextLink: "",
    hasCharacters: false,
    continuity: "independent",
  };
  const withoutChar = composeClipPrompt(brief, base);
  assert.ok(!withoutChar.grokPrompt.includes("파란 코트를 입은 소녀"));
  assert.match(withoutChar.grokPrompt, /No spoken dialogue/i);
  assert.match(withoutChar.grokPrompt, /no subtitles/i);
  assert.match(withoutChar.grokPrompt, /no background music/i);

  const withChar = composeClipPrompt(brief, { ...base, hasCharacters: true });
  assert.ok(withChar.grokPrompt.includes("파란 코트를 입은 소녀"));
});

test("shortfall detection and no-silent-padding exportPlan for 60s and 300s", () => {
  for (const seconds of [60, 180, 300]) {
    const p = makeProject(seconds);
    const c = context(p, p.takes[0]);
    const b = {
      mode: "full-video",
      clipSeconds: 10,
      scenes: [
        { startMs: 0, kind: "video", title: "전반", visual: "호수 전경", motion: "천천히 전진", mood: "고요" },
        { startMs: Math.round((seconds * 1000) / 2), kind: "video", title: "후반", visual: "갈대 근접", motion: "바람에 흔들림", mood: "여운" },
      ],
      style: "수채화",
      ratio: "16:9",
      source: "로컬",
      signature: signature(c),
      confirmed: true,
    };
    const fv = freshFullVideo(b, c, 10);
    let m = { ...freshMedia(), includeMusic: false, fullVideo: fv };
    const jobs = tasks(b, c.total, m);

    // Missing clips must report shortfall and block export.
    const missSum = fullVideoSummary(fv, m, c.total, b.scenes.length);
    assert.equal(missSum.completedCount, 0);
    assert.equal(missSum.shortfallMs, c.total);

    for (const j of jobs) {
      const targetSec = (j.end - j.start) / 1000;
      m = bind(m, j, {
        id: "asset-" + j.key,
        job: j.key,
        kind: "video",
        data: "data:video/mp4;base64,AAAA",
        name: j.key + ".mp4",
        seconds: targetSec,
        width: 1280,
        height: 720,
        from: "mock-grok",
        prompt: j.prompt,
        basis: j.basis,
        reference: "",
      });
    }
    const okSum = fullVideoSummary(fv, m, c.total, b.scenes.length);
    assert.equal(okSum.completedCount, jobs.length);
    assert.equal(okSum.shortfallMs, 0);

    p.takes[0].board = b;
    p.takes[0].media = m;
    p.takes[0].mix = defaults();
    const ep = plan({
      project: p,
      options: { size: 1080, captions: true, music: false },
    });
    assert.equal(ep.frames, seconds * 30);
    assert.equal(
      ep.clips.reduce((acc, x) => acc + x.count, 0),
      seconds * 30,
    );
    assert.equal(ep.clips.length, jobs.length);
  }
});

test("short clip triggers shortfall error instead of silent freeze padding", () => {
  const p = makeProject(20);
  const c = context(p, p.takes[0]);
  const b = {
    mode: "full-video",
    clipSeconds: 10,
    scenes: [{ startMs: 0, kind: "video", title: "전체", visual: "호수", motion: "정지", mood: "고요" }],
    style: "수채화",
    ratio: "16:9",
    source: "로컬",
    signature: signature(c),
    confirmed: true,
  };
  const fv = freshFullVideo(b, c, 10);
  let m = { ...freshMedia(), includeMusic: false, fullVideo: fv };
  const jobs = tasks(b, c.total, m);
  for (const j of jobs) {
    m = bind(m, j, {
      id: "a-" + j.key,
      job: j.key,
      kind: "video",
      data: "data:video/mp4;base64,AAAA",
      name: j.key + ".mp4",
      seconds: 3, // Deliberately much shorter than 10s
      width: 1280,
      height: 720,
      from: "mock",
      prompt: j.prompt,
      basis: j.basis,
      reference: "",
    });
  }
  const sum = fullVideoSummary(fv, m, c.total, 1);
  assert.ok(sum.shortfallMs > 0);
  assert.equal(sum.shortClipIds.length, jobs.length);
  p.takes[0].board = b;
  p.takes[0].media = m;
  p.takes[0].mix = defaults();
  assert.throws(() =>
    plan({ project: p, options: { size: 1080, captions: false, music: false } }),
  );
});

test("trial prompt and 2-clip verification fixture are generated", () => {
  const prompt = trialPrompt("16:9", 6);
  assert.match(prompt, /6초/);
  assert.match(prompt, /16:9/);
  assert.match(prompt, /호수 전경/);
  assert.match(prompt, /갈대/);
  const clips = trialClips("16:9", 6);
  assert.equal(clips.length, 2);
  assert.equal(clips[0].id, "TEST-A");
  assert.equal(clips[1].id, "TEST-B");
});

test("extension and bridge keep REF_IMAGE_UNKNOWN for video and add textVideo without API keys", () => {
  const manifest = JSON.parse(
    readFileSync("integrations/connector/extension/manifest.json", "utf8"),
  );
  assert.equal(manifest.version, "1.1.0");
  const sw = readFileSync("integrations/connector/extension/grok/grok-sw.js", "utf8");
  assert.match(sw, /textVideo:\s*1/);
  assert.match(sw, /REF_IMAGE_UNKNOWN/);
  const content = readFileSync("integrations/connector/extension/grok/content.js", "utf8");
  assert.match(content, /CONTENT_TEXT_VIDEO\s*=\s*1/);
  const webDom = readFileSync("integrations/connector/extension/web/web-dom.js", "utf8");
  assert.match(webDom, /textVideoMode\s*=\s*mode === 'text-video'/);
  assert.match(webDom, /REF_NOT_LAST/);
  const fvSrc = readFileSync("src/fullVideo.ts", "utf8");
  assert.doesNotMatch(fvSrc, /api\.x\.ai|XAI_API_KEY|Bearer\s+/i);
});

test("sequence never throws when full-video board scenes outnumber saved fullVideo clips", () => {
  const p = makeProject(30);
  const c = context(p, p.takes[0]);
  const b1 = {
    mode: "full-video",
    clipSeconds: 10,
    scenes: [{ startMs: 0, kind: "video", title: "장면1", visual: "호수", motion: "이동", mood: "고요" }],
    style: "수채화",
    ratio: "16:9",
    source: "로컬",
    signature: signature(c),
    confirmed: true,
  };
  const fv = freshFullVideo(b1, c, 10);
  const m = { ...freshMedia(), includeMusic: false, fullVideo: fv };
  const b2 = {
    ...b1,
    scenes: [
      b1.scenes[0],
      { startMs: 15000, kind: "video", title: "장면2", visual: "숲", motion: "고정", mood: "여운" },
    ],
  };
  const rows = sequence(b2, c.total, defaults(), m);
  assert.ok(rows.length >= 2);
  const s02 = rows.find((r) => r.id === "S02");
  assert.ok(s02);
  assert.equal(s02.note, "미디어 없음");
});

test("sequence expands every full-video clip onto the timeline with its own asset", () => {
  const p = makeProject(30);
  const c = context(p, p.takes[0]);
  const b = {
    mode: "full-video",
    clipSeconds: 10,
    scenes: [{ startMs: 0, kind: "video", title: "전체", visual: "호수", motion: "천천히", mood: "고요" }],
    style: "수채화",
    ratio: "16:9",
    source: "로컬",
    signature: signature(c),
    confirmed: true,
  };
  const fv = freshFullVideo(b, c, 10);
  let m = { ...freshMedia(), includeMusic: false, fullVideo: fv };
  const jobs = tasks(b, c.total, m);
  for (const j of jobs) {
    m = bind(m, j, {
      id: "vid-" + j.key,
      job: j.key,
      kind: "video",
      data: "data:video/mp4;base64,AAAA",
      name: j.key + ".mp4",
      seconds: 10,
      width: 1280,
      height: 720,
      from: "mock",
      prompt: j.prompt,
      basis: j.basis,
      reference: "",
    });
  }
  const rows = sequence(b, c.total, defaults(), m);
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.id, r.asset?.id]),
    [
      ["S01-C01", "vid-S01-C01"],
      ["S01-C02", "vid-S01-C02"],
      ["S01-C03", "vid-S01-C03"],
    ],
  );
  assert.equal(rows[0].start, 0);
  assert.equal(rows.at(-1).end, 30000);
});

test("last-frame chaining defaults on and adapts prompts cleanly without text-only contradiction", () => {
  const p = makeProject(20);
  const c = context(p, p.takes[0]);
  const b = {
    mode: "full-video",
    clipSeconds: 10,
    scenes: [{ startMs: 0, kind: "video", title: "전체", visual: "호수", motion: "천천히 전진", mood: "고요" }],
    style: "수채화",
    ratio: "16:9",
    source: "로컬",
    signature: signature(c),
    confirmed: true,
  };
  const fv = freshFullVideo(b, c, 10);
  assert.equal(fv.chainLastFrame, true);
  assert.equal(fv.clips[0].continuity, "independent");
  assert.equal(fv.clips[1].continuity, "continuous");

  const adapted = adaptPromptForStartFrame(fv.clips[1].grokPrompt, fv.clips[0].id);
  assert.doesNotMatch(adapted, /no reference image required/i);
  assert.match(adapted, /attached opening frame/i);
  assert.match(adapted, /S01-C01/);
  assert.match(adapted, /No spoken dialogue/);

  const builtDirect = composeClipPrompt(fv.brief, fv.clips[1], fv.clips[0], undefined, true);
  assert.match(builtDirect.grokPrompt, /attached opening frame/i);
  assert.doesNotMatch(builtDirect.grokPrompt, /no reference image required/i);
});
