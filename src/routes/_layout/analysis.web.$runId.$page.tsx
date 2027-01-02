// /analysis/web/{run}/{page}: the dynamic web-page analysis of one page a URL
// run loaded (APIARY#4338 addenda 2 and 3, #4221). Its own page, opened from
// the workspace's Browser data or the report: the verdict, title and full
// URL; a summary row (domain, certificate, created date, domain age,
// registrant, registrar: RDAP, looked up by the backend with the domain name
// only, cached and paced); and the tabs URL details / HTML DOM changes / HTTP
// requests / Indicators. Everything comes from what the run captured
// (sandbox/windows/orchestrate/webpage.py); nothing here fetches the page.
import { useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Carousel } from '@astryxdesign/core/Carousel'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Grid } from '@astryxdesign/core/Grid'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Slider } from '@astryxdesign/core/Slider'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Thumbnail } from '@astryxdesign/core/Thumbnail'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Token } from '@astryxdesign/core/Token'
import {
  CheckCircleIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  QuestionMarkCircleIcon,
  ShieldExclamationIcon,
} from '@heroicons/react/24/outline'
import { ActionLink } from '#/components/ActionLink'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import {
  DetailRegion,
  SplitDetail,
  useReturnFocus,
} from '#/components/DetailRegion'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { SkeletonLines } from '#/components/EntityBlocks'
import { PageFrame } from '#/components/PageFrame'
import { useRowActivation } from '#/components/useRowActivation'
import { Bytes } from '#/components/workspace/WorkspaceOverlays'
import { domainIntelQuery, reputationQuery } from '#/data/resources'
import { artifactHref, useBody, useWebPages } from '#/data/runArtifacts'
import { useIsAdmin } from '#/lib/session'
import type { Reputation } from '#/data/types'
import { formatBytes, formatDateTime, formatNumber } from '#/lib/format'
import {
  CONTENT_COLOR,
  contentKind,
  flagOf,
  protoLabel,
  statusColor,
} from '#/lib/liveWorkspace'
import { pageSsr } from '#/lib/pageSsr'
import { usePageQuery } from '#/lib/query'
import { VERDICT_PILL, ageColor, ageText, certCurrent } from '#/lib/webPages'
import type { Detection, WebPage, WebPages, WebRequest } from '#/lib/webPages'

const TAB_IDS = ['url', 'dom', 'http', 'indicators'] as const
type TabId = (typeof TAB_IDS)[number]
type Search = { analyzer?: string; tab?: TabId; request?: number }

export const Route = createFileRoute('/_layout/analysis/web/$runId/$page')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): Search => ({
    analyzer: search.analyzer === 'linux-sandbox' ? 'linux-sandbox' : undefined,
    tab: TAB_IDS.find((tab) => tab === search.tab),
    // The opened request, by its gateway flow (#689).
    request:
      typeof search.request === 'number' && Number.isSafeInteger(search.request)
        ? search.request
        : undefined,
  }),
  component: WebPageAnalysis,
  pendingComponent: WebPageAnalysis,
})

const DESCRIPTION =
  'One page a URL run loaded, as the sandbox captured it: verdict, detections, the certificate, DNS, DOM changes, requests and technologies. Nothing here fetches the page again.'
const SEVERITY_COLOR: Record<string, 'red' | 'orange' | 'blue'> = {
  high: 'red',
  medium: 'orange',
  low: 'blue',
}

function WebPageAnalysis() {
  const { runId, page: pageId } = Route.useParams()
  const { analyzer = 'windows-sandbox' } = Route.useSearch()
  // The analysis file and its screen frames are run artifacts, administrators' only (APIARY#3976, dash#546).
  const isAdmin = useIsAdmin()
  const query = useWebPages(runId, analyzer, isAdmin)
  const data = query.data
  const page = data?.pages.find((p) => p.id === pageId)
  if (!isAdmin) {
    return (
      <PageFrame title="Web page analysis" description={DESCRIPTION}>
        <EmptyState
          title="Web-page analysis is for administrators only"
          description="The analysis, its request bodies and its screenshots are run artifacts, which only administrators can open."
        />
      </PageFrame>
    )
  }
  if (query.isLoading) {
    return (
      <PageFrame title="Web page analysis" description={DESCRIPTION}>
        <SkeletonLines count={6} />
      </PageFrame>
    )
  }
  if (query.isError || !data || !page) {
    return (
      <PageFrame title="Web page analysis" description={DESCRIPTION}>
        <EmptyState
          title={
            query.isError
              ? 'The analysis could not be read'
              : 'No web-page analysis for this page'
          }
          description={
            query.isError
              ? String(query.error)
              : 'The run kept no web-page analysis (not a URL run, a run from before it existed, or this page number does not exist).'
          }
        />
        <ActionLink href={`/live/${encodeURIComponent(runId)}/${analyzer}`}>
          Open the run's workspace
        </ActionLink>
      </PageFrame>
    )
  }
  return <Analysis data={data} page={page} runId={runId} analyzer={analyzer} />
}

