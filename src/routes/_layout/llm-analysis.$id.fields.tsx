import { createFileRoute } from '@tanstack/react-router'
import { StoredFields } from '#/components/StoredFields'
import { pageSsr } from '#/lib/pageSsr'

export const Route = createFileRoute('/_layout/llm-analysis/$id/fields')({
  ssr: pageSsr,
  component: FieldsTab,
  pendingComponent: FieldsTab,
})

function FieldsTab() {
  return <StoredFields kind="llm-analysis" id={Route.useParams().id} />
}
