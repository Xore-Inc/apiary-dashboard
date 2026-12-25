// Why a part of a finding is empty, or partly empty: the backend's sentences,
// where the part stands.
import { Text } from '@astryxdesign/core/Text'
import type { CountedPart, Finding } from '#/data/contracts/findings'
import { formatNumber } from '#/lib/format'

export const saysWhy = (finding: Finding, what: string): boolean =>
  finding.missing.some((missing) => missing.what === what)

/** The same sentences as one string, for a part that takes only text. */
export const reasonOf = (finding: Finding, what: string): string =>
  finding.missing
    .map((missing) => (missing.what === what ? missing.why : ''))
    .join(' ')
    .trim()

export function Why({
  finding,
  what,
  otherwise,
}: {
  finding: Finding
  what: string
  /** Shown where the backend gives no reason. */
  otherwise?: string
}) {
  if (!saysWhy(finding, what))
    return otherwise ? <Text type="supporting">{otherwise}</Text> : null
  return finding.missing.map((missing) =>
    missing.what === what ? (
      <Text key={missing.why} type="supporting">
        {missing.why}
      </Text>
    ) : null,
  )
}

/** Says that a list is shortened, with the backend's count of the whole. */
export function Rest({
  finding,
  what,
}: {
  finding: Finding
  what: CountedPart
}) {
  const list = finding.counts[what]
  if (!list.more) return null
  return (
    <Text type="supporting">
      {list.count === null ? 'and more' : `${formatNumber(list.count)} in all`}
    </Text>
  )
}