function Analysis({
  data,
  page,
  runId,
  analyzer,
}: {
  data: WebPages
  page: WebPage
  runId: string
  analyzer: string
}) {
  const { request, tab = request === undefined ? 'url' : 'http' } =
    Route.useSearch()
  const navigate = Route.useNavigate()
  const [summary, setSummary] = useState(true)
  const [copied, setCopied] = useState('')
  const intel = usePageQuery(
    page.urlParts.domain && !/^[\d.]+$/.test(page.urlParts.domain)
      ? domainIntelQuery(page.urlParts.domain)
      : undefined,
  )
  const requests = useMemo(
    () => data.requests.filter((r) => page.requests.includes(r.i)),
    [data, page],
  )
  const ips = useMemo(
    () =>
      [
        ...new Set([
          ...page.dns
            .filter((d) => d.type === 'A' || d.type === 'AAAA')
            .map((d) => d.value),
          ...page.indicators.filter((i) => i.kind === 'ip').map((i) => i.value),
        ]),
      ].slice(0, 100),
    [page],
  )
  const domains = useMemo(
    () =>
      [
        ...new Set(
          page.indicators
            .filter((i) => i.kind === 'domain')
            .map((i) => i.value),
        ),
      ].slice(0, 100),
    [page],
  )
  const reputation =
    usePageQuery(
      ips.length || domains.length
        ? reputationQuery({ ips, domains })
        : undefined,
    ) ?? {}
  const verdict = VERDICT_PILL[page.verdict]
  const leaf = page.tls?.chain[0]
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(`${what} copied.`)
    } catch {
      setCopied('The browser refused the clipboard.')
    }
    setTimeout(() => setCopied(''), 3000)
  }
  return (
    <PageFrame
      title={page.title || page.urlParts.fqdn || 'Web page analysis'}
      description={DESCRIPTION}
      tokens={<Token color={verdict.color} label={verdict.label} />}
      actions={
        <HStack gap={2} vAlign="center" wrap="wrap">
          {copied && <Text type="supporting">{copied}</Text>}
          <Switch
            label="Summary"
            value={summary}
            onChange={setSummary}
            size="sm"
          />
          <Button
            label="Share"
            icon={<LinkIcon />}
            size="sm"
            variant="secondary"
            onClick={() => void copy(window.location.href, 'Link')}
          />
          <ActionLink href={`/live/${encodeURIComponent(runId)}/${analyzer}`}>
            Workspace
          </ActionLink>
        </HStack>
      }
    >
      <VStack gap={4}>
        <HStack gap={1} vAlign="center">
          <StackItem size="fill" className="min-w-0 wrap-anywhere">
            <Text type="code">{page.url}</Text>
          </StackItem>
          <IconButton
            label="Copy the URL"
            icon={<ClipboardDocumentIcon />}
            size="sm"
            variant="ghost"
            onClick={() => void copy(page.url, 'URL')}
          />
        </HStack>
        {summary && (
          <Grid columns={{ minWidth: 150, repeat: 'fit' }} gap={3}>
            <Fact label="Domain" value={page.urlParts.domain || '—'} />
            <Fact
              label="SSL certificate"
              value={
                page.tls
                  ? page.tls.valid
                    ? 'Valid'
                    : 'Invalid'
                  : page.urlParts.scheme === 'https'
                    ? 'Not intercepted'
                    : 'None (HTTP)'
              }
              color={page.tls ? (page.tls.valid ? 'green' : 'red') : 'gray'}
            />
            <Fact
              label="Created"
              value={
                intel?.created ? intel.created.slice(0, 10) : intel ? '—' : '…'
              }
            />
            <Fact
              label="Domain age"
              value={intel ? ageText(intel.ageDays) : '…'}
              color={intel ? ageColor(intel.ageDays) : 'gray'}
            />
            <Fact
              label="Registrant"
              value={intel?.registrant || (intel ? '—' : '…')}
            />
            <Fact
              label="Registrar"
              value={intel?.registrar || (intel ? '—' : '…')}
            />
          </Grid>
        )}
        {summary && intel && !intel.available && (
          <Text type="supporting">{`Registration facts: ${intel.reason || 'not available'}.`}</Text>
        )}
        {data.notes.map((n) => (
          <Banner key={n} status="info" title="Not captured" description={n} />
        ))}
        <TabList
          value={tab}
          onChange={(v) =>
            void navigate({
              search: ({ analyzer: of }) => ({ analyzer: of, tab: v as TabId }),
              replace: true,
              resetScroll: false,
            })
          }
          size="sm"
        >
          <Tab value="url" label="URL details" />
          <Tab
            value="dom"
            label={`HTML DOM changes ${formatNumber(page.dom.changes)}`}
          />
          <Tab
            value="http"
            label={`HTTP requests ${formatNumber(requests.length)}`}
          />
          <Tab
            value="indicators"
            label={`Indicators ${formatNumber(page.indicators.length)}`}
          />
        </TabList>
        {tab === 'url' && (
          <UrlDetails
            page={page}
            runId={runId}
            analyzer={analyzer}
            reputation={reputation}
            leafCurrent={leaf ? certCurrent(leaf) : false}
            fingerprints={data.sources.fingerprints}
          />
        )}
        {tab === 'dom' && <DomChanges page={page} />}
        {tab === 'http' && (
          <Requests
            rows={requests}
            runId={runId}
            analyzer={analyzer}
            hasBodies={data.hasBodies}
          />
        )}
        {tab === 'indicators' && (
          <Indicators page={page} reputation={reputation} />
        )}
      </VStack>
    </PageFrame>
  )
}

