import type { Clip, Transition } from '@/types'
import { clamp } from '@/utils/math'

export interface TransitionFactors {
  opacity: number
  volume: number
  fadeToBlack: number
}

function progress(time: number, start: number, duration: number): number {
  if (duration <= 0) {
    return 1
  }
  return clamp((time - start) / duration, 0, 1)
}

function applyTransition(
  transition: Transition | null,
  amount: number,
  outgoing: boolean,
): TransitionFactors {
  if (!transition) {
    return { opacity: 1, volume: 1, fadeToBlack: 0 }
  }

  const fade = outgoing ? 1 - amount : amount

  switch (transition.type) {
    case 'fade-in':
    case 'fade-from-black':
      return { opacity: outgoing ? 1 : fade, volume: 1, fadeToBlack: 0 }
    case 'fade-out':
    case 'fade-to-black':
      return { opacity: outgoing ? fade : 1, volume: 1, fadeToBlack: 0 }
    case 'cross-dissolve':
      return { opacity: fade, volume: 1, fadeToBlack: 0 }
    case 'audio-crossfade':
      return { opacity: 1, volume: fade, fadeToBlack: 0 }
    default:
      return { opacity: 1, volume: 1, fadeToBlack: 0 }
  }
}

export function transitionFactors(clip: Clip, timelineTime: number): TransitionFactors {
  const localTime = timelineTime - clip.timelineStart
  const fromStart = clip.transitionIn
    ? applyTransition(clip.transitionIn, progress(localTime, 0, clip.transitionIn.duration), false)
    : { opacity: 1, volume: 1, fadeToBlack: 0 }
  const fromEnd = clip.transitionOut
    ? applyTransition(
        clip.transitionOut,
        progress(localTime, clip.duration - clip.transitionOut.duration, clip.transitionOut.duration),
        true,
      )
    : { opacity: 1, volume: 1, fadeToBlack: 0 }

  return {
    opacity: fromStart.opacity * fromEnd.opacity,
    volume: fromStart.volume * fromEnd.volume,
    fadeToBlack: Math.max(fromStart.fadeToBlack, fromEnd.fadeToBlack),
  }
}

export function clipContainsTime(clip: Clip, time: number): boolean {
  return time >= clip.timelineStart && time < clip.timelineStart + clip.duration
}

export function clipSpeed(clip: Pick<Clip, 'speed'>): number {
  return clip.speed > 0 ? clip.speed : 1
}

export function sourceSpan(clip: Pick<Clip, 'sourceStart' | 'sourceEnd'>): number {
  return Math.max(0, clip.sourceEnd - clip.sourceStart)
}

export function sourceTimeAt(clip: Clip, timelineTime: number): number {
  const raw = clip.sourceStart + (timelineTime - clip.timelineStart) * clipSpeed(clip)
  const max = Math.max(clip.sourceStart, clip.sourceEnd - 0.0001)
  return clamp(raw, clip.sourceStart, max)
}
