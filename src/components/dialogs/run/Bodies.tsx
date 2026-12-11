/**
 * The two bodies of the run dialog over the one state: Simple's narrow three
 * steps (target, guest, privacy, with a compact "what to run") and Pro's
 * two-column grid (addenda 4 and 5). The options shown follow the analyzers
 * chosen (addendum 6): sandbox options only with a sandbox analyzer, scoped to
 * that route's capability list.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Divider } from '@astryxdesign/core/Divider'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { capability } from '#/lib/runOptions'
import { TRACKING } from '#/lib/runPlan'
import type { ReactNode } from 'react'
import { AnalyzerPanel, SimpleAnalyzerStep } from './AnalyzerPanel'
import {
  BrowserField,
  CommandLineFields,
  ControlFields,
  DurationField,
  ExtensionFields,
  ImageTabs,
  InteractivityField,
  NetworkPanel,
  PrivilegeFields,
  SoftwareFields,
  StartFields,
  scopeOf,
} from './OptionFields'
import { OsPicker } from './OsPicker'
import { PrivacyPanel, PrivacyRadio, PublishNotice } from './PrivacyPanel'
import { TargetBlock } from './TargetBlock'
import type { RunDialog } from './useRunDialog'

function MissingFile() {
  return (
    <Banner
      status="warning"
      title="This sample’s file is no longer in the sensor store"
      description="The analyzers are chosen from the file’s type, so none can be offered. The record and its earlier analyses are still on the payload page."
    />
  )
}

function Group({
  title,
  step,
  children,
}: {
  title: string
  step?: number
  children: ReactNode
}) {
  return (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center">
        {step !== undefined && <Token size="sm" label={String(step)} />}
        <Heading level={3}>{title}</Heading>
      </HStack>
      {children}
    </VStack>
  )
}

/** The Browser-only check (APIARY#4221): a disposable browser in a Windows
 * guest opens one link, in the guarded network unless another mode is
 * chosen. It records the redirects with every hop's headers, the page
 * screenshots, the network, and keeps whatever the page downloads as
 * payloads (never run outside the guest). */
export function BrowserOnlyBody({ d }: { d: RunDialog }) {
  const s = scopeOf(d)
  const row = d.rows.find((r) => r.id === 'browser')
  return (
    <VStack gap={5}>
      <TextInput
        label="Address"
        value={d.state.url}
        onChange={(url) => d.patch({ url, kind: 'url' })}
        placeholder="https://example.test/page"
        description="Any public http or https link. Only the guest opens it; this server never fetches it."
        status={
          d.state.url && d.catalogError
            ? { type: 'error', message: d.catalogError }
            : undefined
        }
      />
      {d.catalog && row && row.state !== 'ready' && (
        <Banner
          status="warning"
          title="The Browser-only check cannot run now"
          description={row.reason}
        />
      )}
      {s && (
        <>
          <OsPicker
            options={d.osOptions.filter(
              (o) => o.family !== 'Linux' && o.family !== 'Android',
            )}
            value={d.os}
            onChange={d.setOs}
          />
          <BrowserField s={s} />
          <Group title="Duration">
            <DurationField s={s} />
          </Group>
          <Group title="Network">
            <NetworkPanel s={s} />
          </Group>
          <InteractivityField s={s} />
          <Group title="Control and automation">
            <ControlFields s={s} />
          </Group>
        </>
      )}
      <Group title="Privacy and retention">
        <PrivacyPanel d={d} shown={d.fieldProblems} />
      </Group>
    </VStack>
  )
}

export function SimpleBody({ d }: { d: RunDialog }) {
  // APIARY#4370: who drives and the automation profile, also in Simple.
  const simpleScope = scopeOf(d)
  return (
    <VStack gap={5}>
      {d.catalogMissing && <MissingFile />}
      <Group title="Type a URL or drop a file to analyze" step={1}>
        <TargetBlock d={d} compact />
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="supporting">
            A file without an extension needs “Change extension to valid”, which
            is a Pro option.
          </Text>
          <Button
            label="Open Pro with it on"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (
                d.scoped &&
                capability(d.scoped, 'change_extension').supported
              )
                d.setRun({ changeExtension: true })
              d.patch({ mode: 'pro' })
            }}
          />
        </HStack>
      </Group>
      <Group title="What to run">
        <SimpleAnalyzerStep d={d} />
      </Group>
      <Group title="Choose the operating system" step={2}>
        {d.dynamic ? (
          <OsPicker options={d.osOptions} value={d.os} onChange={d.setOs} />
        ) : (
          <Text type="supporting">
            {d.catalog
              ? 'None needed: the analyzers chosen do not run the sample.'
              : 'Chosen once a sample is picked and an analyzer runs it.'}
          </Text>
        )}
      </Group>
      {d.dynamic && simpleScope && (
        <Group title="Who drives">
          <ControlFields s={simpleScope} compact />
        </Group>
      )}
      <Group title="Choose privacy settings" step={3}>
        <PrivacyRadio d={d} orientation="horizontal" />
        <PublishNotice d={d} />
      </Group>
    </VStack>
  )
}

export function ProBody({ d }: { d: RunDialog }) {
  const s = scopeOf(d)
  const routeKey = d.routes[0] ?? 'linux-sandbox'
  const shown = d.fieldProblems
  const unwired = d.picks.includes('windows') && d.routes.length === 0
  // Two columns when the dialog is wide enough for both; one below that (a phone gets the single column).
  const wide = useMediaQuery('(min-width: 900px)')
  return (
    <Grid columns={wide ? 2 : 1} columnGap={8} rowGap={5} align="start">
      <VStack gap={5}>
        <Group title="Target">
          <TargetBlock d={d} />
        </Group>
        {s ? (
          <>
            <Divider />
            <Group title="Where it starts">
              <StartFields s={s} />
              <ExtensionFields s={s} />
            </Group>
            <Group title="Command line">
              <CommandLineFields s={s} routeKey={routeKey} />
            </Group>
            <Group title="Duration">
              <DurationField s={s} />
            </Group>
            <Group title="Network">
              <NetworkPanel s={s} />
            </Group>
          </>
        ) : (
          <Banner
            status="info"
            title={
              unwired
                ? 'The Windows sandbox takes no run options yet'
                : 'No sandbox analyzer is chosen'
            }
            description={
              unwired
                ? `It runs with its defaults until it is wired to run options (${TRACKING.windowsRoute}).`
                : 'Start location, command line, duration and network apply to a sandbox run. Tick the Linux sandbox or CAPE in the analyzer panel and they appear.'
            }
          />
        )}
      </VStack>
      <VStack gap={5}>
        <Group title="Analyzers">
          {d.catalogMissing && <MissingFile />}
          <AnalyzerPanel d={d} shown={shown} />
        </Group>
        {d.dynamic && (
          <>
            <Divider />
            <Group title="Guest">
              <OsPicker options={d.osOptions} value={d.os} onChange={d.setOs} />
              {s && (
                <>
                  <PrivilegeFields s={s} />
                  <SoftwareFields s={s} />
                  <ImageTabs d={d} s={s} />
                  <InteractivityField s={s} />
                  <ControlFields s={s} />
                </>
              )}
            </Group>
          </>
        )}
        <Divider />
        <Group title="Privacy and retention">
          <PrivacyPanel d={d} shown={shown} />
        </Group>
      </VStack>
    </Grid>
  )
}
