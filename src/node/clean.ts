import type { RemoveResult } from '../helper/remove.ts'
import type { CleanResult, Disk } from '../wire.ts'
import type { RunHelper } from './helper.ts'
import type { Row } from './scan.ts'

// One helper run per row, so progress moves row by row and one failure doesn't stop the rest. The
// space freed is the volume's free space after, less before: estimates overstate it, and what a
// snapshot or another link keeps alive is only visible this way.

export async function clean(options: {
  run: RunHelper
  rows: Row[]
  roots: string[]
  home: string
  progress: (step: string) => void
}): Promise<{ result: CleanResult; cleanedIds: string[] }> {
  const { run, rows, roots, home, progress } = options
  const before = await run<Disk>({ op: 'volume', path: home })
  const cleanedIds: string[] = []
  const skipped: CleanResult['skipped'] = []
  for (const [index, row] of rows.entries()) {
    progress(`Cleaning ${row.finding.label} (${index + 1} of ${rows.length})`)
    const outcome = await run<RemoveResult>({ op: 'remove', item: row.item, roots, home })
      .catch((error: unknown): RemoveResult => ({ ok: false, reason: error instanceof Error ? error.message : String(error) }))
    if (outcome.ok) cleanedIds.push(row.finding.id)
    else skipped.push({ path: row.finding.path, reason: outcome.reason })
  }
  const after = await run<Disk>({ op: 'volume', path: home })
  return {
    result: { at: Date.now(), freed: Math.max(0, after.free - before.free), cleaned: cleanedIds.length, skipped },
    cleanedIds,
  }
}
