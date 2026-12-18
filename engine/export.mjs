import { readFile } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, encoder } from "./render.mjs";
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
