// @vitest-environment jsdom
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  CLICK_TTL_MS,
  EARLY_CLICK_SCRIPT,
  releaseEarlyClick,
  releaseWhenReady,
  replayTarget,
  replayable,
} from './earlyClick'
import type { EarlyClick } from './earlyClick'

const button = (html: string) => {
  const box = document.createElement('div')
  box.innerHTML = html
  document.body.append(box)
  return box.querySelector('button')!
}
const flags = () => window as unknown as Record<string, unknown>

beforeEach(() => {
  // jsdom lays nothing out: a control counts as shown.
  Element.prototype.getClientRects = () => ({ length: 1 }) as DOMRectList
})
afterEach(() => {
  delete flags().__APIARY_EARLY_CLICK__
  delete flags().__APIARY_READY__
  document.body.replaceChildren()
  vi.useRealTimers()
})

describe('replayable', () => {
  it.each([
    '<button aria-haspopup="menu">More</button>',
    '<button aria-expanded="false">Details</button>',
    '<button role="tab">Network</button>',
    '<button type="button" data-replay>Investigations</button>',
  ])('presses what only opens or shows: %s', (html) => {
    expect(replayable(button(html))).toBe(true)
  })

  it.each([
    '<button type="button">Acknowledge all</button>',
    '<button type="button">Delete</button>',
    '<button role="switch" aria-expanded="false">Live</button>',
    '<form><button data-replay>Send</button></form>',
    '<button data-replay disabled>Search</button>',
    '<button data-replay aria-disabled="true">Search</button>',
  ])('never presses anything else: %s', (html) => {
    expect(replayable(button(html))).toBe(false)
  })
})

describe('replayTarget', () => {
  const taken = (html: string): EarlyClick => {
    const control = button(html)
    return { control, peers: [control], at: 1000, url: 'u' }
  }
  const html = '<button data-replay>Investigations</button>'

  it('finds the copy that replaced the clicked control', () => {
    const click = taken(html)
    document.body.replaceChildren()
    const copy = button(html)
    expect(replayTarget(click, 2000, 'u', [copy])).toBe(copy)
  })

  it('drops a click that is old, or for another address, name or target', () => {
    const click = taken(html)
    const same = click.control
    expect(replayTarget(click, 1001 + CLICK_TTL_MS, 'u', [same])).toBeNull()
    expect(replayTarget(click, 2000, 'v', [same])).toBeNull()
    for (const other of [
      '<button data-replay>Saved: logins</button>',
      '<button data-replay aria-haspopup="dialog">Investigations</button>',
    ])
      expect(replayTarget(click, 2000, 'u', [button(other)])).toBeNull()
  })

  it('drops a click on one of several controls that read alike', () => {
    const click = taken(html)
    const twin = button(html)
    expect(replayTarget(click, 2000, 'u', [click.control, twin])).toBeNull()
    const two = { ...click, peers: [click.control, twin] }
    expect(replayTarget(two, 2000, 'u', [twin])).toBeNull()
  })
})

describe('the inline script', () => {
  beforeAll(() => {
    new Function(EARLY_CLICK_SCRIPT)()
  })

  it('keeps the click from the page, then presses it once', () => {
    const control = button('<button data-replay>Investigations</button>')
    const pressed = vi.fn()
    control.addEventListener('click', pressed)
    control.click()
    control.click()
    expect(pressed).not.toHaveBeenCalled()
    expect(control.getAttribute('aria-busy')).toBe('true')
    releaseEarlyClick()
    expect(pressed).toHaveBeenCalledTimes(1)
    expect(control.hasAttribute('aria-busy')).toBe(false)
    releaseEarlyClick()
    expect(pressed).toHaveBeenCalledTimes(1)
    control.click()
    expect(pressed).toHaveBeenCalledTimes(2)
  })
})

describe('a press the page is redrawn under', () => {
  const at = (on: Element, type: string, x = 5) =>
    on.dispatchEvent(
      new MouseEvent(type, { bubbles: true, clientX: x, clientY: 5 }),
    )
  const html = '<button data-replay>Investigations</button>'

  beforeEach(() => new Function(EARLY_CLICK_SCRIPT)())

  it('counts when the control was replaced and the click hit no control', () => {
    const control = button(html)
    at(control, 'pointerdown')
    document.body.replaceChildren()
    const copy = button(html)
    const pressed = vi.fn()
    copy.addEventListener('click', pressed)
    at(document.body, 'click')
    releaseEarlyClick()
    expect(pressed).toHaveBeenCalledTimes(1)
  })

  it('counts when the control was moved and the click hit its container', () => {
    const control = button(html)
    const pressed = vi.fn()
    control.addEventListener('click', pressed)
    at(control, 'pointerdown')
    document.body.append(control.parentElement!)
    at(document.body, 'click')
    releaseEarlyClick()
    expect(pressed).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the pointer moved away', () => document.body, 80],
    ['the click was elsewhere', () => button('<button>Other</button>'), 5],
  ])('does not count when %s', (_, target, x) => {
    const control = button(html)
    const pressed = vi.fn()
    control.addEventListener('click', pressed)
    at(control, 'pointerdown')
    at(target(), 'click', x)
    releaseEarlyClick()
    expect(pressed).not.toHaveBeenCalled()
  })
})

describe('releaseWhenReady', () => {
  it('waits for the route to load', () => {
    vi.useFakeTimers()
    const router = {
      state: { status: 'pending', isLoading: true, matches: [] },
    }
    releaseWhenReady(router)
    vi.advanceTimersByTime(1000)
    expect(flags().__APIARY_READY__).toBeUndefined()
    router.state = { status: 'idle', isLoading: false, matches: [] }
    vi.advanceTimersByTime(100)
    expect(flags().__APIARY_READY__).toBe(true)
  })
})
