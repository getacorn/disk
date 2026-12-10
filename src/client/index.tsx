import { mountTree } from 'acorn-plugin-sdk'
import { solidTree } from 'acorn-plugin-sdk/remote'
import { SettingsPage } from './SettingsPage.tsx'
import { StorageSection } from './StorageSection.tsx'

// One entry per place the manifest names: the settings page's body, and the core:storage section.
mountTree({
  settings: solidTree(SettingsPage),
  storage: solidTree(StorageSection),
})
