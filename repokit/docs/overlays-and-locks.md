# Overlays and locks

Many repository workflows temporarily rewrite tracked files: converting sibling package dependencies to local paths, stubbing a large embedded asset, or swapping manifests during a release build. `repokit` provides two composable primitives for this:

- `FileLock`: a PID-tracked directory lock under `.git/` with stale-owner reclamation.
- `FileOverlay`: a disk-backed backup/session state machine that can be persistent or temporary and recovers interrupted runs without relying on traps.

## `FileLock`

```blood
pub struct FileLock {
    pub path: str,
    pub git_dir: str,
}
```

Create a lock inside a repository's `.git/` directory:

```blood
let lock = repokit.FileLock.in_git(repo_root, "workspace-overlay.lock")
// path     = <repo_root>/.git/workspace-overlay.lock
// git_dir  = <repo_root>/.git
```

### `LockPidState`

`FileLock.pid_state()` classifies the lock owner by reading `<lock>/pid` and probing it with `/bin/kill -0 <pid>`:

| State | Meaning |
|---|---|
| `LockPidState.Pending` | Lock directory exists but `pid` is missing or empty (creator has not written it yet) |
| `LockPidState.Live` | PID is alive, or the PID file/directory could not be read (indeterminate owners are treated as live) |
| `LockPidState.Stale` | PID is not alive, or the kill probe ended by signal/unknown status |

### Methods

| Method | Signature | Behavior |
|---|---|---|
| `FileLock.in_git` | `(repo_root: str, lock_name: str) -> FileLock` | Targets `<repo_root>/.git/<lock_name>` |
| `FileLock.exists` | `(lock: FileLock) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Whether the lock directory exists |
| `FileLock.pid_state` | `(lock: FileLock) -> LockPidState needs { FsProcess }` | Classifies the owner |
| `FileLock.acquire` | `(lock: FileLock) needs { FsProcess } fails { std.sys.IoError }` | Blocks until acquired |
| `FileLock.release` | `(lock: FileLock) needs { std.sys.Fs } fails { std.sys.IoError }` | Removes the lock directory; idempotent |

### `acquire` behavior

1. Validates that `lock.git_dir` exists and is a directory; otherwise fails with `std.sys.IoError` (`NotFound` or `Invalid`).
2. Attempts to create `lock.path` as a directory. The creator writes `<lock.path>/pid` containing its PID and returns.
3. If the directory already exists:
   - `.Stale`: removes the lock directory and retries immediately.
   - `.Pending`: increments a retry counter. After more than 200 empty reads, the lock is reclaimed and acquisition retries.
   - `.Live`: resets the pending counter and waits.
4. Between attempts it sleeps `0.05` seconds via `/bin/sleep`.

Always pair acquisition with `defer` so the lock is released on every exit path, including early returns and `?` propagation:

```blood
overlay.lock.acquire()?
defer overlay.lock.release()?
```

`defer` runs on fallthrough, `return`, `?`, `fail`, `break`, and `continue`. If the body is already unwinding from an error, the existing failure wins.

`FileLock.release` is idempotent: releasing an absent lock is not an error.

## `FileOverlay`

```blood
pub struct OverlayEntry {
    pub target_path: str,
    pub backup_name: str,
}

