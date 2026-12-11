// The Results menu of a run report (APIARY #4102, phase 2, slice 4): the exports
// the page can make itself, the local-LLM summary and Sigma rules (APIARY#4146,
// their own pages of the report), and the zip of the run's data. Downloads the
// page makes are built in the browser from the same model the page shows; the
// zip is built by the dashboard server (server/runZip.ts).
import { useState } from 'react'
import {
  DropdownMenu,
  DropdownMenuDivider,
  DropdownMenuItem,
} from '@astryxdesign/core/DropdownMenu'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Icon } from '@astryxdesign/core/Icon'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Banner } from '@astryxdesign/core/Banner'
import type { RunReportModel } from '#/lib/runReportModel'
import { IOC_LABEL } from '#/lib/runIocs'
import {
  jsonSummary,
  mispEvent,
  processSvg,
  stixBundle,
  textReport,
} from '#/lib/runExports'
import type { ExportContext } from '#/lib/runExports'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { prepareRunZipWrite } from '#/data/writes'
import type { RunZipGrant } from '#/data/types'
import { useDataMutation } from '#/lib/mutation'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'

/** Makes a file in the browser and starts its download. The object URL is released after the click. */
export function saveFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const context = (): ExportContext => ({
  uuid: () => crypto.randomUUID(),
  now: new Date().toISOString(),
})
const stem = (model: RunReportModel) =>
  `${model.kind}-${model.sha.slice(0, 12)}`

/** The zip of the run's data, without the sample, for whoever is signed in. */
export const runZipHref = (model: RunReportModel) =>
  `/api/run-zip/${encodeURIComponent(model.reportKind)}/${encodeURIComponent(model.reportId)}`

export function ResultsMenu({ model }: { model: RunReportModel }) {
  const isAdmin = useIsAdmin()
  const [sampleZip, setSampleZip] = useState(false)
  const iocText =
    model.iocs
      .map((i) => `${i.value}\t${IOC_LABEL[i.kind]}\t${i.source}`)
      .join('\n') + '\n'
  return (
    <>
      <DropdownMenu
        placement="below"
        alignment="end"
        menuWidth={320}
        button={{ label: 'Results', size: 'sm', variant: 'secondary' }}
      >
        <DropdownMenuItem
          label="Summary report"
          description="Summary and recommendations by the local LLM"
          href={`${model.basePath}/area/summary`}
        />
        <DropdownMenuItem
          label="Indicators (IOCs), text"
          description={`${model.iocs.length} indicator(s)`}
          onClick={() =>
            saveFile(`${stem(model)}-iocs.txt`, iocText, 'text/plain')
          }
        />
        <DropdownMenuDivider />
        <DropdownMenuItem
          label="Sigma rules"
          description="Written by the local LLM, checked by the Sigma linter"
          href={`${model.basePath}/area/sigma`}
        />
        <DropdownMenuItem
          label="Process graph"
          description="The tree on this page"
          onClick={() =>
            document.getElementById('section-process-graph')?.scrollIntoView()
          }
        />
        <DropdownMenuItem
          label="Malware configuration"
          description="Extracted by CAPE's extractors"
          onClick={() =>
            document.getElementById('section-config')?.scrollIntoView()
          }
        />
        <DropdownMenuItem
          label="ATT&CK matrix"
          description="Techniques the run named"
          onClick={() =>
            document.getElementById('section-attack')?.scrollIntoView()
          }
        />
        <DropdownMenuDivider />
        <DropdownMenuItem
          label="Text report"
          icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
          onClick={() =>
            saveFile(
              `${stem(model)}-report.txt`,
              textReport(model),
              'text/plain',
            )
          }
        />
        <DropdownMenuItem
          label="JSON summary"
          onClick={() =>
            saveFile(
              `${stem(model)}-summary.json`,
              jsonSummary(model),
              'application/json',
            )
          }
        />
        <DropdownMenuItem
          label="STIX 2.1"
          description="Indicators, ATT&CK patterns and a report"
          onClick={() =>
            saveFile(
              `${stem(model)}-stix.json`,
              stixBundle(model, context()),
              'application/json',
            )
          }
        />
        <DropdownMenuItem
          label="MISP JSON"
          description="An event with typed attributes"
          onClick={() =>
            saveFile(
              `${stem(model)}-misp.json`,
              mispEvent(model, context()),
              'application/json',
            )
          }
        />
        <DropdownMenuItem
          label="Process graph, SVG"
          onClick={() =>
            saveFile(
              `${stem(model)}-process-graph.svg`,
              processSvg(model),
              'image/svg+xml',
            )
          }
        />
        <DropdownMenuItem
          label="Download all data (zip)"
          description={
            isAdmin
              ? 'Report, captures, dropped-file metadata, screenshots, LLM output; no sample'
              : 'Report, dropped-file metadata and LLM output; captures and samples are for administrators'
          }
          href={runZipHref(model)}
        />
        {isAdmin && (
          <DropdownMenuItem
            label="Download all data with the sample"
            description="Encrypted zip (AES-256), the password is shown once"
            onClick={() => setSampleZip(true)}
          />
        )}
      </DropdownMenu>
      {isAdmin && sampleZip && (
        <SampleZipDialog model={model} onClose={() => setSampleZip(false)} />
      )}
    </>
  )
}

