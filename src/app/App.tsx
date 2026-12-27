import { useEffect, useState } from 'react'
import { EditorLayout } from './EditorLayout'
import { StartScreen } from './StartScreen'
import { UnsupportedScreen } from './UnsupportedScreen'

const MIN_APP_WIDTH = 1024

function useDesktopWidth(): boolean {
  const [wideEnough, setWideEnough] = useState(() => window.innerWidth >= MIN_APP_WIDTH)

  useEffect(() => {
    const media = window.matchMedia(`(min-width: ${MIN_APP_WIDTH}px)`)
    const update = () => setWideEnough(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return wideEnough
}

export default function App() {
  const [view, setView] = useState<'start' | 'editor'>('start')
  const desktopWidth = useDesktopWidth()

  if (!desktopWidth) {
    return <UnsupportedScreen />
  }

  if (view === 'start') {
    return <StartScreen onEnterEditor={() => setView('editor')} />
  }

  return <EditorLayout onCloseProject={() => setView('start')} />
}
