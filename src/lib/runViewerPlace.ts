// Where the run viewer is, and how a step moves it (apiary-dashboard#612,
// #675, #689). Everything below a changed parent is dropped, so a detail is
// never shown for a process, a table or a run it does not belong to.
import type { viewerSearch } from '#/components/payloadRunsArgs'

export type ViewerPlace = Omit<ReturnType<typeof viewerSearch>, 'analyzer'>

const TABS = ['processes', 'browser', 'actions'] as const

export type ViewerStep = {
  [K in Exclude<keyof ViewerPlace, 'tab' | 'view'>]?: ViewerPlace[K] | null
} & { view?: ViewerPlace['tab'] | ViewerPlace['view'] }

/** The place after a step. `null` closes; a key left out stays, unless its
 * parent changed. `view` names a tab or a view of the bottom panel. */
export function nextPlace(current: ViewerPlace, step: ViewerStep): ViewerPlace {
  const next: ViewerPlace = { ...current }
  const drop = (...keys: Array<keyof ViewerPlace>) => {
    for (const key of keys) delete next[key]
  }
  const { view, ...rest } = step
  const tab = TABS.find((t) => t === view)
  if (tab) {
    if (tab !== (current.tab ?? 'processes')) drop('tq', 'tp', 'nav', 'visit')
    next.tab = tab
  } else if (view) {
    if (view !== current.view) drop('vq', 'vp', 'row', 'stream', 'via')
    next.view = view as ViewerPlace['view']
  }
  const changes = (key: keyof typeof rest) =>
    key in rest && (rest[key] ?? undefined) !== current[key]
  if (changes('important')) drop('tp', 'vp')
  if (changes('tq')) drop('tp')
  if (changes('vq')) drop('vp')
  if (changes('pid')) drop('behaviour', 'event')
  if (rest.pid === null) drop('detail', 'behaviour', 'event')
  if (changes('detail')) drop('behaviour', 'event')
  if (changes('behaviour')) drop('event')
  if (changes('row')) drop('stream', 'via')
  if (changes('nav')) drop('visit')
  Object.assign(next, rest)
  // What is closed, off or on its first page stays out of the address.
  for (const key of ['tp', 'vp', 'event', 'stream'] as const)
    if (next[key] === 1) delete next[key]
  for (const key of Object.keys(next) as Array<keyof ViewerPlace>)
    if (!next[key] && next[key] !== 0) delete next[key]
  return next
}
