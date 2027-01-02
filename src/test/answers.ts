// The type check of the backend's recorded answers (recorded.test.ts, #810).
//
// `answers<Wire>()(current, previous)` compiles only when
//   - every recorded answer, current and previous, is assignable to the wire
//     type: a required field is there, and no value (a `null`, a string for a
//     number) is one the type does not allow. The compiler names the path;
//   - every field the wire type declares is carried by some current answer, so
//     a renamed or removed field is caught even where the type calls it
//     optional. Fields no recording can carry are listed as `Unrecorded`
//     (`rows[].note`), and everything below a listed field is left alone.
// A field the answer has and the type does not declare passes: the backend may
// add one before the dashboard reads it.

/** A JSON import widens every literal, so the wire type's unions widen too. */
type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends readonly (infer TElement)[]
        ? Widen<TElement>[]
        : T extends object
          ? { [TKey in keyof T]: Widen<T[TKey]> }
          : T

/** The fields a type names, without its index signature. */
type TNamed<T> = keyof {
  [
    TKey in keyof T as string extends TKey
      ? never
      : number extends TKey
        ? never
        : TKey
  ]: T[TKey]
} &
  string

type TFields<TSeen> = TSeen extends readonly unknown[]
  ? never
  : TSeen extends object
    ? keyof TSeen
    : never
type TAt<TSeen, TKey> = TSeen extends unknown
  ? TKey extends keyof TSeen
    ? TSeen[TKey]
    : never
  : never
type TItems<TSeen> = TSeen extends readonly (infer TElement)[]
  ? TElement
  : never

type Join<TPath extends string, TKey extends string> = TPath extends ''
  ? TKey
  : `${TPath}.${TKey}`

/** The declared fields no recording carries, as paths. */
type Unseen<TWire, TSeen, TUnrecorded extends string, TPath extends string> = [
  TSeen,
] extends [never]
  ? never
  : TWire extends readonly (infer TItem)[]
    ? Unseen<TItem, TItems<TSeen>, TUnrecorded, `${TPath}[]`>
    : TWire extends object
      ? {
          [TKey in TNamed<TWire>]: Join<TPath, TKey> extends TUnrecorded
            ? never
            : TKey extends TFields<TSeen>
              ? Unseen<
                  NonNullable<TWire[TKey & keyof TWire]>,
                  NonNullable<TAt<TSeen, TKey>>,
                  TUnrecorded,
                  Join<TPath, TKey>
                >
              : Join<TPath, TKey>
        }[TNamed<TWire>]
      : never

type Proof<TPaths> = [TPaths] extends [never]
  ? unknown
  : { 'the wire type declares what no recorded answer carries': TPaths }

export const answers =
  <TWire, TUnrecorded extends string = never>() =>
  <
    TCurrent extends readonly Widen<TWire>[],
    TPrevious extends readonly Widen<TWire>[],
  >(
    _current: TCurrent &
      Proof<Unseen<TWire, TCurrent[number], TUnrecorded, ''>>,
    _previous: TPrevious,
  ) =>
    true as const
