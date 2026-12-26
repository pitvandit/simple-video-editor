import { useState } from 'react'
import { EditorLayout } from './EditorLayout'
import { StartScreen } from './StartScreen'

export default function App() {
  const [view, setView] = useState<'start' | 'editor'>('start')

  if (view === 'start') {
    return <StartScreen onEnterEditor={() => setView('editor')} />
  }

  return <EditorLayout onCloseProject={() => setView('start')} />
}