function Fact({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color?: 'green' | 'red' | 'orange' | 'gray'
}) {
  return (
    <VStack gap={1}>
      <Text type="label" color="secondary">
        {label}
      </Text>
      {color ? (
        <HStack>
          <Token size="sm" color={color} label={value} />
        </HStack>
      ) : (
        <Text weight="semibold" maxLines={1}>
          {value}
        </Text>
      )}
    </VStack>
  )
}

function RepIcon({ rep }: { rep: Reputation | undefined }) {
  if (rep?.level === 'malicious')
    return (
      <Icon
        icon={ShieldExclamationIcon}
        size="sm"
        color="error"
        label={`malicious (${rep.flagged})`}
      />
    )
  if (rep?.level === 'suspicious')
    return (
      <Icon
        icon={ShieldExclamationIcon}
        size="sm"
        color="warning"
        label="suspicious"
      />
    )
  if (rep?.level === 'benign')
    return (
      <Icon
        icon={CheckCircleIcon}
        size="sm"
        color="success"
        label="known good"
      />
    )
  if (rep?.notAsked)
    return (
      <Tooltip content={`Not looked up: ${rep.notAsked}.`}>
        <Icon
          icon={QuestionMarkCircleIcon}
          size="sm"
          color="tertiary"
          label={`not looked up: ${rep.notAsked}`}
        />
      </Tooltip>
    )
  return (
    <Icon
      icon={QuestionMarkCircleIcon}
      size="sm"
      color="tertiary"
      label="unknown"
    />
  )
}

