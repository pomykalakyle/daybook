import { contextBridge, ipcRenderer } from "electron"
import type { Board } from "./board"

// Never pass Electron event objects or a general IPC method into the renderer.
const board: Board = {
  snapshot: () => ipcRenderer.invoke("snapshot"),
  act: (id, revision, action) => ipcRenderer.invoke("act", id, revision, action),
  thread: (id, revision) => ipcRenderer.invoke("thread", id, revision),
  save: (scheme, explain, ratio, vertical) => { void ipcRenderer.invoke("save", scheme, explain, ratio, vertical) },
  quit: () => { void ipcRenderer.invoke("quit") },
  onChange: callback => { ipcRenderer.on("changed", () => callback()) },
  onRelease: callback => { ipcRenderer.on("release", () => callback()) },
  ready: () => { void ipcRenderer.invoke("ready") },
}
contextBridge.exposeInMainWorld("board", board)
