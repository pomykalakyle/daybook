import { app, BrowserWindow, ipcMain, Menu, protocol, session } from "electron"
import { spawn } from "node:child_process"
import { watch } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { setTimeout as delay } from "node:timers/promises"
import type { Snapshot } from "./board"
import { openThread } from "./thread"

const origin = "daybook://app/"
const capture = process.env.OMARCHY_LOOK_SCREENSHOT
const hidden = !!capture || process.env.DAYBOOK_TEST === "1"

app.setName("Daybook")
app.setDesktopName("daybook.desktop")
protocol.registerSchemesAsPrivileged([{ scheme: "daybook", privileges: { standard: true, secure: true } }])

// One ordered request stream per window. The worker exits on EOF, including
// when the desktop process goes away unexpectedly.
function openStore(win: BrowserWindow) {
  const worker = spawn(join(__dirname, "../../bin/daybook"), ["--store"], { stdio: ["pipe", "pipe", "inherit"] })
  const pending: ((result: unknown) => void)[] = []
  const lines = createInterface({ input: worker.stdout })
  lines.on("line", line => {
    const message = JSON.parse(line)
    if (message.changed) {
      if (!win.isDestroyed()) win.webContents.send("changed")
    } else pending.shift()?.(message.result)
  })
  function stopped() {
    if (win.isDestroyed()) return
    console.error("The Daybook task store stopped.")
    app.exit(1)
  }
  worker.once("error", stopped)
  worker.stdin.on("error", stopped)
  worker.once("exit", stopped)
  win.once("closed", () => worker.stdin.end())

  return (method: string, args = {}) => new Promise(resolve => {
    pending.push(resolve)
    worker.stdin.write(JSON.stringify({ ...args, method }) + "\n")
  })
}

async function takeScreenshot(win: BrowserWindow, path: string) {
  const keys = process.env.OMARCHY_LOOK_KEYS?.split(/\s+/).filter(Boolean) ?? []
  for (const key of keys) {
    const [code, ...modifiers] = key.split("+").reverse()
    const input = { keyCode: code, modifiers: modifiers.map(m => m.toLowerCase()) as Electron.KeyboardInputEvent["modifiers"] }
    win.webContents.sendInputEvent({ type: "keyDown", ...input })
    win.webContents.sendInputEvent({ type: "keyUp", ...input })
    await delay(150)
  }
  await delay(Number(process.env.OMARCHY_LOOK_DELAY_MS ?? 300))
  await writeFile(path, (await win.webContents.capturePage()).toPNG())
  win.close()
}

async function openWindow() {
  Menu.setApplicationMenu(null)
  const local = session.fromPartition("daybook")
  local.setPermissionRequestHandler((_web, _permission, reply) => reply(false))
  local.setPermissionCheckHandler(() => false)
  local.protocol.handle("daybook", async request => {
    const { host, pathname } = new URL(request.url)
    if (host !== "app" || !["/index.html", "/boot.js", "/ui.js"].includes(pathname))
      return new Response(null, { status: 404 })
    const type = pathname.endsWith(".html") ? "text/html" : "text/javascript"
    return new Response(await readFile(join(__dirname, pathname)), {
      headers: { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" },
    })
  })

  const size = capture && process.env.OMARCHY_LOOK_SIZE
  const [width, height] = (size || "1280x800").split("x").map(Number)
  const win = new BrowserWindow({
    title: "Daybook", show: false, width, height, minWidth: 480, minHeight: 470,
    useContentSize: true, backgroundColor: "#101221",
    webPreferences: {
      session: local, preload: join(__dirname, "preload.cjs"),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      backgroundThrottling: !hidden, offscreen: hidden,
    },
  })
  const web = win.webContents
  web.setWindowOpenHandler(() => ({ action: "deny" }))
  web.on("will-navigate", event => event.preventDefault())

  const request = openStore(win)
  win.on("focus", () => void request("refresh"))
  function handle(channel: string, action: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, (event, ...args) => {
      if (event.sender !== web || event.senderFrame !== web.mainFrame || web.getURL() !== origin + "index.html")
        throw new Error("Unexpected Daybook frame")
      return action(...args)
    })
  }
  handle("snapshot", () => request("snapshot"))
  handle("act", (id, revision, action) => request("act", { id, revision, action }))
  handle("thread", async (id, revision) => {
    await request("refresh")
    const { tasks, error } = await request("snapshot") as Snapshot
    const task = tasks.find(t => t.id === id && t.revision === revision)
    if (error || !task || (task.status !== "open" && task.status !== "waiting")) return "changed"
    return openThread(task)
  })
  handle("save", (schemeName, explain, ratio, vertical) => request("save", { schemeName, explain, ratio, vertical }))
  handle("quit", () => win.close())
  handle("ready", () => {
    if (capture) void takeScreenshot(win, capture)
    else if (!hidden) win.show()
  })

  // The build publishes React, styles and artwork in one atomic rename.
  const watcher = watch(__dirname, (_, name) => {
    if (name === "ui.js" && !web.isDestroyed()) web.send("release")
  })
  win.once("closed", () => watcher.close())
  await win.loadURL(origin + "index.html")
}

app.on("window-all-closed", () => app.quit())
app.whenReady().then(openWindow).catch(error => {
  console.error(error)
  app.exit(1)
})
