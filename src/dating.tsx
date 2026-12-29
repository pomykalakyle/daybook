import { BookOpen, ChevronDown, ChevronRight, CircleCheck, Search, Square } from "lucide-react"
import type { View } from "./app"
import { apply, type Task } from "./board"
import { browse, type Visit } from "./journal"

function day(view: View, visit: Visit) {
  const tr = view.tr
  if (!visit.day) return tr("Unknown")
  if (visit.day.length === 4) return visit.day
  const date = new Date(visit.day + "T12:00:00")
  return date.toLocaleDateString(view.data.language.replace("_", "-") || "en", {
    day: "numeric", month: "short", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  })
}

function name(v: Visit) {
  return v.person.name + (v.uncertainPerson ? "?" : "")
}

function activity(view: View, v: Visit) {
  const tr = view.tr
  return v.activity || tr("Date %1").replace("%1", String(v.number))
}

export function DateLink({ view, visit }: { view: View; visit: Visit }) {
  return <button className="journal-link visit-link" id={"visit-" + visit.id}
    onClick={() => view.browse("dates", visit.id)}>
    <time>{day(view, visit)}</time><span>{name(visit)} · {activity(view, visit)}</span><ChevronRight />
  </button>
}

export function RelatedAction({ view, task, status, color }: { view: View; task: Task; status: string; color?: string }) {
  const tr = view.tr
  const resolved = task.status === "done" || task.status === "dismissed"
  const label = resolved ? tr("Reopen") : tr("Mark done")
  return <div className="related-action">
    {task.status !== "later" ? <button className="check-task" id={"check-" + task.id} title={label}
      aria-label={label + " · " + task.title}
      onClick={() => void apply(view.live.board, view.state, task, resolved ? "reopen" : "done")}>
      {resolved ? <CircleCheck /> : <Square />}
    </button> : null}
    <button className="goal-action" id={"action-" + task.id} onClick={() => view.follow(task.status, task.id)}>
      {color ? <span className="goal-mark" style={{ color }} /> : null}
      <span>{task.title}</span><span className="action-state">{status}</span><ChevronRight />
    </button>
  </div>
}

export function DatingList({ view }: { view: View }) {
  const tr = view.tr
  const { mode, search } = view.journal
  const people = mode === "women"
  const comparing = mode === "compare"
  const rows = browse(view.visits, view.journal)
  const goal = view.data.journal?.goal
  const choices = { dates: tr("Dates"), women: tr("Women"), compare: tr("Compare") }
  const headings = people ? [tr("Name"), tr("Last date"), tr("Dates"), tr("What followed")]
    : comparing ? [tr("When"), tr("Who"), tr("How it felt"), tr("What followed")]
    : [tr("When"), tr("Who"), tr("Date #"), tr("Activity"), tr("What followed")]
  return <section id="list" className="dating-list" aria-label={tr("Dating")}>
    <div className="journal-head">
      <div className="list-head"><h2>{tr("Dating")}</h2>
        {goal && view.groups.colors.has(goal) ? <button className="journal-link" id="dating-goal"
          onClick={() => view.follow("goals", goal)}>
          <span className="goal-mark" style={{ color: view.groups.colors.get(goal) }} />{goal}<ChevronRight />
        </button> : null}
      </div>
      <div className="journal-tools">
        {(["dates", "women", "compare"] as const).map(k =>
          <button key={k} id={"show-" + k} aria-pressed={mode === k}
            onClick={() => view.browse(k, undefined, search)}>{choices[k]}</button>)}
        <label><Search /><input id="date-search" type="search" aria-label={tr("Search dates")}
          placeholder={tr("Search")} value={search} onChange={e => view.browse(mode, undefined, e.target.value)} /></label>
      </div>
      <div className={"journal-row headings mode-" + mode}>{headings.map(h => <span key={h}>{h}</span>)}</div>
    </div>
    {rows.map((visit, index) => {
      const when = day(view, visit)
      const cells = people ? [visit.person.name, when, String(visit.person.dates.length), visit.outcome]
        : comparing ? [when, "#" + visit.number + " " + name(visit), visit.impression, visit.outcome]
        : [when, name(visit), String(visit.number), activity(view, visit), visit.outcome]
      const selected = index === view.place.index
      return <button key={visit.id} className={"journal-row mode-" + mode + (selected ? " chosen" : "")}
        id={"journal-" + visit.id} aria-pressed={selected} onClick={() => view.select(index)}>
        {cells.map((value, i) => <span key={i} title={value}>{value || tr("Unknown")}</span>)}
      </button>
    })}
    {!rows.length ? <p className="empty">{search ? tr("No matching dates") : tr("No dates recorded")}</p> : null}
  </section>
}

