import { accessSync, constants, lstatSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { CACHE_RULES, type CacheRule } from '../rules/caches.ts'
import { measure, type Measured } from './measure.ts'
import { identity, isTracked, MIN_BYTES, type Identity } from './scanProjects.ts'

export type CacheCandidate = Measured & Identity & {
  ruleId: string
  path: string
  /** The owner's command isn't installed, so this cache can't be cleaned. */
  unavailable: boolean
}

/** A rule's locations with `~` swapped for the home folder. */
export const rulePaths = (rule: CacheRule, home: string): string[] =>
  rule.paths.map((path) => path.replace(/^~(?=\/|$)/, home))

/** Whether `file` is an executable somewhere on `PATH`. */
export function onPath(file: string, path = process.env.PATH ?? ''): boolean {
  return path.split(delimiter).some((dir) => {
    try {
      accessSync(join(dir, file), constants.X_OK)
      return true
    } catch {
      return false
    }
  })
}

const isRealFolder = (path: string): boolean => {
  try {
    return lstatSync(path).isDirectory()
  } catch {
    return false
  }
}

/** Each cache rule for this platform whose folder is here and big enough to show. */
export function scanCaches(home: string): CacheCandidate[] {
  const candidates: CacheCandidate[] = []
  for (const rule of CACHE_RULES) {
    if (!rule.platforms.includes(process.platform)) continue
    const path = rulePaths(rule, home).find(isRealFolder)
    if (!path) continue
    const measured = measure(path)
    if (measured.bytes + measured.sharedBytes < MIN_BYTES) continue
    if (rule.clean.kind === 'delete' && isTracked(path)) continue
    const unavailable = rule.clean.kind === 'command' && !onPath(rule.clean.file)
    candidates.push({ ruleId: rule.id, path, unavailable, ...identity(path), ...measured })
  }
  return candidates
}
