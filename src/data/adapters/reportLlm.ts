// The run report's local-LLM jobs (APIARY#4146): run_report_llm.rs's queue
// documents as the page reads them. The drainer (report_llm.py) writes the
// result; this keeps every rule and the whole summary, and drops nothing but
// what the page has no use for.
import type {
  RunReportLlm,
  RunReportLlmJob,
  RunReportSigmaRule,
} from '#/data/types'
import type {
  RunReportLlmJobWire,
  RunReportLlmWire,
} from '#/data/contracts/evidence'
import { runState } from '#/data/runState'

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string =>
  typeof value === 'string' ? value : ''
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const strings = (value: unknown): string[] =>
  list(value).filter((v): v is string => typeof v === 'string')

function sigmaRule(value: unknown): RunReportSigmaRule {
  const row = record(value)
  return {
    title: text(row.title),
    level: text(row.level),
    logsource: Object.fromEntries(
      Object.entries(record(row.logsource)).filter(
        (e): e is [string, string] => typeof e[1] === 'string',
      ),
    ),
    tags: strings(row.tags),
    rule: text(row.rule),
    query: strings(row.query),
    warnings: strings(row.warnings),
  }
}

export function runReportLlmJob(wire: RunReportLlmJobWire): RunReportLlmJob {
  const status = runState(wire.status)
  const result = record(wire.result)
  const done = status === 'completed'
  const attempts = list(result.attempts).map(record)
  const linter = record(result.linter)
  return {
    status,
    model: wire.model,
    requestedAt: wire.requested_at,
    startedAt: wire.started_at ?? '',
    finishedAt: wire.finished_at ?? '',
    error: wire.error ?? '',
    attempts: wire.attempts,
    queueAhead: num(wire.queue_ahead),
    summary:
      done && wire.job_type === 'sandbox-report-summary'
        ? {
            text: text(result.summary),
            cutByTokenLimit: result.cut_by_token_limit === true,
            evidenceCut: result.evidence_cut === true,
            seconds: num(result.seconds),
            outputTokens: num(result.output_tokens),
          }
        : null,
    sigma:
      done && wire.job_type === 'sandbox-report-sigma'
        ? {
            rules: list(result.rules).map(sigmaRule),
            rejected: list(result.rejected).map((r) => ({
              title: text(record(r).title),
              errors: strings(record(r).errors),
            })),
            linter: {
              tool: text(linter.tool),
              pysigma: text(linter.pysigma),
              attackData: text(linter.attack_data),
              validators: list(linter.validators).length,
            },
            evidenceCut: result.evidence_cut === true,
            seconds: attempts.reduce<number | null>(
              (sum, a) =>
                num(a.seconds) === null
                  ? sum
                  : (sum ?? 0) + (num(a.seconds) ?? 0),
              null,
            ),
          }
        : null,
  }
}

export function runReportLlm(wire: RunReportLlmWire | null): RunReportLlm {
  return {
    summary: wire?.summary ? runReportLlmJob(wire.summary) : null,
    sigma: wire?.sigma ? runReportLlmJob(wire.sigma) : null,
  }
}
