// The run report page's body (APIARY #4102, phase 2): the header with the
// verdict and the run's actions, the stats and the notes, and the right panel
// with the process tree, browser data and the actions taken. The model comes
// from lib/runReportModel.ts; this file only renders it.
import { PageFrame, PageTrail } from '#/components/PageFrame'
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Popover } from '@astryxdesign/core/Popover'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { Banner } from '@astryxdesign/core/Banner'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { ActionLink } from '#/components/ActionLink'
import { EntityLink } from '#/components/EntityLink'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import {
  formatAbsoluteDateTime,
  formatDateTime,
  formatDurationMs,
  formatNumber,
} from '#/lib/format'
import { countProcesses, importantOnly } from '#/lib/runReport'
import type { ReportProcess } from '#/lib/runReport'
import type { RunReportModel, RunVerdict } from '#/lib/runReportModel'
import { detailValue } from '#/lib/runActions'
import type { ActionRow } from '#/lib/runActions'
import { NetworkTabs } from '#/components/report/NetworkTabs'
import { KeyFindings } from '#/components/report/KeyFindings'
import { ReportExtras } from '#/components/report/ReportExtras'
import { ResultsMenu, runZipHref } from '#/components/report/ResultsMenu'
import { RunDownloads } from '#/components/report/RunDownloads'
import { RecordingPanel } from '#/components/report/RecordingPanel'
import { ReportLlmPanel } from '#/components/report/LlmPanels'
import { REPORT_AREAS } from './areas'
import type { ReportArea } from './areas'

const VERDICT_COLOR: Record<RunVerdict, 'red' | 'orange' | 'green' | 'gray'> = {
  malicious: 'red',
  suspicious: 'orange',
  benign: 'green',
  unknown: 'gray',
}

export { REPORT_AREAS }
export type { ReportArea }

const AREA_TITLE: Record<ReportArea, string> = {
  // APIARY#4146: written by the local model, on request.
  summary: 'Summary and recommendations',
  sigma: 'Sigma rules',
  processes: 'Processes',
  network: 'Network',
  iocs: 'Indicators of compromise',
  attack: 'ATT&CK',
  graph: 'Process graph',
  config: 'Malware configuration',
  actions: 'Actions',
  downloads: 'Downloads',
}

function areaCount(model: RunReportModel, area: ReportArea): string {
  switch (area) {
    case 'processes':
      return formatNumber(model.processCount)
    case 'network':
      return formatNumber(
        model.network.http.length +
          model.network.dns.length +
          model.network.connections.length,
      )
    case 'iocs':
      return formatNumber(model.iocs.length)
    case 'attack':
      return formatNumber(model.techniques.length)
    case 'config':
      return formatNumber(model.config.length)
    case 'actions':
      return formatNumber(model.actions.length)
    default:
      return ''
  }
}

/** The report's summary page: the verdict, key findings, the recording, the
 * numbers and the actions taken, and links to one page per area instead of
 * one long page (Xore, 2026-12-04: one purpose per page). */
export function RunReport({ model }: { model: RunReportModel }) {
  return (
    <PageFrame
      title={model.title}
      tokens={
        <>
          <VerdictToken model={model} />
          <Text weight="semibold">{model.score}</Text>
        </>
      }
    >
      <RunReportHeader model={model} />
      <Grid columns={{ minWidth: 360, repeat: 'fit' }} gap={4}>
        <VStack gap={4}>
          <KeyFindings matrix={model.matrix} />
          {model.recording ? (
            <RecordingPanel
              view={model.recording}
              label={`Screen recording of ${model.title}`}
            />
          ) : null}
          <Panel title="Summary">
            <Grid columns={{ minWidth: 150, repeat: 'fit' }} gap={3}>
              {model.stats.map((stat) => (
                <StatTile
                  key={stat.label}
                  label={stat.label}
                  value={stat.value}
                />
              ))}
            </Grid>
          </Panel>
          {model.findings.length > 0 && (
            <Panel title="Notable findings">
              <VStack gap={1}>
                {model.findings.map((finding) => (
                  <Text key={finding}>{finding}</Text>
                ))}
              </VStack>
            </Panel>
          )}
        </VStack>
        <VStack gap={4}>
          <Panel title="In this report">
            <VStack gap={2}>
              {REPORT_AREAS.map((area) => (
                <HStack key={area} gap={2} vAlign="center" hAlign="between">
                  <ActionLink href={`${model.basePath}/area/${area}`}>
                    {AREA_TITLE[area]}
                  </ActionLink>
                  <Text type="supporting">{areaCount(model, area)}</Text>
                </HStack>
              ))}
            </VStack>
          </Panel>
          <Panel title="Actions">
            <ActionsSummary model={model} />
          </Panel>
          <Panel title="What this sandbox does not record">
            <VStack gap={1}>
              {model.notes.map((note) => (
                <Text key={note} type="supporting">
                  {note}
                </Text>
              ))}
            </VStack>
          </Panel>
        </VStack>
      </Grid>
    </PageFrame>
  )
}

