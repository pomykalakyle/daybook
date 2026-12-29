import { app, BrowserWindow, ipcMain, Menu, protocol, session } from "electron"
import { watch } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import type { Service } from "./service"

const origin = "daybook://app/"
const capture = process.env.OMARCHY_LOOK_SCREENSHOT
const hidden = !!capture || process.env.DAYBOOK_TEST === "1"

app.setName("Daybook")
app.setDesktopName("daybook.desktop")
protocol.registerSchemesAsPrivileged([{ scheme: "daybook", privileges: { standard: true, secure: true } }])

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

  const threads = new Map<string, Promise<string>>()
  let active: Service
  let closed = false
  async function candidate() {
    // Only load the application module installed beside this trusted launcher.
    const path = join(__dirname, "service.cjs")
    delete require.cache[path]
    const { connect } = require(path) as typeof import("./service")
    let service: Service | undefined
    service = await connect(() => {
      if (service && service === active && !closed) web.send("changed")
    }, threads)
    return service
  }
  active = await candidate()
  // Queue window operations during the short handoff. In particular, a checkoff
  // must not race the transfer of undo state to the next worker.
  let ready = Promise.resolve()
  win.on("focus", () => void ready.then(() => active.refresh()))
  function handle(channel: string, action: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (event.sender !== web || event.senderFrame !== web.mainFrame || web.getURL() !== origin + "index.html")
        throw new Error("Unexpected Daybook frame")
      await ready
      return action(...args)
    })
  }
  handle("snapshot", () => active.snapshot())
  handle("act", (id, revision, action) => active.act(id, revision, action))
  handle("thread", (id, revision) => active.thread(id, revision))
  handle("save", (schemeName, explain, ratio, vertical) => active.save(schemeName, explain, ratio, vertical))
  handle("quit", () => win.close())
  handle("ready", () => {
    if (capture) void takeScreenshot(win, capture)
    else if (!hidden) win.show()
  })

  // Installation publishes ui.js last, after the service and native worker.
  async function upgrade() {
    let next: Service | undefined
    try {
      next = await candidate()
      await next.resume(await active.checkpoint())
      const snapshot = await next.snapshot()
      if (closed || snapshot.error || snapshot.journalError) throw new Error("Replacement data unavailable")
      const old = active
      active = next
      old.close()
      web.send("release")
    } catch {
      if (next !== active) next?.close()
      if (!closed) console.error("Daybook update failed. Keeping the current version.")
    }
  }
  const watcher = watch(__dirname, (_, name) => {
    if (name === "ui.js" && !closed) ready = ready.then(upgrade)
  })
  win.once("closed", () => {
    closed = true
    watcher.close()
    active.close()
  })
  await win.loadURL(origin + "index.html")
}

app.on("window-all-closed", () => app.quit())
app.whenReady().then(openWindow).catch(error => {
  console.error(error)
  app.exit(1)
})
