import { pageSsr } from '#/lib/pageSsr'
import { Grid } from '@astryxdesign/core/Grid'
import { Link } from '@astryxdesign/core/Link'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { ValueList } from '#/components/EntityBlocks'
import { Rest, Why, reasonOf } from '#/components/finding/Why'
import { usePageQuery } from '#/lib/query'
import { alertDetailQuery } from '#/data/resources'
import { browserTimeZone } from '#/lib/browserZone'

const parent = getRouteApi('/_layout/alerts/$key')

export const Route = createFileRoute('/_layout/alerts/$key/evidence')({
  ssr: pageSsr,
  component: AlertEvidence,
  pendingComponent: AlertEvidence,
})

/** The addresses and files the alert is about, as its rule recorded them. */
function AlertEvidence() {
  const alert = usePageQuery(
    alertDetailQuery(parent.useParams().key, browserTimeZone()),
  )
  const files = alert?.files
  return (
    <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
      <VStack gap={1}>
        <ValueList
          title="Source IPs"
          kind="source"
          values={alert?.sources.map((s) => s.address)}
          empty={
            (alert && reasonOf(alert, 'sources')) ||
            'This alert is about no address.'
          }
        />
        {alert && <Rest finding={alert} what="sources" />}
      </VStack>
      <Panel title={files ? `File hashes (${files.length})` : 'File hashes'}>
        {files?.length ? (
          <VStack gap={1}>
            {files.map((file) => (
              <Link key={file.sha256} href={file.href} hasUnderline>
                <Text
                  type="code"
                  color="inherit"
                  maxLines={3}
                  wordBreak="break-all"
                >
                  {file.sha256}
                </Text>
              </Link>
            ))}
          </VStack>
        ) : (
          alert && (
            <Why
              finding={alert}
              what="files"
              otherwise="This alert is about no file."
            />
          )
        )}
        {alert && <Rest finding={alert} what="files" />}
      </Panel>
    </Grid>
  )
}
