// One node graph on cytoscape (dash#305), as the old dashboard drew its
// attacker and call graphs. The server renders an empty box; on the client
// this loads cytoscape (its own chunk), lays the model out, and styles it
// from the theme's resolved colours, restyling in place when the theme
// changes. Drag pans, the wheel zooms, nodes drag.
//
// A graph too large for its card is fitted without labels (#314): the line
// under it names the node the pointer or the keyboard is on, and the reader's
// own zoom stays until Fit.
//
// The canvas is no use to a keyboard or a screen reader, so every node is
// also a link or button in a list beside it, which shows itself when a
// keyboard reaches it. The div cytoscape draws into is never one React
// renders children into.
import { useEffect, useRef, useState } from 'react'
import type { Core, NodeSingular, StylesheetJson } from 'cytoscape'
import { Button } from '@astryxdesign/core/Button'
import { Link } from '@astryxdesign/core/Link'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { canvasWorks, domResolver, onThemeChange } from '#/lib/chartTheme'
import type { ChartTheme } from '#/lib/chartTheme'
import { LABEL_ZOOM } from '#/lib/graphModels'
import type { GraphLink, GraphModel } from '#/lib/graphModels'
import { usePreferences } from '#/lib/prefs'

const HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const

/** The graph's nodes for a keyboard: hidden until one of them has focus,
 * then a row under the graph. */
function GraphLinks({
  label,
  links,
  onActivate,
  onReach,
}: {
  label: string
  links: GraphLink[]
  onActivate?: (id: string) => void
  /** The keyboard is on this node's link, or on none. */
  onReach: (id: string | null) => void
}) {
  const [focused, setFocused] = useState(false)
  return (
    <nav
      aria-label={label}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return
        setFocused(false)
        onReach(null)
      }}
      style={focused ? undefined : HIDDEN}
    >
      <HStack gap={2} wrap="wrap">
        {links.map((link) =>
          link.href ? (
            <Link
              key={link.id}
              href={link.href}
              onFocus={() => onReach(link.id)}
            >
              <Text type="supporting">{link.label}</Text>
            </Link>
          ) : (
            <Button
              key={link.id}
              label={link.label}
              size="sm"
              // A toggle that is off has no fill; a plain action stays filled.
              variant={link.pressed === false ? 'ghost' : 'secondary'}
              aria-pressed={link.pressed}
              onClick={() => onActivate?.(link.id)}
              onFocus={() => onReach(link.id)}
            />
          ),
        )}
      </HStack>
    </nav>
  )
}

/** The whole graph in its card, never blown up past 1.25x: a small graph
 * stays its size. */
function fit(g: Core) {
  g.fit(undefined, 24)
  if (g.zoom() > 1.25) {
    g.zoom(1.25)
    g.center()
  }
}

