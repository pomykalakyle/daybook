# Daybook

![Daybook showing fictional studio tasks](share/daybook.png)

I kept losing track of errands and paperwork scattered across conversations and email. I wanted to tell my assistant once, then open one list to see what needed my attention and why.

Daybook is a Linux desktop app built with Electron, React and TypeScript. It uses the same local C++ task store as the command line. My assistant maintains the list through a local command line. Selecting a task shows the next step and a dated history. Waiting, deferred, completed and dismissed tasks stay out of the open ranking.

## Run locally

Use Node.js 24 or newer, npm, CMake and a C++17 compiler. The headless task store uses Qt Base 6.10 or newer. Tests use Python 3 and Xvfb. On Arch Linux install `nodejs npm base-devel cmake qt6-base python xorg-server-xvfb xorg-xauth gtk3 nss alsa-lib libxss`. The build downloads the pinned Electron runtime.

```sh
npm ci
bin/test
cmake --install build --prefix "$HOME/.local"
daybook open
```

Run the same build and install steps for updates. An open window picks up changes to the React interface, task worker, data readers and T3 integration. It keeps the selected item, pane sizes, scroll positions and undo history. Changes to the Electron runtime, window launcher, preload bridge or startup code take effect on the next launch.

The app starts empty. To try it with a temporary list, run the following in a separate shell.

```sh
export DAYBOOK_DIR="$(mktemp -d)"
daybook apply <<'JSON'
[{"id":"lease","title":"Renew the studio lease","next":"Return the signed agreement.","impact":4,"urgency":4,"effort":2,"reason":"Losing the studio would cancel booked classes.","urgencyReason":"The manager will offer the space to another tenant on Friday.","effortReason":"The terms are settled. Only the signature and email remain.","source":"Studio manager"}]
JSON
daybook open
```

## How it works

Open and Waiting each have their own ranking. Each [rating](COLLECTOR.md#rank-and-revisit) runs from 1 to 5 and needs its own explanation. Expand **Why this ranking** to see what is at stake, how long it can wait and how much work is involved.

With T3 Code running, **Start T3 thread** starts a conversation about the selected Open or Waiting task. It sends the title, goal, status, next step, due date and ten most recent history entries to T3 for a recap. **Open T3 thread** returns to the same conversation until you quit Daybook. This uses T3 Desktop’s bundled CLI and registered link handler.

To group new threads in a T3 project, put its project ID or absolute folder path on one line in `$XDG_CONFIG_HOME/daybook/t3-project` (normally `~/.config/daybook/t3-project`). Without that file, threads start under **No project**.

Tasks that require immediate action (urgency 5) come first. Within each group, higher scores come first. Start with `impact × urgency`. Double the score for effort 1 and multiply it by 1.5 for effort 2. Effort 3 through 5 keeps the base score. Lower effort breaks ties, followed by the earlier deadline. A deadline raises urgency to at least 2 within 14 days, 3 within seven days and 4 within three days. Only an explicit rating can set urgency to 5. Completing a repeating task moves it to its next window and keeps its history.

I use [collector instructions](COLLECTOR.md) with T3 Code, an existing Gmail audit and a texting assistant. The assistant reads sources, matches evidence to tasks and decides when to follow up. The React interface runs locally in a sandboxed Electron window without a web server or account credentials. The installation includes the desktop list and CLI. You supply the agent and its triggers.

`daybook list` returns JSON. Use `daybook help` for updates. The app watches for changes while open. Tasks live in `$XDG_DATA_HOME/daybook/tasks.json`, normally under `~/.local/share`. This is a private, unencrypted local file. Keep it and any command output outside the repository.

Use the arrows beside the scheme name to cycle through 12 dark color schemes. Daybook remembers the last one you used.

## Dating

**Dates** lists outings newest first. **Women** groups them by person. **Compare** puts impressions beside later outcomes. Use search to find a name, place or detail in a debrief. Linked actions are the same tasks you see on the board. Completing one leaves the journal intact.

Like the task list, the journal is maintained outside the window. Keep a private `dating.json` beside `tasks.json` in the Daybook data directory. The window watches for updates. The journal is excluded from `daybook list` and task prompts.

- Set `goal` to the exact name of the related long-term goal. Each member of `people` has an `id`, `name`, optional `context` and a `dates` array, oldest first. Array position determines date number.
- Give each outing its own `id`. Use distinct, stable lowercase IDs with letters, digits and hyphens across people and outings. Use `YYYY-MM-DD` or just `YYYY` for `day`. Omit unknown values. Set `uncertainPerson` to true if an association is tentative.
- Use `activity`, `summary`, `impression`, `outcome`, `followUp` and `nextTime` for text. Keep the impression and outcome short for comparison. Put debrief paragraphs in `notes` and related task IDs in `tasks`. Both are arrays of strings.
- The full debrief opens when you select a date. To group paragraphs, give a heading its own entry in `notes`, such as `"## The walk home"`. Other entries display as plain text.

Write updates by replacing the file atomically with a user-only file. An invalid edit leaves the last readable journal on screen with a warning.

## Keyboard

| Keys | Action |
| --- | --- |
| N / E or Down / Up | Select next / previous task |
| M / I or Left / Right | Previous / next tab |
| Space | Mark done or reopen |
| D | Dismiss |
| R | Toggle ranking explanation |
| T / Shift+T | Next / previous color scheme |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo the last completion or dismissal |
| ? | Shortcuts |
| Q | Quit |
