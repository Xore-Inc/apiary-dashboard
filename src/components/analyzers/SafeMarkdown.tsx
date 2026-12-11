// Model-written Markdown, rendered safely (APIARY#4173). Astryx's Markdown
// parses to React elements, never to HTML: raw HTML in the source is not
// rendered as markup (React escapes it as text), and its URL policy already
// drops javascript:/data: links. On top of that, a model's answer about a
// captured sample quotes attacker URLs (C2 endpoints, droppers), so nothing
// here is clickable or fetched: a link renders as its text with the address
// beside it as code, and an image as its alt text and address. Bare URLs stay
// literal (autolink is left off).
import { Markdown } from '@astryxdesign/core/Markdown'
import type { MarkdownComponents } from '@astryxdesign/core/Markdown'
import { Text } from '@astryxdesign/core/Text'
import type { ReactNode } from 'react'

const textOf = (node: ReactNode): string =>
  typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : Array.isArray(node)
      ? node.map(textOf).join('')
      : ''

function InertLink({ href, children }: { href: string; children: ReactNode }) {
  const label = textOf(children)
  return (
    <>
      {children}
      {href && href !== label && (
        <>
          {' '}
          <Text type="code" display="inline">{`(${href})`}</Text>
        </>
      )}
    </>
  )
}

function InertImage({ src, alt }: { src: string; alt: string }) {
  return (
    <Text
      type="supporting"
      display="inline"
    >{`[image${alt ? `: ${alt}` : ''}${src ? ` · ${src}` : ''}]`}</Text>
  )
}

const COMPONENTS: Partial<MarkdownComponents> = {
  link: InertLink,
  image: InertImage,
}

export function SafeMarkdown({
  children,
  headingLevelStart = 4,
}: {
  children: string
  headingLevelStart?: 1 | 2 | 3 | 4 | 5 | 6
}) {
  return (
    <Markdown
      density="compact"
      headingLevelStart={headingLevelStart}
      components={COMPONENTS}
    >
      {children}
    </Markdown>
  )
}
