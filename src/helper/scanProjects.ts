import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, dirname, join, sep } from 'node:path'
import { PROJECT_RULES, type ProjectRule } from '../rules/projects.ts'
import { measure, type Measured } from './measure.ts'

/** Rows smaller than this, counting shared bytes, add noise and no space. */
export const MIN_BYTES = 10 * 1024 * 1024
const MAX_DEPTH = 8
/** Never walked: git's own data, and macOS's per-app data, which macOS guards with a prompt. */
const SKIP = new Set(['.git', 'Library'])

export type Identity = { dev: string; ino: string }

export type ProjectCandidate = Measured & Identity & {
  path: string
  root: string
  ecosystem: string
  target: string
}

export const isUnder = (path: string, parent: string): boolean =>
  path === parent || path.startsWith(parent.endsWith(sep) ? parent : parent + sep)

/** The device and inode numbers, as strings because an inode can outgrow a double. */
export function identity(path: string): Identity {
  const stats = lstatSync(path, { bigint: true })
  return { dev: String(stats.dev), ino: String(stats.ino) }
}

/** The rule this folder satisfies, with the evidence it names, or `null`. */
export function matchingRule(path: string): ProjectRule | null {
  const name = basename(path)
  const parent = dirname(path)
  return PROJECT_RULES.find((rule) =>
    rule.target === name
    && (!rule.nextTo || rule.nextTo.some((file) => existsSync(join(parent, file))))
    && (!rule.contains || rule.contains.some((file) => existsSync(join(path, file))))) ?? null
}

/** Whether git tracks any file inside `path`. Anything git can't answer for certain counts as yes. */
export function isTracked(path: string): boolean {
  const result = spawnSync('git', ['ls-files', '-z'], { cwd: path, encoding: 'utf8', maxBuffer: 1 << 20 })
  const code = (result.error as NodeJS.ErrnoException | undefined)?.code
  if (code === 'ENOENT') return false // no git on this machine, so no repository either
  if (result.error) return true // includes ENOBUFS: more tracked names than the buffer holds
  if (result.status === 0) return result.stdout.length > 0
  return !/not a git repository/i.test(result.stderr)
}

/** The newest change to the folder a build folder sits in, read from its direct entries. */
function projectChangedAt(path: string): number | null {
  const parent = dirname(path)
  let newest: number | null = null
  try {
    for (const name of readdirSync(parent)) {
      try {
        const { mtimeMs } = lstatSync(join(parent, name))
        if (newest === null || mtimeMs > newest) newest = mtimeMs
      } catch {
        // gone since the listing
      }
    }
  } catch {
    return null
  }
  return newest
}

/** Every build folder under `root` that matches a rule. Links are never followed, a matched folder is
 *  never entered, and nothing on the `never` list is walked. */
export function findBuildFolders(root: string, never: readonly string[]): string[] {
  const found: string[] = []
  const blocked = (path: string) => never.some((entry) => isUnder(path, entry))
  const walk = (dir: string, depth: number) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      // A link is never a directory here, so links are never followed.
      if (!entry.isDirectory() || SKIP.has(entry.name)) continue
      const path = join(dir, entry.name)
      if (blocked(path)) continue
      if (matchingRule(path)) found.push(path)
      else if (depth + 1 < MAX_DEPTH) walk(path, depth + 1)
    }
  }
  if (!blocked(root)) walk(root, 0)
  return found
}

/** The build folders under one root that are worth showing: big enough, and holding nothing git tracks. */
export function scanProjects(root: string, never: readonly string[]): ProjectCandidate[] {
  const candidates: ProjectCandidate[] = []
  for (const path of findBuildFolders(root, never)) {
    const rule = matchingRule(path)!
    const measured = measure(path)
    if (measured.bytes + measured.sharedBytes < MIN_BYTES || isTracked(path)) continue
    const beside = projectChangedAt(path)
    const changedAt = Math.max(measured.changedAt ?? 0, beside ?? 0) || null
    candidates.push({ path, root, ecosystem: rule.ecosystem, target: rule.target, ...identity(path), ...measured, changedAt })
  }
  return candidates
}
