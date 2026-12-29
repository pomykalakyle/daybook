import { createRoot } from "react-dom/client"
import { flushSync } from "react-dom"
import type { PointerEvent as ReactPointerEvent } from "react"
import { apply, group, isRanked, locate, navigation, type Board, type Session, type Snapshot, type Tab } from "./board"
import { browse, timeline, type JournalState } from "./journal"
import { schemes } from "./schemes"
import { Screen } from "./screen"
import css from "./style.css"

export interface Live {
  board: Board
  session: Session
  data: Snapshot
  view?: View
}

export class View {
  readonly root = document.createElement("main")
  private renderError?: unknown
  readonly react = createRoot(this.root, { onUncaughtError: error => { this.renderError = error } })
  readonly events = new AbortController()
  readonly state: Session
  groups: ReturnType<typeof group>
  visits: ReturnType<typeof timeline>
  get journal() { return this.state.journal ??= { mode: "dates", search: "" } }
  get rows() { return this.state.tab === "dating" ? [] : this.groups[this.state.tab] }
  get entries() { return this.state.tab === "dating" ? browse(this.visits, this.journal) : this.rows }
  get place() { return this.state.positions[this.state.tab]! }
  get task() { return this.rows[this.place.index] }
  get data() { return this.live.data }
  tr = (key: string) => this.data.labels[key] ?? key
  get prefs() { return this.state.prefs }
  get scheme() { return schemes.find(s => s.name === this.prefs.schemeName) ?? schemes[0] }
  get list() { return this.root.querySelector<HTMLElement>("#list")! }
  get detail() { return this.root.querySelector<HTMLElement>("#detail")! }
  get goalList() { return this.root.querySelector<HTMLElement>(".goal-list")! }

  constructor(readonly live: Live) {
    this.state = live.session
    this.groups = group(this.data.tasks)
    this.visits = timeline(this.data.journal)
    locate(this.state, this.entries)
  }

  remember() {
    this.state.goalScroll = this.goalList.scrollTop
    this.place.list = this.list.scrollTop
    this.place.detail = this.detail.scrollTop
  }

  restore() {
    this.goalList.scrollTop = this.state.goalScroll ?? 0
    this.list.scrollTop = this.place.list
    this.detail.scrollTop = this.place.detail
  }

  update() {
    this.remember()
    this.groups = group(this.data.tasks)
    this.visits = timeline(this.data.journal)
    locate(this.state, this.entries)
    this.draw()
    this.restore()
  }

  draw() {
    const { name, ...colors } = this.scheme
    this.root.dataset.scheme = name
    for (const [key, color] of Object.entries(colors)) this.root.style.setProperty("--" + key, color)
    this.root.style.setProperty("--radius", Math.min(12, this.data.radius || 9) + "px")
    this.layout()
    // Scroll restoration and keyboard selection read the new DOM immediately.
    flushSync(() => this.react.render(<Screen view={this} />))
    if (this.renderError) throw this.renderError
  }

  save() {
    const p = this.prefs
    this.live.board.save(p.schemeName, p.explain, p.ratio, p.vertical)
  }

  switchTo(tab?: Tab) {
    if (!tab || tab === this.state.tab) return
    this.remember()
    this.state.tab = tab
    locate(this.state, this.entries)
    this.draw()
    this.restore()
  }
  browse(mode: JournalState["mode"], id?: string, search = "") {
    const current = this.entries[this.place.index]
    let target = id
    if (!target && current && "person" in current) {
      if (mode === "women") target = current.person.id
      else if (this.journal.mode === "women")
        target = this.visits.find(v => v.person.id === current.person.id)?.id
      else target = current.id
    }
    if (this.state.tab !== "dating") this.remember()
    this.state.tab = "dating"
    this.journal.mode = mode
    this.journal.search = search
    this.state.positions.dating = { id: target, index: 0, list: 0, detail: 0 }
    locate(this.state, this.entries)
    this.draw()
    this.restore()
    const selected = this.list.querySelector<HTMLElement>(".chosen")
    selected?.scrollIntoView({ block: "nearest" })
    if (id) selected?.focus({ preventScroll: true })
  }

  follow(tab: Tab, id: string) {
    this.switchTo(tab)
    this.select(this.rows.findIndex(row => row.id === id))
    this.detail.scrollTop = 0
    this.list.querySelector<HTMLElement>(".chosen")?.focus()
  }

  select(index: number) {
    const row = this.entries[index]
    if (!row || this.place.index === index) return
    Object.assign(this.place, { id: row.id, index, detail: 0 })
    this.draw()
    this.detail.scrollTop = 0
    this.list.querySelector(".chosen")?.scrollIntoView({ block: "nearest" })
  }

  cycle(step: number) {
    this.prefs.schemeName = schemes[(schemes.indexOf(this.scheme) + step + schemes.length) % schemes.length].name
    this.draw()
    this.save()
  }

  toggleReason() {
    this.prefs.explain = !this.prefs.explain
    this.draw()
    this.save()
  }

  async thread() {
    const task = this.task
    if (!task || "actions" in task || !isRanked(task.status)) return
    const threads = this.state.threads ??= new Map()
    if (threads.get(task.id) === "pending") return
    threads.set(task.id, "pending")
    this.draw()
    try {
      threads.set(task.id, await this.live.board.thread(task.id, task.revision))
    } catch {
      threads.set(task.id, "unconfirmed")
    }
    this.live.view?.draw()
  }

