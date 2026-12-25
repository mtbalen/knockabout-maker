import { offline, PHASE_WORDS } from '../offline/index.ts'
import { changeSettings, useSettings } from './settings.ts'
import { Button, Check, OneOf, PopoverButton, useLocal } from './ui/index.ts'

export function SettingsButton() {
  const { theme, singleKeys } = useSettings()
  const phase = useLocal(offline, (now) => now.phase)
  return (
    <PopoverButton label="Settings" placement="bottom end" button={<Button>Settings</Button>}>
      <div className="settings">
        <h3>Colours</h3>
        <OneOf
          name="Colours"
          value={theme}
          onChange={(next) => changeSettings({ theme: next })}
          choices={[
            { id: 'system', words: 'As this computer' },
            { id: 'light', words: 'Light' },
            { id: 'dark', words: 'Dark' },
          ]}
        />
        <h3>Keys</h3>
        <Check isSelected={singleKeys} onChange={(on) => changeSettings({ singleKeys: on })}>
          Single letters work as shortcuts
        </Check>
        <p className="quiet small">Shortcuts with Ctrl or Cmd always work.</p>
        <h3>Without the internet</h3>
        <p className="quiet small">{PHASE_WORDS[phase]}</p>
      </div>
    </PopoverButton>
  )
}
