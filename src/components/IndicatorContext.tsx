// What is known here about an address, domain or checksum, beside the value
// (#741, APIARY#4725). One read serves every indicator of the table around it,
// and it is made when the first one is opened, never on hover. The backend
// answers from local records only; nothing is sent to a source.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { Link } from '@astryxdesign/core/Link'
import { Popover } from '@astryxdesign/core/Popover'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { InformationCircleIcon } from '@heroicons/react/24/outline'
import type {
  ContextPartWire,
  ContextRowWire,
  IndicatorContextWire,
} from '#/data/contracts/evidence'
import { indicatorContextQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { browserTimeZone } from '#/lib/browserZone'
import { isEntityValue } from '#/lib/entities'

export type Indicator = { kind: string; value: string }

const KINDS = ['ip', 'domain', 'sha256']
/** As many as the backend answers at a time. */
const MOST = 100

const keyOf = ({ kind, value }: Indicator) => `${kind}:${value}`
// A comma separates the values of one request, and a NUL cannot travel.
const canAsk = ({ kind, value }: Indicator) =>
  KINDS.includes(kind) &&
  isEntityValue(value) &&
  !value.includes(',') &&
  !value.includes('\u0000')

/** What one request asks for: the opened value, then the others around it that
 * have a context, as many as one request may name. */
function requestFor(first: string, indicators: Indicator[]): string[] {
  const values = new Set([first])
  for (const indicator of indicators) {
    if (values.size === MOST) break
    if (canAsk(indicator)) values.add(keyOf(indicator))
  }
  return [...values]
}

type Batch = {
  data?: IndicatorContextWire
  error: unknown
  /** The button whose panel is open: one at a time. */
  openPanel: string | null
  open: (id: string, panel: string) => void
  close: (panel: string) => void
  retry: () => void
}
const BatchContext = createContext<Batch | null>(null)

/** Around a table: its indicators share one read. */
export function IndicatorContextBatch({
  indicators,
  onReading,
  children,
}: {
  indicators: Indicator[]
  /** Whether a panel is open. A live list holds its rows that long: the panel
   * hangs on its row and would go with it. */
  onReading?: (isReading: boolean) => void
  children: ReactNode
}) {
  // What was there when one was opened: rows that arrive later ask for
  // nothing until one of them is opened.
  const [values, setValues] = useState<string[]>([])
  const [openPanel, setOpenPanel] = useState<string | null>(null)
  const isReading = openPanel !== null
  useEffect(() => onReading?.(isReading), [onReading, isReading])
  const close = useCallback(
    (panel: string) => setOpenPanel((at) => (at === panel ? null : at)),
    [],
  )
  const { data, error, refetch } = useQuery({
    ...indicatorContextQuery(values, browserTimeZone()),
    enabled: values.length > 0,
  })
  return (
    <BatchContext
      value={{
        data,
        error,
        openPanel,
        open: (id, panel) => {
          setOpenPanel(panel)
          if (!values.includes(id)) setValues(requestFor(id, indicators))
        },
        close,
        retry: () => void refetch(),
      }}
    >
      {children}
    </BatchContext>
  )
}

/** For a live list: what it showed when a panel was opened, until it closes,
 * and the batch's `onReading`. */
export function useHeldWhileReading<T>(
  live: T,
): [T | undefined, (isReading: boolean) => void] {
  const [held, setHeld] = useState<T>()
  const now = useRef(live)
  useEffect(() => {
    now.current = live
  }, [live])
  const onReading = useCallback(
    (isReading: boolean) => setHeld(isReading ? now.current : undefined),
    [],
  )
  return [held, onReading]
}

function Part({ title, part }: { title: string; part?: ContextPartWire }) {
  if (!part || part.state === 'not_applicable') return null
  return (
    <VStack gap={0}>
      <Text type="supporting">{title}</Text>
      {part.href ? (
        <Link href={part.href}>{part.label}</Link>
      ) : (
        <Text>{part.label}</Text>
      )}
    </VStack>
  )
}

function Row({ row }: { row: ContextRowWire }) {
  return (
    <VStack gap={2}>
      <Text weight="semibold">{row.outcome_label}</Text>
      <Part title="Seen by our sensors" part={row.sightings} />
      <Part title="Alerts" part={row.alerts} />
      <Part title="Runs" part={row.runs} />
      <Part title="What sources say" part={row.opinions} />
      {row.opinions?.sources.map((source) => (
        <Text key={source.source} type="supporting">
          {`${source.source}: ${source.verdict}${source.summary ? `, ${source.summary}` : ''}`}
        </Text>
      ))}
      {row.opinions?.relevance && (
        <Text type="supporting">{row.opinions.relevance.label}</Text>
      )}
    </VStack>
  )
}

function Content({ id, batch }: { id: string; batch: Batch }) {
  if (batch.error)
    return (
      <Banner
        status="error"
        title="The context did not load"
        description={describeError(batch.error)}
        endContent={
          <Button
            label="Try again"
            size="sm"
            variant="secondary"
            onClick={batch.retry}
          />
        }
      />
    )
  if (!batch.data) return <Skeleton height={140} width={260} />
  const row = batch.data.rows.find((found) => found.inputs.includes(id))
  return row ? <Row row={row} /> : <Text>No answer for this value.</Text>
}

/** The button beside one indicator. Nothing for a kind or a value that has no
 * context, and nothing outside a batch. */
export function IndicatorContext(indicator: Indicator) {
  const batch = useContext(BatchContext)
  const panel = useId()
  const isOpen = batch?.openPanel === panel
  const close = batch?.close
  // A row that is gone closes its panel.
  useEffect(() => () => close?.(panel), [close, panel])
  if (!batch || !canAsk(indicator)) return null
  const label = `What is known here about ${indicator.value}`
  return (
    <Popover
      label={label}
      placement="below"
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (next) batch.open(keyOf(indicator), panel)
        else batch.close(panel)
      }}
      content={isOpen ? <Content id={keyOf(indicator)} batch={batch} /> : null}
    >
      <Button
        label={label}
        size="sm"
        variant="ghost"
        isIconOnly
        tooltip="What is known here"
        icon={<Icon icon={InformationCircleIcon} size="sm" />}
      />
    </Popover>
  )
}