function UrlDetails({
  page,
  runId,
  analyzer,
  reputation,
  leafCurrent,
  fingerprints,
}: {
  page: WebPage
  runId: string
  analyzer: string
  reputation: Record<string, Reputation>
  leafCurrent: boolean
  fingerprints: WebPages['sources']['fingerprints']
}) {
  return (
    <Grid columns={{ minWidth: 420, repeat: 'fit' }} gap={4}>
      <VStack gap={4}>
        <Detections items={page.detections} />
        <Panel title="Statistics">
          <Grid columns={{ minWidth: 120, repeat: 'fit' }} gap={2}>
            <StatTile label="Requests" value={page.stats.requests} />
            <StatTile label="HTTP (no TLS)" value={page.stats.http} />
            <StatTile label="Unique domains" value={page.stats.uniqueDomains} />
            <StatTile
              label="Hosting countries"
              value={page.stats.hostingCountries.length}
              caption={
                page.stats.hostingCountries
                  .map((c) => `${flagOf(c)} ${c}`)
                  .join(' ') || undefined
              }
            />
            <StatTile label="Scripts" value={page.stats.scripts} />
            <StatTile label="Images" value={page.stats.images} />
            <StatTile label="Links" value={page.stats.links} />
            <StatTile
              label="Total data"
              value={Math.round(page.stats.totalBytes / 1024)}
              caption="KiB, decoded"
            />
            <StatTile
              label="Transferred"
              value={Math.round(page.stats.transferBytes / 1024)}
              caption="KiB on the wire"
            />
          </Grid>
        </Panel>
        <Panel title="URL">
          <MetadataList orientation="vertical">
            <MetadataListItem label="Domain">
              {page.urlParts.domain || '—'}
            </MetadataListItem>
            <MetadataListItem label="FQDN">
              {page.urlParts.fqdn || '—'}
            </MetadataListItem>
            <MetadataListItem label="Scheme">
              {page.urlParts.scheme}
            </MetadataListItem>
            {page.urlParts.port !== null && (
              <MetadataListItem label="Port">
                {String(page.urlParts.port)}
              </MetadataListItem>
            )}
            <MetadataListItem label="Path">
              <Text type="code">{page.urlParts.path}</Text>
            </MetadataListItem>
            <MetadataListItem label="Parameters">
              {page.urlParts.params.length
                ? page.urlParts.params.map(([k, v]) => `${k}=${v}`).join(' · ')
                : 'none'}
            </MetadataListItem>
            {page.redirects.length > 0 && (
              <MetadataListItem label="Redirects">
                {page.redirects.join(' → ')}
              </MetadataListItem>
            )}
          </MetadataList>
        </Panel>
        <Panel title="Technologies">
          {page.technologies.length ? (
            <Table
              data={page.technologies.map((t) => ({ ...t, id: t.name }))}
              idKey="id"
              density="compact"
              columns={[
                {
                  key: 'name',
                  header: 'Technology',
                  width: proportional(2),
                  renderCell: (t) => (
                    <Text weight="semibold">
                      {t.version ? `${t.name} ${t.version}` : t.name}
                    </Text>
                  ),
                },
                {
                  key: 'cats',
                  header: 'Category',
                  width: proportional(2),
                  renderCell: (t) => (
                    <Text type="supporting">
                      {t.categories.join(', ') || '—'}
                    </Text>
                  ),
                },
                {
                  key: 'confidence',
                  header: 'Confidence',
                  width: pixel(140),
                  renderCell: (t) => (
                    <ProgressBar
                      label={`${t.name} confidence`}
                      isLabelHidden
                      value={t.confidence}
                      hasValueLabel
                      variant={t.confidence >= 75 ? 'success' : 'neutral'}
                    />
                  ),
                },
              ]}
            />
          ) : (
            <Text type="supporting">
              {fingerprints
                ? 'No technology recognised in the captured headers, HTML and scripts.'
                : 'The technology fingerprints are not installed on the sandbox host.'}
            </Text>
          )}
          {fingerprints && (
            <Text type="supporting">{`${fingerprints.name} (${fingerprints.licence}${fingerprints.commit ? `, ${fingerprints.commit.slice(0, 8)}` : ''}), matched on the captured response only.`}</Text>
          )}
        </Panel>
      </VStack>
      <VStack gap={4}>
        <Panel title="SSL certificate">
          {page.tls ? (
            <VStack gap={3}>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Token
                  size="sm"
                  color={page.tls.valid ? 'green' : 'red'}
                  label={page.tls.valid ? 'Valid chain' : 'Invalid'}
                />
                {page.tls.tlsVersion && (
                  <Token size="sm" label={page.tls.tlsVersion} />
                )}
                {page.tls.alpn && (
                  <Token size="sm" label={`ALPN ${page.tls.alpn}`} />
                )}
                {!leafCurrent && page.tls.chain.length > 0 && (
                  <Token
                    size="sm"
                    color="orange"
                    label="outside its validity today"
                  />
                )}
              </HStack>
              {!page.tls.valid && page.tls.error && (
                <Text type="supporting">{page.tls.error}</Text>
              )}
              {page.tls.chain.map((c, i) => (
                <Collapsible
                  key={c.sha256}
                  defaultIsOpen={i === 0}
                  trigger={
                    <Text weight="semibold">
                      {i === 0
                        ? `Certificate: ${c.cn || c.subject}`
                        : `Issuer ${i}: ${c.cn || c.subject}`}
                    </Text>
                  }
                >
                  <MetadataList orientation="vertical">
                    <MetadataListItem label="Common name">
                      {c.cn || '—'}
                    </MetadataListItem>
                    <MetadataListItem label="Subject">
                      <Text type="code">{c.subject}</Text>
                    </MetadataListItem>
                    <MetadataListItem label="Issuer">
                      <Text type="code">{c.issuer}</Text>
                    </MetadataListItem>
                    <MetadataListItem label="Valid">{`${c.notBefore.slice(0, 10)} to ${c.notAfter.slice(0, 10)}`}</MetadataListItem>
                    {c.sans.length > 0 && (
                      <MetadataListItem
                        label={`Certificate domains (${c.sans.length})`}
                      >
                        {c.sans.join(', ')}
                      </MetadataListItem>
                    )}
                    <MetadataListItem label="Key · signature">{`${c.key || '—'} · ${c.signatureAlgorithm || '—'}`}</MetadataListItem>
                    <MetadataListItem label="Serial">
                      <Text type="code">{c.serial}</Text>
                    </MetadataListItem>
                    <MetadataListItem label="SHA-256">
                      <Text type="code">{c.sha256}</Text>
                    </MetadataListItem>
                  </MetadataList>
                </Collapsible>
              ))}
            </VStack>
          ) : (
            <Text type="supporting">
              {page.urlParts.scheme === 'https'
                ? 'TLS was not intercepted in this run, so the upstream certificate was not seen.'
                : 'The page came over plain HTTP.'}
            </Text>
          )}
        </Panel>
        <Panel title="DNS A records">
          {page.dns.length ? (
            <Table
              data={page.dns.map((d, i) => ({ ...d, id: String(i) }))}
              idKey="id"
              density="compact"
              columns={[
                {
                  key: 'rep',
                  header: 'Rep',
                  width: pixel(48),
                  renderCell: (d) => <RepIcon rep={reputation[d.value]} />,
                },
                {
                  key: 'type',
                  header: 'Type',
                  width: pixel(64),
                  renderCell: (d) => <Text type="code">{d.type}</Text>,
                },
                {
                  key: 'value',
                  header: 'Address',
                  width: proportional(2),
                  renderCell: (d) => <Text type="code">{d.value}</Text>,
                },
                {
                  key: 'country',
                  header: 'Country',
                  width: pixel(96),
                  renderCell: (d) => (
                    <Text>
                      {d.country ? `${flagOf(d.country)} ${d.country}` : '—'}
                    </Text>
                  ),
                },
              ]}
            />
          ) : (
            <Text type="supporting">
              No DNS answer for this host in the run's capture.
            </Text>
          )}
          <Text type="supporting">
            Reputation from the upstream feeds and lookup services; a question
            mark is "no source knows it".
          </Text>
        </Panel>
        <Screenshots page={page} runId={runId} analyzer={analyzer} />
      </VStack>
    </Grid>
  )
}

