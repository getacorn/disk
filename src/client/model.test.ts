import { describe, expect, it } from 'vitest'
import type { Finding } from '../wire.ts'
import { ago, confirmation, formatBytes, selectionLine, ticked } from './model.ts'

const row = (id: string, overrides: Partial<Finding> = {}): Finding => ({
  id, group: 'projects', label: 'node_modules', kind: 'Node', path: `/src/${id}/node_modules`, bytes: 1_000_000_000,
  sharedBytes: 0, changedAt: null, owner: null, status: 'ready', reason: null, clean: 'delete', cost: null,
  ...overrides,
})

describe('the page model', () => {
  it('formats sizes in decimal units', () => {
    expect(formatBytes(0)).toBe('0 bytes')
    expect(formatBytes(38_200_000_000)).toBe('38.2 GB')
    expect(formatBytes(12_345_678)).toBe('12.3 MB')
  })

  it('totals only ticked rows that the scan still has', () => {
    const rows = [row('a'), row('b'), row('c', { bytes: 500_000_000 })]
    expect(selectionLine(ticked(rows, new Set(['a', 'c'])))).toBe('Selected: 1.5 GB in 2 items')
    expect(ticked(rows, new Set(['gone', 'b'])).map((one) => one.id)).toEqual(['b'])
  })

  it('lists every delete and every command, and says the delete is permanent', () => {
    const shown = confirmation([
      row('a'),
      row('pnpm', { group: 'caches', label: 'pnpm store', kind: 'pnpm store prune', path: '/home/pnpm', clean: 'command' }),
      row('cargo', { group: 'caches', path: '/home/.cargo/registry/cache' }),
    ])
    expect(shown.deletes).toEqual(['/src/a/node_modules', 'Everything inside /home/.cargo/registry/cache'])
    expect(shown.commands).toEqual(['pnpm store prune  (pnpm store)'])
    expect(shown.button).toBe('Delete 3.0 GB')
    expect(shown.warning).toContain('deleted for good')
  })

  it('says how long ago in days', () => {
    const now = Date.UTC(2026, 10, 18)
    expect(ago(now - 3 * 86_400_000, now)).toBe('3 days ago')
    expect(ago(now - 200 * 86_400_000, now)).toBe('7 months ago')
  })
})
