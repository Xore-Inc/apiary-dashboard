import { useSearchHint } from '#/lib/session'
/**
 * What the run is about: a captured sample, a URL, or a dropped file or email
 * (addenda 3 to 5). The three kinds keep their own input, so switching
 * between them (or between Simple and Pro) loses nothing.
 *
 * A URL is checked by the backend and opened only inside a sandbox guest
 * (APIARY#4221). A file is matched by its SHA-256 against the captured
 * samples, and uploaded when none matches (APIARY#4222); an email's
 * attachments and links can then be picked as the target.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { FileInput } from '@astryxdesign/core/FileInput'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Spinner } from '@astryxdesign/core/Spinner'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { formatBytes } from '#/lib/format'
import { useNavigate } from '@tanstack/react-router'
import { createArchiveSelectionWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { FilterSelect } from '../../FilterSelect'
import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { FILE_LIMIT_BYTES, validUrl } from './useRunDialog'
import type { RunEditorState, TargetKind, UrlMode } from './useRunDialog'

export function TargetBlock({
  d,
  compact = false,
}: {
  d: RunEditorState
  compact?: boolean
}) {
  const { state, patch } = d
  const loading = d.listing.isLoading
  const hint = useSearchHint()
  return (
    <VStack gap={3}>
      <SegmentedControl
        label="Target type"
        value={state.kind}
        layout="fill"
        onChange={(v) => patch({ kind: v as TargetKind })}
      >
        <SegmentedControlItem value="sample" label="Sample" />
        <SegmentedControlItem value="url" label="URL" />
        <SegmentedControlItem value="file" label="File or email" />
      </SegmentedControl>

      {state.kind === 'sample' && (
        <VStack gap={3}>
          {/* The visible label sits outside the control, and the control's own name carries its value (WCAG 2.5.3, label in name). */}
          <VStack gap={1}>
            <Text type="label">Captured sample</Text>
            {!compact && (
              <Text type="supporting">
                {hint
                  ? `Every captured sample. Type its whole hash, kind, platform, MIME type or source. ${hint}`
                  : 'Every captured sample. Type part of its hash, or its kind, platform, MIME type or source.'}
              </Text>
            )}
            <FilterSelect
              label="Captured sample"
              isLabelHidden
              mode="single"
              options={d.targets?.options ?? []}
              value={state.hash ? [state.hash] : []}
              // An empty choice is the Clear action.
              onChange={(picked) => patch({ hash: picked.at(0) ?? '' })}
              isSearching={d.searching}
              placeholder={
                loading
                  ? 'Loading captured payloads…'
                  : 'Pick a captured sample'
              }
              searchHint={
                hint
                  ? 'Whole hash, kind, platform, MIME type, source…'
                  : 'Hash prefix, kind, platform, MIME type, source…'
              }
              status={d.searchStatus}
              onSearch={d.search}
            />
          </VStack>
          {d.targets?.note && <Text type="supporting">{d.targets.note}</Text>}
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
            description={
              compact
                ? undefined
                : 'Any public http or https link. Only the sandbox guest opens it, behind the run’s network mode; this server never fetches it.'
            }
            status={
              state.url && !validUrl(state.url)
                ? {
                    type: 'error',
                    message:
                      'Enter an address that starts with http:// or https://.',
                  }
                : d.urlTarget && validUrl(state.url) && d.catalogError
                  ? { type: 'error', message: d.catalogError }
                  : undefined
            }
          />
          <SegmentedControl
            label="What to do with the link"
            value={state.urlMode}
            layout="fill"
            onChange={(v) => patch({ urlMode: v as UrlMode })}
          >
            <SegmentedControlItem value="browser" label="Open in browser" />
            <SegmentedControlItem
              value="download"
              label="Download file and start"
            />
          </SegmentedControl>
        </VStack>
      )}

      {state.kind === 'file' && (
        <VStack gap={3}>
          <FileInput
            label="File or email"
            value={state.file}
            // Everything read or uploaded for the file before goes with it,
            // so the target is always the file shown (#678).
            onChange={(f) =>
              patch({
                file: f as File | null,
                fileHash: '',
                fileState: f ? 'hashing' : 'idle',
                upload: null,
                uploadState: 'idle',
                uploadError: '',
              })
            }
            mode="dropzone"
            maxSize={FILE_LIMIT_BYTES}
            placeholder="Drop a file or an email (.eml, .msg), or choose one"
            description={`Up to ${formatBytes(FILE_LIMIT_BYTES)}. Matched by SHA-256 against the captured samples; a new file is uploaded and kept as an uploaded payload, never counted as a capture.`}
          />
          {state.fileState === 'hashing' && (
            <HStack gap={2} vAlign="center">
              <Spinner size="sm" />
              <Text type="supporting">Reading the file…</Text>
            </HStack>
          )}
          {state.fileState === 'failed' && (
            <Banner
              status="error"
              title="The file could not be read"
              description="Choose it again."
            />
          )}
          {d.fileUnknown && (
            <Banner
              status="info"
              title="Not among the captured samples"
              description="Upload it to analyze it. It is stored under its SHA-256 as an uploaded payload; an email’s attachments become payloads and its links URL targets. Nothing runs on the server."
              endContent={
                <Button
                  label="Upload and analyze"
                  variant="primary"
                  size="sm"
                  isLoading={state.uploadState === 'uploading'}
                  onClick={() => void d.uploadDropped()}
                />
              }
            />
          )}
          {state.uploadState === 'failed' && (
            <Banner
              status="error"
              title="The upload was refused"
              description={state.uploadError}
            />
          )}
          {state.upload && <UploadSummary d={d} />}
          {d.payload && state.fileState === 'hashed' && !state.upload && (
            <SampleSummary d={d} compact={compact} />
          )}
        </VStack>
      )}
    </VStack>
  )
}