pub struct FileOverlay {
    pub state_dir: str,
    pub lock: FileLock,
    pub header: str,
    pub compat_headers: Vec<str>,
    pub entries: Vec<OverlayEntry>,
}
```

Each `OverlayEntry` maps one tracked file to a backup filename inside `state_dir`:

```blood
let overlay = repokit.FileOverlay.at(
    repo.path(".git/sample-overlay"),
    repo.file_lock("sample-overlay.lock"),
    "sample-overlay-v1",
    [
        repokit.OverlayEntry { target_path: repo.path("package.blood"), backup_name: "package.backup" },
    ].to_vec(),
).with_compat_headers(["legacy-sample-v1"])
```

### State model

| Path | Purpose |
|---|---|
| `<state_dir>/session` | Committed session marker: `header`, `mode=persistent\|temporary`, `pid=<pid>` |
| `<state_dir>/active` | Written by `begin_unlocked` before the transform runs; records the owning PID |
| `<state_dir>/<backup_name>` | Byte-for-byte backup of each existing target file |

`OverlayMode` has two values: `.Persistent` and `.Temporary`.

`OverlayStatus` reports:

| Value | `.as_str()` | Meaning |
|---|---|---|
| `.Inactive` | `"inactive"` | No state directory exists |
| `.Active(.Persistent)` | `"active-persistent"` | Valid session file with persistent mode |
| `.Active(.Temporary)` | `"active-temporary"` | Valid session file with temporary mode |
| `.Interrupted` | `"interrupted"` | State directory exists without a valid session file |

`OverlayAction` (`On`, `Off`, `Restore`, `Status`) derives `std.cli`'s `cli.Value`, so host CLI commands can use it directly as a typed argument.

### Session header compatibility

`session_mode()` accepts the first line of `session` only when it matches `overlay.header` or one of `overlay.compat_headers` (each followed by `\n`). A legacy session with a matching compatibility header and no `mode=` line is treated as `.Persistent`.

### Lifecycle protocol

`FileOverlay` exposes both unlocked primitives (for callers that hold `overlay.lock`) and a locked `restore`:

| Method | Signature | Behavior |
|---|---|---|
| `FileOverlay.at` | `(state_dir, move lock, header, move entries) -> FileOverlay` | Constructs overlay state |
| `FileOverlay.with_compat_headers` | `(move overlay, headers: [str]) -> FileOverlay` | Adds accepted legacy session headers |
| `FileOverlay.session_path` / `active_path` / `backup_path` | `(overlay, ...) -> str` | Computes state file paths |
| `FileOverlay.session_mode` | `(overlay) -> Option<OverlayMode> needs { std.sys.Fs } fails { std.sys.IoError }` | Parses a valid committed session |
| `FileOverlay.is_active` | `(overlay) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | `session_mode()?.is_some()` |
| `FileOverlay.status` | `(overlay) -> OverlayStatus needs { std.sys.Fs } fails { std.sys.IoError }` | Typed status |
| `FileOverlay.begin_unlocked` | `(overlay) -> bool needs { FsProcess } fails { std.sys.IoError }` | Prepares backups; returns `false` when a persistent session is already active |
| `FileOverlay.commit_unlocked` | `(overlay, mode: OverlayMode) needs { FsProcess } fails { std.sys.IoError }` | Writes the session marker |
| `FileOverlay.restore_unlocked` | `(overlay) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Restores backups byte-for-byte and removes state |
| `FileOverlay.restore` | `(overlay) -> bool needs { FsProcess } fails { std.sys.IoError }` | Acquires lock, restores, releases |
| `FileOverlay.refresh_backups_unlocked` | `(overlay) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Copies current targets over backups when active |

The intended three-step sequence is:

```blood
overlay.lock.acquire()?
defer overlay.lock.release()?
errdefer { let _ = try overlay.restore_unlocked() }

if !overlay.begin_unlocked()? {
    // A persistent session is already active; do not rewrite files again.
    return false
}
// 1. Caller transforms the target files here (use byte-preserving writes).
// 2. Commit the session so crashes are distinguishable from interrupted starts.
overlay.commit_unlocked(.Persistent)?
true
```

### `begin_unlocked` details

1. If `session_mode()` is `.Some(.Persistent)`, returns `false` (idempotent re-entry).
2. If `state_dir` exists (an interrupted start or an abandoned temporary session), calls `restore_unlocked()` first so target files return to their canonical bytes.
3. Creates `state_dir`.
4. For each entry whose target exists, copies it to `backup_path(backup_name)` with `copy_bytes_if_changed` (existing identical backups are left untouched).
5. Writes `active_path` with `pid=<current-pid>\n`.
6. Returns `true`.

A stale `.Temporary` session is therefore recovered automatically by the next `begin_unlocked` (after its stale lock has been reclaimed).

### `restore_unlocked` details

1. If `state_dir` does not exist, returns `false`.
2. For each entry with an existing backup, copies the backup back to `target_path` via `copy_bytes_if_changed`, so untouched targets keep their bytes/mtime.
3. Removes `state_dir` recursively.
4. Returns whether any target file actually changed.

Restoration is idempotent and byte-identical. Deleting `state_dir` manually after a successful restore is unnecessary.

### `refresh_backups_unlocked` details

Used when a regeneration step produces new canonical content while an overlay is active:

1. Returns `false` when the overlay is not active.
2. Copies each existing target over its backup with `copy_bytes_if_changed`.
3. Returns `true`.

The caller then reapplies its overlay transform (for example, a stub rewrite) while still holding the lock.

### Complete custom overlay example

