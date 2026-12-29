import { watch, type FSWatcher } from "node:fs"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { parseJournal, type Journal } from "./journal"

export async function watchJournal(changed: () => void) {
  const directory = process.env.DAYBOOK_DIR ||
    join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "daybook")
  const path = join(directory, "dating.json")
  let journal: Journal | undefined
  let failed = false
  let generation = 0
  async function refresh() {
    const current = ++generation
    try {
      const raw = await readFile(path, "utf8")
      if (current !== generation) return
      journal = parseJournal(raw)
      failed = false
    } catch (error) {
      if (current !== generation) return
      // Never replace a readable journal with a partial or malformed edit.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        journal = undefined
        failed = false
      } else failed = true
    }
    changed()
  }
  // Watch the directory so an atomic file replacement keeps updating the window.
  let watcher: FSWatcher | undefined
  try {
    watcher = watch(directory, (_, file) => {
      if (!file || file === "dating.json") void refresh()
    })
    watcher.on("error", () => { failed = true; changed() })
    await refresh()
  } catch {
    failed = true
  }
  return {
    snapshot: () => ({ journal, journalError: failed }),
    close: () => watcher?.close(),
  }
}
