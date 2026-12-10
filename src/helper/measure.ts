import { existsSync, lstatSync, readdirSync, statfsSync } from 'node:fs'
import { join } from 'node:path'

export type Measured = { bytes: number; sharedBytes: number; changedAt: number | null }

/**
 * What deleting one folder would free, by walking it with `lstat` and adding up allocated blocks.
 *
 * A file with several links frees its blocks only when its last link goes. pnpm hard-links every file
 * in `node_modules` to its store, so `du` counts bytes that a delete leaves behind. A linked file
 * counts as reclaimable only when the walk saw every one of its links inside this folder; otherwise
 * its bytes go to `sharedBytes`.
 *
 * On a copy-on-write filesystem, such as APFS, pnpm clones files from its store instead, and a clone
 * has one link, so `lstat` can't tell it shares its blocks. pnpm doesn't record which it did. So in a
 * `node_modules` pnpm manages, every single-link file counts as shared. That undercounts what pnpm
 * copied and what tools cached there, and the space a clean frees is measured afterwards anyway.
 */
export function measure(root: string): Measured {
  const pnpm = existsSync(join(root, '.modules.yaml'))
  let bytes = 0
  let sharedBytes = 0
  let changedAt: number | null = null
  const linked = new Map<string, { seen: number; nlink: number; size: number }>()
  const pending = [root]
  while (pending.length > 0) {
    const path = pending.pop()!
    let stats
    try {
      stats = lstatSync(path)
    } catch {
      continue // gone mid-walk, or unreadable
    }
    const size = stats.blocks * 512
    if (changedAt === null || stats.mtimeMs > changedAt) changedAt = stats.mtimeMs
    if (stats.isDirectory()) {
      bytes += size
      try {
        for (const name of readdirSync(path)) pending.push(join(path, name))
      } catch {
        // unreadable folder: its own blocks still count
      }
    } else if (stats.nlink > 1) {
      const key = `${stats.dev}:${stats.ino}`
      const entry = linked.get(key)
      if (entry) entry.seen += 1
      else linked.set(key, { seen: 1, nlink: stats.nlink, size })
    } else if (pnpm) {
      sharedBytes += size
    } else {
      bytes += size
    }
  }
  for (const { seen, nlink, size } of linked.values()) {
    if (seen >= nlink) bytes += size
    else sharedBytes += size
  }
  return { bytes, sharedBytes, changedAt }
}

/** The size and free space of the volume that holds `path`. */
export function volume(path: string): { total: number; free: number } {
  const stats = statfsSync(path)
  return { total: stats.blocks * stats.bsize, free: stats.bavail * stats.bsize }
}