```blood
pub fn enable_sample_overlay(repo: repokit.Repository, rewrite: str) -> bool needs { repokit.FsProcess } fails { std.sys.IoError } {
    let overlay = repokit.FileOverlay.at(
        repo.path(".git/sample-overlay"),
        repo.file_lock("sample-overlay.lock"),
        "sample-overlay-v1",
        [
            repokit.OverlayEntry {
                target_path: repo.path("package.blood"),
                backup_name: "package.blood.bak",
            },
        ].to_vec(),
    )
    overlay.lock.acquire()?
    defer overlay.lock.release()?
    if !overlay.begin_unlocked()? { return false }
    let _ = repokit.write_text_if_changed(repo.path("package.blood"), rewrite)?
    overlay.commit_unlocked(.Persistent)?
    true
}

pub fn disable_sample_overlay(repo: repokit.Repository) -> bool needs { repokit.FsProcess } fails { std.sys.IoError } {
    let overlay = repokit.FileOverlay.at(
        repo.path(".git/sample-overlay"),
        repo.file_lock("sample-overlay.lock"),
        "sample-overlay-v1",
        [
            repokit.OverlayEntry {
                target_path: repo.path("package.blood"),
                backup_name: "package.blood.bak",
            },
        ].to_vec(),
    )
    overlay.restore()?
}
```

## How `BloodWorkspace` uses `FileOverlay`

`BloodWorkspace.overlay()` creates a `FileOverlay` with:

- `state_dir`: `<repo>/.git/workspace-overlay`
- `lock`: `FileLock.in_git(repo, "workspace-overlay.lock")`
- `header`: `"repokit-workspace-overlay-v1"` (plus any `compat_headers` configured on the workspace)
- one entry per `BloodMember`: `target_path = <workspace_dir>/<member.dir>/package.blood`, `backup_name = <member.dir>.package.blood`

`BloodWorkspace` then adds manifest-specific policy:

- `overlay_on()`: locks, calls `begin_unlocked()`, rewrites sibling `.Git` dependencies to `.Path` and drops member-level `toolchain:` lines, commits `.Persistent`, unlocks.
- `overlay_off()`: resolves the repository and calls `overlay().restore()`.
- `overlay_status()`: resolves the repository and calls `overlay().status()`.

`BloodWorkspacePlan.run()` uses the same engine in `.Temporary` mode: it locks, begins the overlay (restoring any stale state first), rewrites manifests, commits `.Temporary`, runs every planned Blood command under the lock, then restores and unlocks. If the overlay is already `.Persistent`, it runs the commands directly without rewriting manifests per command.

See [Blood workspaces](blood-workspaces.md) for the manifest rewrite rules and workspace command API.

## Recovery matrix

| On-disk state | `status()` | Next `begin_unlocked()` |
|---|---|---|
| No `state_dir` | `inactive` | Creates fresh state and backups; returns `true` |
| `state_dir` with backups, no valid `session` | `interrupted` | Restores backups, removes state, then begins fresh; returns `true` |
| Valid `session` with `mode=temporary` (left by a crash) | `active-temporary` | Restores backups, removes state, then begins fresh; returns `true` |
| Valid `session` with `mode=persistent` | `active-persistent` | Returns `false`; caller must not rewrite files again |
| Stale lock directory | n/a | `acquire()` reclaims it and retries |

## Testing overlays

Use `std.sys.MemFs` for deterministic state-machine tests, with `std.sys.SystemProcess` when lock/process probing is exercised:

```blood
test "file overlay recovers interrupted state" {
    provide { std.sys.MemFs, std.sys.SystemProcess } {
        std.sys.Fs.make_dir_all("/repo/.git")?
        std.sys.write_text("/repo/package.blood", "canonical\n")?
        let overlay = repokit.FileOverlay.at(
            "/repo/.git/sample-overlay",
            repokit.FileLock.in_git("/repo", "sample-overlay.lock"),
            "sample-overlay-v1",
            [repokit.OverlayEntry { target_path: "/repo/package.blood", backup_name: "package.backup" }].to_vec(),
        )
        std.sys.Fs.make_dir_all(overlay.state_dir)?
        std.sys.write_text(overlay.backup_path("package.backup"), "canonical\n")?
        std.sys.write_text("/repo/package.blood", "temporary\n")?
        assert overlay.status()? == .Interrupted
        assert overlay.begin_unlocked()?
        assert std.sys.Fs.read_text("/repo/package.blood")? == "canonical\n"
    }
}
```
