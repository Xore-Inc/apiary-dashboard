// The field that lost the focus because the page took it away (hidden or
// removed), not because the operator went elsewhere. Imported by client.tsx so
// that it listens before the page is hydrated: a page's own code may arrive
// after the server's copy of its field is gone (see useTypedText).
export const leftField: { current?: HTMLInputElement } = {}

if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusout',
    ({ target }) => {
      if (!(target instanceof HTMLInputElement)) return
      // At once: the next copy may take over in this very task.
      leftField.current = target
      queueMicrotask(() => {
        // Still in its place: the operator left it.
        if (leftField.current === target && target.getClientRects().length)
          leftField.current = undefined
      })
    },
    true,
  )
  document.addEventListener(
    'focusin',
    () => {
      leftField.current = undefined
    },
    true,
  )
  // What is typed until the next copy is there still goes into the old one,
  // which is read then. The key keeps its own effect (scrolling, a shortcut).
  document.addEventListener(
    'keydown',
    (event) => {
      const field = leftField.current
      if (!field || event.target !== document.body) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key.length !== 1) return
      const { selectionStart: from, selectionEnd: to } = field
      if (from === null || to === null) return
      field.setRangeText(event.key, from, to, 'end')
    },
    true,
  )
}
