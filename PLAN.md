# Disk cleanup plugin: implementation plan

A separately installed acorn plugin that finds rebuildable developer data on the machine a Node runs
on, shows what it would free, and deletes what the person ticks. It lives in `~/Source/acorn-disk` and
changes nothing in the acorn repository.

Written November 18, 2026, from a survey of CleanMyMac, Mole, npkill, kondo, null-e, PureMac, and
DevCleaner, and from acorn's plugin API major 5.

## Decisions already made

James decided these. Don't reopen them.

- A separate installed plugin in `~/Source/acorn-disk`, not a plugin inside the acorn repository.
- A developer cleaner with its own rules. It doesn't wrap Mole or npkill.
- It cleans developer data in general, not only acorn's own data.
- Its home is a page in Settings. No left rail entry.
- No schedule. Nothing scans or deletes unattended.

## What the first version does

One settings page under **Settings > Machines**, named **Disk cleanup**, with this flow:

1. The person presses **Scan**.
2. The page lists what it found in three groups, each row with its size, age, and owner.
3. Rows that are safe and old start ticked. The person changes the ticks.
4. **Clean** opens a confirmation that lists every path and command. Confirming deletes for good.
5. The page reports the free space before and after, and anything it skipped with the reason.

The three groups:

- **Project build folders.** `node_modules`, `target`, `.venv`, and the rest of the rules table,
  found under the folders being scanned.
- **Package caches.** Stores and download caches that package managers keep in the home folder.
- **Xcode.** Derived data, device support files, and simulator caches. macOS only.

It also adds one section to **Settings > Machines > Storage and memory**, through the `core:storage`
point, that shows the total from the last scan.

## What it leaves out

Name these in the README under "Not included" so nobody assumes they were forgotten.

- Worktree removal. `~/Source/acorn-worktree-manage` already does that through git and archive.
- Anything another plugin owns: agent transcripts, databases, the blob cache. A plugin can't reach
  another plugin's data, and shouldn't.
- Docker. It needs a measure-by-command path that nothing else here needs. Add it later.
- Schedules, agent tools, CLI commands, a rail entry, a disk explorer, and a bubble map.
- General Mac cleaning: app caches, browsers, Trash, uninstalling apps, duplicates, mail.
- Windows. The code should not assume POSIX where Node's `fs` and `path` already cover it, but
  nothing is tested there.

## How the plugin reaches the disk

This is the constraint that shapes everything, so read it before writing code.

A loaded plugin's node half runs in a worker with Node's permission model on
(`docs/security/plugin-node-realm.md` in the acorn checkout). It can read its own package folder and
nothing else. It can't call `fs.readdir` on a project. With `exec: true` it gets the process broker,
`ctx.core.proc.runProcess`, and the host starts the child process outside the worker.

So the plugin has two programs:

- **The node half** (`dist/node.js`) runs in the worker. It serves routes, asks core which tasks and
  projects exist, keeps the last scan in memory, and decides what may be ticked.
- **The helper** (`dist/helper.js`) is a plain Node script the node half starts through the broker
  with `process.execPath`. It does every filesystem read and every delete. It reads one JSON request
  on stdin and writes one JSON answer on stdout.

All filesystem logic lives in the helper as ordinary functions over `node:fs`, so tests run them
against real temporary folders with no mocks. The alternative was building `find`, `du`, and `rm`
command lines in the worker and parsing their output. That is harder to test and easier to get wrong
on a delete.

Prove this path first (see step 1 below). If the broker can't run `process.execPath`, stop and report
instead of switching designs quietly.

The broker returns output only when the child exits, so there's no streaming. A scan is therefore a
short list of helper runs, one per step, and the node half publishes progress between them.

## Layout

Copy the build setup from `~/Source/acorn-worktree-manage`: Vite for both halves, `tsc --noEmit` for
lint, Vitest, `file:` dependencies on `../acorn/packages/plugin-sdk` and
`../acorn/packages/plugin-types`, and a build that copies `acorn-plugin.json` into `dist/`. The node
build needs a second entry so it also writes `dist/helper.js`.

