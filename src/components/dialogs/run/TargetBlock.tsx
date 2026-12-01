/**
 * What the run is about: a captured sample, a URL, or a dropped file or email
 * (addenda 3 to 5). The three kinds keep their own input, so switching
 * between them (or between Simple and Pro) loses nothing.
 *
 * A URL cannot run yet and a file is matched by its SHA-256 against the
 * captured samples; both say so where the choice is made, with the issue.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { FileInput } from '@astryxdesign/core/FileInput'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Spinner } from '@astryxdesign/core/Spinner'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { formatBytes } from '#/lib/format'
import { FilterSelect } from '../../FilterSelect'
import { FILE_LIMIT_BYTES } from './useRunDialog'
import type { RunDialog, TargetKind, UrlMode } from './useRunDialog'

const validUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function TargetBlock({ d, compact = false }: { d: RunDialog; compact?: boolean }) {
  const { state, patch } = d
  const loading = d.listing.isLoading && !d.payload
  return (
    <VStack gap={3}>
      <SegmentedControl label="Target type" value={state.kind} layout="fill" onChange={(v) => patch({ kind: v as TargetKind })}>
        <SegmentedControlItem value="sample" label="Sample" />
        <SegmentedControlItem value="url" label="URL" />
        <SegmentedControlItem value="file" label="File or email" />
      </SegmentedControl>

      {state.kind === 'sample' && (
        <VStack gap={3}>
          {/* The visible label sits outside the control, and the control's own name carries its value (WCAG 2.5.3, label in name). */}
          <VStack gap={1}>
            <Text type="label">Captured sample</Text>
            {!compact && <Text type="supporting">Every captured sample. Type part of its hash, or its kind, platform, MIME type or source.</Text>}
            <FilterSelect
              label="Captured sample"
              isLabelHidden
              mode="single"
              options={[...d.listed, ...(d.payload && !d.listed.some((p) => p.hash === d.payload?.hash) ? [d.payload] : [])].map((p) => ({ value: p.hash, label: `${p.hash.slice(0, 16)}… · ${p.kind} · ${p.platform}` }))}
              value={state.hash ? [state.hash] : []}
              onChange={([hash]) => hash && patch({ hash, confirmPublish: false })}
              placeholder={loading ? 'Loading captured payloads…' : 'Pick a captured sample'}
              searchHint="Hash prefix, kind, platform, MIME type, source…"
              onSearch={d.search}
            />
          </VStack>
          {d.payload && <SampleSummary d={d} compact={compact} />}
        </VStack>
      )}

      {state.kind === 'url' && (
        <VStack gap={3}>
          <TextInput
            label="Address"
            value={state.url}
            onChange={(url) => patch({ url })}
            placeholder="https://example.test/page"
            description={compact ? undefined : 'Any link. Opened in a browser inside the VM once URL mode is available.'}
            status={state.url && !validUrl(state.url) ? { type: 'error', message: 'Enter an address that starts with http:// or https://.' } : undefined}
          />
          <SegmentedControl label="What to do with the link" value={state.urlMode} layout="fill" onChange={(v) => patch({ urlMode: v as UrlMode })} isDisabled disabledMessage="Arrives with URL mode (#4221).">
            <SegmentedControlItem value="browser" label="Open in browser" />
            <SegmentedControlItem value="download" label="Download file and start" />
          </SegmentedControl>
          <Banner status="info" title="URL analysis arrives with URL mode" description="The address is kept while you set the rest up, but a run cannot start from it yet (#4221)." />
        </VStack>
      )}

      {state.kind === 'file' && (
        <VStack gap={3}>
          <FileInput
            label="File or email"
            value={state.file}
            onChange={(f) => patch({ file: f as File | null, fileHash: '', fileState: f ? 'hashing' : 'idle' })}
            mode="dropzone"
            maxSize={FILE_LIMIT_BYTES}
            placeholder="Drop a file or an email (.eml, .msg), or choose one"
            description={`Up to ${formatBytes(FILE_LIMIT_BYTES)}. It is matched by SHA-256 against the captured samples.`}
          />
          {state.fileState === 'hashing' && (
            <HStack gap={2} vAlign="center">
              <Spinner size="sm" />
              <Text type="supporting">Reading the file…</Text>
            </HStack>
          )}
          {state.fileState === 'failed' && <Banner status="error" title="The file could not be read" description="Choose it again." />}
          {d.fileUnknown && <Banner status="warning" title="Not among the captured samples" description="Uploading a new sample is not available yet (#4222). Drop a file the honeypots have captured, or pick one from the captured samples." />}
          {d.payload && state.fileState === 'hashed' && <SampleSummary d={d} compact={compact} />}
        </VStack>
      )}
    </VStack>
  )
}

function SampleSummary({ d, compact }: { d: RunDialog; compact: boolean }) {
  const p = d.payload
  if (!p) return null
  return (
    <Card variant="muted" padding={3}>
      <MetadataList orientation="vertical">
        {!compact && (
          <MetadataListItem label="SHA-256">
            <Text type="code" maxLines={1}>
              {p.hash}
            </Text>
          </MetadataListItem>
        )}
        <MetadataListItem label="File">{`${p.kind} · ${p.platform} · ${formatBytes(p.sizeBytes)}`}</MetadataListItem>
        {!compact && <MetadataListItem label="Captured by">{p.sources.join(', ') || '—'}</MetadataListItem>}
        <MetadataListItem label="Classified as">{d.catalog ? `${d.catalog.classification.label}${d.catalog.classification.truncated ? ' (truncated)' : ''}` : '…'}</MetadataListItem>
      </MetadataList>
    </Card>
  )
}
