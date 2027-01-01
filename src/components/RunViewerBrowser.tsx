// The run viewer's Browser data tab: the pages a URL run opened, or the steps
// between them (apiary-dashboard#735). The view and the picked step are in the
// address.
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import type { Place } from '#/components/RunViewer'
import { RunViewerNavigation } from '#/components/RunViewerNavigation'
import { BrowserPages } from '#/components/RunViewerPages'

export function BrowserData({
  runId,
  analyzerId,
  place,
}: {
  runId: string
  analyzerId: string
  place: Place
}) {
  return (
    <VStack gap={3}>
      <HStack>
        <SegmentedControl
          label="Browser data view"
          size="sm"
          value={place.nav ?? 'pages'}
          onChange={(value) =>
            place.go({ nav: value === 'pages' ? null : (value as 'tree') })
          }
        >
          <SegmentedControlItem value="pages" label="Pages" />
          <SegmentedControlItem value="tree" label="How they were reached" />
          <SegmentedControlItem value="time" label="In order of time" />
        </SegmentedControl>
      </HStack>
      {place.nav ? (
        <RunViewerNavigation
          runId={runId}
          analyzerId={analyzerId}
          order={place.nav}
          selected={place.visit}
          // Picking takes the entry's place, as in the process tree; following
          // a step to what it came from is one Back undoes.
          onSelect={(visit) => place.go({ visit })}
          onFollow={(visit) => place.open({ visit })}
          onClose={() => place.go({ visit: null })}
        />
      ) : (
        <BrowserPages
          runId={runId}
          analyzerId={analyzerId}
          important={place.important ?? false}
        />
      )}
    </VStack>
  )
}
