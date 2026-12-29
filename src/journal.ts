// The journal is private, local and independent of task revisions and exports.
export interface Outing {
  id: string
  day?: string
  activity?: string
  uncertainPerson?: boolean
  summary?: string
  impression?: string
  outcome?: string
  followUp?: string
  nextTime?: string
  notes?: string[]
  tasks?: string[]
}

export interface Person {
  id: string
  name: string
  context?: string
  dates: Outing[] // Oldest first. Position preserves the date number even when the day is unknown.
}

export interface Journal {
  goal: string
  people: Person[]
}

export interface JournalState {
  mode: "dates" | "women" | "compare"
  search: string
  collapsed?: Set<string>
}

export function timeline(journal?: Journal) {
  return (journal?.people ?? []).flatMap(person =>
    person.dates.map((date, index) => ({ ...date, number: index + 1, person }))
  ).sort((a, b) => (b.day ?? "").localeCompare(a.day ?? "")
    || a.person.id.localeCompare(b.person.id) || b.number - a.number)
}

export type Visit = ReturnType<typeof timeline>[number]

export function browse(visits: Visit[], state: JournalState) {
  const query = state.search.trim().toLocaleLowerCase()
  const matches = visits.filter(v => !query ||
    [v.person.name, v.person.context, v.day, v.activity, v.summary, v.impression, v.outcome,
      v.followUp, v.nextTime, ...v.notes ?? []].some(value => value?.toLocaleLowerCase().includes(query)))
  if (state.mode !== "women") return matches
  // Each woman's row shows her latest date, even when the search hit an older one.
  const people = new Set(matches.map(v => v.person.id))
  return visits.filter(v => people.delete(v.person.id)).map(v => ({ ...v, id: v.person.id }))
}

export function parseJournal(raw: string): Journal {
  const journal = JSON.parse(raw)
  const ids = new Set<string>()
  const text = (s: unknown) => typeof s === "string" && s.trim().length > 0
  function unique(id: unknown) {
    if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id) || ids.has(id)) return false
    ids.add(id)
    return true
  }
  const invalid = new Error("Invalid dating journal")
  if (!text(journal?.goal) || !Array.isArray(journal.people)) throw invalid
  for (const person of journal.people) {
    if (!unique(person?.id) || !text(person.name) || !Array.isArray(person.dates)
      || (person.context !== undefined && !text(person.context))) throw invalid
    for (const date of person.dates) {
      if (!unique(date?.id)) throw invalid
      if (date.day !== undefined) {
        if (typeof date.day !== "string" || !/^\d{4}(-\d\d-\d\d)?$/.test(date.day)) throw invalid
        if (date.day.length === 10 && new Date(date.day).toISOString().slice(0, 10) !== date.day) throw invalid
      }
      for (const key of ["activity", "summary", "impression", "outcome", "followUp", "nextTime"])
        if (date[key] !== undefined && !text(date[key])) throw invalid
      for (const key of ["notes", "tasks"])
        if (date[key] !== undefined && (!Array.isArray(date[key]) || !date[key].every(text))) throw invalid
      if (date.uncertainPerson !== undefined && typeof date.uncertainPerson !== "boolean") throw invalid
    }
  }
  return journal
}