```text
acorn-plugin.json
src/
  wire.ts               types and route paths shared by both halves
  rules/
    projects.ts         build-folder rules, as data
    caches.ts           package caches and Xcode locations, as data
  helper/
    main.ts             entry: parse the request, dispatch, print the answer
    scanProjects.ts     walk roots, match rules, skip what must be skipped
    measure.ts          size and newest change of one folder
    remove.ts           check again, then delete or run the owner's command
  node/
    index.ts            plugin entry, routes, device check
    scan.ts             runs the scan steps, holds the last result
    clean.ts            runs a clean
    helper.ts           starts the helper through the broker
    policy.ts           owner, status, and whether a row starts ticked
    settings.ts         extra folders and the never-clean list, in prefs
  client/
    index.tsx           mountTree({ settings, storage })
    SettingsPage.tsx    the page
    Findings.tsx        one group's table
    CleanModal.tsx      the confirmation
    StorageSection.tsx  the core:storage section
    model.ts            selection totals and formatting, no components
```

Keep `model.ts`, `policy.ts`, and everything under `rules/` and `helper/` free of components, so
their tests load in a Node environment.

## The manifest

```json
{
  "id": "disk",
  "name": "Disk cleanup",
  "version": "0.1.0",
  "baseline": "acorn-1",
  "apiVersion": "5",
  "node": "./node.js",
  "client": "./client.js",
  "emits": [{ "verb": "progress", "description": "A scan or a clean moved on a step." }],
  "permissions": {
    "api": [],
    "events": ["plugin:disk:progress"],
    "node": { "core": ["tasks", "projects:read", "prefs"], "capabilities": [], "secrets": false, "exec": true, "net": [] }
  },
  "contributions": {
    "frames": [{
      "target": "settings", "id": "disk-cleanup", "label": "Disk cleanup",
      "category": "machines", "settingsScope": "node", "glyph": "hard-drive",
      "keywords": ["clean", "cache", "node_modules", "free space", "storage"],
      "sections": [
        { "id": "overview", "label": "Overview" },
        { "id": "projects", "label": "Project build folders" },
        { "id": "caches", "label": "Package caches" },
        { "id": "xcode", "label": "Xcode" },
        { "id": "folders", "label": "Folders to scan" },
        { "id": "never", "label": "Never clean" }
      ],
      "layout": "single", "regions": { "body": { "kind": "remote", "entry": "settings" } }
    }],
    "extensions": [{ "id": "storage", "point": "core:storage", "label": "Disk cleanup", "remote": "storage" }],
    "auditActions": [{ "id": "clean", "label": "Cleaned disk space" }]
  }
}
```

The id `disk` is permanent: it's the route prefix and the prefs namespace. Check each key against
`docs/plugin-authoring/the-manifest.md` and call the `plugin_authoring` tool for the Node's own
vocabulary before relying on this sketch. The settings page is findable from the palette through
`keywords` and `sections`, so it needs no command.

## Rules as data

### Project build folders

One table. Each row names a folder and the evidence that must be present, in the shape npkill uses
(`references/npkill/src/core/constants/profiles.constants.ts` in the acorn checkout, MIT licensed).
Start from that table and credit it in the file header.

```ts
type ProjectRule = {
  ecosystem: string            // "Node", "Rust", shown as the row's kind
  target: string               // the folder's exact name
  nextTo?: string[]            // any one of these must sit beside it
  contains?: string[]          // any one of these must be inside it
}
```

Examples: `target` counts only beside `Cargo.toml` or `pom.xml`. `.venv` counts only when it contains
`pyvenv.cfg`. `node_modules` needs a `package.json` beside it. A bare name with no evidence is not
enough for any row.