export function CytoscapeGraph({
  model,
  stylesheet,
  height,
  label,
  onNodeTap,
  decorate,
}: {
  model: GraphModel
  /** The stylesheet from the resolved theme. */
  stylesheet: (theme: ChartTheme) => StylesheetJson
  height: number
  /** What the graph shows, for screen readers. */
  label: string
  /** A click on a node, or Enter on its button in the list. */
  onNodeTap?: (id: string, node?: NodeSingular) => void
  /** Classes from state (selection, filter), applied after each change. */
  decorate?: (cy: Core) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const reduced = usePreferences()?.motion === 'on'
  const latest = useRef({ stylesheet, onNodeTap, decorate, reduced })
  latest.current = { stylesheet, onNodeTap, decorate, reduced }
  const [cy, setCy] = useState<Core | null>(null)
  const [at, setAt] = useState<string | null>(null)
  // Where the reader zoomed or panned to, over a resize and new data.
  const [own, setOwn] = useState(false)
  const view = useRef<{ zoom: number; pan: { x: number; y: number } } | null>(
    null,
  )

  useEffect(() => {
    const box = boxRef.current
    const host = hostRef.current
    if (!box || !host || !canvasWorks()) return
    const life = { disposed: false }
    let instance: Core | null = null
    let unsubscribe = () => {}
    let observer: ResizeObserver | null = null
    const theme = (): ChartTheme => ({
      c: domResolver(host),
      fontFamily: getComputedStyle(host).fontFamily,
      animate: !latest.current.reduced,
    })
    void (async () => {
      const cytoscape = (await import('cytoscape')).default
      if (life.disposed) return
      const g = cytoscape({
        container: box,
        elements: model.elements,
        style: latest.current.stylesheet(theme()),
        layout: model.layout,
        minZoom: 0.25,
        maxZoom: 4,
        boxSelectionEnabled: false,
      })
      instance = g
      const label = () =>
        g.nodes().toggleClass('unlabelled', g.zoom() < LABEL_ZOOM)
      g.on('zoom', label)
      const kept = view.current
      if (kept) g.viewport(kept)
      label()
      g.on('scrollzoom dragpan pinchzoom', () => {
        view.current = { zoom: g.zoom(), pan: { ...g.pan() } }
        setOwn(true)
      })
      g.on('tap', 'node', (e) =>
        latest.current.onNodeTap?.(e.target.id(), e.target as NodeSingular),
      )
      g.on('mouseover', 'node', (e) => {
        const node = e.target as NodeSingular
        node.addClass('hover')
        setAt(node.id())
        node.connectedEdges().addClass('hover')
        box.style.cursor = latest.current.onNodeTap ? 'pointer' : ''
      })
      g.on('mouseout', 'node', (e) => {
        const node = e.target as NodeSingular
        node.removeClass('hover')
        setAt(null)
        node.connectedEdges().removeClass('hover')
        box.style.cursor = ''
      })
      // The card settles at its width after the graph is built, and changes
      // it with the window: keep the graph fitted until the reader moves it.
      observer = new ResizeObserver(() => {
        g.resize()
        if (!view.current) fit(g)
      })
      observer.observe(box)
      unsubscribe = onThemeChange(() =>
        g.style().fromJson(latest.current.stylesheet(theme())).update(),
      )
      setCy(g)
    })()
    return () => {
      life.disposed = true
      observer?.disconnect()
      unsubscribe()
      instance?.destroy()
      setCy(null)
    }
    // The links (the keyboard list) may change without a new layout.
  }, [model.elements, model.layout])

  useEffect(() => {
    if (cy) decorate?.(cy)
  }, [cy, decorate])

  // The node a keyboard is on lights up in the picture, brought into view.
  const reach = (id: string | null) => {
    setAt(id)
    if (!cy) return
    cy.elements('.hover').removeClass('hover')
    if (id === null) return
    const node = cy.getElementById(id)
    node.addClass('hover')
    node.connectedEdges().addClass('hover')
    const box = node.renderedBoundingBox({ includeLabels: false })
    if (box.x1 < 0 || box.y1 < 0 || box.x2 > cy.width() || box.y2 > cy.height())
      cy.center(node)
  }
  const current = model.links.find((l) => l.id === at)

  return (
    <VStack gap={1}>
      <div ref={hostRef} style={{ position: 'relative', height }}>
        <div
          ref={boxRef}
          role="img"
          aria-label={label}
          style={{ position: 'absolute', inset: 0 }}
        />
      </div>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Text type="supporting" maxLines={1}>
          {current?.label ?? 'Point at a node, or tab to it, for its name.'}
        </Text>
        <Button
          label="Fit"
          size="sm"
          variant="ghost"
          isDisabled={!own}
          onClick={() => {
            view.current = null
            setOwn(false)
            if (cy) fit(cy)
          }}
        />
      </HStack>
      <GraphLinks
        label={`${label}: every node`}
        links={model.links}
        onActivate={(id) => onNodeTap?.(id)}
        onReach={reach}
      />
    </VStack>
  )
}
