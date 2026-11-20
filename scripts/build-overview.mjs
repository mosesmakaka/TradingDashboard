import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const path = relative => fileURLToPath(new URL("../" + relative, import.meta.url));
await build({
  entryPoints: [path("src/overview.jsx")],
  outfile: path("public/js/overview.js"),
  bundle: true,
  format: "iife",
  globalName: "ZiidiOverview",
  target: ["es2022"],
  minify: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' }
});
await mkdir(path("public/fonts"), {recursive:true});
await copyFile(path("node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2"), path("public/fonts/dm-sans-latin.woff2"));
const licenses = await Promise.all(["react","react-dom","scheduler","@fontsource-variable/dm-sans"].map(async name =>
  name + "\n" + await readFile(path("node_modules/" + name + "/LICENSE"), "utf8")));
await writeFile(path("public/fonts/asset-licenses.txt"), licenses.join("\n\n"));