function VerdictToken({ model }: { model: RunReportModel }) {
  return (
    <Token
      size="sm"
      color={VERDICT_COLOR[model.verdict]}
      label={model.verdictLabel}
    />
  )
}

/** One area of the report on its own page. */
export function RunReportArea({
  model,
  area,
}: {
  model: RunReportModel
  area: ReportArea
}) {
  return (
    <PageFrame
      title={`${AREA_TITLE[area]}: ${model.title}`}
      tokens={<VerdictToken model={model} />}
      // The page's own crumb is left out: the trail ends at its report.
      trail={
        <PageTrail
          title="Run report"
          parent={{ href: model.basePath, title: model.title }}
        />
      }
    >
      <HStack gap={3} wrap="wrap" vAlign="center">
        <ActionLink href={model.basePath}>Back to the summary</ActionLink>
        {REPORT_AREAS.filter((a) => a !== area).map((a) => (
          <ActionLink key={a} href={`${model.basePath}/area/${a}`}>
            {AREA_TITLE[a]}
          </ActionLink>
        ))}
      </HStack>
      {area === 'processes' && (
        <Panel title={`Processes (${formatNumber(model.processCount)})`}>
          <ProcessTree processes={model.processes} basePath={model.basePath} />
        </Panel>
      )}
      {area === 'network' && <NetworkTabs network={model.network} />}
      {area === 'iocs' && <ReportExtras model={model} only="iocs" />}
      {area === 'attack' && <ReportExtras model={model} only="attack" />}
      {area === 'graph' && <ReportExtras model={model} only="graph" />}
      {area === 'config' && <ReportExtras model={model} only="config" />}
      {area === 'summary' && <ReportLlmPanel model={model} task="summary" />}
      {area === 'sigma' && <ReportLlmPanel model={model} task="sigma" />}
      {area === 'downloads' && (
        <RunDownloads
          kind={model.reportKind}
          id={model.reportId}
          zipHref={runZipHref(model)}
        />
      )}
      {area === 'actions' && (
        <Panel title="Actions">
          <Actions model={model} />
        </Panel>
      )}
    </PageFrame>
  )
}

function RunReportHeader({ model }: { model: RunReportModel }) {
  return (
    <VStack gap={3}>
      <Text type="supporting">{model.ticker}</Text>
      <MetadataList orientation="vertical">
        <MetadataListItem label="Target">
          <HStack gap={2} wrap="wrap" vAlign="center">
            <EntityLink kind="payload" id={model.sha}>
              <Text type="code">{model.target}</Text>
            </EntityLink>
          </HStack>
        </MetadataListItem>
        <MetadataListItem label="OS and arch">{model.osArch}</MetadataListItem>
        <MetadataListItem label="Started">
          {model.startedAt ? formatDateTime(model.startedAt) : 'Not recorded'}
        </MetadataListItem>
        <MetadataListItem label="Duration">
          {model.durationSeconds
            ? formatDurationMs(model.durationSeconds * 1000)
            : 'Not recorded'}
        </MetadataListItem>
      </MetadataList>
      {model.tags.length > 0 && (
        <HStack gap={1} wrap="wrap" vAlign="center">
          {model.tags.map((tag) => (
            <Token key={tag} size="sm" label={tag} />
          ))}
        </HStack>
      )}
      <HStack gap={2} wrap="wrap" vAlign="center">
        <RunOptionsPopover model={model} />
        <ResultsMenu model={model} />
        <Button
          label="Restart with the same options"
          variant="secondary"
          size="sm"
          isDisabled
          tooltip="Restart arrives with the run-options presets in the next slice of the run report."
        />
        <Button
          label="Share this report"
          variant="secondary"
          size="sm"
          isDisabled
          tooltip="Share links are made from the run's row on Analysis results. Here they arrive with the next slice."
        />
      </HStack>
    </VStack>
  )
}

