import test from "node:test";
import assert from "node:assert/strict";
import {
  tasks,
  bind,
  status,
  pack,
  freshMedia,
  validateLibrary,
} from "../src/media.ts";
const board = {
  style: "수묵",
  ratio: "16:9",
  scenes: Array.from({ length: 7 }, (_, i) => ({
    title: "장면" + i,
    startMs: i * 1000,
    kind: [2, 6].includes(i) ? "video" : "image",
    visual: "달",
    motion: "줌",
    mood: "밤",
  })),
};
const m = freshMedia(),
  jobs = tasks(board, 7000, m);
const image = {
  kind: "image",
  id: "a",
  data: "data:image/png;base64,QQ==",
  name: "sample.png",
  from: "test",
  width: 16,
  height: 9,
  seconds: 0,
};
test("7 images, two dependent videos, optional BGM", () => {
  assert.deepEqual(
    jobs.map((j) => j.key),
    [
      ...Array.from({ length: 7 }, (_, i) => "S0" + (i + 1) + "-image"),
      "S03-video",
      "S07-video",
      "BGM",
    ],
  );
  assert.equal(tasks(board, 7000, { ...m, includeMusic: false }).length, 9);
  assert.equal(status(jobs[7], m, jobs), "blocked");
});
test("references and prompts invalidate dependent results", () => {
  const l = bind(m, jobs[2], image);
  const v = bind(l, jobs[7], {
    ...image,
    id: "b",
    kind: "video",
    data: "data:video/mp4;base64,QQ==",
  });
  assert.equal(status(jobs[7], v, jobs), "ready");
  const w = bind(v, jobs[2], { ...image, id: "c" });
  assert.equal(status(jobs[7], w, jobs), "review");
  const revised = tasks(board, 7000, { ...v, style: "화풍 변경" });
  assert.equal(status(revised[2], v, revised), "review");
  assert.equal(status(revised[7], v, revised), "blocked");
  assert.equal(validateLibrary(w).assets.length, 3);
  assert(!JSON.stringify(pack(jobs, w)).includes("base64"));
  assert.throws(() => validateLibrary({ ...w, chosen: { "S01-image": "c" } }));
  assert.throws(() =>
    validateLibrary({
      ...w,
      assets: [{ ...w.assets[0], data: "file:///demo" }],
    }),
  );
});
