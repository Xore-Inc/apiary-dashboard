// A table's search that lives in the URL: what is typed shows at once and goes
// into the address when the typing rests; an address that changes on its own
// (Back, a link, another table) shows in the field.
import { useEffect, useState } from 'react'
import { useDebouncedValue } from './useDebouncedValue'

export function useTableSearch(
  value: string | undefined,
  onSearch: (next: string) => void,
) {
  const shown = value ?? ''
  const [text, setText] = useState(shown)
  const [from, setFrom] = useState(shown)
  if (from !== shown) {
    setFrom(shown)
    if (text.trim() !== shown) setText(shown)
  }
  const rested = useDebouncedValue(text, 300)
  useEffect(() => {
    if (rested === text && text.trim() !== shown) onSearch(text.trim())
  }, [rested])
  return [text, setText] as const
}