function Detections({ items }: { items: Detection[] }) {
  const [mode, setMode] = useState<'group' | 'deep'>('group')
  const [hidden, setHidden] = useState(false)
  const groups = [...new Set(items.map((d) => d.group))]
  return (
    <Panel
      title={`Detections ${formatNumber(items.length)}`}
      action={
        items.length ? (
          <HStack gap={2} vAlign="center">
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as 'group' | 'deep')}
              label="Detections view"
              size="sm"
            >
              <SegmentedControlItem value="group" label="Group" />
              <SegmentedControlItem value="deep" label="Deep" />
            </SegmentedControl>
            <Switch
              label="Hide all"
              value={hidden}
              onChange={setHidden}
              size="sm"
            />
          </HStack>
        ) : undefined
      }
    >
      {!items.length ? (
        <Text type="supporting">
          No detection fired on what the page showed.
        </Text>
      ) : hidden ? (
        <Text type="supporting">{`${formatNumber(items.length)} detections hidden.`}</Text>
      ) : mode === 'group' ? (
        <VStack gap={2}>
          {groups.map((g) => {
            const list = items.filter((d) => d.group === g)
            const worst = list.some((d) => d.severity === 'high')
              ? 'high'
              : list.some((d) => d.severity === 'medium')
                ? 'medium'
                : 'low'
            return (
              <HStack key={g} gap={2} vAlign="center" wrap="wrap">
                <Token size="sm" color={SEVERITY_COLOR[worst]} label={g} />
                <Text>{list.map((d) => d.name).join(' · ')}</Text>
              </HStack>
            )
          })}
        </VStack>
      ) : (
        <VStack gap={2}>
          {items.map((d) => (
            <VStack key={`${d.group}-${d.name}`} gap={0}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Token
                  size="sm"
                  color={SEVERITY_COLOR[d.severity]}
                  label={d.severity}
                />
                <Text weight="semibold">{d.name}</Text>
                <Text type="supporting">{d.group}</Text>
              </HStack>
              <Text type="supporting">{d.detail}</Text>
            </VStack>
          ))}
        </VStack>
      )}
    </Panel>
  )
}

function Screenshots({
  page,
  runId,
  analyzer,
}: {
  page: WebPage
  runId: string
  analyzer: string
}) {
  const [index, setIndex] = useState(Math.max(0, page.screenshots.length - 1))
  const [open, setOpen] = useState(false)
  // The frames are run artifacts, administrators' only (APIARY#3976, dash#546).
  const isAdmin = useIsAdmin()
  const shots = page.screenshots
  if (!shots.length)
    return (
      <Panel title="Screenshots">
        <Text type="supporting">
          No screen frame is assigned to this page. Any others the run kept are
          in its replay.
        </Text>
      </Panel>
    )
  if (!isAdmin)
    return (
      <Panel title={`Screenshots (${shots.length})`}>
        <Text type="supporting">
          Screenshots are run artifacts, for administrators only.
        </Text>
      </Panel>
    )
  const i = Math.min(index, shots.length - 1)
  const src = (n: number) =>
    artifactHref(
      runId,
      analyzer,
      `shot-${String(shots[n].index).padStart(2, '0')}`,
    )
  return (
    <Panel title={`Screenshots ${i + 1} of ${shots.length}`}>
      <VStack gap={2}>
        <Carousel aria-label="Screen frames of the run" gap={2}>
          {shots.map((s, n) => (
            <Thumbnail
              key={s.index}
              src={src(n)}
              alt={`Screen at ${s.at}`}
              label={s.at}
              onClick={() => {
                setIndex(n)
                setOpen(true)
              }}
            />
          ))}
        </Carousel>
        <Slider
          label="Screenshot timeline"
          value={i}
          min={0}
          max={shots.length - 1}
          step={1}
          marks={shots.map((_, n) => ({ value: n }))}
          formatValue={(v: number) => shots[v]?.at ?? ''}
          onChange={(v: number) => setIndex(v)}
        />
        <Text type="supporting">{`Frame ${i + 1}: ${formatDateTime(shots[i].at)}. Select a frame to see it full size.`}</Text>
      </VStack>
      <AppDialog
        isOpen={open}
        onClose={() => setOpen(false)}
        kind="large"
        width={1200}
      >
        <Layout
          header={
            <AppDialogHeader
              title={`Screenshot ${i + 1} of ${shots.length}`}
              subtitle={formatDateTime(shots[i].at)}
              hasDivider={false}
            />
          }
          content={
            <LayoutContent>
              <VStack gap={2}>
                <img
                  src={src(i)}
                  alt={`Screen at ${shots[i].at}`}
                  className="w-full rounded-lg"
                />
                <HStack gap={2}>
                  <Button
                    label="Previous"
                    size="sm"
                    variant="secondary"
                    isDisabled={i === 0}
                    onClick={() => setIndex(i - 1)}
                  />
                  <Button
                    label="Next"
                    size="sm"
                    variant="secondary"
                    isDisabled={i >= shots.length - 1}
                    onClick={() => setIndex(i + 1)}
                  />
                </HStack>
              </VStack>
            </LayoutContent>
          }
        />
      </AppDialog>
    </Panel>
  )
}

