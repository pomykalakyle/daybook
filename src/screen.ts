import { html, nothing } from "lit-html"
import { unsafeSVG } from "lit-html/directives/unsafe-svg.js"
import {
  CalendarClock, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck,
  Clock3, createElement, History, Inbox, Keyboard, Repeat2, RotateCcw, X, CircleX, type IconNode,
} from "lucide"
import type { View } from "./app"
import { tabs, type Task } from "./board"
import landscape from "./landscape.svg"

const icon = (name: IconNode) => createElement(name, { "stroke-width": 1.8, "aria-hidden": "true" })
const symbols = [Inbox, Clock3, CalendarClock, CircleCheck, CircleX]
const sunrise = html`<svg viewBox="0 0 40 36" fill="none" aria-hidden="true">
  <path fill="currentColor" d="M11 19a9 9 0 0 1 18 0z"/>
  <path stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
    d="M20 3v3m-8.5-.5 1.6 2.6M6 11l2.9 1.6M28.5 5.5l-1.6 2.6M34 11l-2.9 1.6
       M3 21q8-1 17 4 9-5 17-4M3 26q9-1 17 4 8-5 17-4"/>
</svg>`

export function screen(view: View) {
  const { prefs, data, task, rows, state } = view
  const tr = (text: string) => data.labels[text] ?? text
  const names = [tr("Open"), tr("Waiting"), tr("Later"), tr("Done"), tr("Dismissed")]
  const tab = tabs.indexOf(state.tab)
  const ranked = tab === 0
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
    if (tab >= 3) return html`<time>${short(new Date(row.history[0].at))}</time>`
    if (tab === 2 && row.available) {
      return html`<time title=${tr("Available %1").replace("%1", date(row.available, false))}>
        ${icon(CalendarClock)} ${tr("From %1").replace("%1", date(row.available))}
      </time>`
    }
    if (!row.due) return nothing
    return html`<time title=${tr("Due %1").replace("%1", date(row.due, false))} class=${dueClass(row.due)}>
      ${icon(CalendarDays)} ${overdue(row.due) ? tr("Overdue") : date(row.due)}
    </time>`
  }

  function sidebar() {
    return html`<aside>
      <header>${sunrise}<span>Daybook</span></header>
      <nav>
        ${tabs.map((key, index) => html`<button id="nav${index}" title="${names[index]} (${view.groups[key].length})"
          aria-label=${names[index]} aria-current=${String(tab === index)} @click=${() => view.switchTo(key)}>
          ${icon(symbols[index])}<span>${names[index]}</span><small>${view.groups[key].length}</small>
        </button>`)}
      </nav>
      <div class="landscape" aria-hidden="true">${unsafeSVG(landscape)}</div>
      <footer>
        <div class="scheme" title=${view.scheme.name}>
          <button id="previousScheme" title=${tr("Previous color scheme (Shift+T)")} @click=${() => view.cycle(-1)}>
            ${icon(ChevronLeft)}
          </button>
          <span id="schemeName">${view.scheme.name}</span>
          <button id="nextScheme" title=${tr("Next color scheme (T)")} @click=${() => view.cycle(1)}>
            ${icon(ChevronRight)}
          </button>
        </div>
        <button id="shortcuts" title="${tr("Shortcuts")} (?)" @click=${() => view.toggleHelp()}>${icon(Keyboard)}</button>
      </footer>
    </aside>`
  }

  function list() {
    return html`<section id="list" aria-label=${names[tab]}>
      <div class="list-head">
        <h2>${ranked ? tr("Up next") : names[tab]}</h2>
        <time>${now.toLocaleDateString(language, { weekday: "short", month: "short", day: "numeric" })}</time>
      </div>
      ${rows.map((row, index) => html`
        <button id="task${index}" class="task ${task === row ? "chosen" : ""}" aria-pressed=${task === row}
          title=${row.title} @click=${() => view.select(index)}>
          ${ranked ? html`<span class="rank">${index + 1}</span>` : nothing}
          <span class="title">${row.title}</span>${deadline(row)}
        </button>
      `)}
      ${!rows.length ? html`<p class="empty">${tr("No tasks here")}</p>` : nothing}
    </section>`
  }

  function ranking(row: Task) {
    const values = [[tr("Impact"), row.impact], [tr("Urgency"), row.urgency], [tr("Effort"), row.effort]] as const
    const raised = tr("The deadline raised urgency from %1 to %2.")
      .replace("%1", String(row.baseUrgency)).replace("%2", String(row.urgency))
    return html`<section class="ranking">
      <div class="scores">
        ${values.map(([name, value]) => html`<div class="score" title="${name} ${value} / 5">
          <span>${name}</span><b>${value}</b>
          <span class="scale" aria-hidden="true">
            ${[1, 2, 3, 4, 5].map(i => html`<i class=${value >= i ? "filled" : ""}></i>`)}
          </span>
        </div>`)}
      </div>
      <button id="ranking" aria-expanded=${prefs.explain} @click=${() => view.toggleReason()}>
        ${tr("Why this ranking")} ${icon(ChevronDown)}
      </button>
      ${prefs.explain ? html`<p class="reason">${row.reason} ${row.urgency > row.baseUrgency ? raised : ""}</p>` : nothing}
    </section>`
  }

  function entry(row: Task) {
    const reopen = tab >= 2 || row.canUndo
    return html`<article>
      <div class="action">
        <h1>${row.title}</h1>
        <div class="dates">
          ${row.available && tab === 2 ? html`<span>${icon(CalendarClock)}
            ${tr("Available %1").replace("%1", date(row.available, false))}</span>` : nothing}
          ${row.due ? html`<span class=${tab < 3 ? dueClass(row.due) : ""}>${icon(CalendarDays)}
            ${(tab < 3 && overdue(row.due) ? tr("Overdue since %1") : tr("Due %1")).replace("%1", date(row.due, false))}</span>` : nothing}
          ${row.repeatDays ? html`<span>${icon(Repeat2)}
            ${tr("Every %1 days").replace("%1", String(row.repeatDays))}</span>` : nothing}
        </div>
        ${tab < 3 ? html`<section class="next">
          <h3>${tab === 1 ? tr("Waiting on") : tr("Next step")}</h3>
          <p>${row.next}</p>
        </section>` : nothing}
        <div class="buttons">
          <button id="primary" @click=${() => view.complete()}>${icon(reopen ? RotateCcw : Check)}
            ${row.canUndo ? tr("Undo completion") : reopen ? tr("Reopen") : tr("Mark done")}
          </button>
          ${tab < 3 ? html`<button id="dismiss" @click=${() => view.dismiss()}>${icon(X)}${tr("Dismiss")}</button>` : nothing}
        </div>
        ${ranked ? ranking(row) : nothing}
      </div>
      <section class="history">
        <h3>${icon(History)}${tr("History")}</h3>
        <ol>
          ${row.history.map(event => {
            const at = new Date(event.at)
            return html`<li>
              <time title=${at.toLocaleString(language)}>${short(at)}</time>
              <div>${event.text}<small>${event.source}</small></div>
            </li>`
          })}
        </ol>
      </section>
    </article>`
  }

  function help() {
    const bindings = [
      ["N / E", tr("Next / previous task")], ["M / I", tr("Previous / next list")],
      [tr("Space"), tr("Complete or reopen")], ["D", tr("Dismiss")], ["R", tr("Show or hide ranking")],
      ["T / Shift+T", tr("Next / previous color scheme")],
      ["Ctrl+Z / Ctrl+Shift+Z", tr("Undo / redo")], ["?", tr("Shortcuts")], ["Q", tr("Quit")],
    ]
    return html`<dialog @cancel=${() => { state.help = false }}>
      <header>${tr("Shortcuts")}
        <button id="close" title=${tr("Close")} @click=${() => view.toggleHelp()}>${icon(X)}</button>
      </header>
      <dl>${bindings.map(([key, label]) => html`<dt>${label}</dt><dd>${key}</dd>`)}</dl>
    </dialog>`
  }

  return html`
    ${sidebar()}
    <div class="workspace">
      ${data.error ? html`<div role="alert">${data.error}</div>` : nothing}
      <div class="split">
        ${list()}
        <div id="divider" role="separator" @pointerdown=${(ev: PointerEvent) => view.drag(ev)}></div>
        <div id="detail">${task ? entry(task) : nothing}</div>
      </div>
    </div>
    ${help()}
  `
}
