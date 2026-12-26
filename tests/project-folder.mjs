import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  saveProjectFolder,
  loadProjectFolder,
} from "../engine/projectFolder.mjs";
import { fresh, validate } from "../src/model.ts";
import { freshMedia } from "../src/media.ts";

test("saveProjectFolder and loadProjectFolder round-trip all media files and metadata", async () => {
  const root = await mkdtemp(join(tmpdir(), "nuni-folder-test-"));
  try {
    const audioData =
      "data:audio/wav;base64," + Buffer.from("RIFF-WAV-TEST").toString("base64");
    const imgData =
      "data:image/png;base64," + Buffer.from("PNG-BYTES-123").toString("base64");
    const vidData =
      "data:video/mp4;base64," + Buffer.from("MP4-BYTES-456").toString("base64");
    const bgmData =
      "data:audio/mpeg;base64," + Buffer.from("MP3-BYTES-789").toString("base64");

    const project = {
      ...fresh(),
      title: "서시(序詩)",
      author: "윤동주",
      body: "죽는 날까지 하늘을 우러러\n한 점 부끄럼이 없기를",
      active: 0,
      takes: [
        {
          name: "녹음 1.wav",
          data: audioData,
          seconds: 12.5,
          peaks: [0.1, 0.4, 0.2],
          cues: [
            { text: "죽는 날까지 하늘을 우러러", start: 0, end: 5, style: "title" },
            { text: "한 점 부끄럼이 없기를", start: 5.5, end: 11 },
          ],
          media: {
            ...freshMedia(),
            chosen: { "S01-image": "a1", "S02-video": "a2", BGM: "a3" },
            assets: [
              {
                id: "a1",
                job: "S01-image",
                kind: "image",
                data: imgData,
                name: "S01.png",
                seconds: 0,
                width: 1920,
                height: 1080,
                from: "grok",
                prompt: "p1",
                basis: "b1",
                reference: "",
              },
              {
                id: "a2",
                job: "S02-video",
                kind: "video",
                data: vidData,
                name: "S02.mp4",
                seconds: 10,
                width: 1280,
                height: 720,
                from: "grok",
                prompt: "p2",
                basis: "b2",
                reference: "a1",
              },
              {
                id: "a3",
                job: "BGM",
                kind: "music",
                data: bgmData,
                name: "BGM.mp3",
                seconds: 30,
                width: 0,
                height: 0,
                from: "gemini",
                prompt: "p3",
                basis: "b3",
                reference: "",
              },
            ],
          },
        },
      ],
    };

    const saved = await saveProjectFolder(project, root, project.title);
    assert.equal(saved.fileCount, 4);

    const mediaFiles = await readdir(join(saved.folderPath, "media"));
    assert.equal(mediaFiles.length, 4);
    const scriptTxt = await readFile(join(saved.folderPath, "script.txt"), "utf8");
    assert.match(scriptTxt, /서시\(序詩\)/);
    assert.match(scriptTxt, /죽는 날까지/);

    const manifestRaw = await readFile(
      join(saved.folderPath, "project.nuni.json"),
      "utf8",
    );
    assert.doesNotMatch(manifestRaw, /data:audio\/wav;base64/);
    assert.match(manifestRaw, /"__nuniFile":\s*"media\//);

    const loaded = await loadProjectFolder(saved.folderPath);
    const validated = validate(loaded.project);
    assert.equal(validated.title, "서시(序詩)");
    assert.equal(validated.takes[0].data, audioData);
    assert.equal(validated.takes[0].media.assets[0].data, imgData);
    assert.equal(validated.takes[0].media.assets[1].data, vidData);
    assert.equal(validated.takes[0].media.assets[2].data, bgmData);
    assert.equal(validated.takes[0].cues[0].style, "title");

    // Reject path traversal outside project folder
    const evilDir = join(root, "evil");
    await saveProjectFolder(project, root, "evil");
    await writeFile(
      join(evilDir, "project.nuni.json"),
      JSON.stringify({
        format: "nuni.folder.v1",
        project: {
          ...project,
          takes: [{ ...project.takes[0], data: { __nuniFile: "../outside.txt" } }],
        },
      }),
    );
    await assert.rejects(loadProjectFolder(evilDir), /허용되지 않은 파일 경로/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
