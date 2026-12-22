// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { leftField } from './leftField'

const rects = (n: number) => () => ({ length: n }) as DOMRectList
function focused(value: string) {
  const field = document.createElement('input')
  document.body.append(field)
  field.value = value
  field.focus()
  field.setSelectionRange(1, 1)
  return field
}
const key = (name: string, init: KeyboardEventInit = {}) =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, ...init }),
  )
afterEach(() => {
  leftField.current = undefined
  document.body.replaceChildren()
})

it('collects what is typed after the page took the field away', async () => {
  const field = focused('ac')
  // Gone by the time the event is over, as in a browser that removes it.
  field.getClientRects = rects(0)
  field.blur()
  await Promise.resolve()
  expect(leftField.current).toBe(field)
  // Not prevented: the page's own shortcuts and scrolling go on.
  expect(key('b')).toBe(true)
  key('Enter')
  key('v', { ctrlKey: true })
  expect(field.value).toBe('abc')
  expect(field.selectionStart).toBe(2)
})

it('leaves a field the operator left alone', async () => {
  const field = focused('ac')
  field.getClientRects = rects(1)
  field.blur()
  await Promise.resolve()
  expect(leftField.current).toBeUndefined()
  key('b')
  expect(field.value).toBe('ac')
})

it('stops once another field has the focus', async () => {
  const field = focused('ac')
  field.getClientRects = rects(0)
  field.blur()
  await Promise.resolve()
  focused('')
  expect(leftField.current).toBeUndefined()
})
