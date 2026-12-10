import { volume } from './measure.ts'
import { remove, type RemoveItem } from './remove.ts'
import { scanCaches } from './scanCaches.ts'
import { scanProjects } from './scanProjects.ts'

// The helper's requests and answers. The node half runs in a sandboxed worker that can't read the disk,
// so every read and every delete happens here, in a plain Node process the broker starts.

export type HelperRequest =
  | { op: 'projects'; root: string; never: string[] }
  | { op: 'caches'; home: string }
  | { op: 'volume'; path: string }
  | { op: 'remove'; item: RemoveItem; roots: string[]; home: string }

export function handle(request: HelperRequest): unknown {
  switch (request.op) {
    case 'projects': return scanProjects(request.root, request.never)
    case 'caches': return scanCaches(request.home)
    case 'volume': return volume(request.path)
    case 'remove': return remove(request.item, request.roots, request.home)
  }
}
