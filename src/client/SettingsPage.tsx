import { createSignal, For, onCleanup, Show } from 'solid-js'
import type { AcornBridge } from 'acorn-plugin-sdk'
import { Alert, Button, Icon, IconButton, Inline, Input, Meter, SettingsSection, Stack, Text } from 'acorn-plugin-sdk/remote'
import { CLEAN_PATH, PROGRESS_CHANNEL, SCAN_PATH, SETTINGS_PATH, STATE_PATH, type DiskState, type Settings } from '../wire.ts'
import { CleanModal } from './CleanModal.tsx'
import { Findings } from './Findings.tsx'
import { ago, diskLine, formatBytes, GROUPS, plural, selectionLine, ticked } from './model.ts'

// Settings > Machines > Disk cleanup. The node half owns the scan and the clean; this page reads its
// state, keeps the ticks, and asks. Every number reaches the host as a string.

const message = (failure: unknown): string => (failure instanceof Error ? failure.message : String(failure))

export function SettingsPage(props: { bridge: AcornBridge }) {
  const [state, setState] = createSignal<DiskState | null>(null)
  const [ticks, setTicks] = createSignal<Set<string>>(new Set())
  const [failure, setFailure] = createSignal<string | null>(null)
  const [confirming, setConfirming] = createSignal(false)
  const [newRoot, setNewRoot] = createSignal('')
  // Nothing starts ticked. The person opts in to every row, again after each scan and each clean.
  let ticksFor: string | null = null

  const show = (next: DiskState) => {
    const run = `${next.scannedAt}:${next.lastClean?.at}`
    if (run !== ticksFor) {
      ticksFor = run
      setTicks(new Set<string>())
    }
    setState(next)
  }
  const ask = async (work: () => Promise<DiskState>) => {
    setFailure(null)
    try {
      show(await work())
    } catch (error) {
      setFailure(message(error))
    }
  }
  const load = () => ask(() => props.bridge.api.get<DiskState>(STATE_PATH))
  void load()
  onCleanup(props.bridge.events.on(PROGRESS_CHANNEL, () => void load()))

  const busy = () => state()?.status !== 'idle'
  const findings = () => state()?.findings ?? []
  const chosen = () => ticked(findings(), ticks())
  const settings = (): Settings => state()?.settings ?? { roots: [], never: [] }
  const saveSettings = (next: Settings) => ask(() => props.bridge.api.put<DiskState>(SETTINGS_PATH, next))

  const tick = (ids: string[], on: boolean) => {
    const next = new Set(ticks())
    for (const id of ids) on ? next.add(id) : next.delete(id)
    setTicks(next)
  }
  const clean = async () => {
    await ask(() => props.bridge.api.post<DiskState>(CLEAN_PATH, { ids: chosen().map((row) => row.id) }))
    setConfirming(false)
  }
  const addRoot = (value = newRoot()) => {
    const path = value.trim()
    if (!path) return
    setNewRoot('')
    void saveSettings({ ...settings(), roots: [...settings().roots, path] })
  }

  return (
    <>
      <SettingsSection id="overview" label="Overview" description="Finds build folders and package caches that can be rebuilt or downloaded again, and deletes the ones you tick.">
        <Stack gap="row">
          <Show when={state()?.disk}>
            {(disk) => (
              <>
                <Meter value={(disk().total - disk().free) / disk().total} label="Disk space used" size="md" />
                <Text>{diskLine(disk())}</Text>
              </>
            )}
          </Show>
          <Text tone="muted">{state()?.scannedAt ? `Last scan ${ago(state()!.scannedAt!)}.` : 'Not scanned yet.'}</Text>
          <Inline>
            <Button variant="solid" busy={state()?.status === 'scanning'} disabled={busy()} onPress={() => void ask(() => props.bridge.api.post<DiskState>(SCAN_PATH))}>
              <Icon name="scan-search" /> Scan
            </Button>
            <Show when={state()?.progress}>{(step) => <Text tone="muted">{step()}</Text>}</Show>
          </Inline>
          <Show when={failure() ?? state()?.error}>{(text) => <Alert tone="danger">{text()}</Alert>}</Show>
          <Show when={state()?.lastClean}>
            {(result) => (
              <Alert tone="ok" title={`Freed ${formatBytes(result().freed)}`}>
                <Stack gap="inline">
                  <Text wrap>{`Cleaned ${plural(result().cleaned, 'item')}. The space freed is the change in free disk space.`}</Text>
                  <For each={result().skipped}>{(skip) => <Text wrap>{`Skipped ${skip.path}: ${skip.reason}`}</Text>}</For>
                </Stack>
              </Alert>
            )}
          </Show>
        </Stack>
      </SettingsSection>

      <Show when={state()?.scannedAt}>
        <For each={GROUPS}>
          {(group) => (
            <Findings
              id={group.id}
              label={group.label}
              rows={findings().filter((row) => row.group === group.id)}
              ticks={ticks()}
              onTick={tick}
              onNever={(path) => void saveSettings({ ...settings(), never: [...settings().never, path] })}
            />
          )}
        </For>
        <Inline spread>
          <Text emphasis="strong">{selectionLine(chosen())}</Text>
          <Button variant="solid" tone="danger" disabled={busy() || chosen().length === 0} onPress={() => setConfirming(true)}>
            <Icon name="trash-2" /> Clean…
          </Button>
        </Inline>
      </Show>

      <SettingsSection id="folders" label="Folders to scan" description="Build folders are looked for only under these folders, eight levels deep at most.">
        <Stack gap="row">
          <Text emphasis="eyebrow">From acorn</Text>
          <Show when={state()?.knownRoots.length} fallback={<Text tone="muted">No projects or active tasks yet.</Text>}>
            <For each={state()?.knownRoots}>{(path) => <Text emphasis="mono">{path}</Text>}</For>
          </Show>
          <Text emphasis="eyebrow">Added by you</Text>
          <For each={settings().roots}>
            {(path) => (
              <Inline>
                <Text emphasis="mono">{path}</Text>
                <IconButton icon="x" label={`Stop scanning ${path}`} variant="ghost" size="sm" onPress={() => void saveSettings({ ...settings(), roots: settings().roots.filter((root) => root !== path) })} />
              </Inline>
            )}
          </For>
          <Inline>
            <Input label="Folder to add" placeholder="/Users/you/Source" value={newRoot()} onChange={setNewRoot} onSubmit={addRoot} width="full" />
            <Button onPress={() => addRoot()}>
              <Icon name="plus" /> Add
            </Button>
          </Inline>
        </Stack>
      </SettingsSection>

      <SettingsSection id="never" label="Never clean" description="These folders, and everything under them, never appear in a scan.">
        <Stack gap="row">
          <Show when={settings().never.length} fallback={<Text tone="muted">Nothing yet. Choose Never clean on a row to add it.</Text>}>
            <For each={settings().never}>
              {(path) => (
                <Inline>
                  <Text emphasis="mono">{path}</Text>
                  <IconButton icon="x" label={`Allow cleaning ${path}`} variant="ghost" size="sm" onPress={() => void saveSettings({ ...settings(), never: settings().never.filter((entry) => entry !== path) })} />
                </Inline>
              )}
            </For>
          </Show>
        </Stack>
      </SettingsSection>

      <Show when={confirming()}>
        <CleanModal rows={chosen()} busy={busy()} onConfirm={() => void clean()} onDismiss={() => setConfirming(false)} />
      </Show>
    </>
  )
}