Leave out rules whose delete loses something that isn't rebuilt: Unity's `Library`, Godot's `.godot`,
and Terraform's `.terraform`, which npkill itself marks with warnings.

### Package caches and Xcode

A second table. Each row is a known location, how to clean it, and one line the page shows the person
about what cleaning costs them.

```ts
type CacheRule = {
  id: string                   // "pnpm-store"
  group: 'caches' | 'xcode'
  label: string                // "pnpm store"
  platforms: NodeJS.Platform[]
  paths: string[]              // "~" is the home folder
  clean:
    | { kind: 'delete' }                                // remove the folder's contents
    | { kind: 'command'; file: string; args: string[] } // the owner's own command
  cost: string                 // "Packages download again on the next install."
}
```

Use the owner's command wherever one exists, and fall back to nothing when its binary is missing: a
row whose command can't run is shown as unavailable, not deleted by hand. First rows to include:

| Row | Location | Clean |
| --- | --- | --- |
| pnpm store | `~/Library/pnpm/store`, `~/.local/share/pnpm/store` | `pnpm store prune` |
| npm cache | `~/.npm/_cacache` | `npm cache clean --force` |
| Yarn cache | `~/Library/Caches/Yarn`, `~/.cache/yarn` | `yarn cache clean` |
| Bun cache | `~/.bun/install/cache` | `bun pm cache rm` |
| pip cache | `~/Library/Caches/pip`, `~/.cache/pip` | `pip cache purge` |
| uv cache | `~/.cache/uv` | `uv cache prune` |
| Homebrew downloads | `~/Library/Caches/Homebrew` | `brew cleanup -s` |
| Go build cache | from `go env GOCACHE` | `go clean -cache` |
| Cargo registry cache | `~/.cargo/registry/cache` | delete |
| Gradle caches | `~/.gradle/caches` | delete |
| Playwright browsers | `~/Library/Caches/ms-playwright`, `~/.cache/ms-playwright` | delete |
| Xcode derived data | `~/Library/Developer/Xcode/DerivedData` | delete |
| iOS device support | `~/Library/Developer/Xcode/iOS DeviceSupport` | delete |
| Simulator caches | `~/Library/Developer/CoreSimulator/Caches` | delete |

Confirm each path and command against the tool's own documentation or `--help` before shipping the
row. Drop a row you can't confirm. `references/null-e` (WTFPL) and `references/kondo` (MIT) have
more locations to check against. `references/mole` is GPL-3.0: read it for ideas about what to
protect, and copy no code or tables from it.

`pnpm store prune` removes only packages no project links to, so the pnpm row's size is the store's
size and the freed amount is usually smaller. Say so in its `cost` line.

## Folders that get scanned

Project rules run under these roots, and nowhere else:

- Every project folder core knows, from `ctx.core.projects.checkouts()`.
- Every active task's worktree, from `ctx.core.tasks.active()` and its `worktreePath`.
- Extra folders the person adds on the page, such as `~/Source`.

There's no default home-folder scan. A walk of `~/Documents` or `~/Downloads` makes macOS ask for
access on the Node's behalf, and nobody asked for that.

The walk never follows a symbolic link, never descends into a matched folder, and skips `.git`,
`Library`, and any path on the never-clean list. Stop at a depth of eight below each root.

## Safety rules

These came from the tools that have been deleting developer folders for years. Each one is a
requirement and each one gets a test.

1. **Nothing is deleted without a scan first.** A clean request names row ids from the last scan.
   The node half looks each id up in its own memory. It never accepts a path from the client.
2. **Only a paired device may scan or clean.** Every route answers 403 unless
   `context.principal.kind === 'device'`, as the worktree manager does. An agent's task token reaches
   plugin routes too, and an agent must not be able to delete folders through this plugin.
3. **Evidence, not names.** A folder matches only with the evidence its rule names.
4. **Tracked files are never deleted.** A candidate that holds any file git tracks is dropped from
   the scan. The helper asks `git ls-files` for the candidate and treats any output as tracked.
