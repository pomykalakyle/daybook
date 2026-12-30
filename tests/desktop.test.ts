import type { Person } from "../src/journal"
import { _electron as electron, expect } from "@playwright/test"
import { test } from "node:test"
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

async function desktop() {
  const root = mkdtempSync(join(tmpdir(), "daybook-ui-"))
  const env = { ...process.env, HOME: root, T3CODE_HOME: join(root, ".t3"), DAYBOOK_DIR: join(root, "tasks"), DAYBOOK_TEST: "1",
    XDG_CONFIG_HOME: join(root, "config"), XDG_CACHE_HOME: join(root, "cache"), XDG_DATA_HOME: root }
  const binary = join(root, "bin/daybook")
  const dir = join(root, "lib/daybook")
  const path = join(dir, "ui.js")
  mkdirSync(join(root, "bin"))
  mkdirSync(dir, { recursive: true })
  copyFileSync("build/bin/daybook", binary)
  for (const file of ["ui.js", "boot.js", "index.html", "main.cjs", "service.cjs", "preload.cjs"])
    copyFileSync(join("build/lib/daybook", file), join(dir, file))
  const bundle = readFileSync(path, "utf8")
  function publish(contents: string) {
    writeFileSync(path + ".new", contents)
    renameSync(path + ".new", path)
  }
  function apply(...edits: object[]) {
    execFileSync(binary, ["apply"], { input: JSON.stringify(edits), env })
  }
  const app = await electron.launch({
    args: [join(dir, "main.cjs"), "--disable-gpu", "--ozone-platform=x11"],
    env, chromiumSandbox: !process.env.DAYBOOK_TEST_CONTAINER,
  })
  async function close() {
    try {
      await app.close()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
  try {
    const page = await app.firstWindow({ timeout: 5000 })
    page.setDefaultTimeout(5000)
    await page.waitForSelector("#list")
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.isVisible()))).toEqual([false])
    expect(await page.evaluate(() => [typeof window.require, typeof window.process])).toEqual(["undefined", "undefined"])
    return { app, page, publish, bundle, apply, close, binary, env, dir, t3: env.T3CODE_HOME, config: env.XDG_CONFIG_HOME }
  } catch (error) {
    await close()
    throw error
  }
}

function task(id: string, impact = 3) {
  return { id, title: id, next: "Call the studio.", source: "Studio",
    reason: "The exhibit would be incomplete.", urgencyReason: "Early orders cost less.",
    effortReason: "One call confirms the order.",
    impact, urgency: 2, effort: 2 }
}

