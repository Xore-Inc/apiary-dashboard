// The run report page's body (APIARY #4102, phase 2): the header with the
// verdict and the run's actions, the stats and the notes, and the right panel
// with the process tree, browser data and the actions taken. The model comes
// from lib/runReportModel.ts; this file only renders it.
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { Heading } from '@astryxdesign/core/Heading'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Popover } from '@astryxdesign/core/Popover'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { Banner } from '@astryxdesign/core/Banner'
import { EntityLink } from '#/components/EntityLink'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { formatDateTime, formatDurationMs, formatNumber } from '#/lib/format'
import { countProcesses, importantOnly } from '#/lib/runReport'
import type { ReportProcess } from '#/lib/runReport'
import type { RunReportModel, RunVerdict } from '#/lib/runReportModel'
import { NetworkTabs } from '#/components/report/NetworkTabs'
import { KeyFindings } from '#/components/report/KeyFindings'
import { ReportExtras } from '#/components/report/ReportExtras'
import { ResultsMenu } from '#/components/report/ResultsMenu'
import { RecordingPanel } from '#/components/report/RecordingPanel'

const VERDICT_COLOR: Record<RunVerdict, 'red' | 'orange' | 'green' | 'gray'> = { malicious: 'red', suspicious: 'orange', benign: 'green', unknown: 'gray' }

type PanelTab = 'processes' | 'browser' | 'actions'

export function RunReport({ model }: { model: RunReportModel }) {
  return (
    <VStack gap={5}>
      <RunReportHeader model={model} />
      <Grid columns={{ minWidth: 360, repeat: 'fit' }} gap={4}>
        <VStack gap={4}>
          <KeyFindings matrix={model.matrix} />
          {model.recording ? <RecordingPanel view={model.recording} label={`Screen recording of ${model.title}`} /> : null}
          <Panel title="Summary">
            <Grid columns={{ minWidth: 150, repeat: 'fit' }} gap={3}>
              {model.stats.map((stat) => (
                <StatTile key={stat.label} label={stat.label} value={stat.value} />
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
          <NetworkTabs network={model.network} />
          <ReportExtras model={model} />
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
        <RightPanel model={model} />
      </Grid>
    </VStack>
  )
}

function RunReportHeader({ model }: { model: RunReportModel }) {
  return (
    <VStack gap={3}>
      <HStack gap={3} wrap="wrap" vAlign="center">
        <Heading level={2} accessibilityLevel={1}>
          {model.title}
        </Heading>
        <Token size="sm" color={VERDICT_COLOR[model.verdict]} label={model.verdictLabel} />
        <Text weight="semibold">{model.score}</Text>
      </HStack>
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
        <MetadataListItem label="Started">{model.startedAt ? formatDateTime(model.startedAt) : 'Not recorded'}</MetadataListItem>
        <MetadataListItem label="Duration">{model.durationSeconds ? formatDurationMs(model.durationSeconds * 1000) : 'Not recorded'}</MetadataListItem>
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
        <Button label="Restart with the same options" variant="secondary" size="sm" isDisabled tooltip="Restart arrives with the run-options presets in the next slice of the run report." />
        <Button label="Share this report" variant="secondary" size="sm" isDisabled tooltip="Share links are made from the run's row on Analysis results. Here they arrive with the next slice." />
      </HStack>
    </VStack>
  )
}

function RunOptionsPopover({ model }: { model: RunReportModel }) {
  const rows = (title: string, items: Array<{ label: string; value: string }>) => (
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
    <Popover label="Run options" placement="below" content={<VStack gap={3}>{rows('Requested', model.requested)}{rows('Applied on the host', model.applied)}</VStack>}>
      <Button label="Run options" variant="secondary" size="sm" />
    </Popover>
  )
}

function RightPanel({ model }: { model: RunReportModel }) {
  const [tab, setTab] = useState<PanelTab>('processes')
  return (
    <Panel title="Run details">
      <VStack gap={3}>
        <TabList value={tab} onChange={(value) => setTab(value as PanelTab)} size="sm" layout="fill">
          <Tab value="processes" label={`Processes (${formatNumber(model.processCount)})`} />
          <Tab value="browser" label="Browser data" />
          <Tab value="actions" label={`Actions (${formatNumber(model.commands.length + model.applied.length)})`} />
        </TabList>
        {tab === 'processes' && <ProcessTree processes={model.processes} basePath={model.basePath} />}
        {tab === 'browser' && (
          <Text type="supporting">No browser data: this run did not open a URL. The navigation chain and its page screenshots appear in URL mode (Phase 6).</Text>
        )}
        {tab === 'actions' && <Actions model={model} />}
      </VStack>
    </Panel>
  )
}

/** The process tree, with the "only important" view. The important view keeps
 * every important process and the chain of parents that leads to it. */
export function ProcessTree({ processes, basePath }: { processes: ReportProcess[]; basePath: string }) {
  const [onlyImportant, setOnlyImportant] = useState(false)
  const shown = onlyImportant ? importantOnly(processes) : processes
  const total = countProcesses(processes)
  const shownCount = countProcesses(shown)
  if (processes.length === 0) return <Text type="supporting">No processes were recorded for this run.</Text>
  return (
    <VStack gap={3}>
      <HStack gap={3} wrap="wrap" vAlign="center" hAlign="between">
        <Text type="supporting">{onlyImportant ? `${formatNumber(shownCount)} of ${formatNumber(total)} processes` : `${formatNumber(total)} processes`}</Text>
        <Switch label="Only important" value={onlyImportant} onChange={setOnlyImportant} />
      </HStack>
      <TreeList items={shown.map((process) => toTreeItem(process, basePath))} density="compact" />
      {processes.some((p) => p.counters === null) && (
        <Banner status="info" title="Counters are not recorded here" description="This sandbox records the process list only, so the rows show no per-process counters." />
      )}
    </VStack>
  )
}

function toTreeItem(process: ReportProcess, basePath: string): TreeListItemData {
  const counters = process.counters
  return {
    id: process.key,
    label: (
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text weight="semibold">{process.name || 'unnamed'}</Text>
        <Text type="code">{`pid ${process.pid}`}</Text>
        {process.important && <Token size="sm" color="orange" label="important" />}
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
    children: process.children.length > 0 ? process.children.map((child) => toTreeItem(child, basePath)) : undefined,
  }
}

function Actions({ model }: { model: RunReportModel }) {
  return (
    <VStack gap={3}>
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
        <Text type="supporting">The host did not report what it applied for this run.</Text>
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