5. **Recent work starts unticked.** A row changed in the last seven days starts unticked and says
   why.
6. **Active tasks start unticked.** A row inside an active task's worktree starts unticked and names
   the task. Deleting its `node_modules` would mean running the task's setup again.
7. **The helper checks again before it deletes.** For each row it confirms the path is still a real
   folder and not a link, has the device and inode numbers the scan recorded, still matches its rule,
   still holds no tracked files, and still sits under a scanned root. A row that fails is skipped
   with the reason, and the rest carry on.
8. **Never-clean wins.** A path on the list, or under one, never appears in a scan.
9. **No elevated rights.** The plugin never runs `sudo` and never asks for Full Disk Access.
10. **Deletes are permanent and say so.** Everything listed can be rebuilt or downloaded again, and
    moving it to the Trash would free nothing. The confirmation says "deleted for good".
11. **Every clean is recorded.** `ctx.audit.record('clean', …)` with the row count, the bytes, and a
    bounded list of paths.
12. **No inflated numbers.** See the next section.

## Sizes that are true

`du` overstates what a delete frees. pnpm hard-links every file in `node_modules` to its store, so
deleting the folder frees almost nothing while the store keeps the other link.

The helper measures a folder by walking it with `lstat` and adding up allocated blocks. A file with
more than one link counts as reclaimable only when the walk saw every one of its links inside the
same folder. Otherwise its bytes go into a separate `sharedBytes` figure. The page shows the
reclaimable size as the row's size and mentions the shared part in muted text when it's large.

Around a clean, the helper reads the volume's free space before and after with `fs.statfs`. The
result the person sees is the measured difference, not the sum of the estimates.

Drop rows under 10 MB at scan time. They add noise and no space.

## Routes

All under `/v1/p/disk/`, all device-only.

| Route | Does |
| --- | --- |
| `GET /state` | The status (`idle`, `scanning`, or `cleaning`), progress, the last scan's rows, the disk's size and free space, the last clean's result, and the settings |
| `POST /scan` | Starts a scan. Answers 409 while one is running or a clean is running |
| `POST /clean` with `{ ids }` | Starts a clean of those rows. Same 409. Unknown ids are refused, not ignored |
| `PUT /settings` with `{ roots, never }` | Saves the extra folders and the never-clean list. Paths must be absolute |

Scan and clean answer at once and run in the background. After each step the node half sends
`plugin:disk:progress`, and the page reads `/state` again. The page also reads `/state` on mount, so
a page opened mid-scan shows the scan.

The last scan lives in memory. A reload or restart loses it, and the page then shows "Not scanned
yet". That's acceptable because a scan is cheap and a stale list is dangerous.

Settings go in `ctx.core.prefs` under the plugin's own namespace. No database and no migrations.

A row on the wire:

```ts
type Finding = {
  id: string                 // stable for one scan
  group: 'projects' | 'caches' | 'xcode'
  label: string              // "node_modules" or "pnpm store"
  kind: string               // "Node", "Rust", or the cache's note
  path: string
  bytes: number              // what a delete frees
  sharedBytes: number        // hard-linked elsewhere, not freed
  changedAt: number | null   // newest change in the project, or in the cache
  owner: { taskId: string; title: string } | { project: string } | null
  status: 'ready' | 'recent' | 'active-task' | 'unavailable'
  reason: string | null      // the sentence the row shows when it isn't 'ready'
  ticked: boolean            // the starting tick
  clean: 'delete' | 'command'
  cost: string | null
}
```

## The page

Draw it as a tree from `acorn-plugin-sdk/remote`, so the terminal client draws it too. Use
`SettingsSection` for each section, with ids matching the manifest's `sections`.

- **Overview.** A meter of used against total disk space, the free space in words, when the last
  scan ran, and the **Scan** button. While scanning, the button is busy and a line says which step is
  running.
