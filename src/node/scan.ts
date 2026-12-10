import type { CoreServices } from 'acorn-plugin-types'
import type { CacheCandidate } from '../helper/scanCaches.ts'
import type { ProjectCandidate } from '../helper/scanProjects.ts'
import type { RemoveItem } from '../helper/remove.ts'
import { CACHE_RULES } from '../rules/caches.ts'
import type { Disk, Finding } from '../wire.ts'
import type { RunHelper } from './helper.ts'
import { inside, judge, ownerOf, type Known } from './policy.ts'

// A scan is a short list of helper runs, one per step: one per folder, then the caches, then the
// volume. The broker answers only when a run ends, so progress moves between steps.

type Core = Pick<CoreServices, 'tasks' | 'projects'>

/** A row as the node half keeps it: what the page sees, and what the helper needs to check it again. */
export type Row = { finding: Finding; item: RemoveItem }

export type ScanResult = { rows: Row[]; disk: Disk }

/** The projects and active task worktrees acorn knows about. */
export async function known(core: Core): Promise<Known> {
  const [tasks, checkouts] = await Promise.all([core.tasks.active(), core.projects.checkouts()])
  const projects = await Promise.all(checkouts.map(async ({ id, path }) => ({ path, name: (await core.projects.byId(id))?.name ?? path })))
  return { tasks: tasks.map(({ id, title, worktreePath }) => ({ id, title, worktreePath })), projects }
}

export const knownRoots = (folders: Known): string[] =>
  [...folders.projects.map((project) => project.path), ...folders.tasks.flatMap((task) => (task.worktreePath ? [task.worktreePath] : []))]

/** Each folder once, leaving out any that sits inside another, so nothing is walked twice. */
export const distinctRoots = (roots: readonly string[]): string[] =>
  [...new Set(roots)].filter((root, _, all) => !all.some((other) => other !== root && inside(root, other)))

export async function scan(options: {
  run: RunHelper
  folders: Known
  roots: string[]
  never: string[]
  home: string
  now: number
  progress: (step: string) => void
}): Promise<ScanResult> {
  const { run, folders, never, home, now, progress } = options
  const rows: Row[] = []
  for (const root of distinctRoots(options.roots)) {
    progress(`Looking in ${root}`)
    for (const found of await run<ProjectCandidate[]>({ op: 'projects', root, never })) {
      const owner = ownerOf(found.path, folders)
      rows.push({
        item: { path: found.path, dev: found.dev, ino: found.ino, ruleId: null },
        finding: {
          id: `project:${found.path}`,
          group: 'projects',
          label: found.target,
          kind: found.ecosystem,
          path: found.path,
          bytes: found.bytes,
          sharedBytes: found.sharedBytes,
          changedAt: found.changedAt,
          owner,
          ...judge({ owner, changedAt: found.changedAt, missingCommand: null }, now),
          clean: 'delete',
          cost: null,
        },
      })
    }
  }
  progress('Measuring package caches')
  for (const found of await run<CacheCandidate[]>({ op: 'caches', home })) {
    const rule = CACHE_RULES.find((candidate) => candidate.id === found.ruleId)!
    const { clean } = rule
    rows.push({
      item: { path: found.path, dev: found.dev, ino: found.ino, ruleId: rule.id },
      finding: {
        id: `cache:${rule.id}`,
        group: rule.group,
        label: rule.label,
        kind: clean.kind === 'command' ? [clean.file, ...clean.args].join(' ') : 'Contents deleted',
        path: found.path,
        bytes: found.bytes,
        sharedBytes: found.sharedBytes,
        changedAt: found.changedAt,
        owner: null,
        ...judge({ owner: null, changedAt: found.changedAt, missingCommand: clean.kind === 'command' && found.unavailable ? clean.file : null }, now),
        clean: clean.kind,
        cost: rule.cost,
      },
    })
  }
  const disk = await run<Disk>({ op: 'volume', path: home })
  return { rows: withoutNever(rows, never).sort((a, b) => b.finding.bytes - a.finding.bytes), disk }
}

/** A path on the never-clean list, or under one, never shows. */
export const withoutNever = (rows: Row[], never: readonly string[]): Row[] =>
  rows.filter((row) => !never.some((entry) => inside(row.finding.path, entry)))
