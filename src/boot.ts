import type { Live } from "./app"
import type { Board } from "./board"
import { start } from "./board"

declare global {
  interface Window { board: Board }
}

// Keep the data connection and in-flight actions alive across renderer updates.
const board = window.board
const data = await board.snapshot()
const live: Live = { board, data, session: start(data.preferences) }
board.onChange(async () => {
  live.data = await board.snapshot()
  live.view?.update()
})

let version = 0
async function load() {
  const current = ++version
  const url = "./ui.js?v=" + current
  const ui: typeof import("./app") = await import(url)
  if (current !== version) return
  const snapshot = await board.snapshot()
  if (current !== version) return
  const previous = live.data
  live.data = snapshot
  try {
    ui.mount(live)
  } catch (error) {
    live.data = previous
    throw error
  }
}

board.onRelease(() => void load())
await load()
board.ready()
