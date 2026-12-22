import { describe, expect, it } from 'vitest'
import { show } from './VncViewer'
import type { VncView } from './VncViewer'

const shown = (view: VncView, viewOnly: boolean) => {
  const rfb = {
    scaleViewport: false,
    clipViewport: false,
    dragViewport: false,
    viewOnly: false,
    focusOnClick: false,
  }
  show(rfb, view, viewOnly)
  return rfb
}

describe('the guest screen (#658)', () => {
  it('fits the whole guest and keeps control', () => {
    expect(shown('fit', false)).toEqual({
      scaleViewport: true,
      clipViewport: false,
      dragViewport: false,
      viewOnly: false,
      focusOnClick: true,
    })
  })

  it('shows 1:1 with control, and a drag stays the guest’s', () => {
    const rfb = shown('actual', false)
    expect(rfb).toMatchObject({ scaleViewport: false, clipViewport: true })
    expect(rfb).toMatchObject({ dragViewport: false, viewOnly: false })
  })

  it('sends the guest nothing while panning', () => {
    expect(shown('pan', false)).toMatchObject({
      dragViewport: true,
      viewOnly: true,
      focusOnClick: false,
    })
  })

  it('never gives a view-only session control, and lets it pan at 1:1', () => {
    for (const view of ['fit', 'actual', 'pan'] as const)
      expect(shown(view, true).viewOnly).toBe(true)
    expect(shown('actual', true).dragViewport).toBe(true)
  })
})
