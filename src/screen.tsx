import { Fragment } from "react"
import {
  BookOpen, CalendarClock, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck,
  Clock3, Flag, History, Inbox, Keyboard, MessageSquarePlus, MessagesSquare, NotebookText, Repeat2, RotateCcw, X, CircleX, type LucideIcon,
} from "lucide-react"
import type { View } from "./app"
import { effortMultiplier, isRanked, scoreDividers, tabs, type Goal, type Task } from "./board"
import { Landscape } from "./landscape"
import { DateLink, DatingDetail, DatingList, RelatedAction } from "./dating"

const icon = (Icon: LucideIcon) => <Icon strokeWidth={1.8} aria-hidden="true" />
const symbols = [Inbox, Clock3, CalendarClock, CircleCheck, CircleX, Flag]
const sunrise = <svg viewBox="0 0 40 36" fill="none" aria-hidden="true">
  <path fill="currentColor" d="M11 19a9 9 0 0 1 18 0z"/>
  <path stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
    d="M20 3v3m-8.5-.5 1.6 2.6M6 11l2.9 1.6M28.5 5.5l-1.6 2.6M34 11l-2.9 1.6
       M3 21q8-1 17 4 9-5 17-4M3 26q9-1 17 4 8-5 17-4"/>
</svg>

function NextStep({ text }: { text: string }) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length === 1 || !lines.every(line => /^[^:]+: \S/.test(line)))
    return <p>{text}</p>

  return <dl className="steps">{lines.map((line, index) => {
    const at = line.indexOf(": ")
    return <Fragment key={index}>
      <dt>{line.slice(0, at)}</dt>
      <dd>{line.slice(at + 2)}</dd>
    </Fragment>
  })}</dl>
}