export function DatingDetail({ view, status }: { view: View; status: (task: Task) => string }) {
  const tr = view.tr
  const state = view.journal
  const visit = browse(view.visits, state)[view.place.index]
  if (!visit) return null
  const person = visit.person
  const dates = view.visits.filter(v => v.person.id === person.id)
  const profile = state.mode === "women"
  const ids = new Set((profile ? dates : [visit]).flatMap(v => v.tasks ?? []))
  const related = view.data.tasks.filter(task => ids.has(task.id))
  const expanded = !state.collapsed?.has(visit.id)
  return <article className="journal-detail">
    <div className="action">
      {profile ? <><h1>{person.name}</h1>{person.context && <p className="person-context">{person.context}</p>}
        <section className="next"><h3>{tr("Dates")}</h3>
          {dates.map(v => <div className="person-date" key={v.id}>
            <DateLink view={view} visit={v} />
            {v.outcome && <p>{v.outcome}</p>}
          </div>)}
        </section></> : <>
        <button className="journal-link" id="all-with" onClick={() => view.browse("women", person.id)}>
          {tr("All dates with %1").replace("%1", name(visit))}<ChevronRight />
        </button>
        <h1>{visit.activity ? tr("%1 with %2").replace("%1", visit.activity).replace("%2", name(visit)) : name(visit)}</h1>
        <div className="dates"><span>{day(view, visit)} · {tr("Date %1").replace("%1", String(visit.number))}</span>
          {visit.uncertainPerson && <span>{tr("Person unconfirmed")}</span>}</div>
        {visit.summary && <p className="recollection">{visit.summary}</p>}
        <dl className="reflections">
          {[[tr("How it felt"), visit.impression], [tr("What followed"), visit.followUp || visit.outcome],
            [tr("Next time"), visit.nextTime]].map(([label, value]) => value &&
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </>}
      {related.length > 0 && <section className="next">
        <h3>{tr("Related tasks")}</h3>
        {related.map(task => <RelatedAction key={task.id} task={task} view={view} status={status(task)}
          color={task.goal ? view.groups.colors.get(task.goal) : undefined} />)}
      </section>}
    </div>
    {!profile && !!visit.notes?.length && <section className="debrief" aria-labelledby="debrief-title">
      <h3><button id="notes" aria-expanded={expanded} aria-controls="debrief-body" onClick={() => {
        const collapsed = state.collapsed ??= new Set()
        if (expanded) collapsed.add(visit.id)
        else collapsed.delete(visit.id)
        view.draw()
      }}>
        <BookOpen /><span id="debrief-title">{tr("Debrief")}</span>
        <span>{expanded ? tr("Hide") : tr("Show")}</span>{expanded ? <ChevronDown /> : <ChevronRight />}
      </button></h3>
      <div id="debrief-body" hidden={!expanded}>
        {visit.notes.map((note, i) => note.startsWith("## ") && !note.includes("\n")
          ? <h4 key={i}>{note.slice(3)}</h4> : <p key={i}>{note}</p>)}
      </div>
    </section>}
  </article>
}
