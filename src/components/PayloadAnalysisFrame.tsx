// The frame of a payload's analysis pages (dash#836): the payload's hash is
// the title; latest analysis, indicators and history are the views.
import type { ReactNode } from 'react'
import { EntityFrame } from '#/components/EntityFrame'

export function PayloadAnalysisFrame({
  hash,
  children,
}: {
  hash: string
  children: ReactNode
}) {
  return (
    <EntityFrame
      kind="Payload analysis"
      title={hash}
      description="Payload analysis"
      basePath={`/payload-analysis/${encodeURIComponent(hash)}`}
    >
      {children}
    </EntityFrame>
  )
}
