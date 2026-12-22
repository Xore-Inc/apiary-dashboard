/**
 * The analyzer picker (addendum 6). Every analyzer we have is a row with its
 * readiness from the catalogue: ready, unavailable with the reason, not
 * applicable to this sample, included in another analyzer, or coming with an
 * issue. Only a ready row can be ticked. `compact` is Simple mode's step.
 */
import { Selector } from '@astryxdesign/core/Selector'
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { formatNumber } from '#/lib/format'
import type { AnalyzerId, AnalyzerInfo } from '#/data/types'
import type { PickerId, PickerRow } from '#/lib/runPlan'
import { statusOf } from '../../WizardDialog'
import type { RunEditorState } from './useRunDialog'

const STATE_TOKEN: Record<
  PickerRow['state'],
  { label: string; color: 'green' | 'yellow' | 'gray' | 'blue' } | undefined
> = {
  ready: undefined,
  unavailable: { label: 'unavailable', color: 'yellow' },
  'not-applicable': { label: 'not for this target', color: 'gray' },
  included: { label: 'included', color: 'blue' },
  coming: { label: 'coming', color: 'gray' },
}

const GROUPS: Array<{ id: PickerRow['group']; title: string }> = [
  { id: 'static', title: 'Static' },
  { id: 'dynamic', title: 'Dynamic' },
  { id: 'publish', title: 'Publishing' },
  { id: 'report', title: 'Reports' },
]

const ANALYZER_OF: Partial<Record<PickerId, AnalyzerId>> = {
  static: 'static',
  ghidra: 'ghidra',
  revdeck: 'revdeck',
  cape: 'cape',
  linux: 'sandbox',
  windows: 'sandbox',
}

/** What the row says: what it does when it can be chosen, why not when it cannot, and the flags that matter before ticking it. */
function RowDescription({ row }: { row: PickerRow }) {
  const token = STATE_TOKEN[row.state]
  const ready = row.state === 'ready'
  return (
    <VStack gap={1}>
      <Text type="supporting">
        {ready
          ? row.reason
            ? `${row.description} ${row.reason}`
            : row.description
          : row.reason}
      </Text>
      {(token || (ready && (row.detonates || row.publishes || row.gpu))) && (
        <HStack gap={1} wrap="wrap">
          {token && <Token size="sm" color={token.color} label={token.label} />}
          {ready && row.detonates && (
            <Token size="sm" color="red" label="runs the sample" />
          )}
          {ready && row.publishes && (
            <Token size="sm" color="orange" label="public" />
          )}
          {ready && row.gpu && (
            <Token size="sm" color="purple" label="GPU queue" />
          )}
        </HStack>
      )}
    </VStack>
  )
}

/** One checkbox row per analyzer in a group. A row ticked by the choice (static tools with Ghidra) shows ticked and locked. */
export function AnalyzerChecklist({
  d,
  groups = GROUPS,
}: {
  d: RunEditorState
  groups?: typeof GROUPS
}) {
  const toolsTicked = d.picks.includes('ghidra')
  return (
    <VStack gap={3}>
      {groups.map((group) => {
        const rows = d.rows.filter((r) => r.group === group.id)
        if (rows.length === 0) return null
        const value = rows
          .filter(
            (r) =>
              d.picks.includes(r.id) ||
              (r.id === 'statictools' && toolsTicked && r.state === 'included'),
          )
          .map((r) => r.id)
        return (
          <VStack key={group.id} gap={1}>
            <Text type="label" color="secondary">
              {group.title}
            </Text>
            <CheckboxList
              label={`${group.title} analyzers`}
              isLabelHidden
              value={value}
              onChange={(next) => {
                for (const row of rows) {
                  if (row.state !== 'ready') continue
                  const on = next.includes(row.id)
                  if (on !== d.picks.includes(row.id)) d.togglePick(row.id, on)
                }
              }}
            >
              {rows.map((row) => (
                <CheckboxListItem
                  key={row.id}
                  value={row.id}
                  label={row.label}
                  description={<RowDescription row={row} />}
                  isDisabled={row.state !== 'ready'}
                />
              ))}
            </CheckboxList>
          </VStack>
        )
      })}
    </VStack>
  )
}

/** Simple mode's "what to run": Auto by default, a saved preset, or a hand-picked set. */
export function SimpleAnalyzerStep({ d }: { d: RunEditorState }) {
  const selected = d.state.auto
    ? 'auto'
    : d.state.usePreset && d.selectedPreset
      ? `preset:${d.selectedPreset.id}`
      : 'custom'
  return (
    <VStack gap={3}>
      <Selector
        label="What to run"
        isLabelHidden
        value={selected}
        options={[
          {
            value: 'auto',
            label: 'Auto (recommended)',
            description: 'Chooses analyzers and options from the sample.',
          },
          ...d.presets.map((p) => ({
            value: `preset:${p.id}`,
            label: `Preset: ${p.name}`,
          })),
          { value: 'custom', label: 'Choose analyzers…' },
        ]}
        onChange={(v) => {
          if (v === 'auto') d.applyAuto()
          else if (v === 'custom') d.setPicks(d.picks)
          else if (v.startsWith('preset:'))
            void d.applyPreset(v.slice('preset:'.length))
        }}
      />
      {d.state.auto ? <AutoSummary d={d} /> : <PickSummary d={d} />}
      {selected === 'custom' && <AnalyzerChecklist d={d} />}
    </VStack>
  )
}

