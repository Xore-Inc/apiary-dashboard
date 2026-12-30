// The pager of a list the backend pages forward only (`next`), with no total
// to count pages by. Both are links with the cursor in the address, so Back
// returns to the page before and a page can be shared.
import { HStack } from '@astryxdesign/core/Stack'
import { ActionLink } from '#/components/ActionLink'

export function ForwardPager({
  of,
  first,
  next,
}: {
  /** What is paged, for a screen reader: "produced files". */
  of: string
  /** Set on every page but the first. */
  first?: string
  /** Set while the backend has more. */
  next?: string
}) {
  if (!first && !next) return null
  return (
    <HStack hAlign="end" gap={4} wrap="wrap">
      {first && (
        <ActionLink href={first} label={`First page of ${of}`}>
          First page
        </ActionLink>
      )}
      {next && (
        <ActionLink href={next} label={`Next page of ${of}`}>
          Next page
        </ActionLink>
      )}
    </HStack>
  )
}