function RunOptionsPopover({ model }: { model: RunReportModel }) {
  const rows = (
    title: string,
    items: Array<{ label: string; value: string }>,
  ) => (
    <VStack gap={1}>
      <Text weight="semibold">{title}</Text>
      {items.length === 0 ? (
        <Text type="supporting">Not recorded for this run.</Text>
      ) : (
        <MetadataList orientation="vertical">
          {items.map((item) => (
            <MetadataListItem key={item.label} label={item.label}>
              <Text type="code">{item.value}</Text>
            </MetadataListItem>
          ))}
        </MetadataList>
      )}
    </VStack>
  )
  return (
    <Popover
      label="Run options"
      placement="below"
      content={
        <VStack gap={3}>
          {rows('Requested', model.requested)}
          {rows('Applied on the host', model.applied)}
        </VStack>
      }
    >
      <Button label="Run options" variant="secondary" size="sm" />
    </Popover>
  )
}

/** The process tree, with the "only important" view. The important view keeps
 * every important process and the chain of parents that leads to it. */
export function ProcessTree({
  processes,
  basePath,
}: {
  processes: ReportProcess[]
  basePath: string
}) {
  const [onlyImportant, setOnlyImportant] = useState(false)
  const shown = onlyImportant ? importantOnly(processes) : processes
  const total = countProcesses(processes)
  const shownCount = countProcesses(shown)
  if (processes.length === 0)
    return (
      <Text type="supporting">No processes were recorded for this run.</Text>
    )
  return (
    <VStack gap={3}>
      <HStack gap={3} wrap="wrap" vAlign="center" hAlign="between">
        <Text type="supporting">
          {onlyImportant
            ? `${formatNumber(shownCount)} of ${formatNumber(total)} processes`
            : `${formatNumber(total)} processes`}
        </Text>
        <Switch
          label="Only important"
          value={onlyImportant}
          onChange={setOnlyImportant}
        />
      </HStack>
      <TreeList
        items={shown.map((process) => toTreeItem(process, basePath))}
        density="compact"
      />
      {processes.some((p) => p.counters === null) && (
        <Banner
          status="info"
          title="Counters are not recorded here"
          description="This sandbox records the process list only, so the rows show no per-process counters."
        />
      )}
    </VStack>
  )
}

function toTreeItem(
  process: ReportProcess,
  basePath: string,
): TreeListItemData {
  const counters = process.counters
  return {
    id: process.key,
    label: (
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text weight="semibold">{process.name || 'unnamed'}</Text>{' '}
        <Text type="code">{`pid ${process.pid}`}</Text>{' '}
        {process.important && (
          <Token size="sm" color="orange" label="important" />
        )}
        {/* Parts the two lines in the link's text (dash#838). */}
        {process.important ? ' ' : null}
      </HStack>
    ),
    description: process.commandLine || process.path || undefined,
    endContent: counters ? (
      <Text type="supporting">{`${formatNumber(counters.apiCalls)} calls · ${formatNumber(counters.files)} files · ${formatNumber(counters.registry)} registry · ${formatNumber(counters.network)} net`}</Text>
    ) : (
      <Text type="supporting">no counters</Text>
    ),
    href: `${basePath}/process/${process.pid}`,
    isExpanded: true,
    children:
      process.children.length > 0
        ? process.children.map((child) => toTreeItem(child, basePath))
        : undefined,
  }
}

/** The summary page's short form: who drove, how many actions, the link to all of them. */
function ActionsSummary({ model }: { model: RunReportModel }) {
  const who =
    model.control.find((r) => r.label === 'Who drove') ??
    model.control.find((r) => r.label === 'Who drives')
  const analyst = model.actions.filter((a) => a.by === 'analyst').length
  const automation = model.actions.filter((a) => a.by === 'automation').length
  return (
    <VStack gap={2}>
      <Text>{who ? who.value : 'This run recorded no control mode.'}</Text>
      <Text type="supporting">
        {model.actions.length
          ? `${formatNumber(model.actions.length)} recorded actions: ${formatNumber(analyst)} by the analyst, ${formatNumber(automation)} by the automation, ${formatNumber(model.actions.length - analyst - automation)} by the sandbox.`
          : 'No action was recorded for this run.'}
      </Text>
      <ActionLink href={`${model.basePath}/area/actions`}>
        All actions, commands and applied options
      </ActionLink>
    </VStack>
  )
}

