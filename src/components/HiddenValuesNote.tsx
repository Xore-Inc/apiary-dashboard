import { Text } from '@astryxdesign/core/Text'
import { useIsAdmin } from '#/lib/session'

/** Said to a viewer above what a visitor typed or sent: the passwords in it are
 * taken out by known ways of writing one, which can never be all of them. */
export function HiddenValuesNote() {
  if (useIsAdmin()) return null
  return (
    <Text type="supporting" color="secondary">
      Passwords and keys in captured text are shown as [redacted]. They are
      found by the known ways of writing them, so an unusual one can remain
      readable.
    </Text>
  )
}
