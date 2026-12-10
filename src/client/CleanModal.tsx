import { For, Show } from 'solid-js'
import { Button, Icon, Modal, ModalActions, ModalBody, Stack, Text } from 'acorn-plugin-sdk/remote'
import type { Finding } from '../wire.ts'
import { confirmation } from './model.ts'

// The one confirmation before a clean. It names every path and every command, because a person
// should see exactly what goes before anything does.

export function CleanModal(props: { rows: Finding[]; busy: boolean; onConfirm: () => void; onDismiss: () => void }) {
  const shown = () => confirmation(props.rows)
  return (
    <Modal title="Clean these folders?" size="md" role="alertdialog" onDismiss={props.onDismiss}>
      <ModalBody>
        <Text wrap>{shown().warning}</Text>
        <Show when={shown().deletes.length > 0}>
          <Stack gap="inline">
            <Text emphasis="eyebrow">Deleted</Text>
            <For each={shown().deletes}>{(path) => <Text emphasis="mono" wrap>{path}</Text>}</For>
          </Stack>
        </Show>
        <Show when={shown().commands.length > 0}>
          <Stack gap="inline">
            <Text emphasis="eyebrow">Commands run</Text>
            <For each={shown().commands}>{(command) => <Text emphasis="mono" wrap>{command}</Text>}</For>
          </Stack>
        </Show>
      </ModalBody>
      <ModalActions>
        <Button variant="ghost" onPress={props.onDismiss}>Cancel</Button>
        <Button variant="solid" tone="danger" busy={props.busy} onPress={props.onConfirm}>
          <Icon name="trash-2" /> {shown().button}
        </Button>
      </ModalActions>
    </Modal>
  )
}
