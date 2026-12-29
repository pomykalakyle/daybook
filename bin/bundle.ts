import { build } from "esbuild"
import { copyFile, rename } from "node:fs/promises"
import { join } from "node:path"

const outdir = process.argv[2]
const options = { outdir, bundle: true, target: "es2023" }
await build({
  ...options, entryPoints: ["src/main.ts", "src/preload.ts", "src/service.ts"],
  platform: "node", format: "cjs", external: ["electron"], outExtension: { ".js": ".cjs" },
})
await copyFile("src/index.html", join(outdir, "index.html"))
await build({ ...options, entryPoints: ["src/boot.ts"], format: "esm" })
await build({
  ...options, entryPoints: { "ui.new": "src/app.tsx" }, minify: true,
  format: "esm", loader: { ".css": "text" },
})
await rename(join(outdir, "ui.new.js"), join(outdir, "ui.js"))
