/**
 * The guest OS (addenda 3 and 4): a grouped picker with an icon and the
 * bitness on every row. A guest this sample cannot run on says why; a guest
 * with no image yet is disabled with the issue that builds it.
 */
import {
  DevicePhoneMobileIcon,
  ServerStackIcon,
  CommandLineIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline'
import { Selector } from '@astryxdesign/core/Selector'
import type { OsOption, OsId } from '#/lib/runPlan'

const ICON = {
  Windows: Squares2X2Icon,
  Server: ServerStackIcon,
  Linux: CommandLineIcon,
  Android: DevicePhoneMobileIcon,
} as const
const FAMILIES = ['Windows', 'Server', 'Linux', 'Android'] as const

export function OsPicker({
  options,
  value,
  onChange,
  size = 'lg',
}: {
  options: OsOption[]
  value: OsId | undefined
  onChange: (os: OsId) => void
  size?: 'md' | 'lg'
}) {
  const sections = FAMILIES.map((family) => ({
    type: 'section' as const,
    title: family,
    options: options
      .filter((o) => o.family === family)
      .map((o) => ({
        value: o.id,
        label: `${o.label} · ${o.bits}`,
        icon: ICON[family],
        disabled: o.disabled,
        description: o.disabled ? o.reason : undefined,
      })),
  })).filter((s) => s.options.length > 0)
  const current = options.find((o) => o.id === value)
  return (
    <Selector
      label="Operating system"
      size={size}
      options={sections}
      value={value}
      onChange={(v) => v && onChange(v as OsId)}
      placeholder="Choose an operating system"
      description={current ? `${current.family}, ${current.bits}.` : undefined}
    />
  )
}
