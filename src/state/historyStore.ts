import { create } from 'zustand'

export interface HistoryCommand {
  id: string
  label: string
  execute: () => void
  undo: () => void
}

interface HistoryState {
  past: HistoryCommand[]
  future: HistoryCommand[]
  canUndo: boolean
  canRedo: boolean
  execute: (command: HistoryCommand) => void
  undo: () => void
  redo: () => void
  clear: () => void
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  past: [],
  future: [],
  canUndo: false,
  canRedo: false,
  execute: (command) => {
    command.execute()
    const past = [...get().past, command]
    set({
      past,
      future: [],
      canUndo: past.length > 0,
      canRedo: false,
    })
  },
  undo: () => {
    const { past, future } = get()
    const command = past.at(-1)
    if (!command) {
      return
    }

    command.undo()
    const nextPast = past.slice(0, -1)
    const nextFuture = [command, ...future]
    set({
      past: nextPast,
      future: nextFuture,
      canUndo: nextPast.length > 0,
      canRedo: true,
    })
  },
  redo: () => {
    const { past, future } = get()
    const command = future[0]
    if (!command) {
      return
    }

    command.execute()
    const nextPast = [...past, command]
    const nextFuture = future.slice(1)
    set({
      past: nextPast,
      future: nextFuture,
      canUndo: true,
      canRedo: nextFuture.length > 0,
    })
  },
  clear: () => {
    set({
      past: [],
      future: [],
      canUndo: false,
      canRedo: false,
    })
  },
}))
