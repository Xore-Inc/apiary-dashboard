/**
 * A filter over a short, fixed list (a severity, a status): Astryx's own
 * MultiSelector with each value's count at the row's end (#707). Long or open
 * lists (sensors, addresses, anything searched on the server) keep
 * FilterSelect, which also takes typed values.
 */
import { MultiSelector } from '@astryxdesign/core/MultiSelector'
import { HStack, StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { useMemo } from 'react'
import type { FilterOption } from '#/components/FilterSelect'
import { formatNumber } from '#/lib/format'

export function FacetSelect({
  label,
  placeholder,
  options,
  value,
  onChange,
  width,
}: {
  label: string
  /** What the field says when nothing is picked, e.g. "All severities". */
  placeholder: string
  options: FilterOption[]
  value: string[]
  onChange: (value: string[]) => void
  width: number
}) {
  // A picked value the refreshed list no longer has stays in it, so it can be
  // seen and cleared; without it the list would filter by something unseen.
  const items = useMemo(() => {
    const known = new Map(
      options.map((o) => [
        o.value,
        { value: o.value, label: o.label ?? o.value },
      ]),
    )
    for (const v of value)
      if (!known.has(v)) known.set(v, { value: v, label: v })
    return [...known.values()]
  }, [options, value])
  const counts = new Map(options.map((o) => [o.value, o.count]))
  return (
    <MultiSelector
      label={label}
      isLabelHidden
      size="sm"
      width={width}
      placeholder={placeholder}
      options={items}
      value={value}
      onChange={(next) => onChange(next)}
      hasClear
      presentation="adaptive"
      triggerDisplay="labels"
      formatValue={(picked) =>
        picked.length <= 2
          ? picked.map((p) => p.label).join(', ')
          : `${picked[0].label}, +${picked.length - 1}`
      }
      renderOption={(option) => {
        const count = counts.get(option.value)
        return (
          <HStack gap={2} vAlign="center" width="100%">
            <StackItem size="fill">
              <Text>{option.label}</Text>
            </StackItem>
            {count !== undefined && (
              <Text type="supporting">{formatNumber(count)}</Text>
            )}
          </HStack>
        )
      }}
    />
  )
}
