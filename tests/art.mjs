import test from "node:test";
import assert from "node:assert/strict";
import { validArt, looks, subjects, energies } from "../src/art.ts";
import { tasks, freshMedia, withAccent, accent } from "../src/media.ts";
import { validateBoard } from "../src/board.ts";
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
