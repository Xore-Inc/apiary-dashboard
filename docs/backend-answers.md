# Recorded backend answers

The wire types in `src/data/contracts/` and `src/data/types.ts` are written by
hand, and the backend's `openapi.json` leaves most answers open. So the
backend records some answers from its own response code, with made-up data
(`backend-service/recorded/<answer>.<case>.json` in apiary-backend, kept
current by its tests), and this repository checks its types against them.

- `bun run contract:sync [ref]` pins them with `openapi.json` under
  `contracts/backend/recorded/current/`. What was pinned before becomes
  `previous/`.
- `tsc --noEmit` checks every answer against its type
  (`src/data/recorded.test.ts`). It fails, naming the field, when a required
  field is gone or has a value the type does not allow, and when the type
  declares a field no current answer carries, which is how a renamed optional
  field shows. The previous answers must still fit too, since a dashboard and a
  backend are released apart.
- `bun run contract:candidate <ref | directory>` runs the same check and the
  tests that read the answers against a backend branch, before it is pinned.

## How far back it reaches

Two answer versions: the pinned one and the one pinned before it. The
dashboard has to fit both, so a backend change that an older answer lacks is
declared optional, and a field the dashboard requires must have been in the
backend for one pin already. A backend two pins old is not checked.

## Adding an answer

Costs a few lines in each repository, plus keeping the made-up data of the
recording as rich as the type: each newly declared field has to appear in a
recording or be listed as unrecorded.


In apiary-backend: give the module a `#[cfg(test)] recorded()` that calls the
function its route answers with, add it to `answers` in
`src/recorded_answers.rs`, and write the files with
`RECORD_ANSWERS=1 cargo test recorded_answers`.

Here: `bun run contract:sync`, then one entry in `checked` in
`src/data/recorded.test.ts`, naming the wire type (the file does not compile
without it):

```ts
'my-answer': answers<MyAnswerWire>()(current['my-answer'], previous['my-answer']),
```

A declared field that no recording can carry goes into the second type
argument (`'rows[].note'`); a path listed there also leaves everything below it
unchecked for presence. Prefer recording the field.

## What it does not see

- A field the backend adds passes, on purpose.
- A type that extends `Record<string, unknown>` (a table row) accepts any extra
  key, as everywhere.
- A `null` in every recording of an object leaves its fields unchecked.
- Values: a duplicate list key or a wrong label needs a test that renders the
  recording (`*.recorded.test.tsx`).
- Only the answers listed in `checked`. The others are still checked against
  the hand-written fixtures in `src/data/__fixtures__/`.
