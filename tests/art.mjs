import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import {
  validArt,
  looks,
  subjects,
  energies,
  STYLES,
  MAIN_STYLES,
  EXTRA_STYLES,
  artKey,
  assemblePrompt,
  recommendStyles,
  previewPromptsList,
} from "../src/art.ts";
import { tasks, freshMedia, withAccent, accent } from "../src/media.ts";
import { validateBoard } from "../src/board.ts";
import { composeClipPrompt, freshBrief } from "../src/fullVideo.ts";
const b = {
  style: "",
  signature: "a",
  confirmed: true,
  source: "local",
  ratio: "16:9",
  scenes: [
    {
      title: "길",
      visual: "산길",
      kind: "video",
      startMs: 0,
      motion: "이동",
      mood: "차분",
    },
  ],
};
test("All combinations reach image and motion prompts without changing timing or music", () => {
  const m = freshMedia(),
    baseline = tasks(b, 4000, m);
  for (const [id, label] of looks)
    for (const [subject, [name]] of subjects.entries())
      for (const [energy, [speed]] of energies.entries()) {
        const art = { id, subject, energy };
        assert.ok(validArt(art));
        const jobs = tasks({ ...b, art }, 4000, m);
        for (const j of jobs.slice(0, 2)) {
          for (const word of [label, name, speed])
            assert.ok(j.prompt.includes(word));
          assert.equal(j.end, 4000);
        }
        assert.equal(jobs[2].prompt, baseline[2].prompt);
      }
});
test("Reject invalid art and keep prior style when reverting", () => {
  const chosen = { ...b, art: { id: "ink", subject: 4, energy: 0 } };
  validateBoard(chosen, 4000);
  for (const value of [{ id: "unknown" }, { energy: 4 }, { subject: -1 }])
    assert.throws(() =>
      validateBoard({ ...b, art: { ...chosen.art, ...value } }, 4000),
    );
  const m = withAccent(chosen, { ...freshMedia(), style: "old" }, "추가");
  assert.equal(accent(b, m), "old");
  assert.equal(accent(chosen, m), "추가");
  assert.ok(!tasks(chosen, 4000, m)[0].prompt.includes("old"));
});

test("18 visual styles structure, exact 12 main + 6 extra order, and legacy IDs", () => {
  assert.equal(STYLES.length, 18);
  assert.deepEqual(
    MAIN_STYLES.map((s) => s.id),
    [
      "natural",
      "cinema",
      "film",
      "nature",
      "period",
      "dream",
      "water",
      "ink",
      "oil",
      "book",
      "cel",
      "anim3d",
    ],
  );
  assert.deepEqual(
    EXTRA_STYLES.map((s) => s.id),
    ["paper", "wood", "pastel", "night", "mono", "folk"],
  );
  assert.equal(looks.find((l) => l[0] === "film")?.[1], "감성 필름");
  assert.equal(looks.find((l) => l[0] === "cel")?.[1], "2D 애니메이션");
  assert.equal(artKey({ id: "film", subject: 0, energy: 1 }), "film-0-1");
  assert.equal(
    artKey({ id: "film", subject: 0, energy: 1, tone: "auto", light: "auto", camera: "auto" }),
    "film-0-1",
  );
  assert.equal(previewPromptsList().length, 18);
});

test("6 live-action styles produce distinct final prompts and conflict rules hold", () => {
  const liveIds = ["natural", "cinema", "film", "nature", "period", "dream"];
  const outputs = new Set(
    liveIds.map((id) =>
      assemblePrompt({ id, subject: 0, energy: 1 }, "text-to-video"),
    ),
  );
  assert.equal(outputs.size, 6);

  // Conflict 1: static camera + dynamic energy -> camera locked, subject moves only
  const staticDyn = assemblePrompt(
    { id: "cinema", subject: 0, energy: 3, camera: "static" },
    "text-to-video",
  );
  assert.match(staticDyn, /카메라는.*고정/);
  assert.match(staticDyn, /피사체/);

  // Conflict 2: mono + warm tone -> chromatic tone suppressed
  const monoWarm = assemblePrompt(
    { id: "mono", subject: 0, energy: 0, tone: "warm" },
    "still-image",
  );
  assert.match(monoWarm, /흑백/);
  assert.doesNotMatch(monoWarm, /황금빛/);

  // Conflict 3: still-image + push camera -> no camera movement verb
  const stillPush = assemblePrompt(
    { id: "natural", subject: 1, energy: 2, camera: "push" },
    "still-image",
  );
  assert.doesNotMatch(stillPush, /push-in|측면 이동/);

  // Conflict 4: subject 4 (no people) + character brief -> character omitted in full-video
  const brief = { ...freshBrief("16:9", ""), characters: "붉은 외투의 나그네" };
  const built = composeClipPrompt(
    brief,
    {
      id: "S01-C01",
      sceneIndex: 0,
      sceneId: "S01",
      clipIndex: 0,
      startMs: 0,
      endMs: 10000,
      targetSeconds: 10,
      excerpt: "겨울 들판",
      purpose: "풍경",
      startState: "눈 덮인 들판",
      action: "바람이 분다",
      backgroundMotion: "눈발이 날린다",
      camera: "wide shot",
      cameraMove: "slow push-in",
      lighting: "soft daylight",
      endState: "고요한 들판",
      prevLink: "",
      nextLink: "",
      hasCharacters: true,
      continuity: "independent",
    },
    undefined,
    { id: "nature", subject: 4, energy: 0 },
  );
  assert.ok(!built.grokPrompt.includes("붉은 외투의 나그네"));
  assert.match(built.grokPrompt, /자연 다큐멘터리/);

  // Recommendations return 3 items with non-empty 1-line reasons
  const recs = recommendStyles("성경 광야 말씀 기도");
  assert.equal(recs.length, 3);
  assert.equal(recs[0].id, "period");
  assert.ok(recs.every((r) => r.reason.length > 0));
});

test("all 18 preview webp assets exist in public/style-previews and match style IDs", () => {
  for (const st of STYLES) {
    assert.equal(st.previewAsset, `./style-previews/${st.id}.webp`);
    const pubPath = `public/style-previews/${st.id}.webp`;
    assert.ok(existsSync(pubPath), `missing preview asset: ${pubPath}`);
    assert.ok(statSync(pubPath).size > 10000, `preview asset too small: ${pubPath}`);
  }
});
