// Each rule match's own way to its source and to what names it
// (APIARY#5328). A match is read when it is opened; where there is one, it is
// open from the start.
import { useState } from 'react'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { VStack } from '@astryxdesign/core/Stack'
import { Panel } from '#/components/DashboardBlocks'
import type { Detection } from '#/data/types'
import { TrailRegion } from './TrailRegion'

export function DetectionTrails({ rows }: { rows: Detection[] | undefined }) {
  if (!rows?.length) return null
  return (
    <Panel title="Source of each match, and what names it">
      <VStack gap={2}>
        {rows.map((row) => (
          <Match key={row.id} row={row} isOnly={rows.length === 1} />
        ))}
      </VStack>
    </Panel>
  )
}

function Match({ row, isOnly }: { row: Detection; isOnly: boolean }) {
  const [isOpen, setOpen] = useState(isOnly)
  return (
    <Collapsible
      trigger={row.ruleTitle || row.ruleId}
      isOpen={isOpen}
      onOpenChange={setOpen}
    >
      {isOpen && <TrailRegion kind="detection" id={row.id} />}
    </Collapsible>
  )
}
