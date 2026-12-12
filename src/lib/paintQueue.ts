// Charts paint one per task, the ones on screen first (#578). Creating an
// ECharts instance measures the page and lays out its text, tens to hundreds
// of milliseconds each: a page of charts painting in one go held the main
// thread for over a second, and a click in that time waited for all of them.
// Here each paint is its own task, so input is handled between two charts;
// a chart on (or near) the screen goes first, one below the fold when the
// browser is idle. A chart asked to paint again before its turn paints once.
type Paint = () => Promise<void> | void

const waiting = new Map<Element, Paint>()
const onScreen = new WeakSet<Element>()
let observer: IntersectionObserver | null | undefined
let running = false

function watcher(): IntersectionObserver | null {
  if (observer !== undefined) return observer
  observer =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries)
              if (entry.isIntersecting) onScreen.add(entry.target)
              else onScreen.delete(entry.target)
            pump()
          },
          { rootMargin: '200px' },
        )
      : null
  return observer
}

/** The next chart to paint: one on screen, else (when idle) any. */
function next(idle: boolean): Element | undefined {
  for (const element of waiting.keys())
    if (onScreen.has(element) || !element.isConnected) return element
  return idle ? waiting.keys().next().value : undefined
}

function pump() {
  if (running || waiting.size === 0) return
  running = true
  setTimeout(() => void turn(false), 0)
}

async function turn(idle: boolean) {
  const element = next(idle)
  if (element === undefined) {
    // Nothing on screen waits: the rest paint when the browser is idle.
    const later = (cb: () => void) =>
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(cb, { timeout: 1500 })
        : setTimeout(cb, 200)
    later(() => void turn(true))
    return
  }
  const paint = waiting.get(element)!
  waiting.delete(element)
  try {
    if (element.isConnected) await paint()
  } finally {
    running = false
    pump()
  }
}

/** Paints `element`'s chart in its turn; the latest `paint` asked wins.
 * Returns the cancel, for an unmount. */
export function schedulePaint(element: Element, paint: Paint): () => void {
  const io = watcher()
  if (io === null) {
    // No observer (the unit tests' DOM): paint now.
    void paint()
    return () => {}
  }
  if (!waiting.has(element)) io.observe(element)
  waiting.set(element, paint)
  pump()
  return () => {
    waiting.delete(element)
    io.unobserve(element)
    onScreen.delete(element)
  }
}
