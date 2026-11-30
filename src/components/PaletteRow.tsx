import { Button } from '@astryxdesign/core/Button'
import { HStack, StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { PaletteItem } from '#/lib/paletteSource'

/** One palette result. The label is held to two lines with an ellipsis, and the
 * full text is the tooltip (Text's own truncation tooltip); an entity also has a
 * copy action for its value. Long unbroken values wrap inside the row, so the
 * palette never scrolls sideways (#palette). */
export function PaletteRow({ item }: { item: PaletteItem }) {
  const value = item.auxiliaryData?.value
  return (
    <HStack gap={2} vAlign="center">
      {/* The text takes the row's width and the copy action keeps its own (a static item does not shrink). */}
      <StackItem size="fill">
        <Text maxLines={2} wordBreak="break-all">
          {item.label}
        </Text>
      </StackItem>
      {value && (
        <Button
          label={`Copy ${value}`}
          size="sm"
          variant="secondary"
          onClick={(event) => {
            // The copy is not a selection: the palette stays open on the result.
            event.stopPropagation()
            void navigator.clipboard.writeText(value).catch(() => {})
          }}
        >
          Copy
        </Button>
      )}
    </HStack>
  )
}
