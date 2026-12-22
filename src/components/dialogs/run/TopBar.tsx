/**
 * The top of the run editor (addenda 4 and 5): the tabs Deep analysis and
 * Browser-only check, the Simple / Pro switch with the visibility summary
 * under it, and, beside the page's title, the live-video switch and help.
 */
import { Heading, Text } from '@astryxdesign/core/Text'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { Popover } from '@astryxdesign/core/Popover'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { visibilitySummary } from '#/lib/runPlan'
import { liveVideoGate } from '#/lib/runOptions'
import type { RunEditorState, RunTab, UiMode } from './useRunDialog'

/** The id of the editor's body, which the two top tabs control. */
export const RUN_PANEL_ID = 'run-editor-panel'

function Help() {
  return (
    <Popover
      placement="below"
      alignment="end"
      width={340}
      label="Help for the run editor"
      content={
        <VStack gap={2}>
          <Heading level={3}>New analysis</Heading>
          <Text type="supporting">
            Deep analysis runs a captured sample through the analyzers you
            choose. Browser-only check opens a link in a disposable browser in a
            sandbox guest, without running a file.
          </Text>
          <Text type="supporting">
            Simple asks for the target, the guest and who may see the run, and
            Auto picks the analyzers and options from the sample. Pro shows
            every option; switching keeps what you entered.
          </Text>
          <Text type="supporting">
            An option that is greyed out says why: the chosen route cannot do
            it, or the capability is not built yet and names the issue that
            brings it.
          </Text>
        </VStack>
      }
    >
      <IconButton
        label="Help"
        icon={<Icon icon="info" />}
        variant="ghost"
        size="sm"
      />
    </Popover>
  )
}

/** Live video (APIARY#4220): streams the guest's screen to the run's owner or
 * an admin while it runs and records it for the report. It follows the chosen
 * sandbox routes' `live_video` capability; with no sandbox analyzer picked
 * there is nothing to stream. Turning it off also drops analyst control. */
function LiveVideoSwitch({ d, phone }: { d: RunEditorState; phone: boolean }) {
  const gate = liveVideoGate(d.dynamic ? d.scoped : undefined)
  const on = Boolean(d.shared?.liveVideo) && !gate.isDisabled
  return (
    <Switch
      label="Live video"
      isLabelHidden={phone}
      size="sm"
      value={on}
      onChange={(v) =>
        d.setRun(
          v
            ? { liveVideo: true }
            : {
                liveVideo: false,
                ...(d.shared?.interactivity === 'live'
                  ? {
                      interactivity:
                        d.scoped?.interactivity[0]?.id ?? 'default',
                    }
                  : {}),
              },
        )
      }
      isDisabled={gate.isDisabled}
      disabledMessage={gate.reason}
    />
  )
}

/** Beside the page's title: the live-video switch and the help. */
export function EditorActions({ d }: { d: RunEditorState }) {
  const phone = useMediaQuery('(max-width: 640px)')
  return (
    <>
      <LiveVideoSwitch d={d} phone={phone} />
      <Help />
    </>
  )
}

/** The two kinds of analysis, the Simple / Pro switch, and who will see it. */
export function EditorTabs({ d }: { d: RunEditorState }) {
  return (
    <VStack gap={2}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <TabList
          value={d.state.tab}
          onChange={(v) => d.patch({ tab: v as RunTab })}
          size="sm"
          role="tablist"
        >
          <Tab value="deep" label="Deep analysis" panelId={RUN_PANEL_ID} />
          <Tab
            value="browser"
            label="Browser-only check"
            panelId={RUN_PANEL_ID}
          />
        </TabList>
        <StackItem size="fill" />
        <SegmentedControl
          label="Options view"
          value={d.mode}
          size="sm"
          onChange={(v) => d.patch({ mode: v as UiMode })}
        >
          <SegmentedControlItem value="simple" label="Simple" />
          <SegmentedControlItem value="pro" label="Pro" />
        </SegmentedControl>
      </HStack>
      <Text type="supporting">
        {visibilitySummary(d.picks, d.state.privacy)}
      </Text>
    </VStack>
  )
}
