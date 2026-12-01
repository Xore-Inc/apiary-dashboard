/**
 * The dialog's top bar (addenda 4 and 5): the tabs Deep analysis and
 * Browser-only check, the live-video toggle, help and close, then the
 * Simple / Pro switch with the visibility summary beside or under it.
 */
import { AppDialogHeader } from '../../AppDialog'
import { LayoutHeader } from '@astryxdesign/core/Layout'
import { Heading, Text } from '@astryxdesign/core/Text'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Token } from '@astryxdesign/core/Token'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { TRACKING, visibilitySummary } from '#/lib/runPlan'
import type { RunDialog, RunTab, UiMode } from './useRunDialog'

/** The id of the dialog's body, which the two top tabs control. */
export const RUN_PANEL_ID = 'run-dialog-panel'

function Help() {
  return (
    <Popover placement="below" alignment="end" width={340} label="Help for the run dialog" content={
      <VStack gap={2}>
        <Heading level={3}>New analysis</Heading>
        <Text type="supporting">Deep analysis runs a captured sample through the analyzers you choose. Browser-only check opens a link in a browser alone, and arrives with URL mode.</Text>
        <Text type="supporting">Simple asks for the target, the guest and who may see the run, and Auto picks the analyzers and options from the sample. Pro shows every option; switching keeps what you entered.</Text>
        <Text type="supporting">An option that is greyed out says why: the chosen route cannot do it, or the capability is not built yet and names the issue that brings it.</Text>
      </VStack>
    }>
      <IconButton label="Help" icon={<Icon icon="info" />} variant="ghost" size="sm" />
    </Popover>
  )
}

export function TopBar({ d }: { d: RunDialog }) {
  const pro = d.mode === 'pro'
  const phone = useMediaQuery('(max-width: 640px)')
  return (
    <>
      <AppDialogHeader
        title="New analysis"
        hasDivider={false}
        endContent={
          <HStack gap={2} vAlign="center">
            <Switch label="Live video" isLabelHidden={phone} size="sm" value={false} onChange={() => undefined} isDisabled disabledMessage={`Arrives in Phase 4 (${TRACKING.liveVideo}).`} />
            <Token size="sm" label="Phase 4" />
            <Help />
          </HStack>
        }
      />
      <LayoutHeader hasDivider={false}>
        <VStack gap={2}>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <TabList value={d.state.tab} onChange={(v) => d.patch({ tab: v as RunTab })} size="sm" role="tablist">
              <Tab value="deep" label="Deep analysis" panelId={RUN_PANEL_ID} />
              <Tab value="browser" label="Browser-only check" panelId={RUN_PANEL_ID} />
            </TabList>
            <StackItem size="fill" />
            <SegmentedControl label="Options view" value={d.mode} size="sm" onChange={(v) => d.patch({ mode: v as UiMode })}>
              <SegmentedControlItem value="simple" label="Simple" />
              <SegmentedControlItem value="pro" label="Pro" />
            </SegmentedControl>
          </HStack>
          <HStack hAlign={pro ? 'end' : 'start'}>
            <Text type="supporting">{visibilitySummary(d.picks, d.state.privacy)}</Text>
          </HStack>
        </VStack>
      </LayoutHeader>
    </>
  )
}
