import { useEffect, useRef, useState } from 'react'

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

/** Saves a value that keeps changing: `push` sends the newest one after a
 * short pause. Leaving the page sends what is still waiting, so a change is
 * never dropped, and only the newest change reports how its save went (#693).
 * `onFailed` also runs when the page is gone by then. */
export function useDebouncedSave<T>(
  save: (value: T) => Promise<unknown>,
  onFailed: () => void,
  wait = 400,
) {
  const [state, setState] = useState<SaveState>('idle')
  const newest = useRef<T>(undefined)
  const waiting = useRef<{
    timer: ReturnType<typeof setTimeout>
    send: () => void
  }>(undefined)
  useEffect(() => () => waiting.current?.send(), [])

  const push = (value: T) => {
    newest.current = value
    setState('saving')
    const send = () => {
      clearTimeout(waiting.current?.timer)
      waiting.current = undefined
      save(value).then(
        () => {
          if (newest.current === value) setState('saved')
        },
        () => {
          if (newest.current !== value) return
          setState('failed')
          onFailed()
        },
      )
    }
    clearTimeout(waiting.current?.timer)
    waiting.current = { timer: setTimeout(send, wait), send }
  }
  return { state, push }
}