function DomChanges({ page }: { page: WebPage }) {
  if (!page.dom.diffs.length) {
    return (
      <Text type="supporting">
        {page.dom.snapshots
          ? 'The rendered page did not differ from what the server sent.'
          : 'No DOM snapshot of this page: DOM changes need a Chromium browser (Edge, Chrome) and a page that finished loading.'}
      </Text>
    )
  }
  return (
    <VStack gap={3}>
      <Text type="supporting">{`The page as served (${formatBytes(page.dom.servedSize)}) against the DOM the browser had built at each snapshot; lines starting with + were added by scripts, - removed.`}</Text>
      {page.dom.diffs.map((d, i) => (
        <Collapsible
          key={`${d.t}-${i}`}
          defaultIsOpen={i === page.dom.diffs.length - 1}
          trigger={
            <Text weight="semibold">{`Snapshot ${i + 1}${d.t ? ` at ${new Date(d.t * 1000).toLocaleTimeString()}` : ''}: ${formatNumber(d.addedElements)} added, ${formatNumber(d.removedElements)} removed`}</Text>
          }
        >
          <VStack gap={2}>
            <Text type="supporting">{`${d.title || '(no title)'} · ${formatBytes(d.size)} rendered`}</Text>
            <CodeBlock
              code={d.diff || '(no difference)'}
              language="diff"
              hasCopyButton
            />
            {d.cut && (
              <Text type="supporting">
                The diff is cut at 4,000 lines; the snapshot itself is kept with
                the run.
              </Text>
            )}
          </VStack>
        </Collapsible>
      ))}
    </VStack>
  )
}