/** The run's actions (APIARY#4370): who drove the guest, every analyst and
 * automation action in time order with all its fields, the automation's own
 * record, the commands the run executed and the options the host applied. */
function Actions({ model }: { model: RunReportModel }) {
  const start = model.startedAt ? Date.parse(model.startedAt) / 1000 : null
  const json = JSON.stringify(
    model.actions.map((a) => a.raw),
    null,
    2,
  )
  return (
    <VStack gap={3}>
      <Text weight="semibold">Who drove the guest</Text>
      {model.control.length === 0 ? (
        <Text type="supporting">
          This run recorded no control mode (runs from before live control, or a
          sandbox without it).
        </Text>
      ) : (
        <MetadataList orientation="vertical">
          {model.control.map((item) => (
            <MetadataListItem key={item.label} label={item.label}>
              <Text>{item.value}</Text>
            </MetadataListItem>
          ))}
        </MetadataList>
      )}
      <Text weight="semibold">{`Analyst and automation actions (${formatNumber(model.actions.length)})`}</Text>
      {model.actions.length === 0 ? (
        <Text type="supporting">
          No action was recorded for this run. The action log is kept for runs
          started with live video (who drove, take control, hand back, added
          time, stop) and, on Windows, for the guest automation's steps.
        </Text>
      ) : (
        <Table
          data={model.actions}
          idKey="id"
          density="compact"
          columns={[
            {
              key: 'at',
              header: 'Time',
              width: pixel(168),
              renderCell: (a: ActionRow) => (
                <VStack gap={0}>
                  <Text type="code">
                    {a.at !== null
                      ? formatAbsoluteDateTime(
                          new Date(a.at * 1000).toISOString(),
                        )
                      : a.rawTime || '—'}
                  </Text>
                  {a.at !== null && start !== null && (
                    <Text type="supporting">{`${a.at - start >= 0 ? '+' : '-'}${Math.abs(a.at - start).toFixed(1)} s`}</Text>
                  )}
                </VStack>
              ),
            },
            {
              key: 'by',
              header: 'By',
              width: pixel(140),
              renderCell: (a: ActionRow) => (
                <Token
                  size="sm"
                  color={
                    a.by === 'analyst'
                      ? 'orange'
                      : a.by === 'automation'
                        ? 'green'
                        : 'gray'
                  }
                  label={
                    a.by === 'analyst' && a.actor
                      ? `${a.actor} (analyst)`
                      : a.by
                  }
                />
              ),
            },
            {
              key: 'text',
              header: 'Action',
              width: proportional(1),
              renderCell: (a: ActionRow) => (
                <VStack gap={1}>
                  <Text>{a.text}</Text>
                  {Object.entries(a.detail).map(([key, value]) => (
                    <Text
                      key={key}
                      type="supporting"
                    >{`${key}: ${detailValue(value)}`}</Text>
                  ))}
                </VStack>
              ),
            },
          ]}
        />
      )}
      {model.actions.length > 0 && (
        <Collapsible
          trigger={
            <Text weight="semibold">{`The action log as stored (${formatNumber(model.actions.length)} entries, JSON)`}</Text>
          }
        >
          <CodeBlock code={json} language="json" />
        </Collapsible>
      )}
      {model.automation.length > 0 && (
        <>
          <Text weight="semibold">What the simulated user did</Text>
          <MetadataList orientation="vertical">
            {model.automation.map((item) => (
              <MetadataListItem key={item.label} label={item.label}>
                <Text type="code">{item.value}</Text>
              </MetadataListItem>
            ))}
          </MetadataList>
        </>
      )}
      <Text weight="semibold">Commands the run executed</Text>
      {model.commands.length === 0 ? (
        <Text type="supporting">No command was recorded for this run.</Text>
      ) : (
        model.commands.map((command) => (
          <Text key={command} type="code">
            {command}
          </Text>
        ))
      )}
      <Text weight="semibold">Options the host applied</Text>
      {model.applied.length === 0 ? (
        <Text type="supporting">
          The host did not report what it applied for this run.
        </Text>
      ) : (
        <MetadataList orientation="vertical">
          {model.applied.map((item) => (
            <MetadataListItem key={item.label} label={item.label}>
              <Text type="code">{item.value}</Text>
            </MetadataListItem>
          ))}
        </MetadataList>
      )}
    </VStack>
  )
}