  toggleHelp(page: "shortcuts" | "scoring" = "shortcuts") {
    const dialog = this.root.querySelector("dialog")!
    if (this.state.help) {
      dialog.close()
      this.state.help = false
    } else {
      this.state.help = page
      this.draw()
      dialog.showModal()
      dialog.scrollTop = 0
    }
  }

  complete() {
    if (!this.task || "actions" in this.task) return
    const reopen = this.task.canUndo || !["open", "waiting"].includes(this.state.tab)
    void apply(this.live.board, this.state, this.task, reopen ? "reopen" : "done")
  }

  dismiss() {
    if (this.task && !("actions" in this.task) && !["done", "dismissed"].includes(this.state.tab))
      void apply(this.live.board, this.state, this.task, "dismiss")
  }

  reverse(redo: boolean) {
    const edit = redo ? this.state.redo : this.state.undo
    const task = edit && this.data.tasks.find(t => t.id === edit.id && t.revision === edit.revision)
    if (task) void apply(this.live.board, this.state, task, redo ? edit.action : "undo")
  }

  layout() {
    this.root.style.setProperty("--split", 100 * this.prefs.ratio + "%")
    this.root.style.setProperty("--vertical", 100 * this.prefs.vertical + "%")
  }

  drag(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    const divider = event.currentTarget as HTMLElement
    divider.setPointerCapture(event.pointerId)
    const bounds = divider.parentElement!.getBoundingClientRect()
    const stacked = divider.offsetWidth > divider.offsetHeight
    const move = (ev: PointerEvent) => {
      const fraction = stacked ? (ev.clientY - bounds.top) / bounds.height : (ev.clientX - bounds.left) / bounds.width
      this.prefs[stacked ? "vertical" : "ratio"] = Math.max(.01, Math.min(.99, fraction))
      this.layout()
    }
    const finish = () => {
      divider.removeEventListener("pointermove", move)
      this.prefs[stacked ? "vertical" : "ratio"] = stacked
        ? this.list.offsetHeight / bounds.height : this.list.offsetWidth / bounds.width
      this.layout()
      this.save()
    }
    divider.addEventListener("pointermove", move)
    divider.addEventListener("lostpointercapture", finish, { once: true })
  }

  key = (event: KeyboardEvent) => {
    if (event.altKey || event.metaKey) return
    const key = event.key.toLowerCase()
    if (event.target instanceof HTMLInputElement) {
      if (key === "escape" && !event.target.value) event.target.blur()
      return
    }
    if (event.ctrlKey) {
      if (key !== "z" || this.state.help) return
      this.reverse(event.shiftKey)
    } else if (key === "q") this.live.board.quit()
    else if (key === "?" || (this.state.help && key === "escape")) this.toggleHelp()
    else if (!this.state.help) {
      const index = navigation.indexOf(this.state.tab)
      if (event.repeat && !["n", "e", "arrowdown", "arrowup"].includes(key)) {
        event.preventDefault()
        return
      }
      switch (key) {
        case "t": this.cycle(event.shiftKey ? -1 : 1); break
        case "n": case "arrowdown": this.select(this.place.index + 1); break
        case "e": case "arrowup": this.select(this.place.index - 1); break
        case "m": case "arrowleft": this.switchTo(navigation[index - 1]); break
        case "i": case "arrowright": this.switchTo(navigation[index + 1]); break
        case " ":
          if (this.state.tab === "dating" || event.target instanceof Element &&
            event.target.closest("#goal-link, .goal-action, .goal-shortcut, #thread, #scoring, .journal-link, #dating-nav, .check-task")) return
          this.complete()
          break
        case "d": this.dismiss(); break
        case "r": if (isRanked(this.state.tab)) this.toggleReason(); break
        default: return
      }
    } else return
    event.preventDefault()
  }
}

export function mount(live: Live) {
  const previous = live.view
  const focus = document.activeElement?.id
  const input = document.activeElement instanceof HTMLInputElement ? document.activeElement : null
  const selection = input && [input.selectionStart, input.selectionEnd] as const
  const helpScroll = previous?.root.querySelector("dialog")?.scrollTop ?? 0
  // A scoring change can move the focused row to a different slot.
  const slot = focus?.match(/^task(\d+)$/)
  const focusedId = slot && previous?.rows[Number(slot[1])]?.id
  previous?.remember()
  const next = new View(live)
  const style = document.createElement("style")
  style.textContent = css
  // Prepare everything off the page. A broken build leaves the working UI,
  // its focus, and all of its event handlers in place.
  try {
    next.draw()
  } catch (error) {
    next.react.unmount()
    throw error
  }
  document.body.replaceChildren(style, next.root)
  previous?.events.abort()
  previous?.react.unmount()
  live.view = next
  next.restore()
  if (live.session.help) {
    const dialog = next.root.querySelector("dialog")!
    dialog.showModal()
    dialog.scrollTop = helpScroll
  }
  const target = focusedId ? "task" + next.rows.findIndex(row => row.id === focusedId) : focus
  if (target) document.getElementById(target)?.focus({ preventScroll: true })
  if (selection && document.activeElement instanceof HTMLInputElement)
    document.activeElement.setSelectionRange(...selection)
  document.addEventListener("keydown", next.key, { signal: next.events.signal })
}
