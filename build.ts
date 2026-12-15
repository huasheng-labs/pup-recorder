import { $ } from "bun";
import { chmod, rm } from "fs/promises";
import { createRequire } from "module";
import { join } from "path";
import { build, type Options } from "tsup";
import { dependencies } from "./package.json";

const require = createRequire(import.meta.url);
const tsPath = require.resolve("typescript/package.json");
const tsc = join(tsPath, "..", require(tsPath).bin.tsc);
const biomePath = require.resolve("@biomejs/biome/package.json");
const biome = join(biomePath, "..", "bin", "biome");

await $`${biome} check --write --error-on-warnings`;
await rm("dist", { recursive: true, force: true });
// tsup's dts path needs the pre-TS7 compiler API; tsc typechecks and emits the declarations in one pass.
await $`${tsc}`;

const common: Options = {
  silent: true,
  target: "node22",
  shims: true,
  // The vendored kernel ships as its own module, loaded beside the bundle at runtime.
  external: [...Object.keys(dependencies), "pup-recorder/mighty-rs"],
  sourcemap: "inline",
  minify: true,
  treeshake: true,
  banner: { js: `import "source-map-support/register.js";` },
};

await build({
  ...common,
  entry: [
    "src/index.ts", //
    "src/cli.ts",
    // Electron's main process imports the kernel, an ES module with top-level await.
    "src/app.ts",
  ],
  format: "esm",
  outDir: "dist",
});

// The `bin` target: bun chmods it on install anyway, so state the mode here rather than let it differ per command.
await chmod("dist/cli.js", 0o755);

// Sandboxed preloads can only require electron, so this one entry goes without the source-map-support banner.
await build({
  ...common,
  entry: ["src/runtime/preload.ts"],
  format: "cjs",
  banner: {},
  outDir: "dist/runtime",
});

// Page-world hooks: self-contained iife, no banner — they are injected as text and have no module loader.
await build({
  ...common,
  entry: [
    "src/runtime/audio.ts", //
    "src/runtime/render.ts",
    "src/runtime/shoot.ts",
    "src/runtime/worker.ts",
  ],
  format: "iife",
  banner: {},
  outDir: "dist/runtime",
});
