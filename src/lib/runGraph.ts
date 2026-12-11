// The process graph's model (APIARY #4102, phase 2, slice 4): the process tree as
// cytoscape elements, laid out breadth-first from its roots. Pure. The page draws
// it with the shared CytoscapeGraph; the SVG export is its own file (runExports.ts).
import type { GraphModel } from '#/lib/graphModels'
import type { ReportProcess } from '#/lib/runReport'
import { flattenProcesses } from '#/lib/runReport'

const short = (text: string, n: number) =>
  text.length > n ? `${text.slice(0, n - 1)}…` : text

export function processGraphModel(roots: ReportProcess[]): GraphModel {
  const all = flattenProcesses(roots)
  return {
    elements: [
      ...all.map((p) => ({
        data: {
          id: `p:${p.key}`,
          name: p.name,
          label: short(`${p.name} ${p.pid}`, 22),
        },
      })),
      ...all.flatMap((p) =>
        p.children.map((c) => ({
          data: {
            id: `e:${p.key}->${c.key}`,
            source: `p:${p.key}`,
            target: `p:${c.key}`,
          },
        })),
      ),
    ],
    links: all.map((p) => ({
      id: `p:${p.key}`,
      label: `Process ${p.name}, pid ${p.pid}, ${p.verdict}`,
      href: undefined,
    })),
    layout: {
      name: 'breadthfirst',
      directed: true,
      roots: roots.length ? roots.map((r) => `p:${r.key}`) : undefined,
      spacingFactor: 1,
      padding: 16,
      animate: false,
    },
  }
}
