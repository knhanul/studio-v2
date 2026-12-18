import { readFile } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, encoder, inspect } from "./render.mjs";
const ctrl = new AbortController();
process.on("SIGINT", () => ctrl.abort());
try {
  const [file, output] = process.argv.slice(2);
  if (!file)
    throw Error(
      "출력용 .render.json 파일을 Export-MP4.cmd 위로 끌어 놓으세요.",
    );
  const request = JSON.parse(await readFile(file, "utf8"));
  const dest =
    output ||
    join(
      dirname(resolve(file)),
      basename(file).replace(/(\.render)?\.json$/i, "") + ".mp4",
    );
  const bin = encoder(dirname(dirname(fileURLToPath(import.meta.url))));
  const env = await inspect(bin);
  if (!env.ok)
    throw Error(
      env.missing.includes("ffmpeg")
        ? "FFmpeg를 찾지 못했습니다. 앱 폴더에 ffmpeg.exe를 넣거나 PATH를 확인하세요."
        : "이 FFmpeg에는 출력에 필요한 기능이 없습니다: " +
            env.missing.join(", ") +
            ". libass와 libx264가 포함된 FFmpeg(full 빌드)를 설치하세요.",
    );
  console.log("FFmpeg " + env.version + " 확인");
  const path = await render(request, dest, {
    bin,
    signal: ctrl.signal,
    progress: (n, label) => console.log(n + "%  " + label),
  });
  console.log("저장 완료  " + path);
} catch (e) {
  console.error(ctrl.signal.aborted ? "출력을 취소했습니다." : e.message);
  process.exitCode = 1;
}