test("start a discussion for just the selected task and reopen it without another launch", async t => {
  const { app, page, apply, close, t3, config, publish, bundle } = await desktop()
  t.after(close)
  const links = () => app.evaluate(() => process.env.TEST_LINKS)
  await app.evaluate(({ shell }) => {
    process.env.TEST_LINKS = ""
    shell.openExternal = async url => {
      process.env.TEST_LINKS += url + "\n"
      if (process.env.TEST_LINKS === url + "\n") throw new Error("No handler")
    }
  })
  const selected = { ...task("art"), title: "Book the artist's studio", goal: "Open the gallery", due: "2099-02-03" }
  apply(task("other", 5), selected, { ...task("shipping"), status: "waiting" })
  await page.click("#task1")
  const button = page.locator("#thread")
  await expect(button).toHaveText("Start T3 thread")
  await button.click()
  await expect(page.getByRole("alert")).toContainText("unavailable")
  mkdirSync(join(t3, "bin"), { recursive: true })
  mkdirSync(join(t3, "userdata"))
  writeFileSync(join(t3, "userdata/environment-id"), "demo-env\n")
  const output = join(t3, "thread-id")
  const id = "mcp:12345678-1234-4567-89ab-123456789abc"
  writeFileSync(output, id + "\n")
  writeFileSync(join(t3, "bin/t3"), `#!/bin/sh
set -eu
test "$#" = 5
test "$1 $2 $3 $5" = "thread start --local -"
echo "$4" >> "$T3CODE_HOME/projects"
cat >> "$T3CODE_HOME/prompts"
cat "$T3CODE_HOME/thread-id"
`, { mode: 0o700 })
  await button.focus()
  await page.keyboard.press("Space")
  await expect(page.getByRole("alert")).toContainText("Thread created")
  const prompt = () => readFileSync(join(t3, "prompts"), "utf8")
  const first = prompt()
  const projects = () => readFileSync(join(t3, "projects"), "utf8").trim().split("\n")
  expect(projects()).toEqual([join(t3, "scratch")])
  mkdirSync(join(config, "daybook"), { recursive: true })
  writeFileSync(join(config, "daybook/t3-project"), "demo-project\n")
  for (const text of [selected.title, selected.goal, selected.next, selected.due, selected.source, "Where did we leave off?"])
    expect(first).toContain(text)
  expect(first).not.toContain("shipping")
  expect(first).not.toContain('"other"')
  await expect(page.locator("#nav0 small")).toHaveText("2")
  publish(bundle.replace("Up next", "Updated tasks"))
  await expect(page.locator("h2")).toHaveText("Updated tasks")
  await page.click("#task0")
  await expect(button).toHaveText("Start T3 thread")
  await page.click("#task1")
  await expect(button).toHaveText("Open T3 thread")
  await button.click()
  await expect(page.getByRole("alert")).toHaveCount(0)
  const opened = `t3code://threads/demo-env/${id}\n`.repeat(2)
  expect(await links()).toBe(opened)
  expect(prompt()).toBe(first)
  expect(projects()).toHaveLength(1)
  await page.click("#task0")
  writeFileSync(output, "mcp:bad/extra\n")
  await button.click()
  await expect(page.getByRole("alert")).toContainText("Could not confirm")
  expect(await links()).toBe(opened)
  await page.click("#nav1")
  writeFileSync(output, "demo-id\n")
  await button.click()
  await expect(button).toHaveText("Open T3 thread")
  expect(await links()).toBe(opened + "t3code://threads/demo-env/demo-id\n")
  expect(prompt().slice(first.length)).toContain("shipping")
  expect(projects()).toEqual([join(t3, "scratch"), "demo-project", "demo-project"])
  expect(await page.evaluate(() => window.board.thread("art", 99))).toBe("changed")
  await page.click("#primary")
  await page.click("#nav3")
  await expect(button).toHaveCount(0)
})

test("selection, actions, themes and undo work in the desktop window", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const heading = page.locator("h1")
  const scheme = page.locator("#schemeName")
  const press = (key: string) => page.keyboard.press(key)

  apply({ ...task("delivery"), next: "Call: Studio dispatch\nAsk: Can you deliver today?" }, task("supplies", 2))
  await expect(heading).toHaveText("delivery")
  await expect(page.locator(".next dt")).toHaveText(["Call", "Ask"])
  await expect(page.locator(".next dd")).toHaveText(["Studio dispatch", "Can you deliver today?"])
  await press("n")
  await expect(heading).toHaveText("supplies")
  await expect(page.locator(".next p")).toHaveText("Call the studio.")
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

test("Start now moves a future task from Scheduled to Open", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const titles = page.locator(".task .title")
  apply({ ...task("delivery", 4), available: "2099-05-01" }, { ...task("prints"), due: "2099-05-01" })
  await expect(titles).toHaveText(["prints"])
  await expect(page.locator("#nav2")).toHaveAccessibleName("Scheduled")
  await page.click("#nav2")
  await expect(titles).toHaveText(["delivery"])
  await expect(page.locator(".task time")).toContainText("2099")
  await expect(page.locator("#primary")).toHaveText("Start now")
  await page.click("#primary")
  await expect(page.locator("#nav2 small")).toHaveText("0")
  await page.click("#nav0")
  await expect(titles).toHaveText(["delivery", "prints"])
})

