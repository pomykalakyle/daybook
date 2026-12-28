import { chromium, expect } from "@playwright/test"
import { test } from "node:test"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"

async function localPort() {
  const socket = createServer().listen(0, "127.0.0.1")
  await once(socket, "listening")
  const address = socket.address()
  socket.close()
  if (!address || typeof address === "string") throw Error("No local debugging port")
  return address.port
}

async function desktop() {
  const root = mkdtempSync(join(tmpdir(), "daybook-ui-"))
  const env = { ...process.env, XDG_CONFIG_HOME: root, DAYBOOK_DIR: join(root, "tasks"),
    XDG_DATA_HOME: root, XDG_CACHE_HOME: root, HOME: root, WAYLAND_DISPLAY: "", DISPLAY: "",
    QT_QPA_PLATFORM: "offscreen", QT_QUICK_BACKEND: "software",
    QTWEBENGINE_CHROMIUM_FLAGS: "--disable-gpu --disable-dev-shm-usage" }
  const binary = join(root, "bin/daybook")
  const path = join(root, "lib/daybook/daybook.js")
  mkdirSync(join(root, "bin"))
  mkdirSync(join(root, "lib/daybook"), { recursive: true })
  copyFileSync("build/bin/daybook", binary)
  copyFileSync("build/lib/daybook/daybook.js", path)
  const bundle = readFileSync(path, "utf8")
  function publish(contents: string) {
    writeFileSync(path + ".new", contents)
    renameSync(path + ".new", path)
  }
  function apply(...edits: object[]) {
    execFileSync(binary, ["apply"], { input: JSON.stringify(edits), env })
  }
  const url = "127.0.0.1:" + await localPort()
  const child = spawn(binary, ["open"], { env: { ...env, QTWEBENGINE_REMOTE_DEBUGGING: url } })
  async function close() {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill()
      await once(child, "exit")
    }
    rmSync(root, { recursive: true, force: true })
  }
  try {
    const lines = createInterface({ input: child.stderr })
    for await (const line of lines) {
      if (line.includes("DevTools listening on")) break
      console.error(line)
    }
    const browser = await chromium.connectOverCDP("http://" + url, { noDefaults: true, timeout: 5000 })
    const context = browser.contexts()[0]
    const page = context.pages()[0] ?? await context.waitForEvent("page")
    page.setDefaultTimeout(4000)
    await page.waitForSelector("#list")
    return { page, publish, bundle, apply, close: async () => { await browser.close(); await close() } }
  } catch (error) {
    await close()
    throw error
  }
}

function task(id: string, impact = 3) {
  return { id, title: id, next: "Call the studio.", reason: "Opening soon.", source: "Studio",
    impact, urgency: 2, effort: 2 }
}

test("selection, actions, themes and undo work in the desktop window", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const heading = page.locator("h1")
  const scheme = page.locator("#schemeName")
  const press = (key: string) => page.keyboard.press(key)

  apply(task("delivery"), task("supplies", 2))
  await expect(heading).toHaveText("delivery")
  await press("n")
  await expect(heading).toHaveText("supplies")
  apply(task("inspection", 5))
  await expect(page.locator(".task")).toHaveCount(3)
  await expect(heading).toHaveText("supplies")
  await press("Space")
  await expect(heading).toHaveText("delivery")
  await press("Control+z")
  await expect(page.locator(".task")).toHaveCount(3)
  await press("Control+Shift+z")
  await expect(page.locator(".task")).toHaveCount(2)
  await page.click("#nav3")
  await expect(heading).toHaveText("supplies")
  await page.click("#primary")
  await expect(heading).toHaveCount(0)
  await page.click("#nav0")
  await expect(heading).toHaveText("delivery")
  await page.click("#task0")
  await expect(heading).toHaveText("inspection")
  const colors = new Set<string>()
  for (let i = 0; i < 12; i++) {
    colors.add(await page.locator("main").evaluate(el => getComputedStyle(el).backgroundColor))
    await press("t")
  }
  expect(colors.size).toBe(12)
  await expect(scheme).toHaveText("Dusk")
  await press("Shift+t")
  await expect(scheme).toHaveText("Pine")
  await page.click("#nextScheme")
  await expect(scheme).toHaveText("Dusk")
  await page.click("#previousScheme")
  await expect(scheme).toHaveText("Pine")
  await expect(heading).toHaveText("inspection")
  await press("?")
  await expect(page.locator("dialog")).toBeVisible()
  await press("Escape")
  await expect(page.locator("dialog")).toBeHidden()
  await press("d")
  await expect(heading).toHaveText("delivery")
  await press("Control+z")
  await expect(page.locator(".task")).toHaveCount(3)
})

test("a live release keeps the current task, focus, scroll, divider, theme, explanation and undo", async t => {
  const { page, apply, bundle, publish, close } = await desktop()
  t.after(close)
  const entries = Array.from({ length: 25 }, (_, i) => task("entry-" + String(i).padStart(2, "0")))
  apply(...entries, ...entries.map((_, i) => ({ id: "entry-19", event: "Note " + i, revision: i + 1 })))
  await page.click("#task0")
  await page.keyboard.press("d")
  await expect(page.locator(".task")).toHaveCount(24)
  const divider = page.locator("#divider")
  const center = async () => (await divider.boundingBox())!.x + 5
  await page.mouse.move(await center(), 340)
  await page.mouse.down()
  for (const x of [640, 600, 539, 490, 612, 707, 820, 745]) {
    await page.mouse.move(x, 340)
    expect(Math.abs(await center() - x)).toBeLessThan(2)
  }
  await page.mouse.up()
  await page.click("#task18")
  await page.keyboard.press("t")
  await page.click("#ranking")
  await page.locator("#detail").evaluate(el => { el.scrollTop = 321 })
  const position = () => page.evaluate(() => ({
    id: document.activeElement?.id, list: document.querySelector("#list")!.scrollTop,
    detail: document.querySelector("#detail")!.scrollTop, width: document.querySelector("#list")!.clientWidth,
    title: document.querySelector("h1")!.textContent, theme: document.querySelector("main")!.dataset.scheme,
    expanded: document.querySelector("#ranking")!.getAttribute("aria-expanded"),
  }))
  const before = await position()
  expect(before.list).toBeGreaterThan(0)
  expect(before).toMatchObject({ title: "entry-19", id: "ranking", detail: 321, theme: "Fjord", expanded: "true" })
  const failed = page.waitForEvent("pageerror")
  publish("throw new Error('invalid release')")
  await failed
  expect(await position()).toEqual(before)
  publish(bundle.replace("Up next", "Updated tasks"))
  await expect(page.locator("h2")).toHaveText("Updated tasks")
  expect(await position()).toEqual(before)
  apply(task("early", 5))
  await expect(page.locator(".task")).toHaveCount(25)
  expect(await position()).toEqual(before)
  publish(bundle)
  await expect(page.locator("h2")).toHaveText("Up next")
  expect(await position()).toEqual(before)
  await page.keyboard.press("Control+z")
  await expect(page.locator(".task")).toHaveCount(26)
  await page.keyboard.press("n")
  await expect(page.locator("h1")).toHaveText("entry-20")
})
