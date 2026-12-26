import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";

const MIME_EXT = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

const EXT_MIME = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  webm: "video/webm",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

export function safeName(name, fallback = "NUNI-작품") {
  const cleaned = String(name || "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 80);
  return cleaned || fallback;
}

function parseDataUrl(url) {
  if (typeof url !== "string" || !url.startsWith("data:")) return null;
  const comma = url.indexOf(",");
  if (comma < 0) return null;
  const head = url.slice(5, comma);
  if (!/;base64$/i.test(head)) return null;
  const mime = head.replace(/;base64$/i, "").split(";")[0].toLowerCase();
  const ext = MIME_EXT[mime] || mime.split("/")[1]?.replace(/[^a-z0-9]/g, "") || "bin";
  return {
    mime,
    ext,
    bytes: Buffer.from(url.slice(comma + 1), "base64"),
  };
}

function inside(root, target) {
  const rel = relative(resolve(root), resolve(target));
  return !!rel && !rel.startsWith("..") && !rel.includes(":");
}

/**
 * Exports a NUNI Studio project into a self-contained portable folder:
 *   <projectDir>/project.nuni.json
 *   <projectDir>/script.txt
 *   <projectDir>/media/<all audio, image, video, BGM files>
 */
export async function saveProjectFolder(project, parentDir, folderName) {
  const dirName = safeName(folderName || project?.title || "제목 없는 작품");
  const projectDir = join(resolve(parentDir), dirName);
  const mediaDir = join(projectDir, "media");
  await mkdir(mediaDir, { recursive: true });

  const used = new Set();
  const uniqueFile = (stem, ext) => {
    const base = safeName(stem, "media").replace(/\.[^.]+$/, "");
    let candidate = `${base}.${ext}`;
    let n = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${base}-${n++}.${ext}`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  };

  let fileCount = 0;
  const writeDataUrl = async (dataUrl, stem) => {
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) return dataUrl;
    const fname = uniqueFile(stem, parsed.ext);
    await writeFile(join(mediaDir, fname), parsed.bytes);
    fileCount++;
    return {
      __nuniFile: `media/${fname}`,
      mime: parsed.mime,
    };
  };

  const packedTakes = [];
  for (let i = 0; i < (project.takes || []).length; i++) {
    const t = project.takes[i];
    const takePrefix = `take-${String(i + 1).padStart(2, "0")}-${safeName(t.name, "audio")}`;
    const packedData = await writeDataUrl(t.data, takePrefix);

    let packedMedia = t.media;
    if (t.media && Array.isArray(t.media.assets)) {
      const packedAssets = [];
      for (let j = 0; j < t.media.assets.length; j++) {
        const a = t.media.assets[j];
        const stem = `${safeName(a.job || a.kind || "asset")}-${String(j + 1).padStart(2, "0")}-${safeName(a.name || "file")}`;
        packedAssets.push({
          ...a,
          data: await writeDataUrl(a.data, stem),
        });
      }
      packedMedia = { ...t.media, assets: packedAssets };
    }

    packedTakes.push({
      ...t,
      data: packedData,
      ...(packedMedia !== undefined ? { media: packedMedia } : {}),
    });
  }

  const manifest = {
    format: "nuni.folder.v1",
    exportedAt: new Date().toISOString(),
    project: {
      ...project,
      takes: packedTakes,
    },
  };

  await writeFile(
    join(projectDir, "project.nuni.json"),
    JSON.stringify(manifest, null, 2),
    "utf8",
  );
  if (typeof project.body === "string" && project.body.trim()) {
    const header = [project.title, project.author].filter(Boolean).join(" — ");
    const txt = header ? `${header}\n\n${project.body}` : project.body;
    await writeFile(join(projectDir, "script.txt"), txt, "utf8");
  }

  return { folderPath: projectDir, fileCount };
}

/**
 * Loads a portable project folder back into a standard NUNI Studio Project object
 * with all media files rehydrated as data URLs.
 */
export async function loadProjectFolder(projectDir) {
  const root = resolve(projectDir);
  const manifestPath = join(root, "project.nuni.json");
  let raw;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch {
    throw Error(
      "선택한 폴더에서 project.nuni.json을 찾을 수 없습니다. 작품 폴더를 선택해 주세요.",
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    throw Error("project.nuni.json 파일이 손상되었습니다.");
  }
  const project =
    parsed?.format === "nuni.folder.v1" && parsed.project
      ? parsed.project
      : parsed;
  if (!project || typeof project !== "object") {
    throw Error("올바른 NUNI Studio 작품 폴더가 아닙니다.");
  }

  const readRef = async (value) => {
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.__nuniFile !== "string"
    ) {
      return value;
    }
    const target = resolve(root, value.__nuniFile);
    if (!inside(root, target)) {
      throw Error("허용되지 않은 파일 경로가 포함되어 있습니다: " + value.__nuniFile);
    }
    const bytes = await readFile(target);
    const ext = basename(target).split(".").pop()?.toLowerCase() || "";
    const mime =
      (typeof value.mime === "string" && value.mime) ||
      EXT_MIME[ext] ||
      "application/octet-stream";
    return `data:${mime};base64,${bytes.toString("base64")}`;
  };

  const takes = [];
  for (const t of project.takes || []) {
    const data = await readRef(t.data);
    let media = t.media;
    if (t.media && Array.isArray(t.media.assets)) {
      const assets = [];
      for (const a of t.media.assets) {
        assets.push({
          ...a,
          data: await readRef(a.data),
        });
      }
      media = { ...t.media, assets };
    }
    takes.push({
      ...t,
      data,
      ...(media !== undefined ? { media } : {}),
    });
  }

  return {
    folderPath: root,
    project: {
      ...project,
      takes,
    },
  };
}
