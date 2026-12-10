import { createResource } from 'solid-js'
import type { AcornBridge } from 'acorn-plugin-sdk'
import { SettingsSection, Text } from 'acorn-plugin-sdk/remote'
import { STATE_PATH, type DiskState } from '../wire.ts'
import { formatBytes, plural, total } from './model.ts'

// A section on Settings > Machines > Storage and memory. A tree can't open a settings page, so it
// says where the page is.

export function StorageSection(props: { bridge: AcornBridge }) {
  const [state] = createResource(() => props.bridge.api.get<DiskState>(STATE_PATH).catch(() => null))
  const summary = () => {
    const current = state()
    if (!current?.scannedAt) return 'Not scanned yet.'
    return `The last scan found ${formatBytes(total(current.findings))} that can be cleaned, in ${plural(current.findings.length, 'item')}.`
  }
  return (
    <SettingsSection id="disk-cleanup" label="Disk cleanup" description="Build folders and package caches that can be rebuilt.">
      <Text wrap>{summary()}</Text>
      <Text tone="muted" wrap>Scan and clean from Settings › Machines › Disk cleanup.</Text>
    </SettingsSection>
  )
}
