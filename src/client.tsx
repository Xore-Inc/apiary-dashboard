// The browser entry: TanStack Start's default (hydrate the document in a
// transition), after the page's theme has loaded. Each theme is its own
// chunk (themes/appTheme.ts); the root renders the one the server rendered,
// so it is loaded first and hydration finds it ready instead of waiting for
// it inside the root's first render.
import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
import { loadTheme } from '#/themes/appTheme'
// Listens from here on: before hydration takes the server's fields away.
import '#/lib/leftField'

function hydrate() {
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
    )
  })
}

const rendered = document
  .querySelector('[data-astryx-theme]')
  ?.getAttribute('data-astryx-theme')
// A theme that fails to load here is loaded again by the root's render.
if (rendered) loadTheme(rendered).then(hydrate, hydrate)
else hydrate()
