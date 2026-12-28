import { render } from "lit-html"
import { apply, group, locate, start, tabs, type Board, type Session, type Snapshot, type Tab } from "./board"
import { schemes } from "./schemes"
import { screen } from "./screen"
import css from "./style.css"

declare const qt: { webChannelTransport: unknown }
declare const QWebChannel: new (transport: unknown, ready: (channel: { objects: { board: Board } }) => void) => unknown

interface Live {
  board: Board
  session: Session
  data: Snapshot
  view?: View
}

declare global {
  interface Window { daybook?: Promise<Live> }
}

class View {
  readonly root = document.createElement("main")
  readonly events = new AbortController()
  readonly state: Session
  groups: ReturnType<typeof group>
  get rows() { return this.groups[this.state.tab] }
  get place() { return this.state.positions[this.state.tab]! }
  get task() { return this.rows[this.place.index] }
  get data() { return this.live.data }
  get prefs() { return this.state.prefs }
  get scheme() { return schemes.find(s => s.name === this.prefs.schemeName) ?? schemes[0] }
  get list() { return this.root.querySelector<HTMLElement>("#list")! }
  get detail() { return this.root.querySelector<HTMLElement>("#detail")! }

  constructor(readonly live: Live) {
    this.state = live.session
    this.groups = group(this.data.tasks)
    locate(this.state, this.rows)
  }

  remember() {
    this.place.list = this.list.scrollTop
    this.place.detail = this.detail.scrollTop
  }

  restore() {
    this.list.scrollTop = this.place.list
    this.detail.scrollTop = this.place.detail
  }

  update() {
    this.remember()
    this.groups = group(this.data.tasks)
    locate(this.state, this.rows)
    this.draw()
    this.restore()
  }

  draw() {
    const { name, ...colors } = this.scheme
    this.root.dataset.scheme = name
    for (const [key, color] of Object.entries(colors)) this.root.style.setProperty("--" + key, color)
    this.root.style.setProperty("--radius", Math.min(12, this.data.radius || 9) + "px")
    this.layout()
    render(screen(this), this.root)
  }

  save() {
    const p = this.prefs
    this.live.board.save(p.schemeName, p.explain, p.ratio, p.vertical)
  }

  switchTo(tab?: Tab) {
    if (!tab || tab === this.state.tab) return
    this.remember()
    this.state.tab = tab
    locate(this.state, this.rows)
    this.draw()
    this.restore()
  }

  select(index: number) {
    if (!this.rows[index] || this.place.index === index) return
    Object.assign(this.place, { id: this.rows[index].id, index, detail: 0 })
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

  toggleHelp() {
    this.state.help = !this.state.help
    const dialog = this.root.querySelector("dialog")!
    if (this.state.help) dialog.showModal()
    else dialog.close()
  }

  complete() {
    if (!this.task) return
    const reopen = this.task.canUndo || !["open", "waiting"].includes(this.state.tab)
    void apply(this.live.board, this.state, this.task, reopen ? "reopen" : "done")
  }

  dismiss() {
    if (this.task && !["done", "dismissed"].includes(this.state.tab))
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

  drag(event: PointerEvent) {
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
    if (event.ctrlKey) {
      if (key !== "z" || this.state.help) return
      this.reverse(event.shiftKey)
    } else if (key === "q") this.live.board.quit()
    else if (key === "?" || (this.state.help && key === "escape")) this.toggleHelp()
    else if (!this.state.help) {
      const index = tabs.indexOf(this.state.tab)
      if (event.repeat && !["n", "e", "arrowdown", "arrowup"].includes(key)) {
        event.preventDefault()
        return
      }
      switch (key) {
        case "t": this.cycle(event.shiftKey ? -1 : 1); break
        case "n": case "arrowdown": this.select(this.place.index + 1); break
        case "e": case "arrowup": this.select(this.place.index - 1); break
        case "m": case "arrowleft": this.switchTo(tabs[index - 1]); break
        case "i": case "arrowright": this.switchTo(tabs[index + 1]); break
        case " ": this.complete(); break
        case "d": this.dismiss(); break
        case "r": if (this.state.tab === "open") this.toggleReason(); break
        default: return
      }
    } else return
    event.preventDefault()
  }
}

// Keep one channel for the lifetime of the window. Pending actions and data
// updates target the current session even when they span a UI replacement.
async function connect(): Promise<Live> {
  const board = await new Promise<Board>(resolve => {
    new QWebChannel(qt.webChannelTransport, channel => resolve(channel.objects.board))
  })
  const data = await board.snapshot()
  const live: Live = { board, session: start(data.preferences), data }
  board.changed.connect(async () => {
    live.data = await board.snapshot()
    live.view?.update()
  })
  return live
}

function mount(live: Live) {
  const previous = live.view
  const focus = document.activeElement?.id
  previous?.remember()
  const next = new View(live)
  const style = document.createElement("style")
  style.textContent = css
  // Prepare everything off the page. A broken build leaves the working UI,
  // its focus, and all of its event handlers in place.
  next.draw()
  document.body.replaceChildren(style, next.root)
  previous?.events.abort()
  live.view = next
  next.restore()
  if (live.session.help) next.root.querySelector("dialog")!.showModal()
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true })
  document.addEventListener("keydown", next.key, { signal: next.events.signal })
}

export type { View }
void (window.daybook ??= connect()).then(mount)
