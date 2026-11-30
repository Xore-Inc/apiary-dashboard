// The Results menu of a run report (APIARY #4102, phase 2, slice 4): the exports
// the page can make itself, and the items that wait for the local LLM and the
// zip, each with the reason it is not offered yet. Downloads are built in the
// browser from the same model the page shows.
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import type { RunReportModel } from '#/lib/runReportModel'
import { IOC_LABEL } from '#/lib/runIocs'
import { jsonSummary, mispEvent, processSvg, stixBundle, textReport } from '#/lib/runExports'
import type { ExportContext } from '#/lib/runExports'

const ZIP_REASON = 'The zip with the password rule (admin only, live samples excluded) is not built yet.'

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

const context = (): ExportContext => ({ uuid: () => crypto.randomUUID(), now: new Date().toISOString() })
const stem = (model: RunReportModel) => `${model.kind}-${model.sha.slice(0, 12)}`

export function ResultsMenu({ model }: { model: RunReportModel }) {
  const iocText = model.iocs.map((i) => `${i.value}\t${IOC_LABEL[i.kind]}\t${i.source}`).join('\n') + '\n'
  return (
    <DropdownMenu placement="below" alignment="end" menuWidth={300} button={{ label: 'Results', size: 'sm', variant: 'secondary' }}>
      <DropdownMenuItem label="Summary report" description="AI summary and recommendations: needs the local LLM, not built yet" isDisabled />
      <DropdownMenuItem label="Indicators (IOCs), text" description={`${model.iocs.length} indicator(s)`} onClick={() => saveFile(`${stem(model)}-iocs.txt`, iocText, 'text/plain')} />
      <DropdownMenuDivider />
      <DropdownMenuItem label="Sigma rules" description="Written by the local LLM and checked by a Sigma linter: not built yet" isDisabled />
      <DropdownMenuItem label="Process graph" description="The tree on this page" onClick={() => document.getElementById('section-process-graph')?.scrollIntoView()} />
      <DropdownMenuItem label="Malware configuration" description="Extracted by CAPE's extractors" onClick={() => document.getElementById('section-config')?.scrollIntoView()} />
      <DropdownMenuItem label="ATT&CK matrix" description="Techniques the run named" onClick={() => document.getElementById('section-attack')?.scrollIntoView()} />
      <DropdownMenuDivider />
      <DropdownMenuItem label="Text report" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} onClick={() => saveFile(`${stem(model)}-report.txt`, textReport(model), 'text/plain')} />
      <DropdownMenuItem label="JSON summary" onClick={() => saveFile(`${stem(model)}-summary.json`, jsonSummary(model), 'application/json')} />
      <DropdownMenuItem label="STIX 2.1" description="Indicators, ATT&CK patterns and a report" onClick={() => saveFile(`${stem(model)}-stix.json`, stixBundle(model, context()), 'application/json')} />
      <DropdownMenuItem label="MISP JSON" description="An event with typed attributes" onClick={() => saveFile(`${stem(model)}-misp.json`, mispEvent(model, context()), 'application/json')} />
      <DropdownMenuItem label="Process graph, SVG" onClick={() => saveFile(`${stem(model)}-process-graph.svg`, processSvg(model), 'image/svg+xml')} />
      <DropdownMenuItem label="Download all data (zip)" description={ZIP_REASON} isDisabled />
    </DropdownMenu>
  )
}
