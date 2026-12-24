// The sandbox guest's screen through noVNC (dash#305). Two callers: the old
// sandbox.vnc page (view only, the operator-configured bridge), and the
// per-run live view (APIARY#4220), which connects to this server's own
// /api/live-view relay with the run's token as a subprotocol and may be
// interactive. View only is enforced twice: the client sends no input, and
// the bridge drops keyboard, pointer and clipboard messages whatever a
// browser sends; control exists only when the backend granted it.
//
// The guest is shown whole (Fit) or pixel for pixel (1:1, #658), where Pan
// drags the picture and sends the guest nothing. That is this side's own
// view: the connection stays, and the guest is never resized.
//
// noVNC is loaded inside an effect: its own chunk, only on this page. The
// div it draws into is never one React renders children into.
import { useEffect, useRef, useState } from 'react'
import type RFB from '@novnc/novnc'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Text } from '@astryxdesign/core/Text'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { canvasWorks, domResolver, TOKENS } from '#/lib/chartTheme'

type State = 'connecting' | 'connected' | 'disconnected' | 'error'

const MESSAGES: Record<State, string> = {
  connecting: 'Connecting to the read-only bridge…',
  connected: 'Connected, view only.',
  disconnected: 'Disconnected.',
  error: 'The bridge refused the connection.',
}

export type VncView = 'fit' | 'actual' | 'pan'

type Props = {
  /** How the guest is shown; the parent keeps it over a reconnect. */
  view: VncView
  onView: (next: VncView) => void
  bridge: string
  label: string
  /** WebSocket subprotocols (the live view's `apiary-live.v1` and its token). */
  protocols?: string[]
  /** False only when the backend granted control (APIARY#4220). */
  viewOnly?: boolean
  /**
   * APIARY#4370: control was granted, but the automation drives right now and
   * the bridge holds the analyst's input until they take control: the viewer
   * must not claim "you control".
   */
  inputHeld?: boolean
  /**
   * The connection ended. `code`/`reason` are the WebSocket's own close code and
   * reason (1006 when it dropped with no close frame; 0 when it never opened).
   */
  onClosed?: (detail: { clean: boolean; reason: string; code: number }) => void
  /** The session reached the connected state (RFB handshake done). */
  onConnected?: () => void
}

const HELD =
  'Connected: the automation drives this VM; your mouse and keyboard are held until you take control.'
const CONTROL =
  "Connected: you control the guest's mouse and keyboard. Click into the screen to type."

const SCREEN_HEIGHT = 'calc(64dvh / var(--ui-zoom, 1))'

const PAN =
  'Drag to move the picture. Nothing is sent to the guest in this view.'

/** Shows the guest as asked. While the picture is dragged noVNC sends no
 * input: a drag that did not move would otherwise be a click in the guest. */
export function show(
  rfb: Pick<
    RFB,
    | 'scaleViewport'
    | 'clipViewport'
    | 'dragViewport'
    | 'viewOnly'
    | 'focusOnClick'
  >,
  view: VncView,
  viewOnly: boolean,
) {
  const pans = view === 'pan' || (view === 'actual' && viewOnly)
  rfb.scaleViewport = view === 'fit'
  rfb.clipViewport = view !== 'fit'
  rfb.dragViewport = pans
  rfb.viewOnly = viewOnly || pans
  rfb.focusOnClick = !rfb.viewOnly
}

