// The one line a finding's first screen needs (APIARY#5328): which sensor,
// which session, which source and which file. Every link is the backend's;
// a part it could not fill says why, in the backend's words.
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { CountedPart, Finding } from '#/data/contracts/findings'
import { Rest, Why, saysWhy } from './Why'

interface Entry {
  text: string
  /** Empty: shown, not linked. */
  href: string
}

export function FindingLinks({
  finding,
  omit,
}: {
  finding: Finding
  /** A part the page lists by itself. */
  omit?: CountedPart
}) {
  const parts: Array<{
    what: CountedPart
    one: string
    many: string
    isCode: boolean
    entries: Entry[]
  }> = [
    {
      what: 'sensors',
      one: 'Sensor',
      many: 'Sensors',
      isCode: false,
      entries: finding.sensors.map((s) => ({ text: s.name, href: s.href })),
    },
    {
      what: 'sessions',
      one: 'Session',
      many: 'Sessions',
      isCode: true,
      entries: finding.sessions.map((s) => ({ text: s.id, href: s.href })),
    },
    {
      what: 'sources',
      one: 'Source',
      many: 'Sources',
      isCode: true,
      entries: finding.sources.map((s) => ({ text: s.address, href: s.href })),
    },
    {
      what: 'files',
      one: 'File',
      many: 'Files',
      isCode: true,
      entries: finding.files.map((f) => ({
        text: f.sha256 || f.md5,
        href: f.href,
      })),
    },
    {
      what: 'networks',
      one: 'Network',
      many: 'Networks',
      isCode: true,
      entries: finding.networks.map((n) => ({ text: n.cidr, href: n.href })),
    },
  ]
  // A part with nothing in it and no reason is one this kind of finding
  // does not have.
  const has = (part: (typeof parts)[number]) =>
    part.what !== omit &&
    (part.entries.length > 0 || saysWhy(finding, part.what))
  if (!parts.some(has)) return null
  return (
    <MetadataList orientation="horizontal" columns="multi">
      {parts.map((part) =>
        has(part) ? (
          <MetadataListItem
            key={part.what}
            label={part.entries.length > 1 ? part.many : part.one}
          >
            <HStack gap={2} wrap="wrap">
              {part.entries.map((entry) => (
                <EntryLink
                  key={entry.href || entry.text}
                  entry={entry}
                  isCode={part.isCode}
                />
              ))}
              <Rest finding={finding} what={part.what} />
              <Why finding={finding} what={part.what} />
            </HStack>
          </MetadataListItem>
        ) : null,
      )}
    </MetadataList>
  )
}

function EntryLink({ entry, isCode }: { entry: Entry; isCode: boolean }) {
  const text = isCode ? (
    <Text type="code" color="inherit" wordBreak="break-all">
      {entry.text}
    </Text>
  ) : (
    entry.text
  )
  return entry.href ? (
    <Link href={entry.href} hasUnderline>
      {text}
    </Link>
  ) : (
    <Text>{text}</Text>
  )
}