function SampleSummary({
  d,
  compact,
}: {
  d: RunEditorState
  compact: boolean
}) {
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
        {!compact && (
          <MetadataListItem label="Captured by">
            {p.sources.join(', ') || '—'}
          </MetadataListItem>
        )}
        <MetadataListItem label="Classified as">
          {d.catalog
            ? `${d.catalog.classification.label}${d.catalog.classification.truncated ? ' (truncated)' : ''}`
            : '…'}
        </MetadataListItem>
      </MetadataList>
      {d.catalog?.classification.code === 'zip' && (
        <ChooseMembers hash={p.hash} />
      )}
    </Card>
  )
}

/** apiary-dashboard#673: list the archive and pick members before anything
 * runs. */
function ChooseMembers({ hash }: { hash: string }) {
  const navigate = useNavigate()
  const create = useDataMutation(createArchiveSelectionWrite())
  const { error, guard } = useGuardedAction()
  const open = async () => {
    const made = await guard(() => create.mutateAsync([hash]))
    if (made)
      await navigate({ to: '/analysis/archive/$id', params: { id: made.id } })
  }
  return (
    <VStack gap={2}>
      <HStack>
        <Button
          label="Choose members first"
          variant="secondary"
          size="sm"
          isLoading={create.isPending}
          onClick={() => void open()}
        />
      </HStack>
      {error && <Text type="supporting">{error}</Text>}
    </VStack>
  )
}

/** What the upload became, and for an email which part to analyze. */
function UploadSummary({ d }: { d: RunEditorState }) {
  const u = d.state.upload
  if (!u) return null
  const parts = u.email
    ? [
        ...u.email.attachments
          .filter((a) => a.sha256)
          .map((a) => ({
            value: `a:${a.sha256}`,
            label: `Attachment ${a.name} · ${a.kind} · ${formatBytes(a.size)}`,
          })),
        ...u.email.urls.map((url) => ({
          value: `u:${url}`,
          label: `Link ${url}`,
        })),
      ]
    : []
  return (
    <Card variant="muted" padding={3}>
      <VStack gap={3}>
        <MetadataList orientation="vertical">
          <MetadataListItem label="Uploaded">{`${u.name || 'file'} · ${u.kind} · ${formatBytes(u.size)}${u.isNew ? '' : ' (already stored)'}`}</MetadataListItem>
          <MetadataListItem label="SHA-256">
            <Text type="code" maxLines={1}>
              {u.sha256}
            </Text>
          </MetadataListItem>
          {u.email && (
            <MetadataListItem label="Email">{`${u.email.format.toUpperCase()} · “${u.email.subject || 'no subject'}” from ${u.email.from || 'unknown'} · ${u.email.attachments.length} attachment(s), ${u.email.urls.length} link(s)`}</MetadataListItem>
          )}
        </MetadataList>
        {u.kind === 'zip' && <ChooseMembers hash={u.sha256} />}
        {u.email && parts.length > 0 && (
          <Selector
            label="Analyze a part of the email instead"
            placeholder="Pick an attachment or a link"
            options={parts}
            value={undefined}
            onChange={(v: string) =>
              v.startsWith('a:')
                ? d.useEmailPart({ kind: 'attachment', sha256: v.slice(2) })
                : d.useEmailPart({ kind: 'url', url: v.slice(2) })
            }
          />
        )}
        {u.email && u.email.skipped.length > 0 && (
          <Text type="supporting">{`Not extracted: ${u.email.skipped.join('; ')}`}</Text>
        )}
      </VStack>
    </Card>
  )
}
