/**
 * Presets (addendum 3): pick one, add the current setup as a new one, and
 * autosave the selected one. A preset stores the analyzers with the options
 * and the privacy choice (addendum 6).
 */
import { PlusIcon } from '@heroicons/react/24/outline'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Popover } from '@astryxdesign/core/Popover'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useState } from 'react'
import { useGuardedAction } from '#/lib/useGuardedAction'
import type { RunEditorState } from './useRunDialog'

export function PresetBar({ d }: { d: RunEditorState }) {
  const [open, setOpen] = useState(false)
  // A refused preset says why here; the setup on the page stays as it is.
  const { error, guard, clearError } = useGuardedAction()
  const name = d.state.presetName
  const tooLong = name.length > 80
  return (
    <HStack gap={2} vAlign="end" wrap="wrap">
      <Selector
        label="Preset"
        placeholder="No preset"
        options={[
          { value: '', label: 'No preset (this setup)' },
          ...d.presets.map((p) => ({ value: p.id, label: p.name })),
        ]}
        value={d.selectedPreset ? d.selectedPreset.id : ''}
        onChange={(v: string) => void d.applyPreset(v)}
        width={220}
      />
      <Popover
        isOpen={open}
        onOpenChange={setOpen}
        placement="above"
        label="Save as a new preset"
        width={320}
        content={
          <VStack gap={3}>
            <TextInput
              label="Name for the new preset"
              value={name}
              onChange={(v) => d.patch({ presetName: v })}
              status={
                tooLong
                  ? {
                      type: 'error',
                      message: 'Keep the name to 80 characters.',
                    }
                  : undefined
              }
            />
            <Button
              label="Save preset"
              variant="primary"
              isDisabled={!name.trim() || tooLong}
              clickAction={async () => {
                await guard(d.saveNewPreset)
                setOpen(false)
              }}
            />
          </VStack>
        }
      >
        <IconButton
          label="Save as a new preset"
          icon={<Icon icon={PlusIcon} />}
          variant="secondary"
        />
      </Popover>
      {d.selectedPreset && !d.prefs.autosave && (
        <Button
          label={`Update ${d.selectedPreset.name}`}
          variant="secondary"
          onClick={() => void guard(d.updatePreset)}
        />
      )}
      <CheckboxInput
        label="Autosave"
        value={d.prefs.autosave}
        onChange={(on) =>
          void d.setPrefs.mutateAsync([
            { autosave: on, selectedPreset: d.prefs.selectedPreset },
          ])
        }
        isDisabled={!d.selectedPreset}
        disabledMessage="Pick a preset first."
      />
      {error && (
        <Banner
          status="error"
          title="Preset not saved"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
    </HStack>
  )
}
