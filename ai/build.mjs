import { build } from "esbuild";
import { resolve } from "node:path";
await build({
  entryPoints: ["ai/bridge.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  outfile: "dist/ai.cjs",
  alias: {
    "@nuni/creator-core/shared": resolve("ai/shared"),
    "@nuni/shared-ui": resolve("ai/brand.ts"),
  },
});
await build({
  entryPoints: ["engine/render.mjs"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: "dist/render.cjs",
});
