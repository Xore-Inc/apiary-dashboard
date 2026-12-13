// The rendered width of an element, for charts drawn at real pixel sizes
// (so their text stays one size on every screen) instead of a fixed canvas
// stretched to fit. Undefined until measured: the server draws the natural
// size, scaled, and that stays until the first measurement.
//
// Measured only from the ResizeObserver, whose first callback comes after the
// browser's own layout: reading the width in a layout effect forced a layout
// inside the hydration commit, once per chart, and its state update re-rendered
// every chart in that same task (the overview's longest task, #578).
import { useEffect, useRef, useState } from 'react'

export function useMeasuredWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState<number>()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(() =>
      setWidth(el.clientWidth || undefined),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}
