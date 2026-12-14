# Disk cleanup

An acorn plugin that finds developer data you can rebuild on the machine a Node runs on, shows how
much space it takes, and deletes the rows you tick.

Open **Settings > Machines > Disk cleanup** and choose **Scan**. The page lists what it found in three
groups, each row with its folder, owner, age, and size:

- **Project build folders**, such as `node_modules`, `target`, and `.venv`, found under your project
  folders, your active tasks' worktrees, and any folders you add.
- **Package caches** that pnpm, npm, Yarn, Bun, pip, uv, Homebrew, Go, Cargo, Gradle, and Playwright
  keep in your home folder.
- **Xcode** derived data, iOS device support files, and simulator caches, on macOS only.

Nothing starts ticked, after a scan or after a clean. Tick the rows you want gone, then choose
**Clean…**. A row changed in the last week, or inside an active task's worktree, says so. The confirmation lists every folder it deletes and every command it runs. After the clean,
the page shows how much free space the disk gained and any row it skipped, with the reason.

**Settings > Machines > Storage and memory** also gains a short section with the last scan's total.

## Requirements

`acorn-plugin-sdk` and `acorn-plugin-types` aren't on npm, so `packs/` holds packed copies of
both, at SDK 1.3.0. To move to a newer SDK, pack both from an Acorn checkout with
`pnpm --filter acorn-plugin-sdk pack` and `pnpm --filter acorn-plugin-types pack`, replace the files in
`packs/`, and update the file names in `package.json` and `pnpm-workspace.yaml`. Then run `pnpm install`.

## Build and install

```sh
pnpm install
pnpm check   # types, tests, build
```

The build writes `dist/`, which holds `node.js`, `helper.js`, `client.js`, and a copy of
`acorn-plugin.json`. Install `dist/`, not this folder: in acorn, open **Settings > Plugins >
Installed**, choose **Install…**, and pick the `dist` folder. A local install is a symlink, so to run
a later build, turn the plugin's **Enabled** switch off and on, or turn on **Development mode** on its
**Permissions** tab.

## How it reaches the disk

A loaded plugin's node half runs in a worker that can read only its own package. So every
filesystem read and every delete happens in `helper.js`, a plain Node script the node half starts
through acorn's process broker, one step at a time. The node half keeps the last scan in memory and
decides what may be cleaned. A restart forgets the scan, and the page shows **Not scanned yet**.

## Permissions

| Grant | Why |
| --- | --- |
| `exec` | Start the helper that reads and deletes folders, and run each cache's own clean command. |
| `projects:read` | Find your project folders, which are scanned for build folders. |
| `tasks` | Find active task worktrees, so their rows say which task they belong to. |
| `prefs` | Keep the folders you add and your never-clean list. |
| `plugin:disk:progress` | Let the page follow a scan or a clean as each step finishes. |

## Safety rules

- A clean names rows from the last scan by id. The node half looks each one up in its own memory
  and never takes a path from the request.
- Only a paired device can scan, clean, or change settings. An agent's task credential gets a 403.
- A folder counts only with the evidence its rule names, such as `package.json` beside
  `node_modules` or `pyvenv.cfg` inside `.venv`. A name alone never matches.
- A folder that holds any file git tracks never appears.
- Every row starts unticked, after each scan and each clean. A row changed in the last seven days,
  or inside an active task's worktree, says so beside it.
- Just before each delete, the helper checks again that the folder is a real folder, not a link,
  with the same device and inode numbers the scan saw, still matching its rule, still holding no
  tracked files, and still under a scanned folder. A row that fails is skipped with the reason, and
  the rest carry on.
- A folder on the never-clean list, or under one, never appears in a scan.
- The plugin never runs `sudo` and never asks for Full Disk Access. The walk skips every `Library`
  folder and every `.git` folder, follows no links, and stops eight levels below each folder.
- Deletes are permanent. Everything listed can be rebuilt or downloaded again, and moving it to the
  Trash would free nothing.
- Every clean goes into acorn's audit log with the row count, the bytes freed, and up to 20 paths.
- A cache whose owner has a clean command, such as `pnpm store prune`, is cleaned by that command.
  If the command isn't installed, the row shows as unavailable and nothing deletes it by hand.

## Sizes

A row's size is what deleting it frees. The helper adds up allocated blocks with `lstat`, and a file
with several hard links counts only when every link is inside the folder. The rest shows as shared.

pnpm brings files into `node_modules` from its store as hard links or, on APFS and other
copy-on-write filesystems, as clones that look like ordinary files. pnpm doesn't record which, so in
a `node_modules` that pnpm manages, every single-link file counts as shared. That undercounts what
pnpm copied, and the result after a clean is the measured change in free space, not the estimate.

Rows under 10 MB, counting shared bytes, are left out.

## Not included

- Removing worktrees. The worktree manager plugin does that through git and the archive.
- Anything another plugin owns, such as agent transcripts, databases, and the blob cache. A plugin
  can't reach another plugin's data.
- Docker build cache and images.
- Schedules, agent tools, CLI commands, a left rail entry, a disk explorer, and a size map.
- General Mac cleaning: app caches, browsers, the Trash, uninstalling apps, duplicates, and mail.
- Windows. The code uses Node's `fs` and `path` throughout, but nothing is tested there.
- Unity's `Library`, Unreal's and Godot's editor caches, and Terraform's `.terraform`. Deleting them
  loses state that a build doesn't bring back.

## Limits

- The free space before and after a clean is read from the home folder's volume. A clean of
  folders on another volume reports less than it freed.
- On macOS, Time Machine's local snapshots keep deleted files until the snapshot expires, so a clean
  can free less than its rows suggest. The result shows what the disk actually gained.
- The Go row looks at Go's default cache folder. A cache moved with `GOCACHE` isn't found.
- Bun is found only when `bun` is on the Node's `PATH`.
- Owners are matched by comparing paths as written, so a task whose recorded path runs through a
  symlink, such as macOS `/tmp`, shows no task.

## Credits

The build folder rules are adapted from [npkill](https://github.com/voidcosmos/npkill)'s profiles
table, MIT licensed.
