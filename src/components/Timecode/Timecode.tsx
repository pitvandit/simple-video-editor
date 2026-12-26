import { secondsToTimecode } from '@/utils/time'
import styles from './Timecode.module.scss'

interface TimecodeProps {
  seconds: number
  fps: number
}

export function Timecode({ seconds, fps }: TimecodeProps) {
  return <span className={styles.timecode}>{secondsToTimecode(seconds, fps)}</span>
}
