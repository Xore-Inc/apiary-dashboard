// Opening one of the dashboard's own pages in a new tab (a row's "open in new
// tab", an entity's menu, a modified click). Only a path on this origin is
// opened: anything else (another origin, a protocol-relative or a script URL)
// is refused, so no value in a list or the address can send a tab elsewhere.
// A link the browser follows, not window.open: the same new tab, with the
// opener cut, from inside the click that asked for it.

/** The dashboard page at `path` (a same-origin path), or undefined. */
export function sameOriginUrl(path: string, origin: string): URL | undefined {
  let url: URL
  try {
    url = new URL(path, origin)
  } catch {
    return undefined
  }
  return url.origin === origin ? url : undefined
}

/** Open the dashboard page at `path` in a new tab; false when refused. */
export function openInNewTab(path: string): boolean {
  const url = sameOriginUrl(path, window.location.origin)
  if (!url) return false
  const link = document.createElement('a')
  link.href = url.href
  link.target = '_blank'
  link.rel = 'noopener'
  link.click()
  return true
}
