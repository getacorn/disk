import type { Finding, Owner } from '../wire.ts'

// Who a row belongs to, and why it might be unwise to clean. Every row starts unticked on the page.

export const RECENT_MS = 7 * 24 * 60 * 60 * 1000

export type Known = {
  tasks: { id: string; title: string; worktreePath: string | null }[]
  projects: { name: string; path: string }[]
}

export const inside = (path: string, folder: string) => path === folder || path.startsWith(folder.endsWith('/') ? folder : `${folder}/`)

export function ownerOf(path: string, known: Known): Owner {
  const task = known.tasks.find((candidate) => candidate.worktreePath && inside(path, candidate.worktreePath))
  if (task) return { taskId: task.id, title: task.title }
  const project = known.projects.find((candidate) => inside(path, candidate.path))
  return project ? { project: project.name } : null
}

/** A row's status, and the sentence it shows when it isn't ready. */
export function judge(
  row: { owner: Owner; changedAt: number | null; missingCommand: string | null },
  now: number,
): Pick<Finding, 'status' | 'reason'> {
  if (row.missingCommand) {
    return { status: 'unavailable', reason: `${row.missingCommand} isn’t installed, so this can’t be cleaned.` }
  }
  if (row.owner && 'taskId' in row.owner) {
    return { status: 'active-task', reason: `In the active task “${row.owner.title}”. Cleaning it means running the task’s setup again.` }
  }
  if (row.changedAt !== null && now - row.changedAt < RECENT_MS) {
    return { status: 'recent', reason: 'Changed in the last seven days.' }
  }
  return { status: 'ready', reason: null }
}
