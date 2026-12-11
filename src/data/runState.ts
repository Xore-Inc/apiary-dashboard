// The one status vocabulary for every job and run the dashboard shows: the
// GPU queue (analysis/ghidra/worker/gpu-queue-drain.py), workbench runs and
// children (backend-service workbench_domain.rs), and the RevDeck and CAPE
// results that they finish into. The backend's own words, unchanged, are the
// known states. A word nobody here knows is shown as `unknown (<word>)`: it
// reads as neither queued nor failed, and the word itself stays visible so a
// new producer state is a visible gap, not a silent guess.
//
// Pure: no React, no wire types. Adapters map their wire into it; the UI
// renders it through RunStateToken.

/** A state the backend writes today. Every producer's word, once, here. */
export const KNOWN_RUN_STATES = [
  // GPU queue (gpu_queue.py update_status) and workbench children.
  'queued',
  'claimed',
  'running',
  'completed',
  'failed',
  'aborted',
  // Workbench children and run rollups (update_run_state).
  'partial',
  'timed_out',
  'cancelled',
  'skipped',
] as const

export type KnownRunState = (typeof KNOWN_RUN_STATES)[number]

/** A known state, or `unknown (<the word the backend sent>)`. */
export type RunState = KnownRunState | `unknown (${string})`

/** The state for a backend word. Known words pass through unchanged; any other
 * word, including an empty one, becomes `unknown (<word>)`. */
export function runState(word: string | null | undefined): RunState {
  const value = word ?? ''
  return (KNOWN_RUN_STATES as readonly string[]).includes(value)
    ? (value as KnownRunState)
    : `unknown (${value || 'empty'})`
}

/** Whether a state is final: the job or run will not change again. */
export const isTerminalRunState = (state: RunState): boolean =>
  (
    [
      'completed',
      'partial',
      'failed',
      'aborted',
      'timed_out',
      'cancelled',
      'skipped',
    ] as readonly string[]
  ).includes(state)

/** RevDeck's own words (ghidra-worker.py `_revdeck_chat`): `complete` is a
 * normal finish, `max_turns` a forced best-effort answer after the step budget
 * ran out (kept by the producer, so kept here as partial). */
export function revDeckState(word: string): RunState {
  if (word === 'complete') return 'completed'
  if (word === 'max_turns') return 'partial'
  return runState(word)
}

/** CAPE's task status (CAPE's own API, written as `cape_status`). `reported`
 * and `completed` are finished results; every `failed_*` status is a failure.
 * Anything else, such as `recovered`, is unknown until someone decides what it means. */
export function capeState(word: string | null | undefined): RunState {
  const value = word ?? ''
  if (value === 'reported' || value === 'completed') return 'completed'
  if (value.startsWith('failed')) return 'failed'
  return runState(value)
}