- **Project build folders, Package caches, Xcode.** One table each, largest first: a checkbox, the
  folder and its path, the owner, the age, and the size. A row that isn't `ready` shows its reason
  as a badge. Each section's header shows the group's ticked total and has **Select all** and
  **Select none**. Each row has a **Never clean** action that adds its path to the list and removes
  the row.
- **The clean bar.** Below the groups: "Selected: 38.2 GB in 41 items" and **Clean…**, disabled with
  nothing ticked.
- **The confirmation.** A modal, built like `RemoveModal.tsx` in the worktree manager. It lists every
  path to delete and every command to run, says the delete is permanent, and has a danger-toned
  button reading "Delete 38.2 GB".
- **The result.** An alert with the measured space freed and each skipped row with its reason.
- **Folders to scan.** The folders that come from acorn, read-only, then the person's extra folders
  with an input to add one and a button to remove one.
- **Never clean.** The list, each with a remove button.

An empty group draws one muted line, not an empty table. Before the first scan the page shows the
overview and the two settings sections only.

No scare copy. No red counters, no "junk", no claim that cleaning speeds anything up. Sizes and
plain sentences.

### The storage section

A small tree in `core:storage`: a `SettingsSection` named "Disk cleanup" with the total from the last
scan, or "Not scanned yet", and where to find the page. If the bridge can open a settings page from a
tree, add a button that does. If it can't, the sentence is enough. Check
`docs/plugin-authoring/the-bridge.md` before deciding.

## Build order

Each step ends with `pnpm check` passing.

1. **Prove the helper path.** Scaffold the package from the worktree manager. Write a helper that
   lists one folder outside the package and a node half with one route that runs it through
   `ctx.core.proc.runProcess` with `process.execPath`. Load it in a development Node (see "Checking
   it for real") and confirm the route returns the listing. Read the broker's limits in
   `packages/node-core/src/server/core/exec/` and pass `timeoutMs` and `maxOutputBytes` explicitly.
2. **Rules and matching.** `rules/projects.ts`, `rules/caches.ts`, and `scanProjects.ts`, with tests
   that build fixture trees in a temporary folder.
3. **Measuring.** `measure.ts`, with a test that hard-links a file outside the folder and expects it
   in `sharedBytes`.
4. **Removing.** `remove.ts`, with a test for each refusal in safety rule 7.
5. **The node half.** Scan and clean orchestration, policy, settings, routes, the device check,
   progress events, and the audit record. Test the routes against a fake core, as
   `src/node/index.test.ts` in the worktree manager does.
6. **The page.** `model.ts` first with its tests, then the components.
7. **The storage section.**
8. **README.** What it does, how to install it, the permissions table with a reason for each grant,
   the safety rules in plain words, and "Not included".

## Checking it for real

Unit tests aren't enough for a plugin that deletes folders. Before calling it done:

- Run the helper's scan, and only the scan, against the real `~/Source` and read the output. Check
  that the sizes are believable, that pnpm `node_modules` show mostly shared bytes, and that no row
  is a folder a person wrote.
- Load the plugin in a development Node, not the Node James works in.
  `docs/plugins/dev-loop.md` and `pnpm dev:agent` in the acorn checkout are the way in, and project
  memory has notes on driving `dev:agent`.
- In that Node, add a fixture folder of fake projects as an extra folder, scan, tick only fixture
  rows, clean, and confirm the folders are gone and the result line is right.

**Never run a clean against real folders while building this.** Every delete in a test or a manual
check targets a temporary fixture folder that the test made.

## Later

Recorded so the first version's shape leaves room for them, not to be built yet.

- Docker build cache and dangling images, measured with `docker system df`.
- A point other plugins fill with their own cleanup rows, so agents, core, and Docker can offer
  theirs. This needs changes in the acorn repository.
- Agent tools: a scan tool, and a clean tool that needs approval.
- A CLI command with a preview flag.
- A disk explorer for finding what the rules missed.
