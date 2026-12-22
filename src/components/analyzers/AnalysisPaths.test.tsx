// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AnalysisPaths } from './AnalysisPaths'
import { analysisPathsQuery } from '#/data/resources'

vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'UTC' }))

afterEach(cleanup)

it('names a result link with its visible text in the name', () => {
  const hash = 'a'.repeat(64)
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  client.setQueryData(analysisPathsQuery(hash, 'UTC').queryKey, {
    hash,
    rows: [
      {
        id: 'yara',
        label: 'YARA',
        status: 'completed',
        at_display: '22 Dec',
        detail: '',
        result_href: '/payloads/a/yara',
        result_label: 'YARA result',
      },
    ],
  } as never)
  render(
    <QueryClientProvider client={client}>
      <AnalysisPaths hash={hash} />
    </QueryClientProvider>,
  )
  const link = screen.getByRole('link', { name: 'YARA result' })
  expect('yara result').toContain(link.textContent.trim().toLowerCase())
})