function Requests({
  rows,
  runId,
  analyzer,
  hasBodies,
}: {
  rows: WebRequest[]
  runId: string
  analyzer: string
  hasBodies: boolean
}) {
  const { request } = Route.useSearch()
  const navigate = Route.useNavigate()
  const router = useRouter()
  const picked = rows.find((r) => r.i === request)
  const [showSystem, setShowSystem] = useState(false)
  const show = (next: number | undefined) =>
    void navigate({
      search: (prev) => ({ ...prev, tab: 'http', request: next }),
      // Opening one is a step Back undoes; another one takes its place.
      state: (prev) =>
        request === undefined ? { ...prev, viewerStep: true } : prev,
      replace: request !== undefined,
      resetScroll: false,
    })
  const activation = useRowActivation<WebRequest & { id: string }>({
    onActivate: (r) => show(r.i),
  })
  useReturnFocus(request, (closed) => `tr:has([data-web-request="${closed}"])`)
  const shown = rows.filter((r) => showSystem || !r.system)
  const t0 = rows[0]?.t ?? 0
  const list = (
    <VStack gap={2}>
      <Switch
        label="Include the browser's own background requests"
        value={showSystem}
        onChange={setShowSystem}
        size="sm"
      />
      {shown.length ? (
        <Table
          data={shown.map((r) => ({ ...r, id: String(r.i) }))}
          idKey="id"
          density="compact"
          hasHover
          textOverflow="truncate"
          plugins={{ activation }}
          columns={[
            {
              key: 't',
              header: 'Time',
              width: pixel(80),
              renderCell: (r) => (
                <Text type="code">{`+${(r.t - t0).toFixed(3)}`}</Text>
              ),
            },
            {
              key: 'proto',
              header: '',
              width: pixel(40),
              renderCell: (r) => (
                <Text type="code" data-web-request={r.i}>
                  {protoLabel(r.httpVersion)}
                </Text>
              ),
            },
            {
              key: 'status',
              header: 'Request',
              width: pixel(140),
              renderCell: (r) => (
                <HStack gap={1} vAlign="center">
                  <Text type="code">{r.method}</Text>
                  <Token
                    size="sm"
                    color={statusColor(r.status)}
                    label={
                      r.status ? String(r.status) : r.error ? 'error' : '…'
                    }
                  />
                </HStack>
              ),
            },
            {
              key: 'cc',
              header: '',
              width: pixel(40),
              renderCell: (r) => (
                <Text>{r.country ? flagOf(r.country) : ''}</Text>
              ),
            },
            {
              key: 'url',
              header: 'URL',
              width: proportional(4),
              renderCell: (r) => (
                <Text
                  type="code"
                  maxLines={1}
                  color={r.system ? 'secondary' : 'primary'}
                >
                  {r.url}
                </Text>
              ),
            },
            {
              key: 'content',
              header: 'Content',
              width: pixel(180),
              renderCell: (r) => {
                const k = contentKind(r.contentType)
                return (
                  <HStack gap={1} vAlign="center">
                    <Text type="supporting">
                      {formatBytes(r.responseBody.size)}
                    </Text>
                    {k !== 'none' && (
                      <Token size="sm" color={CONTENT_COLOR[k]} label={k} />
                    )}
                  </HStack>
                )
              },
            },
          ]}
        />
      ) : (
        <Text type="supporting">No requests attributed to this page.</Text>
      )}
    </VStack>
  )
  return (
    <SplitDetail
      wideAt={1400}
      record={request}
      list={list}
      detail={
        request !== undefined && (
          <DetailRegion
            record={request}
            title="Request details"
            subtitle={
              picked &&
              `${picked.method} ${picked.host || picked.url.slice(0, 80)}`
            }
            back="Back to requests"
            onBack={() =>
              'viewerStep' in router.state.location.state
                ? router.history.back()
                : show(undefined)
            }
          >
            {picked ? (
              <WebRequestDetails
                key={picked.i}
                row={picked}
                runId={runId}
                analyzer={analyzer}
                hasBodies={hasBodies}
              />
            ) : (
              <EmptyState
                title="No such request"
                description="This page's analysis has no request with this number."
              />
            )}
          </DetailRegion>
        )
      }
    />
  )
}

function PairTable({ rows }: { rows: Array<[string, string]> }) {
  if (!rows.length) return <Text type="supporting">None.</Text>
  return (
    <Table
      data={rows.map(([name, value], i) => ({ name, value, id: String(i) }))}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'name',
          header: 'Name',
          width: pixel(200),
          renderCell: (h) => <Text type="code">{h.name}</Text>,
        },
        {
          key: 'value',
          header: 'Value',
          width: proportional(3),
          renderCell: (h) => <Text type="code">{h.value}</Text>,
        },
      ]}
    />
  )
}

function WebRequestDetails({
  row,
  runId,
  analyzer,
  hasBodies,
}: {
  row: WebRequest
  runId: string
  analyzer: string
  hasBodies: boolean
}) {
  const req = useBody(runId, analyzer, hasBodies ? row.requestBody : null)
  const resp = useBody(runId, analyzer, hasBodies ? row.responseBody : null)
  const cookie = row.requestHeaders
    .filter(([k]) => k.toLowerCase() === 'cookie')
    .map(([, v]) => v)
    .join('; ')
  return (
    <VStack gap={3}>
      {row.error && (
        <Banner
          status="warning"
          title="The exchange failed"
          description={row.error}
        />
      )}
      <Collapsible
        trigger={<Text weight="semibold">Request</Text>}
        defaultIsOpen
      >
        <VStack gap={3}>
          <MetadataList orientation="vertical">
            <MetadataListItem label="URL">
              <Text type="code">{row.url}</Text>
            </MetadataListItem>
            <MetadataListItem label="Protocol">{`${protoLabel(row.httpVersion)} (${row.httpVersion})${row.tlsVersion ? ` over ${row.tlsVersion}` : ''}${row.alpn ? `, ALPN ${row.alpn}` : ''}`}</MetadataListItem>
            <MetadataListItem label="Method">{row.method}</MetadataListItem>
            <MetadataListItem label="Stream id">{`gateway flow ${row.i}`}</MetadataListItem>
            <MetadataListItem label="Server">{`${row.serverIp}:${row.serverPort}${row.country ? ` ${flagOf(row.country)} ${row.country}` : ''}${row.sni ? ` (${row.sni})` : ''}`}</MetadataListItem>
          </MetadataList>
          {row.pseudoHeaders.length > 0 && (
            <>
              <Text weight="semibold">Pseudo-headers</Text>
              <PairTable rows={row.pseudoHeaders} />
            </>
          )}
          <Text weight="semibold">{`Headers (${row.requestHeaders.length})`}</Text>
          <PairTable rows={row.requestHeaders} />
          {cookie && (
            <>
              <Text weight="semibold">Cookie</Text>
              <PairTable
                rows={cookie
                  .split(/;\s*/)
                  .filter(Boolean)
                  .map(
                    (c) =>
                      [
                        c.split('=')[0] ?? c,
                        c.includes('=') ? c.slice(c.indexOf('=') + 1) : '',
                      ] as [string, string],
                  )}
              />
            </>
          )}
          <Text weight="semibold">Body</Text>
          <Bytes
            bytes={req.data ?? new Uint8Array()}
            label="Request body"
            loading={req.isLoading}
          />
        </VStack>
      </Collapsible>
      <Collapsible
        trigger={<Text weight="semibold">Response</Text>}
        defaultIsOpen
      >
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Token
              size="sm"
              color={statusColor(row.status)}
              label={
                row.status
                  ? `${row.status} ${row.reason}`.trim()
                  : 'No response'
              }
            />
            {row.contentType && (
              <Token
                size="sm"
                color={CONTENT_COLOR[contentKind(row.contentType)]}
                label={row.contentType}
              />
            )}
            <Text type="supporting">{`${formatBytes(row.responseBody.size)} decoded, ${formatBytes(row.responseRawSize)} transferred`}</Text>
          </HStack>
          <Text weight="semibold">{`Headers (${row.responseHeaders.length})`}</Text>
          <PairTable rows={row.responseHeaders} />
          <Text weight="semibold">Body</Text>
          <Bytes
            bytes={resp.data ?? new Uint8Array()}
            label="Response body"
            loading={resp.isLoading}
          />
          {row.responseBody.truncated && (
            <Text type="supporting">
              Over 4 MiB: the first 4 MiB are kept; the PCAP with the TLS keys
              has all of it.
            </Text>
          )}
        </VStack>
      </Collapsible>
    </VStack>
  )
}

