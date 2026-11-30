import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import type { RunState } from '#/data/types'

/** The colour a state reads as. A state with no colour of its own (an unknown
 * word, `unknown (<word>)`) is yellow, so it is visibly not a queued job. */
export function runStateColor(state: RunState): TokenColor {
  switch (state) {
    case 'completed':
      return 'green'
    case 'partial':
      return 'orange'
    case 'failed':
    case 'timed_out':
      return 'red'
    case 'running':
    case 'claimed':
      return 'blue'
    case 'queued':
    case 'aborted':
    case 'cancelled':
    case 'skipped':
      return 'default'
    default:
      return 'yellow'
  }
}

/** A job's or run's state, the one way every list shows it. */
export function RunStateToken({ state }: { state: RunState }) {
  return <Token size="sm" color={runStateColor(state)} label={state} />
}