test("long-term goals link to ranked actions and keep completed actions", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const goal = "Exhibit at the gallery"
  const heading = page.locator("h1")
  const actions = page.locator(".goal-action")
  const frames = actions.filter({ hasText: "frames" })
  const prints = actions.filter({ hasText: "prints" })

  apply({ ...task("frames", 4), goal }, { ...task("prints"), goal, status: "done" }, task("supplies"))
  await expect(page.locator(".task .title")).toHaveText(["frames", "supplies"])
  await expect(page.locator(".priority")).toContainText("Rank 1 of 2")
  await expect(page.locator("#goal-link")).toContainText(goal)
  await page.click("#goal-link")
  await expect(page.locator("#nav5")).toContainText("Long-term")
  await expect(page.locator("#nav5")).toHaveAttribute("aria-current", "true")
  await expect(page.locator(".task")).toContainText(goal)
  await expect(heading).toHaveText(goal)
  await expect(page.locator("#primary, #dismiss, .ranking, .rank")).toHaveCount(0)
  await page.keyboard.press("Space")
  await page.keyboard.press("d")
  await expect(heading).toHaveText(goal)
  await expect(actions).toHaveCount(2)
  await expect(frames).toContainText("Open")
  await expect(prints).toContainText("Done")

  await frames.click()
  await expect(page.locator("#nav0")).toHaveAttribute("aria-current", "true")
  await expect(heading).toHaveText("frames")
  await expect(page.getByRole("alert")).toHaveCount(0)
  await page.click("#primary")
  await expect(heading).toHaveText("supplies")
  await expect(page.locator("#goal-link")).toHaveCount(0)
  await page.click("#nav5")
  await expect(heading).toHaveText(goal)
  await expect(frames).toContainText("Done")
  await expect(prints).toContainText("Done")
  await frames.click()
  await expect(page.locator("#nav3")).toHaveAttribute("aria-current", "true")
  await expect(heading).toHaveText("frames")
})

test("goal colors follow their tasks across ranks, lists and details", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const row = (title: string) => page.locator(".task").filter({ hasText: title }).locator(".goal-mark")
  const color = (title: string) => row(title).evaluate(el => getComputedStyle(el).color)
  const link = page.locator("#goal-link .goal-mark")
  const exhibit = "Exhibit at the gallery"
  const studio = "Renovate the studio"
  apply({ ...task("frames", 4), goal: exhibit }, { ...task("paint"), goal: studio },
    { ...task("prints"), goal: exhibit, status: "done" }, task("supplies", 2))
  const galleryColor = await color("frames")
  const studioColor = await color("paint")
  expect(galleryColor).not.toBe(studioColor)
  await expect(row("supplies")).toHaveCount(0)
  await expect(link).toHaveCSS("color", galleryColor)

  const shortcuts = page.locator("aside .goal-list .goal-shortcut")
  for (const [name, shade] of [[exhibit, galleryColor], [studio, studioColor]]) {
    const shortcut = shortcuts.filter({ hasText: name })
    await expect(shortcut).toBeVisible()
    await expect(shortcut).toContainText(name, { useInnerText: true })
    await expect(shortcut.locator(".goal-mark")).toHaveCSS("color", shade)
  }
  await shortcuts.filter({ hasText: studio }).click()
  await expect(page.locator("h1")).toHaveText(studio)
  await expect(page.locator(".goal-action")).toContainText("paint")
  await page.click("#nav0")

  apply({ id: "paint", revision: 1, impact: 5, reason: "The walls need sealing." },
    { ...task("photos"), goal: "Build a portfolio" })
  await expect(page.locator("#task0 .title")).toHaveText("paint")
  expect(await color("paint")).toBe(studioColor)
  expect(await color("frames")).toBe(galleryColor)
  await page.click("#goal-link")
  expect(await color(exhibit)).toBe(galleryColor)
  expect(await color(studio)).toBe(studioColor)
  await expect(page.locator("h1 .goal-mark")).toHaveCSS("color", galleryColor)
  await page.click("#action-prints")
  expect(await color("prints")).toBe(galleryColor)
  await expect(link).toHaveCSS("color", galleryColor)
})

