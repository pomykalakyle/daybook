import { goalColors, schemes } from "./schemes"
import type { Journal, JournalState } from "./journal"

export const statuses = ["open", "waiting", "later", "done", "dismissed"] as const
export const tabs = [...statuses, "goals"] as const
export const navigation = [...statuses, "dating", "goals"] as const
export type Tab = typeof navigation[number]
type Status = typeof statuses[number]
export const isRanked = (tab: Tab) => tab === "open" || tab === "waiting"
export type ThreadResult = "opened" | "created" | "unavailable" | "unconfirmed" | "changed"
type Action = "done" | "dismiss" | "reopen" | "undo"
export interface Task {
  id: string
  title: string
  next: string
  status: Status
  goal?: string
  revision: number
  history: { text: string; at: string; source: string }[]
  due?: string
  available?: string
  repeatDays?: number
  canUndo: boolean
  reason: string
  urgencyReason: string
  effortReason: string
  score: number
  impact: number
  effort: number
  urgency: number
  baseUrgency: number
}

export interface Goal {
  id: string
  title: string
  firstAt: string
  actions: Task[]
}

export interface Preferences {
  schemeName: string
  explain: boolean
  ratio: number
  vertical: number
}

export interface Snapshot {
  journal?: Journal
  journalError?: boolean
  tasks: Task[]
  preferences: Partial<Preferences>
  error: string
  language: string
  labels: Record<string, string>
  radius: number
}

export interface Board {
  snapshot(): Promise<Snapshot>
  act(id: string, revision: number, action: Action): Promise<boolean>
  thread(id: string, revision: number): Promise<ThreadResult>
  save(scheme: string, explain: boolean, ratio: number, vertical: number): void
  quit(): void
  onChange(callback: () => void): void
  onRelease(callback: () => void): void
  ready(): void
}

interface Place {
  id?: string
  index: number
  list: number
  detail: number
}
interface Edit {
  id: string
  revision: number
  action: "done" | "dismiss"
}

export interface Session {
  journal?: JournalState
  prefs: Preferences
  tab: Tab
  positions: Partial<Record<Tab, Place>>
  goalScroll?: number
  undo?: Edit
  redo?: Edit
  help: false | "shortcuts" | "scoring"
  saving: boolean
  threads?: Map<string, ThreadResult | "pending">
}

export function start(raw: Partial<Preferences>): Session {
  // Values restored from the native INI file can arrive as strings.
  return {
    prefs: {
      schemeName: raw.schemeName || schemes[0].name,
      explain: String(raw.explain) === "true",
      ratio: Number(raw.ratio) || .43,
      vertical: Number(raw.vertical) || .45,
    },
    tab: "open", positions: {}, help: false, saving: false,
  }
}

export function effortMultiplier(effort: number) {
  return effort === 1 ? 2 : effort === 2 ? 1.5 : 1
}

export function scoreDividers(rows: Task[]) {
  // The end of one tie can also be the start of the next.
  const dividers = new Set<number>()
  let start = 0
  for (let end = 1; end <= rows.length; end++) {
    const first = rows[start]
    const next = rows[end]
    if (next && next.score === first.score && (next.urgency === 5) === (first.urgency === 5)) continue
    if (end - start >= 3) {
      dividers.add(start)
      dividers.add(end)
    }
    start = end
  }
  return dividers
}

export function group(tasks: Task[]) {
  const groups: Record<Status, Task[]> = { open: [], waiting: [], later: [], done: [], dismissed: [] }
  // A live release can still be connected to a worker with the prior scoring
  // rules. Derive the displayed score and order from the ratings together.
  for (const task of tasks) {
    const urgency = task.baseUrgency === 5 ? 5 : Math.min(task.urgency, 4)
    groups[task.status].push({ ...task, urgency, score: task.impact * urgency * effortMultiplier(task.effort) })
  }
  const priority = (a: Task, b: Task) => Number(b.urgency === 5) - Number(a.urgency === 5)
    || b.score - a.score || a.effort - b.effort
    || (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31")
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  groups.open.sort(priority)
  groups.waiting.sort(priority)
  groups.later.sort((a, b) => (a.available ?? "9999").localeCompare(b.available ?? "9999"))
  for (const group of [groups.done, groups.dismissed])
    group.sort((a, b) => b.history[0].at.localeCompare(a.history[0].at))
  // Include finished actions so completing the last step keeps the goal visible.
  const byName = new Map<string, Goal>()
  for (const status of statuses) {
    for (const action of groups[status]) {
      const name = action.goal
      if (!name) continue
      const at = action.history.at(-1)!.at
      const goal: Goal = byName.get(name) ?? { id: name, title: name, firstAt: at, actions: [] }
      if (at < goal.firstAt) goal.firstAt = at
      goal.actions.push(action)
      byName.set(name, goal)
    }
  }
  // Older goals get first choice of color, even when newer goals rank higher.
  const goals = [...byName.values()]
  goals.sort((a, b) => a.firstAt.localeCompare(b.firstAt) || a.title.localeCompare(b.title))
  const colors = goalColors(goals)
  goals.sort((a, b) => a.title.localeCompare(b.title))
  return { ...groups, colors, goals }
}

export function locate(session: Session, rows: { id: string }[]) {
  const place = session.positions[session.tab] ??= { list: 0, detail: 0, index: 0 }
  const found = rows.findIndex(task => task.id === place.id)
  if (found === -1) place.detail = 0
  place.index = found >= 0 ? found : Math.max(0, Math.min(place.index, rows.length - 1))
  place.id = rows[place.index]?.id
  return place
}

export async function apply(board: Board, session: Session, task: Task, action: Action) {
  if (session.saving) return
  session.saving = true
  try {
    if (!await board.act(task.id, task.revision, action)) return
    session.redo = action === "undo" && session.undo
      ? { ...session.undo, revision: task.revision + 1 } : undefined
    session.undo = action === "done" || action === "dismiss"
      ? { id: task.id, action, revision: task.revision + 1 } : undefined
  } finally {
    session.saving = false
  }
}
