// Package an offline WebKit entry without cross-file ES module requests on file URLs.
import { build } from "vite";
import { mkdir, writeFile, copyFile } from "node:fs/promises";
const dir = new URL("./Web/", import.meta.url);
await mkdir(dir, { recursive: true });
await build({
  base: "./",
  build: {
    outDir: "ios/Web",
    emptyOutDir: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        format: "iife",
        entryFileNames: "app.js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
await copyFile("public/logo.svg", new URL("logo.svg", dir));
const { readFile } = await import("node:fs/promises");
const file = new URL("index.html", dir);
const html = (await readFile(file, "utf8"))
  .replace('type="module"', "defer")
  .replaceAll(" crossorigin", "");
await writeFile(file, html);
