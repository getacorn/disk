import { For, Show } from 'solid-js'
import { Badge, Button, Checkbox, Icon, IconButton, Inline, SettingsSection, Stack, Table, TableCell, TableHead, TableRow, Text } from 'acorn-plugin-sdk/remote'
import type { Finding } from '../wire.ts'
import { ago, formatBytes, ownerText, plural, total } from './model.ts'

// One group's table, largest first. Every number reaches the host as a string, because a numeric
// text node crosses the tree as a number and the host draws it blank.

/** Shared bytes worth a mention beside a row's size. */
const SHARED_NOTE_BYTES = 100 * 1000 * 1000

export function Findings(props: {
  id: string
  label: string
  rows: Finding[]
  ticks: ReadonlySet<string>
  onTick: (ids: string[], on: boolean) => void
  onNever: (path: string) => void
}) {
  const ticked = () => props.rows.filter((row) => props.ticks.has(row.id))
  const tickable = () => props.rows.filter((row) => row.status !== 'unavailable').map((row) => row.id)
  return (
    <SettingsSection
      id={props.id}
      label={props.label}
      description={props.rows.length ? `${formatBytes(total(ticked()))} ticked of ${formatBytes(total(props.rows))}` : undefined}
    >
      <Show when={props.rows.length > 0} fallback={<Text tone="muted">Nothing here worth cleaning.</Text>}>
        <Inline>
          <Button size="sm" onPress={() => props.onTick(tickable(), true)}>
            <Icon name="list-checks" /> Select all
          </Button>
          <Button size="sm" onPress={() => props.onTick(props.rows.map((row) => row.id), false)}>
            <Icon name="list-x" /> Select none
          </Button>
        </Inline>
        <Table size="sm" minWidth={640}>
          <TableRow head>
            <TableHead>Folder</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Changed</TableHead>
            <TableHead align="end">Size</TableHead>
            <TableHead />
          </TableRow>
          <For each={props.rows}>
            {(row) => (
              <TableRow>
                <TableCell>
                  <Stack gap="inline">
                    {/* In the folder cell, beside the label, because a table cell centres its content
                        and a checkbox cell of its own would sit halfway down a tall row. */}
                    <Inline>
                      <Checkbox
                        ariaLabel={`Clean ${row.path}`}
                        checked={props.ticks.has(row.id)}
                        disabled={row.status === 'unavailable'}
                        onChange={(on: boolean) => props.onTick([row.id], on)}
                      />
                      <Text emphasis="strong">{row.label}</Text>
                      <Text tone="muted">{row.kind}</Text>
                      <Show when={row.reason}>{(reason) => <Badge tone="neutral" tip={reason()}>{badge(row)}</Badge>}</Show>
                    </Inline>
                    <Text emphasis="mono" tone="muted">{row.path}</Text>
                    <Show when={row.reason}>{(reason) => <Text tone="muted" wrap>{reason()}</Text>}</Show>
                    <Show when={row.cost}>{(cost) => <Text tone="muted" wrap>{cost()}</Text>}</Show>
                  </Stack>
                </TableCell>
                <TableCell>{ownerText(row.owner)}</TableCell>
                <TableCell>{row.changedAt === null ? '' : ago(row.changedAt)}</TableCell>
                <TableCell align="end">
                  <Stack gap="inline">
                    <Text>{formatBytes(row.bytes)}</Text>
                    <Show when={row.sharedBytes >= SHARED_NOTE_BYTES}>
                      <Text tone="muted">{`+ ${formatBytes(row.sharedBytes)} shared`}</Text>
                    </Show>
                  </Stack>
                </TableCell>
                <TableCell>
                  <IconButton icon="eye-off" label="Never clean" variant="ghost" size="sm" onPress={() => props.onNever(row.path)} />
                </TableCell>
              </TableRow>
            )}
          </For>
        </Table>
        <Text tone="muted">{plural(props.rows.length, 'item')}</Text>
      </Show>
    </SettingsSection>
  )
}

const badge = (row: Finding): string =>
  row.status === 'active-task' ? 'Active task' : row.status === 'recent' ? 'Recent' : 'Unavailable'
