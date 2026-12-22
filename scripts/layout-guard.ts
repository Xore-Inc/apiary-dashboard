// The layout rule (DESIGN.md "Do's and Don'ts", AGENTS.md; dash#690): Astryx
// components and theme tokens lay out the app. This guard counts what goes
// around them in every component and route:
//
//   - raw layout wrappers: <div>, <span>, <section>, <main>, <aside>,
//     <header>, <footer>;
//   - a second set of controls: <button>, <input>, <select>, <textarea>,
//     <dialog>, <table>, where Astryx has its own;
//   - inline styles (`style=`), and arbitrary utilities (`p-[13px]`).
//
// It reads the JSX, not the text, so a comment, a string or a type never
// counts. scripts/layout-allowlist.json holds the counts from when the rule
// landed and may only shrink, like the computation allowlist: the test
// (src/test/layout-guard.test.ts) holds the code to it, CI holds it to the
// base branch.
//
// Some elements lay nothing out: the box a canvas, a terminal or a VNC screen
// draws into, a node that is only measured, a page of a printed document.
// Those files are named in INTEGRATIONS with the reason, and not counted.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { allowlistGrowth } from './computation-guard'

const ROOT = join(import.meta.dirname, '..')
export const LAYOUT_ALLOWLIST_PATH = 'scripts/layout-allowlist.json'

export const LAYOUT_DIRS = ['components', 'routes']

/** Files whose raw elements are another library's or a document's, not the
 * app's layout. */
export const INTEGRATIONS: Record<string, string> = {
  'components/EChart.tsx': 'the box ECharts draws into',
  'components/CytoscapeGraph.tsx': 'the box cytoscape draws into',
  'components/VncViewer.tsx': 'the box noVNC draws into',
  'components/WorldMap.tsx': 'the box Leaflet draws into',
  'components/details/Recording.tsx': 'the box xterm draws into',
  'components/ViewTabs.tsx': 'the hidden copy that is only measured',
  'components/reports/ReportPreviewPages.tsx': 'the pages of a document',
}

const RAW = new Set([
  ...['div', 'span', 'section', 'main', 'aside', 'header', 'footer'],
  ...['button', 'input', 'select', 'textarea', 'dialog', 'table'],
])

const ARBITRARY = /(?:^|\s)[\w:-]+-\[[^\]]+\]/

/** What one file has around Astryx. */
export function countLayout(text: string): number {
  const file = ts.createSourceFile(
    'x.tsx',
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TSX,
  )
  let n = 0
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (RAW.has(node.tagName.getText(file))) n += 1
      for (const p of node.attributes.properties) {
        if (!ts.isJsxAttribute(p)) continue
        const name = p.name.getText(file)
        if (name === 'style') n += 1
        if (name === 'className' && ARBITRARY.test(p.getText(file).slice(11)))
          n += 1
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return n
}

export function layoutCounts(
  files: Record<string, string>,
): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const rel of Object.keys(files).sort()) {
    if (!rel.endsWith('.tsx') || rel.endsWith('.test.tsx')) continue
    if (rel in INTEGRATIONS) continue
    const n = countLayout(files[rel])
    if (n > 0) counts[rel] = n
  }
  return counts
}

export const readLayoutAllowlist = (): Record<string, number> =>
  JSON.parse(readFileSync(join(ROOT, LAYOUT_ALLOWLIST_PATH), 'utf8'))

if (import.meta.main) {
  const at = process.argv.indexOf('--base')
  const ref = at < 0 ? undefined : process.argv[at + 1]
  if (!ref) {
    console.error('usage: bun scripts/layout-guard.ts --base <git ref>')
    process.exit(2)
  }
  let base: Record<string, number>
  try {
    base = JSON.parse(
      execFileSync('git', ['show', `${ref}:${LAYOUT_ALLOWLIST_PATH}`], {
        cwd: ROOT,
        encoding: 'utf8',
      }),
    )
  } catch {
    console.log(`${LAYOUT_ALLOWLIST_PATH} not on ${ref}: first one, accepted`)
    process.exit(0)
  }
  const grown = allowlistGrowth(base, readLayoutAllowlist(), LAYOUT_DIRS)
  if (grown.length > 0) {
    console.error(
      `::error::${LAYOUT_ALLOWLIST_PATH} may only shrink (DESIGN.md): lay out with an Astryx component or a token-backed prop instead`,
    )
    for (const line of grown) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log(`${LAYOUT_ALLOWLIST_PATH}: no growth against ${ref}`)
}
