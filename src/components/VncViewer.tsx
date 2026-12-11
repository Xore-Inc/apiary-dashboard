// The sandbox guest's screen through noVNC (dash#305). Two callers: the old
// sandbox.vnc page (view only, the operator-configured bridge), and the
// per-run live view (APIARY#4220), which connects to this server's own
// /api/live-view relay with the run's token as a subprotocol and may be
// interactive. View only is enforced twice: the client sends no input, and
// the bridge drops keyboard, pointer and clipboard messages whatever a
// browser sends; control exists only when the backend granted it.
//
// noVNC is loaded inside an effect: its own chunk, only on this page. The
// div it draws into is never one React renders children into.
import { useEffect, useRef, useState } from 'react'
import type RFB from '@novnc/novnc'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { canvasWorks, domResolver, TOKENS } from '#/lib/chartTheme'

type State = 'connecting' | 'connected' | 'disconnected' | 'error'

const MESSAGES: Record<State, string> = {
  connecting: 'Connecting to the read-only bridge…',
  connected: 'Connected, view only.',
  disconnected: 'Disconnected.',
  error: 'The bridge refused the connection.',
}

type Props = {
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

export function VncViewer({
  bridge,
  label,
  protocols,
  viewOnly = true,
  inputHeld = false,
  onClosed,
  onConnected,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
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
      rfb.viewOnly = viewOnly
      rfb.focusOnClick = !viewOnly
      rfb.scaleViewport = true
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
        setMessage(
          clean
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
      rfb?.disconnect()
    }
  }, [bridge, viewOnly, protocols?.join(',')])

  return (
    <VStack gap={2}>
      <Text type="supporting" role="status">
        {state === 'connected' && !viewOnly && inputHeld ? HELD : message}
      </Text>
      <div
        style={{
          position: 'relative',
          height: 540,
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
          data-vnc-mode={viewOnly ? 'view' : inputHeld ? 'held' : 'interact'}
          style={{ position: 'absolute', inset: 0 }}
        />
      </div>
    </VStack>
  )
}
