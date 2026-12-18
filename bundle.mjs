import { readFileSync as read, writeFileSync as write } from "node:fs";
const src = (x) => read("dist/" + x, "utf8");
let js = "";
const html = src("index.html")
  .replace(/<script [^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, path) => {
    js = src(path);
    return "";
  })
  .replace(
    /<link [^>]*href="\.\/([^"]+)"[^>]*>/,
    (_, path) => "<style>" + src(path) + "</style>",
  );
if (!js) throw Error("missing bundle");
write(
  "NUNI-Studio-v2-0.20.0.html",
  html.replace(
    "</body>",
    () =>
      '<script type="module">' +
      js.replace(/<\/script/gi, "<\\/script") +
      "</script></body>",
  ),
);
