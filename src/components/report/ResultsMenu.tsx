// The Results menu of a run report (APIARY #4102, phase 2, slice 4): the
// exports, the local-LLM summary and Sigma rules (APIARY#4146, their own pages
// of the report), and the zip of the run's data. STIX and MISP are built by the
// backend, the same files the zip carries (dash#727); the text report, JSON
// summary, IOC list and graph are built from the model the page shows. The zip
// (APIARY#4560) is only offered to administrators.
import {
  DropdownMenu,
  DropdownMenuDivider,
  DropdownMenuItem,
} from '@astryxdesign/core/DropdownMenu'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import type { RunReportModel } from '#/lib/runReportModel'
import { IOC_LABEL } from '#/lib/runIocs'
import { jsonSummary, processSvg, textReport } from '#/lib/runExports'
import { useIsAdmin } from '#/lib/session'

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

const stem = (model: RunReportModel) =>
  `${model.kind}-${model.sha.slice(0, 12)}`

/** One export of the run, built by the backend as the zip carries it (dash#727). */
export const runExportHref = (
  model: RunReportModel,
  name: 'stix-2.1.json' | 'misp-event.json' | 'attack-layer.json',
) =>
  `/api/run-export/${encodeURIComponent(model.reportKind)}/${encodeURIComponent(model.reportId)}/${name}`

/** The zip of the run's whole data, built by the backend (APIARY#4560). Administrators. */
export const runZipHref = (model: RunReportModel) =>
  `/api/run-zip/${encodeURIComponent(model.reportKind)}/${encodeURIComponent(model.reportId)}`

export function ResultsMenu({ model }: { model: RunReportModel }) {
  const isAdmin = useIsAdmin()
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
          description={`${model.iocs.length} indicator(s), made in the browser from this page`}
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
          description="Only what this page shows, made in the browser"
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
          description="Only what this page shows, made in the browser"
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
          href={runExportHref(model, 'stix-2.1.json')}
        />
        <DropdownMenuItem
          label="MISP JSON"
          description="An event with typed attributes"
          href={runExportHref(model, 'misp-event.json')}
        />
        <DropdownMenuItem
          label="ATT&CK Navigator layer"
          description="The run's techniques; one run's activity, not detection coverage"
          href={runExportHref(model, 'attack-layer.json')}
        />
        <DropdownMenuItem
          label="Process graph, SVG"
          description="Only what this page shows, made in the browser"
          onClick={() =>
            saveFile(
              `${stem(model)}-process-graph.svg`,
              processSvg(model),
              'image/svg+xml',
            )
          }
        />
        {isAdmin && (
          <DropdownMenuItem
            label="Small bundle, report only"
            description="See what it includes and leaves out, then download it"
            href={`${model.basePath}/area/downloads`}
          />
        )}
        {isAdmin && (
          <DropdownMenuItem
            label="Download all data (zip)"
            description="Record, AI output, captures, logs and the sample with a manifest; malicious content is encrypted with the password infected"
            href={runZipHref(model)}
          />
        )}
      </DropdownMenu>
    </>
  )
}