export function VncViewer({
  view,
  onView,
  bridge,
  label,
  protocols,
  viewOnly = true,
  inputHeld = false,
  onClosed,
  onConnected,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const rfbRef = useRef<RFB | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const [state, setState] = useState<State>('connecting')
  const [message, setMessage] = useState(MESSAGES.connecting)

  useEffect(() => {
    const box = boxRef.current
    if (!box || !canvasWorks()) return
    const life = { disposed: false }
    let rfb: RFB | null = null
    // The socket is opened here, not by noVNC, to read its close code: noVNC's
    // own disconnect event only says "clean", and it reports a close from the
    // server side as clean too (APIARY#4324).
    const closed = { code: 0, reason: '' }
    setState('connecting')
    setMessage(MESSAGES.connecting)
    void (async () => {
      const { default: Client } = await import('@novnc/novnc')
      if (life.disposed) return
      try {
        const socket = protocols?.length
          ? new WebSocket(bridge, protocols)
          : new WebSocket(bridge)
        socket.addEventListener('close', (event) => {
          closed.code = event.code
          closed.reason = event.reason
        })
        rfb = new Client(box, socket, { shared: true })
      } catch (e) {
        setState('error')
        setMessage(
          `Could not open the bridge: ${e instanceof Error ? e.message : String(e)}`,
        )
        return
      }
      rfbRef.current = rfb
      show(rfb, viewRef.current, viewOnly)
      rfb.background = domResolver(box)(TOKENS.muted)
      rfb.addEventListener('connect', () => {
        setState('connected')
        setMessage(viewOnly ? MESSAGES.connected : CONTROL)
        onConnected?.()
      })
      rfb.addEventListener('disconnect', (event) => {
        const clean = Boolean(
          (event as CustomEvent<{ clean?: boolean } | null>).detail?.clean,
        )
        setState('disconnected')
        // 4403 and 4429 are refusals, and their reason is written to be read
        // (dash#814: one viewer too many).
        setMessage(
          (closed.code === 4403 || closed.code === 4429) && closed.reason
            ? closed.reason
            : clean
              ? MESSAGES.disconnected
              : 'Connection lost: the detonation may have finished, or the bridge is unreachable.',
        )
        onClosed?.({ clean, reason: closed.reason, code: closed.code })
      })
      rfb.addEventListener('credentialsrequired', () => {
        setState('error')
        setMessage(
          'This bridge asks for credentials, which a view-only console does not send.',
        )
      })
      rfb.addEventListener('securityfailure', (event) => {
        setState('error')
        setMessage(
          `Security handshake failed: ${(event as CustomEvent<{ reason?: string } | null>).detail?.reason || 'no reason given'}.`,
        )
      })
    })()
    return () => {
      life.disposed = true
      rfbRef.current = null
      rfb?.disconnect()
    }
  }, [bridge, viewOnly, protocols?.join(',')])
  useEffect(() => {
    if (rfbRef.current) show(rfbRef.current, view, viewOnly)
  }, [view, viewOnly])
  const pans = view === 'pan' || (view === 'actual' && viewOnly)

  return (
    <VStack gap={2}>
      <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
        <Text type="supporting" role="status">
          {state === 'connected' && pans
            ? PAN
            : state === 'connected' && !viewOnly && inputHeld
              ? HELD
              : message}
        </Text>
        <SegmentedControl
          label="Screen size"
          size="sm"
          value={view}
          onChange={(next) => onView(next as VncView)}
        >
          <SegmentedControlItem value="fit" label="Fit" />
          <SegmentedControlItem value="actual" label="1:1" />
          {viewOnly ? null : <SegmentedControlItem value="pan" label="Pan" />}
        </SegmentedControl>
      </HStack>
      <div
        style={{
          position: 'relative',
          // The whole guest needs its shape; a part of it, room.
          ...(view === 'fit'
            ? { aspectRatio: '16 / 10', maxHeight: SCREEN_HEIGHT }
            : { height: SCREEN_HEIGHT }),
          borderRadius: 8,
          overflow: 'hidden',
          backgroundColor: 'var(--color-background-muted)',
        }}
      >
        <div
          ref={boxRef}
          role="img"
          aria-label={label}
          data-vnc-state={state}
          data-vnc-view={view}
          data-vnc-mode={viewOnly ? 'view' : inputHeld ? 'held' : 'interact'}
          // noVNC counts in screen pixels, so the interface's own zoom on
          // large screens (styles.css) is taken back out here.
          style={{
            position: 'absolute',
            inset: 0,
            zoom: 'calc(1 / var(--ui-zoom, 1))',
          }}
        />
      </div>
    </VStack>
  )
}
