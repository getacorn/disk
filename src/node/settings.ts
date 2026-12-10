import { isAbsolute, resolve } from 'node:path'
import type { CorePrefService } from 'acorn-plugin-types'
import type { Settings } from '../wire.ts'

// The person's extra folders and never-clean list, in prefs. The host keys them under this plugin.

const KEY = 'settings'
const MAX_PATHS = 64
const EMPTY: Settings = { roots: [], never: [] }

const paths = (value: unknown): string[] | null => {
  if (!Array.isArray(value) || value.length > MAX_PATHS) return null
  if (!value.every((path) => typeof path === 'string' && isAbsolute(path) && path.length <= 1024)) return null
  return [...new Set(value.map((path: string) => resolve(path)))]
}

/** `null` unless both lists are absolute paths. */
export function parseSettings(body: unknown): Settings | null {
  if (!body || typeof body !== 'object') return null
  const { roots, never } = body as Record<string, unknown>
  const parsed = { roots: paths(roots), never: paths(never) }
  return parsed.roots && parsed.never ? { roots: parsed.roots, never: parsed.never } : null
}

export async function readSettings(prefs: CorePrefService, userId: string): Promise<Settings> {
  const raw = await prefs.read(userId, KEY)
  if (!raw) return EMPTY
  try {
    return parseSettings(JSON.parse(raw)) ?? EMPTY
  } catch {
    return EMPTY
  }
}

export const writeSettings = (prefs: CorePrefService, userId: string, settings: Settings) =>
  prefs.write(userId, KEY, JSON.stringify(settings))
