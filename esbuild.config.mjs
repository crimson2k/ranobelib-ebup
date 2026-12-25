import { chmodSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(__dirname, "src");
const watch = process.argv.includes("--watch");

const buildOptions = {
  entryPoints: {
    main: join(srcDir, "main.tsx"),
  },
  bundle: true,
  platform: "node",
  target: "esnext",
  format: "esm",
  outdir: join(__dirname, "dist"),
  packages: "external",
  alias: {
    "@": srcDir,
  },
  sourcemap: true,
  jsx: "automatic",
  banner: { js: "#!/usr/bin/env node" },
};

if (watch) {
  const context = await esbuild.context(buildOptions);
  await context.watch();
  console.log("Watching for changes...");
} else {
  await esbuild.build(buildOptions);
  chmodSync(join(__dirname, "dist", "main.js"), 0o755);
}