test("the selected rank and score track deadline changes and ties", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  apply(task("prints"), { ...task("frames"), urgency: 5 })
  await page.click("#task1")
  const selected = page.locator(".chosen")
  const ranking = page.locator(".ranking")
  await expect(selected.locator(".rank")).toHaveText("#2")
  await expect(selected.locator(".points")).toHaveText("9 pts")
  await expect(ranking.locator(".priority")).toContainText("Rank 2 of 2")
  await expect(ranking.locator(".reasons")).toHaveCount(0)
  await page.keyboard.press("r")
  await expect(ranking.locator(".score")).toHaveText(["Impact3", "Urgency2", "Effort2"])
  await expect(ranking.locator(".reason strong")).toHaveText(["Impact 3/5", "Urgency 2/5", "Effort 2/5"])
  await expect(ranking.locator(".priority span")).toHaveAttribute("title", "Impact 3 × urgency 2 × 1.5 for effort 2")
  await expect(ranking.locator(".reason p")).toHaveText([
    "The exhibit would be incomplete.", "Early orders cost less.", "One call confirms the order.",
  ])
  await page.locator("#scoring").press("Space")
  const guide = page.getByRole("dialog", { name: "Scoring guide" })
  await expect(guide.locator(".worked")).toContainText("3 × 2 × 1.5 = 9")
  await expect(guide).toContainText("Saved urgency 2 Early orders cost less.")
  await expect(guide.locator("tbody tr")).toHaveCount(5)
  await expect(guide.locator("td:last-child")).toHaveText(["×1", "×1", "×1", "×1.5", "×2"])
  await page.keyboard.press("d")
  apply({ id: "prints", revision: 1, due: "2020-01-01", impact: 4, reason: "The studio risks losing the contract." })
  await expect(guide).toContainText("deadline raises urgency from 2 to 4.")
  await expect(guide.locator(".worked")).toContainText("4 × 4 × 1.5 = 24")
  await page.keyboard.press("Escape")
  await expect(page.locator("#scoring")).toBeFocused()
  await expect(ranking).toContainText("The studio risks losing the contract.")
  await expect(ranking).toContainText("deadline raises urgency from 2 to 4.")
  await expect(selected.locator(".rank")).toHaveText("#2")
  await expect(selected.locator(".points")).toHaveText("24 pts")
  await expect(page.locator("#task0 .now")).toHaveText("Now")
  await expect(ranking.locator(".reasons > *")).toHaveCount(3)
  apply({ id: "prints", revision: 2, urgency: 5, urgencyReason: "The courier is leaving now.",
    impact: 3, reason: "The exhibit would be incomplete." })
  await expect(page.locator("h1")).toHaveText("prints")
  await expect(selected.locator(".rank")).toHaveText("#1")
  await expect(selected.locator(".points")).toHaveText("22.5 pts")
  await expect(ranking.locator(".priority")).toContainText("Rank 1 of 2")
  await expect(ranking.locator(".priority")).toContainText("22.5 points")
  await expect(ranking.locator(".priority span")).toHaveAttribute("title", "Impact 3 × urgency 5 × 1.5 for effort 2")
  await expect(ranking).toContainText("The courier is leaving now.")
  await expect(ranking.locator(".reasons > *")).toHaveCount(3)
  await expect(ranking).not.toContainText("deadline raises")
  // A two-click task can move ahead even when the other task has an earlier deadline.
  apply({ id: "frames", revision: 1, effort: 1, effortReason: "Just confirm the order." })
  await expect(selected.locator(".rank")).toHaveText("#2")
  await expect(page.locator(".points")).toHaveText(["30 pts", "22.5 pts"])
  await expect(ranking.locator(".reasons > *")).toHaveCount(3)
  apply({ id: "frames", revision: 2, effort: 3, effortReason: "Check measurements and reorder." })
  await expect(selected.locator(".rank")).toHaveText("#1")
  await expect(page.locator(".points")).toHaveText(["22.5 pts", "15 pts"])
  apply({ id: "prints", revision: 3, effort: 4, effortReason: "Rework the design and coordinate delivery." })
  await expect(selected.locator(".rank")).toHaveText("#2")
  await expect(page.locator(".points")).toHaveText(["15 pts", "15 pts"])
  await expect(ranking.locator(".priority span")).toHaveAttribute("title", "Impact 3 × urgency 5")
  await expect(ranking.locator(".reasons > *")).toHaveCount(3)
  await page.click("#nav1")
  await expect(ranking).toHaveCount(0)
})

