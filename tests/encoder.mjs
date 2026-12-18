import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "../engine/render.mjs";
// A stand-in FFmpeg that lists only what it is told to.
function fake(dir, encoders, filters) {
  const bin = join(dir, "ffmpeg");
  const rows = (xs) => xs.map((x) => " V....D " + x + "   test").join("\\n");
  writeFileSync(
    bin,
    `#!/bin/sh
case "$2" in
-version) echo "ffmpeg version 9.9-test Copyright";;
-encoders) printf "${rows(encoders)}\\n";;
-filters) printf "${rows(filters)}\\n";;
esac
`,
  );
  chmodSync(bin, 0o755);
  return bin;
}
const all = [
  "ass",
  "xfade",
  "zoompan",
  "gblur",
  "overlay",
  "amix",
  "alimiter",
  "sendcmd",
  "tpad",
  "rotate",
  "eq",
];
test(
  "export preflight names a missing FFmpeg or missing features",
  { skip: process.platform === "win32" },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "nuni-enc-"));
    try {
      assert.deepEqual(await inspect(fake(dir, ["libx264", "aac"], all)), {
        ok: true,
        version: "9.9-test",
        missing: [],
      });
      const r = await inspect(
        fake(
          dir,
          ["aac", "libx264rgb"],
          all.filter((x) => x !== "ass"),
        ),
      );
      assert.deepEqual([r.ok, r.missing], [false, ["libx264", "ass"]]);
      assert.deepEqual(await inspect(join(dir, "none")), {
        ok: false,
        version: "",
        missing: ["ffmpeg"],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
