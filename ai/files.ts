import { realpath, stat, readFile } from "node:fs/promises";
import { relative, isAbsolute, extname, sep } from "node:path";
const types: Record<string, string> = {
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
};
export async function generated(
  data: any,
  stage: string,
  folder: string,
  started: number,
) {
  const prefix = "data:" + (stage === "music" ? "audio" : stage) + "/";
  const inline = stage === "image" ? data.imageDataUrl : data.mediaDataUrl;
  if (
    typeof inline === "string" &&
    inline.startsWith(prefix) &&
    inline.length < 95000000 &&
    Object.values(types).some((t) =>
      inline.startsWith("data:" + t + ";base64,"),
    )
  )
    return inline;
  if (typeof data.downloadPath === "string" && data.downloadPath) {
    const dir = await realpath(folder),
      path = await realpath(data.downloadPath);
    const part = relative(dir, path);
    const type = types[extname(path).toLowerCase()];
    if (
      part &&
      part !== ".." &&
      !part.startsWith(".." + sep) &&
      !isAbsolute(part) &&
      type &&
      ("data:" + type).startsWith(prefix)
    ) {
      const f = await stat(path);
      if (
        f.isFile() &&
        f.size > 0 &&
        f.size <= 64 * 1024 * 1024 &&
        f.mtimeMs >= started - 5000
      )
        return (
          "data:" +
          type +
          ";base64," +
          (await readFile(path)).toString("base64")
        );
    }
  }
  throw Error(
    "생성 파일을 자동으로 가져오지 못했습니다. AI 탭과 다운로드 폴더를 확인한 후 직접 가져오세요.",
  );
}
