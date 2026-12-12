/**
 * The sensor selection of a sensor-scoped panel (dash#525): a multi-select
 * picker with search, Select all and Select none, the selection as removable
 * chips, and the selection kept in the URL so a link reopens it.
 *
 * One search param per panel, read as:
 * - absent: every sensor the panel offers (the default, kept out of the URL);
 * - "" (the param with no value): none;
 * - "a,b": those sensors, the ones the panel does not offer dropped.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { useNavigate } from '@tanstack/react-router'
import { FilterSelect } from '#/components/FilterSelect'
import { formatNumber } from '#/lib/format'

/** The panels that keep a sensor selection, and their search params. */
export type SensorParam = 'vectorSensors' | 'activitySensors' | 'feedSensors'

/** A selection param as the route validates it: a string ("" included), or absent. */
export function sensorParam(raw: unknown): string | undefined {
  if (typeof raw === 'string') return raw
  // A purely numeric name parses as a number in the URL.
  if (typeof raw === 'number') return String(raw)
  return undefined
}

/** The offered sensors a param selects, in the offered order. */
export function selectedSensors(
  raw: string | undefined,
  offered: string[],
): string[] {
  if (raw === undefined) return offered
  const wanted = new Set(raw.split(',').filter(Boolean))
  return offered.filter((sensor) => wanted.has(sensor))
}

/** The param that stands for a selection: absent for every offered sensor. */
export function paramOf(next: string[], offered: string[]): string | undefined {
  if (offered.length > 0 && offered.every((sensor) => next.includes(sensor)))
    return undefined
  return next.join(',')
}

/** Writes a panel's selection to the URL, replacing the history entry, and
 * keeps the scroll position: picking sensors is not a navigation. */
export function useSetSensors(param: SensorParam, offered: string[]) {
  const navigate = useNavigate()
  return (next: string[]) =>
    void navigate({
      to: '.',
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        [param]: paramOf(next, offered),
      })) as never,
      replace: true,
      resetScroll: false,
    })
}

/** The picker: the panel's action. */
export function SensorPicker({
  label,
  offered,
  selected,
  onChange,
  options,
}: {
  label: string
  offered: string[]
  selected: string[]
  onChange: (next: string[]) => void
  /** The backend's options with their counts (#578); else the offered names alone. */
  options?: Array<{ value: string; count?: number }>
}) {
  return (
    <FilterSelect
      label={label}
      isLabelHidden
      size="sm"
      width={220}
      placeholder="No sensor selected"
      hasSelectAll
      allLabel={`All ${formatNumber(offered.length)} sensors`}
      options={options ?? offered.map((value) => ({ value }))}
      value={selected}
      onChange={onChange}
    />
  )
}

/** The selection as chips, each removable, under the panel's title. Every
 * offered sensor is the default and needs no chips: the picker names it. */
export function SensorChips({
  offered,
  selected,
  onChange,
}: {
  offered: string[]
  selected: string[]
  onChange: (next: string[]) => void
}) {
  if (offered.length === 0) return null
  if (selected.length === 0) {
    return (
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="supporting">No sensor selected.</Text>
        <Button
          label="Select all"
          size="sm"
          variant="ghost"
          onClick={() => onChange(offered)}
        />
      </HStack>
    )
  }
  if (selected.length === offered.length) return null
  return (
    <HStack gap={1.5} wrap="wrap" vAlign="center">
      {selected.map((sensor) => (
        <Token
          key={sensor}
          size="sm"
          color="blue"
          label={sensor}
          onRemove={() => onChange(selected.filter((s) => s !== sensor))}
        />
      ))}
      <Button
        label="Select all"
        size="sm"
        variant="ghost"
        onClick={() => onChange(offered)}
      />
    </HStack>
  )
}
