// #600 (threat model APIARY#3751, section 11.1): no raw-HTML sink outside the
// one audited line. The CSP nonce stops an injected script, not injected
// markup that rewrites what an analyst reads, so a sink rendering captured
// payload or event text would be a hole the nonce does not cover.
//
// A scan of the whole src/ tree, not a file list, so it cannot be narrower
// than the code. Test files are left out: they run under jsdom and never
// ship. A new sink fails here; the fix is to render text through React
// (which escapes it), not to extend ALLOWED.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '..')

/** Every way markup reaches the DOM unescaped. Reading `outerHTML` (the
 * problem report's page snapshot) is not one; assigning it is. */
const SINK =
  /dangerouslySetInnerHTML|\.(?:inner|outer)HTML\s*\+?=(?!=)|insertAdjacentHTML|document\.write(?:ln)?\s*\(|\bsrc[dD]oc\b|createContextualFragment|parseFromString|setHTMLUnsafe|parseHTMLUnsafe/

/** The audited sinks: file and exact line. __root.tsx injects the constant
 * EARLY_SCRIPTS (early link and button clicks) with the request's CSP
 * nonce. */
const ALLOWED = [
  {
    file: 'routes/__root.tsx',
    line: 'dangerouslySetInnerHTML={{ __html: EARLY_SCRIPTS }}',
  },
]

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(?:tsx?|jsx?|mjs)$/.test(entry.name) &&
      !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : []
  })
}

/** The sinks in one file, as `file:line: text`, less the audited ones. */
function sinksIn(file: string, text: string): string[] {
  return text.split('\n').flatMap((raw, i) => {
    const line = raw.trim()
    if (!SINK.test(line)) return []
    if (ALLOWED.some((a) => a.file === file && a.line === line)) return []
    return [`${file}:${i + 1}: ${line}`]
  })
}

describe('raw-HTML sinks (#600)', () => {
  it('src/ has none outside the audited line', () => {
    const found = sources(SRC).flatMap((path) =>
      sinksIn(path.slice(SRC.length + 1), readFileSync(path, 'utf8')),
    )
    expect(
      found,
      'render text through React instead of a raw-HTML sink',
    ).toEqual([])
  })

  it('the audited line is still there (so the allowlist cannot go stale)', () => {
    for (const { file, line } of ALLOWED)
      expect(
        readFileSync(join(SRC, file), 'utf8')
          .split('\n')
          .map((l) => l.trim()),
      ).toContain(line)
  })

  it('catches each sink, in a route or anywhere else', () => {
    const probes = [
      '<div dangerouslySetInnerHTML={{ __html: event.detail }} />',
      'el.innerHTML = payload',
      'el.outerHTML += row',
      "el.insertAdjacentHTML('beforeend', text)",
      'document.write(text)',
      'document.writeln(text)',
      '<iframe srcDoc={report} />',
      'range.createContextualFragment(text)',
      "new DOMParser().parseFromString(text, 'text/html')",
      'el.setHTMLUnsafe(text)',
    ]
    for (const probe of probes)
      expect(
        sinksIn('routes/_layout/events.$id.tsx', probe),
        probe,
      ).toHaveLength(1)
    // The audited line, copied into another file, is a new sink.
    expect(sinksIn('routes/other.tsx', ALLOWED[0].line)).toHaveLength(1)
  })

  it('leaves reads and comparisons alone', () => {
    for (const fine of [
      'const snapshot = document.documentElement.outerHTML.slice(0, 10)',
      'if (el.innerHTML === "") return',
      'const text = node.textContent',
    ])
      expect(sinksIn('components/X.tsx', fine), fine).toEqual([])
  })
})