function Indicators({
  page,
  reputation,
}: {
  page: WebPage
  reputation: Record<string, Reputation>
}) {
  const [kind, setKind] = useState('all')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState('')
  const kinds = [...new Set(page.indicators.map((i) => i.kind))]
  const rows = page.indicators
    .filter((i) => kind === 'all' || i.kind === kind)
    .map((i) => ({ ...i, id: `${i.kind}:${i.value}` }))
  const copy = async () => {
    const chosen = rows.filter((r) => picked.has(r.id)).map((r) => r.value)
    try {
      await navigator.clipboard.writeText(chosen.join('\n'))
      setCopied(`Copied ${chosen.length}.`)
    } catch {
      setCopied('The browser refused the clipboard.')
    }
  }
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="end" wrap="wrap">
        <Selector
          label="Type"
          size="sm"
          options={[
            { value: 'all', label: `All (${page.indicators.length})` },
            ...kinds.map((k) => ({
              value: k,
              label: `${k} (${page.indicators.filter((i) => i.kind === k).length})`,
            })),
          ]}
          value={kind}
          onChange={(v) => v && setKind(v)}
        />
        <Button
          label="Select all shown"
          size="sm"
          variant="secondary"
          onClick={() => setPicked(new Set(rows.map((r) => r.id)))}
        />
        <Button
          label={`Copy selected (${rows.filter((r) => picked.has(r.id)).length})`}
          size="sm"
          variant="primary"
          isDisabled={!rows.some((r) => picked.has(r.id))}
          onClick={() => void copy()}
        />
        {copied && <Text type="supporting">{copied}</Text>}
      </HStack>
      {rows.length ? (
        <Table
          data={rows}
          idKey="id"
          density="compact"
          columns={[
            {
              key: 'pick',
              header: '',
              width: pixel(48),
              renderCell: (r) => (
                <CheckboxInput
                  label={`Select ${r.value}`}
                  isLabelHidden
                  value={picked.has(r.id)}
                  onChange={(on) =>
                    setPicked((prev) => {
                      const next = new Set(prev)
                      if (on) next.add(r.id)
                      else next.delete(r.id)
                      return next
                    })
                  }
                />
              ),
            },
            {
              key: 'kind',
              header: 'Type',
              width: pixel(80),
              renderCell: (r) => <Token size="sm" label={r.kind} />,
            },
            {
              key: 'rep',
              header: 'Rep',
              width: pixel(48),
              renderCell: (r) => <RepIcon rep={reputation[r.value]} />,
            },
            {
              key: 'value',
              header: 'Indicator',
              width: proportional(1),
              renderCell: (r) =>
                r.kind === 'url' ? (
                  <Text type="code">{r.value}</Text>
                ) : (
                  <ActionLink
                    href={`/ioc/${r.kind}/${encodeURIComponent(r.value)}`}
                  >
                    {r.value}
                  </ActionLink>
                ),
            },
          ]}
        />
      ) : (
        <Text type="supporting">No indicators.</Text>
      )}
      <Card>
        <Text type="supporting">
          Indicators are the hosts, addresses and non-GET or navigation URLs
          this page's own requests used; the browser's background traffic is
          left out.
        </Text>
      </Card>
    </VStack>
  )
}