/** The zip with the live sample (administrators): a one-time link and its
 * password, made when the dialog opens. The password is shown here once; the
 * link works once, within ten minutes. */
function SampleZipDialog({
  model,
  onClose,
}: {
  model: RunReportModel
  onClose: () => void
}) {
  const prepare = useDataMutation(prepareRunZipWrite())
  const { error, guard } = useGuardedAction()
  const [grant, setGrant] = useState<RunZipGrant | null>(null)
  const [busy, setBusy] = useState(false)
  const make = async () => {
    setBusy(true)
    try {
      const answer = await guard(() =>
        prepare.mutateAsync([model.reportKind, model.reportId]),
      )
      if (answer) setGrant(answer)
    } finally {
      setBusy(false)
    }
  }
  return (
    <AppDialog
      isOpen
      onClose={onClose}
      kind="form"
      aria-label="Download all data with the sample"
    >
      <Layout
        padding={4}
        header={
          <AppDialogHeader
            title="Download all data with the sample"
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              <Banner
                status="warning"
                title="The zip holds live malware"
                description="The sample is in the archive, which is encrypted with AES-256. Open it only in an analysis environment and never run the sample outside a sandbox."
                collapsible={false}
              />
              {!grant ? (
                <Text>
                  The password is made for this one download and shown once,
                  here. Copy it before you close this dialog: it is not stored
                  anywhere and cannot be shown again.
                </Text>
              ) : (
                <VStack gap={2}>
                  <Text weight="semibold">Password for this zip</Text>
                  <CodeBlock
                    code={grant.password}
                    title="zip password"
                    width="100%"
                  />
                  <Text type="supporting">{`The link below works once, until ${new Date(grant.expiresAt).toLocaleTimeString()}. Open the zip with 7-Zip or any tool that reads AES-encrypted zips.`}</Text>
                </VStack>
              )}
              {error && <Text type="supporting">{error}</Text>}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider={false}>
            <HStack gap={2} vAlign="center">
              <StackItem size="fill" />
              <Button label="Close" variant="secondary" onClick={onClose} />
              {!grant ? (
                <Button
                  label="Make the password and the link"
                  variant="primary"
                  isLoading={busy}
                  onClick={() => void make()}
                />
              ) : (
                <Button
                  label="Download the encrypted zip"
                  variant="primary"
                  href={grant.href}
                />
              )}
            </HStack>
          </LayoutFooter>
        }
      />
    </AppDialog>
  )
}
