// Whether a region has room for two panes: measured on the region itself, so
// the sidebar, the zoom and a phone all count (#675, #677). The server and
// the first render take the wide layout; the measure lands before the paint.
import { useLayoutEffect, useRef, useState } from 'react'

export function useWide<T extends HTMLElement = HTMLDivElement>(min: number) {
  const ref = useRef<T>(null)
  const [wide, setWide] = useState(true)
  useLayoutEffect(() => {
    const region = ref.current
    if (!region) return
    const measure = () => setWide(region.clientWidth >= min)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    return () => observer.disconnect()
  }, [min])
  return [ref, wide] as const
}