export function AutoSummary({ d }: { d: RunEditorState }) {
  if (!d.catalog) return <Text type="supporting">{d.plan.reasons[0]}</Text>
  return (
    <VStack gap={2}>
      <HStack gap={1} wrap="wrap">
        {d.plan.picks.map((id) => (
          <Token
            key={id}
            size="sm"
            label={d.rows.find((r) => r.id === id)?.label ?? id}
          />
        ))}
      </HStack>
      <VStack gap={1}>
        {d.plan.reasons.map((reason) => (
          <Text key={reason} type="supporting">
            {reason}
          </Text>
        ))}
      </VStack>
    </VStack>
  )
}

function PickSummary({ d }: { d: RunEditorState }) {
  if (d.picks.length === 0)
    return <Text type="supporting">Nothing chosen yet.</Text>
  return (
    <HStack gap={1} wrap="wrap">
      {d.picks.map((id) => (
        <Token
          key={id}
          size="sm"
          label={d.rows.find((r) => r.id === id)?.label ?? id}
        />
      ))}
    </HStack>
  )
}

/** Pro's analyzer panel: the picker, the recipes, and each chosen analyzer's own limits. */
export function AnalyzerPanel({
  d,
  shown,
}: {
  d: RunEditorState
  shown: Record<string, string>
}) {
  return (
    <VStack gap={3}>
      {d.recipes.length > 0 && (
        <Selector
          label="Start from a recipe"
          placeholder="Pick analyzers by hand"
          options={d.recipes.map((r) => ({
            value: r.id,
            label: `${r.name} (${r.scope}, rev ${r.revision})`,
          }))}
          value={null}
          hasClear
          onChange={(id) => {
            const recipe = d.recipes.find((r) => r.id === id)
            if (recipe) d.applyRecipe(recipe)
          }}
          description="Sets its analyzers and limits; what this sample cannot take is left out."
        />
      )}
      {d.state.auto && d.catalog && (
        <Text type="supporting">
          Auto chose these for this sample. Change one and the choice is yours.
        </Text>
      )}
      <AnalyzerChecklist d={d} />
      {d.picks.some((id) => ANALYZER_OF[id]) && (
        <Collapsible trigger="Job limits per analyzer">
          <VStack gap={3}>
            {d.picks.flatMap((id) => {
              const analyzer = ANALYZER_OF[id]
              const info = d.infoOf(id)
              const own = analyzer ? d.limitOf(analyzer, info) : undefined
              if (!analyzer || !info || !own) return []
              return [
                <Limits
                  key={id}
                  id={analyzer}
                  label={d.rows.find((r) => r.id === id)?.label ?? id}
                  info={info}
                  own={own}
                  onChange={(patch) => d.setLimit(analyzer, patch, info)}
                  shown={{ ...shown, ...d.fieldProblems }}
                />,
              ]
            })}
          </VStack>
        </Collapsible>
      )}
    </VStack>
  )
}

function Limits({
  id,
  label,
  info,
  own,
  onChange,
  shown,
}: {
  id: AnalyzerId
  label: string
  info: AnalyzerInfo
  own: {
    timeoutSeconds: number
    maxQueueAgeSeconds: number
    retryLimit: number
  }
  onChange: (patch: Partial<typeof own>) => void
  shown: Record<string, string>
}) {
  const s = info.optionSchema
  return (
    <VStack gap={2}>
      <Text weight="semibold">{label}</Text>
      <FormLayout defaultOptionality="optional">
        <NumberInput
          label="Timeout (seconds)"
          value={own.timeoutSeconds}
          onChange={(n) => onChange({ timeoutSeconds: n })}
          isIntegerOnly
          description={`${formatNumber(s.timeoutMinSeconds)} to ${formatNumber(s.timeoutMaxSeconds)} seconds.`}
          status={statusOf(shown, `${id}.timeout`)}
        />
        <NumberInput
          label="Longest wait in the queue (seconds)"
          value={own.maxQueueAgeSeconds}
          onChange={(n) => onChange({ maxQueueAgeSeconds: n })}
          isIntegerOnly
          description="The run is dropped if it waits longer."
          status={statusOf(shown, `${id}.queueAge`)}
        />
        <NumberInput
          label="Retries"
          value={own.retryLimit}
          onChange={(n) => onChange({ retryLimit: n })}
          isIntegerOnly
          description={`0 to ${s.retryLimitMax}.`}
          status={statusOf(shown, `${id}.retry`)}
        />
      </FormLayout>
    </VStack>
  )
}