test("Open separates runs of at least three tied scores and shares adjacent dividers", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const boundaries = () => page.locator(".score-divider").evaluateAll(lines =>
    lines.map(line => line.nextElementSibling?.id ?? "end"))
  const batch = (impact: number, count: number) =>
    Array.from({ length: count }, (_, i) => task(`entry-${impact}-${i}`, impact))
  apply(...batch(4, 3), ...batch(3, 4), ...batch(2, 2),
    ...batch(1, 3).map(row => ({ ...row, status: "waiting" })))
  await expect.poll(boundaries).toEqual(["task0", "task3", "task7"])
  await page.click("#task5")
  apply({ id: "entry-4-0", revision: 1, status: "done" }, task("entry-2-2", 2))
  await expect.poll(boundaries).toEqual(["task2", "task6", "end"])
  await expect(page.locator(".chosen .title")).toHaveText("entry-3-2")
  await page.click("#nav1")
  await expect(page.locator(".task")).toHaveCount(3)
  await expect(page.locator(".score-divider")).toHaveCount(0)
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

test("Waiting ranks tasks separately from Open and explains their scores", async t => {
  const { page, apply, close } = await desktop()
  t.after(close)
  const prints = { ...task("prints", 4), status: "waiting", reason: "The gallery needs the prints." }
  apply(task("delivery", 5), { ...task("frames"), status: "waiting" }, prints,
    { ...task("proof", 1), status: "waiting", urgency: 5 })
  await expect(page.locator(".priority")).toContainText("Rank 1 of 1")
  await page.click("#nav1")
  await expect(page.locator("h2")).toHaveText("Waiting")
  await expect(page.locator(".task .title")).toHaveText(["proof", "prints", "frames"])
  await expect(page.locator(".rank")).toHaveText(["#1", "#2", "#3"])
  await expect(page.locator(".points")).toHaveText(["7.5 pts", "12 pts", "9 pts"])
  await page.click("#task1")
  await expect(page.locator(".priority")).toContainText("Rank 2 of 3")
  await expect(page.locator(".score")).toHaveText(["Impact4", "Urgency2", "Effort2"])
  await expect(page.locator(".reasons")).toHaveCount(0)
  await page.click("#scoring")
  await expect(page.locator(".worked")).toContainText("4 × 2 × 1.5 = 12")
  await page.click("#close")
  await page.keyboard.press("r")
  await expect(page.locator(".reason p")).toHaveText([prints.reason, prints.urgencyReason, prints.effortReason])
})

test("dates, people and comparisons follow the same tasks without putting notes in task exports", async t => {
  const { page, apply, close, binary, env, publish, bundle, dir, app } = await desktop()
  t.after(close)
  const goal = "Meet someone"
  const path = join(env.DAYBOOK_DIR, "dating.json")
  const people: Person[] = [{
    id: "al", name: "Alex", context: "Met at the gallery", dates: [
      { id: "fair", day: "2024", activity: "Book fair", outcome: "Met again" },
      { id: "music", day: "2025-03-20", activity: "Jazz show", impression: "Easy conversation",
        notes: ["## Before the show", "We traded playlists.", "## After the encore", "We walked home."], tasks: ["plan"] },
    ],
  }, { id: "jo", name: "Jo", dates: [{ id: "film", activity: "Cinema" }] }]
  function save(raw = JSON.stringify({ goal, people })) {
    writeFileSync(path + ".new", raw)
    renameSync(path + ".new", path)
  }
  apply({ ...task("plan"), goal })
  await page.click("#dating-nav")
  await expect(page.locator("#list")).toContainText("No dates recorded")
  save()
  const title = page.locator("h1")
  await expect(title).toHaveText("Jazz show with Alex")
  await expect(page.locator("#journal-film")).toContainText("Unknown")
  await page.click("#all-with")
  await expect(title).toHaveText("Alex")
  await expect(page.locator(".person-date")).toHaveCount(2)
  await page.click("#journal-jo")
  await page.click("#show-compare")
  await expect(title).toHaveText("Cinema with Jo")
  await page.click("#show-women")
  await page.click("#journal-al")
  await page.click("#visit-music")
  await page.click("#show-compare")
  await expect(page.locator("#journal-music")).toContainText("Easy conversation")
  await expect(page.locator("#debrief-body h4")).toHaveText(["Before the show", "After the encore"])
  await expect(page.getByText("We traded playlists.")).toBeVisible()
  await page.click("#notes")
  await expect(page.locator("#debrief-body")).toBeHidden()
  await page.click("#journal-fair")
  await page.click("#journal-music")
  await expect(page.locator("#debrief-body")).toBeHidden()
  await page.click("#notes")
  await expect(page.getByText("We walked home.")).toBeVisible()
  const input = page.locator("#date-search")
  await input.focus()
  await page.keyboard.type("traded")
  await expect(page.locator("button.journal-row")).toHaveCount(1)
  save("broken")
  await expect(page.getByRole("alert")).toContainText("dating history")
  await expect(title).toHaveText("Jazz show with Alex")
  people[0].dates[1].outcome = "Dinner planned"
  save()
  await expect(page.locator("#journal-music")).toContainText("Dinner planned")
  await expect(page.getByRole("alert")).toHaveCount(0)
  await expect(input).toBeFocused()

  // Install a different data reader without closing the window. A bad bundle
  // must leave the working reader in charge until a good one arrives.
  const service = join(dir, "service.cjs")
  const source = readFileSync(service, "utf8")
  const windowId = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].id)
  const failed = new Promise<void>(resolve => app.on("console", message => {
    if (message.text().includes("Daybook update failed")) resolve()
  }))
  writeFileSync(service, "throw new Error('broken service')")
  publish(bundle)
  await failed
  await expect(input).toBeFocused()
  await expect(title).toHaveText("Jazz show with Alex")
  writeFileSync(service, source.replaceAll("dating.json", "second.json"))
  const updated = JSON.stringify({ goal, people }).replaceAll("Jazz show", "Jazz night")
  writeFileSync(join(env.DAYBOOK_DIR, "second.json"), updated)
  await input.press("ArrowLeft")
  publish(bundle)
  await expect(title).toHaveText("Jazz night with Alex")
  await expect(input).toHaveValue("traded")
  await expect(input).toBeFocused()
  expect(await input.evaluate(e => (e as HTMLInputElement).selectionStart)).toBe(5)
  await expect(page.locator("#notes")).toHaveAttribute("aria-expanded", "true")
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].id)).toBe(windowId)

  await page.click("#check-plan")
  await expect(page.locator("#action-plan")).toContainText("Done")
  await expect(title).toHaveText("Jazz night with Alex")
  await page.click("#dating-goal")
  await expect(page.locator("#action-plan")).toContainText("Done")
  await page.click("#check-plan")
  await expect(page.locator("#action-plan")).toContainText("Open")
  await page.click("#action-plan")
  await expect(title).toHaveText("plan")
  await page.click("#visit-music")
  await expect(title).toHaveText("Jazz night with Alex")
  await expect(input).toHaveValue("")
  const exported = execFileSync(binary, ["list"], { env, encoding: "utf8" })
  expect(exported).not.toContain("playlists")
  expect(exported).not.toContain("Alex")
})
