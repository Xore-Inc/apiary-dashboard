// The run report's remaining sections (APIARY #4102, phase 2, slice 4): the
// indicators with links to their entity pages, the process graph, the malware
// configuration, the ATT&CK matrix, and the screenshot and video placeholders
// that say what is not recorded yet.
import { Banner } from '@astryxdesign/core/Banner'
import { Section } from '@astryxdesign/core/Section'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/Stack'
import { CytoscapeGraph } from '#/components/CytoscapeGraph'
import { EntityLink } from '#/components/EntityLink'
import { Panel } from '#/components/DashboardBlocks'
import { callGraphStyle } from '#/lib/graphModels'
import { processGraphModel } from '#/lib/runGraph'
import { IOC_LABEL } from '#/lib/runIocs'
import type { IocKind, IocRow } from '#/lib/runIocs'
import type { RunReportModel } from '#/lib/runReportModel'

/** The entity page an indicator links to, when the site has one. */
function entityOf(
  kind: IocKind,
): 'source' | 'domain' | 'url' | 'payload' | null {
  if (kind === 'ip') return 'source'
  if (kind === 'domain') return 'domain'
  if (kind === 'url') return 'url'
  if (kind === 'sha256') return 'payload'
  return null
}

function IndicatorValue({ row }: { row: IocRow }) {
  const kind = entityOf(row.kind)
  const text = <Text type="code">{row.value}</Text>
  if (!kind) return text
  return (
    <EntityLink kind={kind} id={row.value}>
      <Text type="code">{row.value}</Text>
    </EntityLink>
  )
}

/** One area of the extras (APIARY#4338 addendum 2: the report's area pages show one at a time). */
export type ExtrasPart = 'iocs' | 'graph' | 'config' | 'attack'

export function ReportExtras({
  model,
  only,
}: {
  model: RunReportModel
  only?: ExtrasPart
}) {
  const show = (part: ExtrasPart) => !only || only === part
  return (
    <VStack gap={4}>
      {show('iocs') && (
        <Section id="section-iocs">
          <Panel title={`Indicators of compromise (${model.iocs.length})`}>
            {model.iocs.length === 0 ? (
              <Text type="supporting">
                No indicators were recorded for this run.
              </Text>
            ) : (
              <Table
                data={model.iocs.map((row) => ({ ...row, id: row.id }))}
                idKey="id"
                density="compact"
                columns={[
                  {
                    key: 'kind',
                    header: 'Type',
                    width: pixel(120),
                    renderCell: (row) => (
                      <Token size="sm" label={IOC_LABEL[row.kind]} />
                    ),
                  },
                  {
                    key: 'value',
                    header: 'Value',
                    width: proportional(3),
                    renderCell: (row) => <IndicatorValue row={row} />,
                  },
                  {
                    key: 'source',
                    header: 'Seen in',
                    width: proportional(2),
                    renderCell: (row) => (
                      <Text type="supporting">{row.source}</Text>
                    ),
                  },
                ]}
              />
            )}
          </Panel>
        </Section>
      )}
      {show('graph') && (
        <Section id="section-process-graph">
          <Panel title="Process graph">
            {model.processes.length === 0 ? (
              <Text type="supporting">
                No processes were recorded, so there is no graph.
              </Text>
            ) : (
              <CytoscapeGraph
                model={processGraphModel(model.processes)}
                stylesheet={callGraphStyle}
                height={320}
                label={`Process graph of ${model.title}`}
              />
            )}
          </Panel>
        </Section>
      )}
      {show('config') && (
        <Section id="section-config">
          <Panel title="Malware configuration">
            {model.config.length > 0 ? (
              <Table
                data={model.config.map((row, i) => ({
                  ...row,
                  id: `cfg-${i}`,
                }))}
                idKey="id"
                density="compact"
                columns={[
                  {
                    key: 'label',
                    header: 'Field',
                    width: proportional(2),
                    renderCell: (row) => <Text type="code">{row.label}</Text>,
                  },
                  {
                    key: 'value',
                    header: 'Value',
                    width: proportional(3),
                    renderCell: (row) => <Text type="code">{row.value}</Text>,
                  },
                ]}
              />
            ) : (
              <Text type="supporting">
                {model.kind === 'cape'
                  ? "CAPE's config extractors recovered nothing from this sample in this run."
                  : 'Configuration extraction runs on CAPE detonations only.'}
              </Text>
            )}
          </Panel>
        </Section>
      )}
      {show('attack') && (
        <Section id="section-attack">
          <Panel title={`ATT&CK matrix (${model.techniques.length})`}>
            {model.techniques.length === 0 ? (
              <Text type="supporting">
                No ATT&CK technique was recorded for this run.
              </Text>
            ) : (
              <Table
                data={model.techniques.map((t, i) => ({
                  ...t,
                  id: `${t.id}-${i}`,
                }))}
                idKey="id"
                density="compact"
                columns={[
                  {
                    key: 'technique',
                    header: 'Technique',
                    width: pixel(120),
                    renderCell: (row) => <Token size="sm" label={row.id} />,
                  },
                  {
                    key: 'name',
                    header: 'Name',
                    width: proportional(2),
                    renderCell: (row) => <Text>{row.name || '—'}</Text>,
                  },
                  {
                    key: 'source',
                    header: 'From',
                    width: proportional(2),
                    renderCell: (row) => (
                      <Text type="supporting">{row.source}</Text>
                    ),
                  },
                ]}
              />
            )}
          </Panel>
        </Section>
      )}
      {!only && !model.recording && (
        <Panel title="Video">
          <Banner
            status="info"
            title="No recording"
            description="This run was not started with live video, so the host kept no screen recording."
          />
        </Panel>
      )}
    </VStack>
  )
}
