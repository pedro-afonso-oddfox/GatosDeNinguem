import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { manifestForBase } from "./manifest-base";

/**
 * VITE_BASE=/admin/ builds the back office to be served at gatosdeninguem.pt/admin (see scripts/deploy/render-build.sh).
 * Without it, it is served at the root of its own address, as in `pnpm demo`.
 */
const base = process.env.VITE_BASE || "/";

function manifestBase(): Plugin {
  let outDir = "dist";
  return {
    name: "gestao-manifest-base",
    apply: "build",
    configResolved(c) { outDir = c.build.outDir.startsWith("/") ? c.build.outDir : join(c.root, c.build.outDir); },
    writeBundle() {
      const file = join(outDir, "manifest.webmanifest");
      writeFileSync(file, manifestForBase(readFileSync(file, "utf8"), base));
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), manifestBase()],
  test: { environment: "jsdom", globals: true, setupFiles: ["./test/setup.ts"], css: false },
});
