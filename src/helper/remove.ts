import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { CACHE_RULES } from '../rules/caches.ts'
import { onPath, rulePaths } from './scanCaches.ts'
import { identity, isTracked, isUnder, matchingRule, type Identity } from './scanProjects.ts'

/** One row the scan found, as the node half remembers it. */
export type RemoveItem = Identity & {
  path: string
  /** A cache rule's id, or `null` for a project build folder. */
  ruleId: string | null
}

export type RemoveResult = { ok: true } | { ok: false; reason: string }

/** How long an owner's clean command may run. A Homebrew scrub of a large cache takes minutes. */
const COMMAND_TIMEOUT_MS = 10 * 60_000

/** Why this row may not be cleaned now, or `null` when every check made at scan time still holds. */
export function refusal(item: RemoveItem, roots: readonly string[], home: string): string | null {
  let stats
  try {
    stats = lstatSync(item.path)
  } catch {
    return 'It no longer exists.'
  }
  if (stats.isSymbolicLink() || !stats.isDirectory()) return 'It is no longer a real folder.'
  const now = identity(item.path)
  if (now.dev !== item.dev || now.ino !== item.ino) return 'A different folder has taken its place since the scan.'
  if (item.ruleId === null) {
    if (!matchingRule(item.path)) return 'It no longer looks like a build folder.'
    if (!roots.some((root) => isUnder(item.path, root))) return 'It is no longer under a folder being scanned.'
  } else {
    const rule = CACHE_RULES.find((candidate) => candidate.id === item.ruleId)
    if (!rule || !rulePaths(rule, home).includes(item.path)) return 'It is no longer a known cache location.'
    if (rule.clean.kind === 'command' && !onPath(rule.clean.file)) return `${rule.clean.file} is not installed.`
    if (rule.clean.kind === 'command') return null // the owner's command decides what goes
  }
  if (isTracked(item.path)) return 'Git now tracks files inside it.'
  return null
}

/** Check the row again, then delete it, or run its owner's clean command. */
export function remove(item: RemoveItem, roots: readonly string[], home: string): RemoveResult {
  const reason = refusal(item, roots, home)
  if (reason) return { ok: false, reason }
  const rule = CACHE_RULES.find((candidate) => candidate.id === item.ruleId)
  try {
    if (!rule) rmSync(item.path, { recursive: true })
    else if (rule.clean.kind === 'command') {
      // From the home folder, so a project's own package manager pin can't intercept the command.
      execFileSync(rule.clean.file, rule.clean.args, { cwd: home, stdio: 'pipe', timeout: COMMAND_TIMEOUT_MS })
    } else {
      // A cache's folder stays and only its contents go, because its owner expects the folder.
      for (const name of readdirSync(item.path)) rmSync(join(item.path, name), { recursive: true, force: true })
    }
    return { ok: true }
  } catch (error) {
    const failure = error as { stderr?: Buffer; message?: string }
    const detail = failure.stderr?.toString().trim().split('\n')[0] || failure.message || String(error)
    return { ok: false, reason: `Stopped part way: ${detail}` }
  }
}