export function Screen({ view }: { view: View }) {
  const { prefs, data, task, rows, state } = view
  const tr = view.tr
  const names = [tr("Open"), tr("Waiting"), tr("Scheduled"), tr("Done"), tr("Dismissed"), tr("Long-term")]
  const dating = state.tab === "dating"
  const tab = state.tab === "dating" ? -1 : tabs.indexOf(state.tab)
  const status = (task: Task) => names[tabs.indexOf(task.status)]
  const ranked = isRanked(state.tab)
  const goals = state.tab === "goals"
  const closed = state.tab === "done" || state.tab === "dismissed"
  const now = new Date()
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  const language = data.language.replace("_", "-") || "en"
  const short = (date: Date) => date.toLocaleDateString(language, {
    month: "short", day: "numeric", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  })
  const date = (iso: string, relative = true) => {
    const day = new Date(iso + "T12:00:00")
    if (relative && day.toDateString() === now.toDateString()) return tr("Today")
    if (relative && day.toDateString() === tomorrow.toDateString()) return tr("Tomorrow")
    return short(day)
  }
  const today = new Date(now).setHours(0, 0, 0, 0)
  const overdue = (iso: string) => new Date(iso + "T00:00:00").getTime() < today
  const dueClass = (iso: string) => new Date(iso + "T00:00:00").getTime() <= today ? "urgent" : ""
  const deadline = (row: Task) => {
    if (row.status === "done" || row.status === "dismissed") return <time>{short(new Date(row.history[0].at))}</time>
    if (row.status === "later" && row.available) {
      return <time title={tr("Available %1").replace("%1", date(row.available, false))}>
        {icon(CalendarClock)} {tr("From %1").replace("%1", date(row.available))}
      </time>
    }
    if (!row.due) return null
    return <time title={tr("Due %1").replace("%1", date(row.due, false))} className={dueClass(row.due)}>
      {icon(CalendarDays)} {overdue(row.due) ? tr("Overdue") : date(row.due)}
    </time>
  }

  function sidebar() {
    return <aside>
      <header>{sunrise}<span>Daybook</span></header>
      <nav>
        {tabs.map((key, index) => <Fragment key={key}>
          {key === "goals" && <button className="long-term" id="dating-nav" aria-current={dating}
            onClick={() => view.switchTo("dating")}>{icon(NotebookText)}<span>{tr("Dating")}</span></button>}
          <button id={"nav" + index} title={names[index] + " (" + view.groups[key].length + ")"}
          aria-label={names[index]} aria-current={tab === index} onClick={() => view.switchTo(key)}>
          {icon(symbols[index])}<span>{names[index]}</span><small>{view.groups[key].length}</small>
        </button></Fragment>)}
      </nav>
      <div className="goal-list">
        {view.groups.goals.map(goal =>
          <button className="goal-shortcut" id={"shortcut-" + encodeURIComponent(goal.id)} key={goal.id} title={goal.title}
            aria-current={goals && task === goal} onClick={() => view.follow("goals", goal.id)}>
            {marker(goal.title)}<span className="goal-name">{goal.title}</span>
          </button>
        )}
      </div>
      <div className="landscape" aria-hidden="true"><Landscape /></div>
      <footer>
        <div className="scheme" title={view.scheme.name}>
          <button id="previousScheme" title={tr("Previous color scheme (Shift+T)")} onClick={() => view.cycle(-1)}>
            {icon(ChevronLeft)}
          </button>
          <span id="schemeName">{view.scheme.name}</span>
          <button id="nextScheme" title={tr("Next color scheme (T)")} onClick={() => view.cycle(1)}>
            {icon(ChevronRight)}
          </button>
        </div>
        <button id="shortcuts" title={tr("Shortcuts") + " (?)"} onClick={() => view.toggleHelp()}>{icon(Keyboard)}</button>
      </footer>
    </aside>
  }

  function marker(goal?: string) {
    if (!goal) return null
    const color = view.groups.colors.get(goal)
    return <span className="goal-mark" title={goal} aria-hidden="true"
      style={{ color: `color-mix(in srgb, ${color} 90%, var(--ink))` }} />
  }

  function list() {
    const dividers = state.tab === "open" ? scoreDividers(view.groups.open) : undefined
    const divider = <div className="score-divider" aria-hidden="true" />
    return <section id="list" aria-label={names[tab]}>
      <div className="list-head">
        <h2>{state.tab === "open" ? tr("Up next") : goals ? tr("Long-term goals") : names[tab]}</h2>
        {!goals ? <time>{now.toLocaleDateString(language, { weekday: "short", month: "short", day: "numeric" })}</time> : null}
      </div>
      {rows.map((row, index) => <Fragment key={row.id}>
        {dividers?.has(index) && divider}
        <button id={"task" + index} className={task === row ? "task chosen" : "task"} aria-pressed={task === row}
          title={"status" in row && row.goal ? row.goal + "\n" + row.title : row.title}
          onClick={() => view.select(index)}>
          {marker("actions" in row ? row.title : row.goal)}
          {ranked ? <span className="rank">#{index + 1}</span> : null}
          {state.tab === "open" && "urgency" in row && row.urgency === 5 ? <span className="now">{tr("Now")}</span> : null}
          <span className="title">{row.title}</span>{"status" in row ? deadline(row) : null}
          {ranked && "score" in row ? <span className="points">{row.score === 1 ? tr("1 pt") : tr("%1 pts").replace("%1", String(row.score))}</span> : null}
        </button>
      </Fragment>)}
      {dividers?.has(rows.length) && divider}
      {!rows.length ? <p className="empty">{goals ? tr("No long-term goals") : tr("No tasks here")}</p> : null}
    </section>
  }

  function urgencyChange(row: Task) {
    return row.due && row.urgency > row.baseUrgency
      ? tr("The %1 deadline raises urgency from %2 to %3.")
        .replace("%1", date(row.due, false)).replace("%2", String(row.baseUrgency)).replace("%3", String(row.urgency))
      : ""
  }

  function ranking(row: Task) {
    const rank = view.place.index + 1
    const multiplier = effortMultiplier(row.effort)
    const calculation = (multiplier > 1
      ? tr("Impact %1 × urgency %2 × %3 for effort %4")
        .replace("%3", String(multiplier)).replace("%4", String(row.effort))
      : tr("Impact %1 × urgency %2"))
      .replace("%1", String(row.impact)).replace("%2", String(row.urgency))
    const factors = [
      { name: tr("Impact"), rating: row.impact, reason: row.reason },
      { name: tr("Urgency"), rating: row.urgency, reason: [row.urgencyReason, urgencyChange(row)].filter(Boolean).join(" ") },
      { name: tr("Effort"), rating: row.effort, reason: row.effortReason },
    ]
    return <section className="ranking">
      <h3 className="priority">
        {tr("Rank %1 of %2").replace("%1", String(rank)).replace("%2", String(rows.length))}
        <span title={calculation}>{row.score === 1 ? tr("1 point") : tr("%1 points").replace("%1", String(row.score))}</span>
      </h3>
      <div className="scores">
        {factors.map(({ name, rating }) => <div key={name} className="score" title={name + " " + rating + " / 5"}>
          <span>{name}</span><b>{rating}</b>
          <span className="scale" aria-hidden="true">
            {[1, 2, 3, 4, 5].map(i => <i key={i} className={rating >= i ? "filled" : ""}></i>)}
          </span>
        </div>)}
      </div>
      <div className="ranking-links">
        <button id="ranking" aria-expanded={prefs.explain} onClick={() => view.toggleReason()}>
          {tr("Why this ranking")} {icon(ChevronDown)}
        </button>
        <button id="scoring" aria-haspopup="dialog" onClick={() => view.toggleHelp("scoring")}>
          {icon(BookOpen)}{tr("Scoring guide")}
        </button>
      </div>
      {prefs.explain ? <div className="reasons">
        {factors.map(({ name, rating, reason }) => <div key={name} className="reason">
          <strong>{name} <b>{rating}/5</b></strong>
          <p>{reason}</p>
        </div>)}
      </div> : null}
    </section>
  }

  function goalEntry(goal: Goal) {
    const journal = goal.title === data.journal?.goal
    return <article className="goal">
      <div className="action">
        <h1>{marker(goal.title)}{goal.title}</h1>
        <section className="next">
          <h3>{tr("Actions")}</h3>
          {goal.actions.map(action => journal ?
            <RelatedAction key={action.id} view={view} task={action} status={status(action)} /> :
            <button key={action.id} id={"action-" + action.id} className="goal-action"
              onClick={() => view.follow(action.status, action.id)}>
              <span>{action.title}</span>
              <span className="action-state">{names[tabs.indexOf(action.status)]}</span>
              {icon(ChevronRight)}
            </button>
          )}
        </section>
        {journal && <section className="next">
          <h3>{tr("Recent dates")}</h3>
          <button id="dating-history" className="journal-link" onClick={() => view.browse("dates")}>
            {icon(NotebookText)}{tr("View all dates (%1)").replace("%1", String(view.visits.length))}{icon(ChevronRight)}
          </button>
          {view.visits.slice(0, 3).map(v => <DateLink key={v.id} view={view} visit={v} />)}
        </section>}
      </div>
    </article>
  }

  function entry(row: Task) {
    const related = view.visits.filter(v => v.tasks?.includes(row.id))
    const startNow = row.status === "later" && !row.canUndo
    const goal = row.goal
    const thread = ranked && state.threads?.get(row.id)
    const started = thread === "opened" || thread === "created"
    const issue = thread === "created" ? tr("Thread created. Could not open T3.")
      : thread === "unavailable" ? tr("T3 Code is unavailable.")
      : thread === "unconfirmed" ? tr("Could not confirm creation. Check T3 before retrying.")
      : thread === "changed" ? tr("Task changed. Check the latest details.")
      : null
    return <article>
      <div className="action">
        {goal ? <button id="goal-link" onClick={() => view.follow("goals", goal)}>
          {marker(goal)}{goal}{icon(ChevronRight)}
        </button> : null}
        <h1>{row.title}</h1>
        <div className="dates">
          {row.available && row.status === "later" ? <span>{icon(CalendarClock)}
            {tr("Available %1").replace("%1", date(row.available, false))}</span> : null}
          {row.due ? <span className={closed ? "" : dueClass(row.due)}>{icon(CalendarDays)}
            {(!closed && overdue(row.due) ? tr("Overdue since %1") : tr("Due %1")).replace("%1", date(row.due, false))}</span> : null}
          {row.repeatDays ? <span>{icon(Repeat2)}
            {tr("Every %1 days").replace("%1", String(row.repeatDays))}</span> : null}
        </div>
        {!closed ? <section className="next">
          <h3>{row.status === "waiting" ? tr("Waiting on") : tr("Next step")}</h3>
          <NextStep text={row.next} />
        </section> : null}
        <div className="buttons">
          <button id="primary" onClick={() => view.complete()}>{icon(startNow ? ChevronRight : closed || row.canUndo ? RotateCcw : Check)}
            {row.canUndo ? tr("Undo completion") : startNow ? tr("Start now") : closed ? tr("Reopen") : tr("Mark done")}
          </button>
          {!closed ? <button id="dismiss" onClick={() => view.dismiss()}>{icon(X)}{tr("Dismiss")}</button> : null}
          {ranked && typeof view.live.board.thread === "function" ? <button id="thread"
            disabled={thread === "pending"} onClick={() => void view.thread()}
            title={started ? tr("Open T3 thread") : tr("Ask T3 where you left off on this task")}>
            {icon(started ? MessagesSquare : MessageSquarePlus)}
            {thread === "pending" ? tr("Opening T3…") : started ? tr("Open T3 thread") : tr("Start T3 thread")}
          </button> : null}
        </div>
        {issue ? <p className="thread-error" role="alert">{issue}</p> : null}
        {related.length > 0 && <section className="next">
          <h3>{tr("Related dates")}</h3>
          {related.map(v => <DateLink key={v.id} view={view} visit={v} />)}
        </section>}
        {ranked ? ranking(row) : null}
      </div>
      <section className="history">
        <h3>{icon(History)}{tr("History")}</h3>
        <ol>
          {row.history.map((event, i) => {
            const at = new Date(event.at)
            return <li key={i}>
              <time title={at.toLocaleString(language)}>{short(at)}</time>
              <div>{event.text}<small>{event.source}</small></div>
            </li>
          })}
        </ol>
      </section>
    </article>
  }

  function scoringGuide() {
    const row = ranked && task && !("actions" in task) ? task : undefined
    const scales = [
      [tr("Catastrophic loss or risk to life"), tr("Act now to prevent or stop immediate harm"), tr("Exceptionally demanding mental work")],
      [tr("A serious loss is likely"), tr("Act soon to avoid a concrete problem"), tr("Substantial planning, focus or coordination")],
      [tr("An important but manageable setback"), tr("Waiting has a meaningful cost"), tr("Several steps requiring thought")],
      [tr("A bothersome problem"), tr("Acting sooner helps a little"), tr("Routine work, like a simple email")],
      [tr("A trivial annoyance"), tr("Waiting costs nothing"), tr("A couple of clicks")],
    ]
    return <>
      <p className="formula">{tr("Points = impact × urgency × effort multiplier")}</p>
      {row ? <div className="worked">
        <strong>{row.title}</strong>
        <b>{row.impact} × {row.urgency} × {effortMultiplier(row.effort)} = {row.score}</b>
        <p><strong>{tr("Saved urgency %1").replace("%1", String(row.baseUrgency))}</strong>{" "}
          {row.urgencyReason} {urgencyChange(row)}</p>
      </div> : null}
      <table>
        <thead><tr>
          <th>{tr("Rating")}</th><th>{tr("Impact if skipped")}</th>
          <th>{tr("Urgency if delayed")}</th><th>{tr("Effort to finish")}</th><th>{tr("Multiplier")}</th>
        </tr></thead>
        <tbody>{scales.map(([impact, urgency, effort], index) => {
          const rating = 5 - index
          return <tr key={rating}>
            <th scope="row">{rating}</th>
            <td aria-current={row?.impact === rating}>{impact}</td>
            <td aria-current={row?.urgency === rating}>{urgency}</td>
            <td aria-current={row?.effort === rating}>{effort}</td>
            <td aria-current={row?.effort === rating}>×{effortMultiplier(rating)}</td>
          </tr>
        })}</tbody>
      </table>
      <p><strong>{tr("Effort")}</strong> {tr("Count all remaining work, including preparation and revisions. Exclude time waiting on others.")}</p>
      <p><strong>{tr("Deadlines")}</strong> {tr("A due date raises urgency to at least 2 within 14 days, 3 within 7 days and 4 within 3 days or once overdue. Only a saved rating can set 5.")}</p>
      <p><strong>{tr("Rank")}</strong> {tr("Open and Waiting rank separately. Urgency 5 comes first, then all other tasks. Each group sorts by highest points, then lowest effort, then earliest deadline.")}</p>
    </>
  }

  function help() {
    const scoring = state.help === "scoring"
    const bindings = [
      ["N / E", tr("Next / previous task")], ["M / I", tr("Previous / next list")],
      [tr("Space"), tr("Complete or reopen")], ["D", tr("Dismiss")], ["R", tr("Show or hide ranking")],
      ["T / Shift+T", tr("Next / previous color scheme")],
      ["Ctrl+Z / Ctrl+Shift+Z", tr("Undo / redo")], ["?", tr("Shortcuts")], ["Q", tr("Quit")],
    ]
    return <dialog className={scoring ? "guide" : undefined} aria-labelledby="help-title" onCancel={() => { state.help = false }}>
      <header><span id="help-title">{scoring ? tr("Scoring guide") : tr("Shortcuts")}</span>
        <button id="close" title={tr("Close")} onClick={() => view.toggleHelp()}>{icon(X)}</button>
      </header>
      {scoring ? scoringGuide() :
        <dl>{bindings.map(([key, label]) => <Fragment key={key}><dt>{label}</dt><dd>{key}</dd></Fragment>)}</dl>}
    </dialog>
  }

  return <>
    {sidebar()}
    <div className="workspace">
      {data.error ? <div role="alert">{data.error}</div> : null}
      {dating && data.journalError && <div role="alert">{tr("Could not load the latest dating history.")}</div>}
      {dating && data.journalError === undefined && <div role="alert">{tr("Dating history will load on the next launch.")}</div>}
      <div className={dating ? "split journal" : "split"}>
        {dating ? <DatingList view={view} /> : list()}
        <div id="divider" role="separator" onPointerDown={(ev) => view.drag(ev)}></div>
        <div id="detail">{dating ? <DatingDetail view={view} status={status} />
          : task ? "actions" in task ? goalEntry(task) : entry(task) : null}</div>
      </div>
    </div>
    {help()}
  </>
}
