// Sidebar information architecture: the destinations of the canonical
// frontend-next src/lib/nav.ts @62ee45d (with epic #25's changes: Indicators,
// Watchlist, Bait credentials, Reports studio), grouped by the analyst's
// work rather than by data source, four to six to a group: watch the fleet,
// what the detectors raised, what happened, who did it, and what was kept
// or made of it. Every icon means one thing.
import {
  ArchiveBoxIcon,
  BellIcon,
  BookmarkIcon,
  BeakerIcon,
  ChartBarSquareIcon,
  ChatBubbleLeftRightIcon,
  CommandLineIcon,
  CpuChipIcon,
  DocumentIcon,
  DocumentPlusIcon,
  FingerPrintIcon,
  FlagIcon,
  GlobeAltIcon,
  HashtagIcon,
  HomeIcon,
  KeyIcon,
  ListBulletIcon,
  LockClosedIcon,
  PlayCircleIcon,
  PresentationChartLineIcon,
  ServerStackIcon,
  ShareIcon,
  ShieldExclamationIcon,
  SignalIcon,
  Square3Stack3DIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline'
import type { IconType } from '@astryxdesign/core/Icon'

export type NavItem = {
  label: string
  to: string
  icon: IconType
}

export type NavSection = {
  label: string
  items: NavItem[]
}

/** The pages that have no entry for a viewer. */
const ADMIN_PAGES = ['/auth-events', '/automation-profiles']

/** Whether a path, with or without a query, is one of those pages. */
export const isAdminPage = (path: string): boolean =>
  ADMIN_PAGES.some((page) => path.split(/[?#]/)[0].startsWith(page))

/** The sections an account is offered: what a viewer may not read has no
 * entry for them. */
export const navSectionsFor = (isAdmin: boolean): NavSection[] => [
  {
    label: 'Monitor',
    items: [
      { label: 'Overview', to: '/', icon: HomeIcon },
      { label: 'Alerts', to: '/alerts', icon: BellIcon },
      {
        label: 'Source & pipeline health',
        to: '/source-health',
        icon: SignalIcon,
      },
      { label: 'Fleet topology', to: '/topology', icon: Square3Stack3DIcon },
      { label: 'Sensor detail', to: '/sensors', icon: ServerStackIcon },
    ],
  },
  {
    label: 'Detections',
    items: [
      {
        label: 'Sigma detections',
        to: '/detections',
        icon: ShieldExclamationIcon,
      },
      { label: 'ML anomalies', to: '/ml-anomalies', icon: CpuChipIcon },
      {
        label: 'LLM analysis',
        to: '/llm-analysis',
        icon: ChatBubbleLeftRightIcon,
      },
      {
        label: 'Agent campaigns',
        to: '/agent-campaigns',
        icon: CommandLineIcon,
      },
      // Sign-ins to our own dashboard, not captured attackers.
      ...(isAdmin
        ? [
            {
              label: 'Auth-failure events',
              to: '/auth-events',
              icon: LockClosedIcon,
            },
          ]
        : []),
    ],
  },
  {
    label: 'Activity',
    items: [
      { label: 'Event explorer', to: '/events', icon: ListBulletIcon },
      { label: 'Event history', to: '/history', icon: ArchiveBoxIcon },
      { label: 'Session recordings', to: '/recordings', icon: PlayCircleIcon },
      {
        label: 'Kill-chain analytics',
        to: '/kill-chain',
        icon: PresentationChartLineIcon,
      },
    ],
  },
  {
    label: 'Attackers',
    items: [
      { label: 'Attack sources', to: '/ips', icon: GlobeAltIcon },
      { label: 'Attacker identities', to: '/attackers', icon: FingerPrintIcon },
      { label: 'Campaigns', to: '/campaigns', icon: ShareIcon },
      {
        label: 'Infrastructure clusters',
        to: '/clusters',
        icon: Squares2X2Icon,
      },
      { label: 'Indicators', to: '/iocs', icon: HashtagIcon },
      { label: 'Watchlist', to: '/watchlist', icon: BookmarkIcon },
    ],
  },
  {
    label: 'Evidence & output',
    items: [
      { label: 'Captured payloads', to: '/payloads', icon: DocumentIcon },
      { label: 'New analysis', to: '/analysis/new', icon: BeakerIcon },
      {
        label: 'Analysis results',
        to: '/payload-workbench/results',
        icon: ChartBarSquareIcon,
      },
      // Generate, History, Templates and Library are its top-bar tabs.
      {
        label: 'Reports studio',
        to: '/reports/generate',
        icon: DocumentPlusIcon,
      },
      { label: 'Canarytokens', to: '/canarytokens', icon: FlagIcon },
      { label: 'Bait credentials', to: '/credentials', icon: KeyIcon },
    ],
  },
]

/** Every section there is, for labels and headings. */
export const NAV_SECTIONS: NavSection[] = navSectionsFor(true)

// Drill-down routes with no sidebar entry of their own. First match wins.
const PAGE_PREFIXES: Array<[string, string]> = [
  ['/payloads/', 'Payload'],
  ['/sources/', 'Source IP'],
  ['/events/', 'Event'],
  ['/payload-analysis/', 'Payload'],
  ['/reports/sandbox/', 'Run report'],
  ['/reports/cape/', 'Run report'],
  ['/payload-workbench/', 'Analysis results'],
  ['/sandbox/', 'Sandbox result'],
  ['/ghidra/', 'Ghidra result'],
  ['/revdeck/', 'RevDeck result'],
  ['/cape/', 'CAPE result'],
  ['/github-analysis/', 'GitHub analysis'],
  ['/live/', 'Live workspace'],
  ['/analysis/compare/', 'Comparison'],
  ['/sessions/', 'Session'],
  ['/event/', 'Event'],
  ['/investigate/ip/', 'Source IP'],
  ['/networks/', 'Network'],
  ['/asn/', 'Autonomous system'],
  ['/campaigns/', 'Campaign'],
  ['/clusters/', 'Cluster'],
  ['/identities/', 'Attacker identity'],
  ['/investigate/cidr/', 'Network'],
  ['/investigate/cluster', 'Cluster'],
  ['/tty-replay/', 'Session recording'],
  ['/recordings/', 'Session recording'],
  ['/ioc/', 'Indicator'],
  ['/alerts/', 'Alert'],
  ['/ml-anomalies/', 'ML anomaly'],
  ['/llm-analysis/', 'LLM analysis'],
  ['/agent-campaigns/', 'Agent campaign'],
  ['/auth-events/', 'Auth failure'],
  ['/canarytokens/triggers/', 'Canarytoken trigger'],
  ['/canarytokens/', 'Canarytoken'],
  ['/credentials/', 'Bait credential'],
  ['/dead-letters/', 'Dead letter'],
  ['/problem-reports/', 'Problem report'],
  ['/reports/definitions/', 'Report definition'],
  ['/reports/generated/', 'Generated report'],
]

// Routes without a nav item that still deserve a proper label.
const PAGE_LABELS: Record<string, string> = {
  '/settings': 'Settings',
  '/admin': 'Administration',
  '/search': 'Search',
  '/reports/history': 'Report history',
  '/reports/templates': 'Report templates',
  '/reports/library': 'Report library',
  '/dead-letters': 'Ingest dead letters',
  '/commands': 'Executed commands',
  '/problem-reports': 'Problem reports',
  '/sandbox/vnc': 'Sandbox live view',
  '/revdeck': 'RevDeck',
  '/cape': 'CAPE',
  '/github-analysis': 'GitHub analysis',
}

const ALL_ITEMS = NAV_SECTIONS.flatMap((section) => section.items)

/** The sidebar entry a pathname rolls up to: detail pages highlight (and
 * breadcrumb under) their parent. */
export function navHrefFor(pathname: string): string {
  if (
    pathname.startsWith('/payload-analysis') ||
    pathname.startsWith('/payloads/')
  )
    return '/payloads'
  // Analyzer lists and their result pages all roll up to Analysis results.
  if (
    pathname.startsWith('/payload-workbench/') ||
    pathname.startsWith('/live/') ||
    pathname.startsWith('/analysis/compare/') ||
    pathname.startsWith('/sandbox/') ||
    /^\/reports\/(sandbox|cape)\//.test(pathname) ||
    pathname.startsWith('/ghidra/') ||
    /^\/(revdeck|cape|github-analysis)(\/|$)/.test(pathname)
  ) {
    return '/payload-workbench/results'
  }
  if (
    pathname.startsWith('/sessions/') ||
    pathname.startsWith('/event/') ||
    pathname.startsWith('/events/')
  )
    return '/events'
  if (pathname.startsWith('/sensors/')) return '/sensors'
  if (
    pathname.startsWith('/investigate/ip/') ||
    pathname.startsWith('/sources/')
  )
    return '/ips'
  if (
    pathname.startsWith('/investigate/cidr/') ||
    pathname.startsWith('/networks/') ||
    pathname.startsWith('/campaigns/')
  ) {
    return '/campaigns'
  }
  if (
    pathname.startsWith('/investigate/cluster') ||
    pathname.startsWith('/clusters/') ||
    pathname.startsWith('/asn/')
  ) {
    return '/clusters'
  }
  if (pathname.startsWith('/identities/')) return '/attackers'
  if (pathname.startsWith('/tty-replay/')) return '/recordings'
  // The studio's pages are tabs of its one entry.
  if (pathname === '/reports' || pathname.startsWith('/reports/'))
    return '/reports/generate'
  // Dead letters and problem reports are tabs of Source & pipeline health.
  if (/^\/(dead-letters|problem-reports)(\/|$)/.test(pathname))
    return '/source-health'
  // Indicator pages and the per-execution command list belong to the hub.
  if (
    pathname.startsWith('/ioc/') ||
    pathname === '/commands' ||
    pathname === '/investigate/lookup'
  )
    return '/iocs'
  // Any other detail page rolls up to the list it lives under.
  const list = ALL_ITEMS.map((item) => item.to)
    .filter((to) => to !== '/' && pathname.startsWith(`${to}/`))
    .sort((a, b) => b.length - a.length)
  return list.length ? list[0] : pathname
}

export function navItemFor(pathname: string): NavItem | undefined {
  const target = navHrefFor(pathname)
  for (const section of NAV_SECTIONS) {
    const hit = section.items.find((item) => item.to === target)
    if (hit) return hit
  }
  return undefined
}

/** Section label for a pathname; drives the topbar breadcrumb. */
export function sectionFor(pathname: string): string {
  const target = navHrefFor(pathname)
  for (const section of NAV_SECTIONS) {
    if (section.items.some((item) => item.to === target)) return section.label
  }
  return ''
}

/** Page label for a pathname, with prefix fallbacks for drill-downs. */
export function pageFor(pathname: string): string {
  for (const section of NAV_SECTIONS) {
    const hit = section.items.find((item) => item.to === pathname)
    if (hit) return hit.label
  }
  if (PAGE_LABELS[pathname]) return PAGE_LABELS[pathname]
  // A sensor page is named after its sensor.
  if (pathname.startsWith('/sensors/'))
    return decodeURIComponent(pathname.split('/')[2])
  for (const [prefix, label] of PAGE_PREFIXES) {
    if (pathname.startsWith(prefix)) return label
  }
  return 'Dashboard'
}
