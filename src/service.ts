import { spawn } from "node:child_process"
import { join } from "node:path"
import { createInterface } from "node:readline"
import type { Snapshot } from "./board"
import { watchJournal } from "./journal-store"
import { openThread } from "./thread"

// Everything that talks to local data or T3 can be replaced behind the same
// preload bridge. Never expose the worker's private request channel to the UI.
export async function connect(changed: () => void, threads: Map<string, Promise<string>>) {
  const worker = spawn(join(__dirname, "../../bin/daybook"), ["--store"], { stdio: ["pipe", "pipe", "inherit"] })
  const pending: { resolve: (result: unknown) => void; reject: (error: Error) => void }[] = []
  const lines = createInterface({ input: worker.stdout })
  let stopped = false
  function stop() {
    stopped = true
    for (const item of pending.splice(0)) item.reject(new Error("Daybook store stopped"))
    if (!worker.stdin.destroyed) worker.stdin.end()
  }
  worker.once("error", stop)
  worker.stdin.on("error", stop)
  worker.once("exit", stop)
  lines.on("line", line => {
    try {
      const message = JSON.parse(line)
      if (message.changed) changed()
      else pending.shift()?.resolve(message.result)
    } catch {
      stop()
    }
  })
  const request = (method: string, args = {}) => new Promise<unknown>((resolve, reject) => {
    if (stopped) return reject(new Error("Daybook store unavailable"))
    pending.push({ resolve, reject })
    worker.stdin.write(JSON.stringify({ ...args, method }) + "\n")
  })

  // A damaged replacement must not hang the window or evict a working service.
  const deadline = setTimeout(() => { stop(); worker.kill() }, 5000)
  try {
    const initial = await request("snapshot") as Snapshot
    if (!Array.isArray(initial?.tasks)) throw new Error("Invalid Daybook snapshot")
    const journal = await watchJournal(changed)
    return {
      async snapshot() {
        return { ...await request("snapshot") as Snapshot, ...journal.snapshot() }
      },
      refresh: () => request("refresh"),
      checkpoint: () => request("checkpoint"),
      resume: (undo: unknown) => request("resume", { undo }),
      act: (id: unknown, revision: unknown, action: unknown) => request("act", { id, revision, action }),
      save: (schemeName: unknown, explain: unknown, ratio: unknown, vertical: unknown) =>
        request("save", { schemeName, explain, ratio, vertical }),
      async thread(id: unknown, revision: unknown) {
        await request("refresh")
        const { tasks, error } = await request("snapshot") as Snapshot
        const task = tasks.find(t => t.id === id && t.revision === revision)
        if (error || !task || (task.status !== "open" && task.status !== "waiting")) return "changed"
        return openThread(task, threads)
      },
      close() { journal.close(); stop() },
    }
  } catch (error) {
    stop()
    throw error
  } finally {
    clearTimeout(deadline)
  }
}

export type Service = Awaited<ReturnType<typeof connect>>
