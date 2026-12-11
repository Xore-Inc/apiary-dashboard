// The key findings matrix (APIARY #4102, phase 2, slice 3): processes, signatures,
// network threats and MITRE techniques, each sorted into malicious, suspicious
// and key, with the items behind every count. Pure.
//
// Classes:
//  - processes: the process verdict (see runReport.ts). Malicious wrote or changed
//    something and used the network; suspicious did one of those; key is the
//    sample's own process.
//  - signatures and network threats: by CAPE's severity. 3 and up is malicious,
//    2 is suspicious, and anything lower is key.
//  - MITRE techniques: the class of the signature that named the technique; a
//    technique with no signature, as on Linux, is key.

import type { ProcessVerdict, ReportProcess } from '#/lib/runReport'
import { flattenProcesses } from '#/lib/runReport'
import type { ThreatRow } from '#/lib/runNetwork'

export type FindingClass = 'malicious' | 'suspicious' | 'key'
export const FINDING_CLASSES: FindingClass[] = [
  'malicious',
  'suspicious',
  'key',
]

export type FindingItem = {
  id: string
  label: string
  detail: string
  href?: string
}
export type FindingRow = {
  id: 'processes' | 'signatures' | 'network' | 'mitre'
  label: string
  /** Why the row is empty or short, when it is. */
  note: string
  cells: Record<FindingClass, FindingItem[]>
}

export type SignatureInput = {
  name: string
  severity: number
  description: string
}
export type TechniqueInput = { id: string; name: string; signature?: string }

const empty = (): Record<FindingClass, FindingItem[]> => ({
  malicious: [],
  suspicious: [],
  key: [],
})

export const classOfSeverity = (severity: number): FindingClass =>
  severity >= 3 ? 'malicious' : severity === 2 ? 'suspicious' : 'key'

const CLASS_OF_VERDICT: Partial<Record<ProcessVerdict, FindingClass>> = {
  malicious: 'malicious',
  suspicious: 'suspicious',
  key: 'key',
}

export function findingsMatrix(input: {
  processes: ReportProcess[]
  signatures: SignatureInput[]
  threats: ThreatRow[]
  techniques: TechniqueInput[]
  processHref: (process: ReportProcess) => string
  signaturesNote: string
  networkNote: string
  mitreNote: string
}): FindingRow[] {
  const processCells = empty()
  for (const process of flattenProcesses(input.processes)) {
    const cls = CLASS_OF_VERDICT[process.verdict]
    if (!cls) continue
    processCells[cls].push({
      id: process.key,
      label: `${process.name || 'unnamed'} (pid ${process.pid})`,
      detail: process.commandLine || process.path,
      href: input.processHref(process),
    })
  }

  const signatureCells = empty()
  for (const signature of input.signatures) {
    signatureCells[classOfSeverity(signature.severity)].push({
      id: signature.name,
      label: signature.name,
      detail: `severity ${signature.severity}: ${signature.description}`,
    })
  }

  const networkCells = empty()
  for (const threat of input.threats) {
    networkCells[classOfSeverity(threat.severity)].push({
      id: threat.id,
      label: threat.signature,
      detail: threat.description,
    })
  }

  const severityOf = new Map(
    input.signatures.map((s) => [s.name, s.severity] as const),
  )
  const mitreCells = empty()
  for (const technique of input.techniques) {
    const cls =
      technique.signature !== undefined && severityOf.has(technique.signature)
        ? classOfSeverity(severityOf.get(technique.signature) ?? 0)
        : 'key'
    mitreCells[cls].push({
      id: `${technique.id}-${technique.signature ?? ''}`,
      label: technique.id,
      detail: technique.signature
        ? `${technique.name} (from ${technique.signature})`
        : technique.name,
    })
  }

  return [
    { id: 'processes', label: 'Processes', note: '', cells: processCells },
    {
      id: 'signatures',
      label: 'Signatures',
      note: input.signaturesNote,
      cells: signatureCells,
    },
    {
      id: 'network',
      label: 'Network threats',
      note: input.networkNote,
      cells: networkCells,
    },
    {
      id: 'mitre',
      label: 'MITRE techniques',
      note: input.mitreNote,
      cells: mitreCells,
    },
  ]
}
