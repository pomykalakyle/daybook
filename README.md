# Daybook

![Daybook showing fictional studio tasks](share/daybook.png)

I kept losing track of errands and paperwork scattered across conversations and email. I wanted to tell my assistant once, then open one list to see what needed my attention and why.

Daybook is a Linux desktop app with a TypeScript web interface and a local C++ task store. My assistant maintains the list through a local command line. Selecting a task shows the next step and a dated history. Waiting, deferred, completed and dismissed tasks stay out of the open ranking.

## Run locally

Install Node.js 24 or newer, npm, CMake, a C++17 compiler, Qt 6.10 or newer with WebEngine Widgets, WebChannel, SVG and Test, and Python 3. On Arch Linux the packages are `nodejs npm base-devel cmake qt6-base qt6-webengine qt6-webchannel qt6-svg python`.

```sh
npm ci
bin/test
cmake --install build --prefix "$HOME/.local"
daybook open
```

Run the same build and install steps for updates. An open window picks up the TypeScript, CSS and illustration together, keeping the selected task, pane sizes, scroll positions and undo history. Changes to the native host or store take effect on the next launch.

The app starts empty. To try it with a temporary list, run the following in a separate shell.

```sh
export DAYBOOK_DIR="$(mktemp -d)"
daybook apply <<'JSON'
[{"id":"lease","title":"Renew the studio lease","next":"Return the signed agreement.","impact":5,"urgency":4,"effort":2,"reason":"The studio needs the space for classes.","source":"Studio manager"}]
JSON
daybook open
```

## How it works

Each rating runs from 1 to 5. Open tasks sort by `5 × impact + 3 × urgency - effort`, with earlier deadlines breaking ties. Urgency rises to at least 2 at 14 days, 3 at seven, 4 at three and 5 at one day or less. Completing a repeating task moves the same task to its next window and keeps its history.

I use [collector instructions](COLLECTOR.md) with T3 Code, an existing Gmail audit and a texting assistant. The assistant reads sources, matches evidence to tasks and decides when to follow up. The interface runs locally in Qt WebEngine without a web server or account credentials. The installation includes the desktop list and CLI. You supply the agent and its triggers.

`daybook list` returns JSON. Use `daybook help` for updates. The app watches for changes while open. Tasks live in `$XDG_DATA_HOME/daybook/tasks.json`, normally under `~/.local/share`. This is a private, unencrypted local file. Keep it and any command output outside the repository.

Use the arrows beside the scheme name to cycle through 12 dark color schemes. Daybook remembers the last one you used.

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
