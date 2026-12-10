import type { Finding, Group, Owner } from '../wire.ts'

// What the page shows, worked out from the node's state. No components, so the tests run in Node.

export const GROUPS: { id: Group; label: string }[] = [
  { id: 'projects', label: 'Project build folders' },
  { id: 'caches', label: 'Package caches' },
  { id: 'xcode', label: 'Xcode' },
]

/** Decimal units, as macOS's Finder and About This Mac count them. */
export function formatBytes(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit += 1
  }
  return unit === 0 ? `${value} bytes` : `${value.toFixed(1)} ${units[unit]}`
}

export function ago(at: number, now = Date.now()): string {
  const days = Math.floor((now - at) / 86_400_000)
  if (days < 1) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 60) return `${days} days ago`
  return `${Math.round(days / 30)} months ago`
}

export const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`

export const ownerText = (owner: Owner): string =>
  !owner ? '' : 'taskId' in owner ? `Task: ${owner.title}` : owner.project

/** Ticked rows, in the order shown. A row the scan no longer has drops out. */
export const ticked = (findings: readonly Finding[], ticks: ReadonlySet<string>): Finding[] =>
  findings.filter((row) => ticks.has(row.id))

export const total = (rows: readonly Finding[]): number => rows.reduce((sum, row) => sum + row.bytes, 0)

export const selectionLine = (rows: readonly Finding[]): string =>
  `Selected: ${formatBytes(total(rows))} in ${plural(rows.length, 'item')}`

/** What the confirmation lists: folders deleted outright, and owners' commands run. */
export function confirmation(rows: readonly Finding[]): { deletes: string[]; commands: string[]; button: string; warning: string } {
  return {
    deletes: rows.filter((row) => row.clean === 'delete').map((row) => (row.group === 'projects' ? row.path : `Everything inside ${row.path}`)),
    commands: rows.filter((row) => row.clean === 'command').map((row) => `${row.kind}  (${row.label})`),
    button: `Delete ${formatBytes(total(rows))}`,
    warning: 'These are deleted for good, not moved to the Trash. Everything listed can be rebuilt or downloaded again.',
  }
}

/** Free and total space, in words. */
export const diskLine = (disk: { total: number; free: number }): string =>
  `${formatBytes(disk.free)} free of ${formatBytes(disk.total)}`
