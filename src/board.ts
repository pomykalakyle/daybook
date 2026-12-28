import { schemes } from "./schemes"

export const tabs = ["open", "waiting", "later", "done", "dismissed"] as const
export type Tab = typeof tabs[number]
type Action = "done" | "dismiss" | "reopen" | "undo"
export interface Task {
  id: string
  title: string
  next: string
  status: Tab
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

export interface Preferences {
  schemeName: string
  explain: boolean
  ratio: number
  vertical: number
}

export interface Snapshot {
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
  prefs: Preferences
  tab: Tab
  positions: Partial<Record<Tab, Place>>
  undo?: Edit
  redo?: Edit
  help: boolean
  saving: boolean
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

export function group(tasks: Task[]) {
  const groups: Record<Tab, Task[]> = { open: [], waiting: [], later: [], done: [], dismissed: [] }
  // An open window keeps its native worker across live UI releases. Only an
  // explicit 5 can take precedence, even if the worker boosted a due date to 5.
  for (const task of tasks) {
    const boosted = task.urgency === 5 && task.baseUrgency < 5
    groups[task.status].push(boosted ? { ...task, urgency: 4, score: task.score - 3 } : task)
  }
  groups.open.sort((a, b) => Number(b.urgency === 5) - Number(a.urgency === 5)
    || b.score - a.score || (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31"))
  groups.later.sort((a, b) => (a.available ?? "9999").localeCompare(b.available ?? "9999"))
  for (const group of [groups.done, groups.dismissed])
    group.sort((a, b) => b.history[0].at.localeCompare(a.history[0].at))
  return groups
}

export function locate(session: Session, rows: Task[]) {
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
