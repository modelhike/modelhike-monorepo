# Blood workspaces

`repokit` provides reusable building blocks for Blood workspaces and packages:

- `BloodManifest` and rewrite helpers for converting canonical `.Git` dependencies into local `.Path` dependencies.
- `BloodWorkspace`, `BloodCommand`, and `BloodWorkspacePlan` for running Blood commands under a managed workspace overlay.
- `BloodLockPolicy` and `BloodPackageLock` for validating and generating package locks without modifying the checkout.
- `BloodToolchain` and `BloodToolchainTarget` for verified Blood toolchain caching and host resolution.

## `BloodManifest`

```blood
pub struct BloodManifest {
    pub text: str,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `BloodManifest.from` | `(text: str) -> BloodManifest` | Wraps manifest text |
| `BloodManifest.version` | `(manifest: BloodManifest) -> Option<str>` | Reads the quoted `version:` field |
| `BloodManifest.rewrite_for_workspace` | `(manifest: BloodManifest, local_paths: Vec<(str, str)>) -> str` | Applies `rewrite_manifest` |

### Rewrite helpers

| Function | Signature | Behavior |
|---|---|---|
| `dep_name` | `(line: str) -> Option<str>` | Extracts the name from `Dep { name: "..." ... }` |
| `local_path_for` | `(name: str, local_paths: Vec<(str, str)>) -> Option<str>` | Looks up a local path by dependency name |
| `rewrite_dep_line` | `(line: str, local_paths: Vec<(str, str)>) -> Option<str>` | Rewrites one matching `.Git` dependency line to `.Path`; returns `.None` for non-matching lines |
| `rewrite_manifest` | `(text: str, local_paths: Vec<(str, str)>) -> str` | Removes member-level `toolchain:` lines and rewrites matching dependency lines |
| `first_quoted` | `(text: str) -> Option<str>` | Text between the first pair of double quotes |
| `package_version` | `(manifest: str) -> Option<str>` | Quoted `version:` value from a package manifest |

### Rewrite rules

`rewrite_manifest(text, local_paths)` is line-oriented and preserves untouched text byte-for-byte:

1. Splits on `\n` and rejoins with `\n`, preserving trailing empty lines.
2. Drops any line whose trimmed start begins with `toolchain:`.
3. For lines whose trimmed start is `Dep { name: "` and that contain `source: .Git`:
   - extracts the dependency name;
   - looks up `local_paths` (pairs of `(package_name, local_path)`);
   - preserves the original leading indentation;
   - replaces the line with:
     ```text
     <indent>Dep { name: "<name>", source: .Path { path: "<local_path>" } }
     ```
4. Every other line is copied verbatim.

`BloodWorkspace.local_paths()` produces `(member.package_name, "../<member.dir>")` pairs, so a sibling package in `src/alpha` becomes `../alpha`.

## `BloodWorkspace`

```blood
pub struct BloodMember {
    pub dir: str,
    pub package_name: str,
}

pub struct BloodCommand {
    pub label: str,
    pub member: str,
    pub args: Vec<str>,
    pub env: Env,
}

pub struct BloodWorkspace {
    pub repository: Repository,
    pub workspace_dir: str,
    pub members: Vec<BloodMember>,
    pub overlay_header: str,
    pub compat_headers: Vec<str>,
}
```

### Construction and paths

| Method | Signature | Behavior |
|---|---|---|
| `BloodWorkspace.at` | `(repository: Repository, workspace_dir: str, move members: Vec<BloodMember>) -> BloodWorkspace` | Creates a workspace with overlay header `"repokit-workspace-overlay-v1"` |
| `BloodWorkspace.resolve` | `(workspace) -> BloodWorkspace needs { std.sys.Fs } fails { std.sys.IoError }` | Resolves `repository.root` |
| `BloodWorkspace.with_compat_headers` | `(move workspace, headers: [str]) -> BloodWorkspace` | Accepts legacy overlay session headers |
| `BloodWorkspace.root_dir` | `(workspace) -> str` | `<repo>/<workspace_dir>` |
| `BloodWorkspace.member_dir` | `(workspace, member: str) -> str` | `<root_dir>/<member>` |
| `BloodWorkspace.manifest_path` | `(workspace, member: str) -> str` | `<member_dir>/package.blood` |
| `BloodWorkspace.local_paths` | `(workspace) -> Vec<(str, str)>` | `(package_name, "../dir")` pairs for every member |

### Workspace overlay

| Method | Signature | Behavior |
|---|---|---|
| `BloodWorkspace.overlay` | `(workspace) -> FileOverlay` | Builds the overlay engine configuration |
| `BloodWorkspace.overlay_on` | `(workspace) -> bool needs { FsProcess } fails { std.sys.IoError, std.Malformed }` | Enables a persistent overlay; `false` when already persistent |
| `BloodWorkspace.overlay_off` | `(workspace) -> bool needs { FsProcess } fails { std.sys.IoError }` | Restores canonical manifests |
| `BloodWorkspace.overlay_status` | `(workspace) -> OverlayStatus needs { std.sys.Fs } fails { std.sys.IoError }` | Reports overlay status |

`overlay()` configures:

- `state_dir = <repo>/.git/workspace-overlay`
- `lock = FileLock.in_git(repo_root, "workspace-overlay.lock")`
- `header = workspace.overlay_header` plus `workspace.compat_headers`
- entries: one per member with `target_path = manifest_path(member.dir)` and `backup_name = "<member.dir>.package.blood"`

`overlay_on()` resolves the workspace, acquires the lock with `defer` release, calls `begin_unlocked()` (which restores any interrupted/stale state first), rewrites manifests with `rewrite_manifest`, commits `.Persistent`, and returns `true`.

### Workspace commands

| Method | Signature | Behavior |
|---|---|---|
| `BloodWorkspace.blood` | `(workspace, label: str, member: str) -> BloodCommand` | Command for a member (`""` = workspace root) |
| `BloodWorkspace.check` | `(workspace) -> BloodCommand` | `blood check` at workspace root |
| `BloodWorkspace.lint` | `(workspace) -> BloodCommand` | `blood lint` at workspace root |
| `BloodWorkspace.test` | `(workspace, no_cache: bool) -> BloodCommand` | `blood test` at workspace root; sets `BLOOD_NO_VERDICT_CACHE=1` when `no_cache` |
| `BloodWorkspace.test_member` | `(workspace, member: str) -> BloodCommand` | `blood test .` inside a member directory |
| `BloodWorkspace.plan` | `(workspace) -> BloodWorkspacePlan` | Starts a plan bound to this workspace |

`BloodCommand` fluent methods:

| Method | Signature | Behavior |
|---|---|---|
| `BloodCommand.with_args` | `(move command, args: [str]) -> BloodCommand` | Replaces arguments |
| `BloodCommand.arg` | `(move command, arg: str) -> BloodCommand` | Appends one argument |
| `BloodCommand.with_env` | `(move command, move env: Env) -> BloodCommand` | Replaces environment overrides |
| `BloodCommand.env_var` | `(move command, key: str, value: str) -> BloodCommand` | Sets one override |

### `BloodWorkspacePlan`

```blood
let plan = workspace.plan()
    .then(workspace.blood("generate assets", "alpha").with_args(["run", "alpha.embedding.main"]))
    .then(workspace.check())

let commands = plan.planned_commands()   // inspect without running
let code = plan.run()?
```

| Method | Signature | Behavior |
|---|---|---|
| `BloodWorkspacePlan.then` | `(move plan, move command: BloodCommand) -> BloodWorkspacePlan` | Appends a Blood command |
| `BloodWorkspacePlan.is_empty` | `(plan) -> bool` | No planned commands |
| `BloodWorkspacePlan.planned_commands` | `(plan) -> Vec<BloodCommand>` | Returns planned commands for inspection/testing |
| `BloodWorkspacePlan.run` | `(move plan) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed }` | Executes all steps under one overlay policy |
| `BloodWorkspace.run` | `(workspace, move command: BloodCommand) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed }` | Convenience wrapper for a single command |

`BloodWorkspacePlan.run()` behavior:

1. Returns `0` immediately for an empty plan.
2. Resolves the workspace repository.
3. If the overlay is already `.Active(.Persistent)`, runs all commands directly without rewriting manifests.
4. Otherwise:
   - acquires `.git/workspace-overlay.lock` and registers `defer release`;
   - registers `errdefer { restore_unlocked() }`;
   - calls `begin_unlocked()` (restoring any stale temporary/interrupted state first);
   - rewrites member manifests;
   - commits `.Temporary`;
   - runs commands sequentially in the plan, streaming output; stops at the first non-zero exit code;
   - restores manifests byte-for-byte and removes overlay state;
   - returns the command exit code.

Command working directory: workspace `root_dir()` when `member == ""`, otherwise `member_dir(member)`. The Blood program comes from `BLOOD` or `"blood"`. Workspace-spawned commands set `BLOOD_TOOLCHAIN_ACTIVE=0` before exec because that marker is process-local toolchain-shim state; when inherited by a nested plain `blood` command it can bypass workspace-pin resolution and select the user's default toolchain instead. Neutralizing it lets each child resolve the pin for its own working directory while still honoring an explicit `BLOOD` executable override.

## `BloodLockPolicy`

```blood
pub struct BloodLockPolicy {
    pub required_urls: Vec<str>,
    pub require_manifest_tags: bool,
    pub reject_local_paths: bool,
}
```

| Method | Signature | Checks |
|---|---|---|
| `BloodLockPolicy.validate_manifest` | `(policy, manifest_text: str) -> Option<str>` | Rejects `source: .Path` when `reject_local_paths`; requires every URL as `url: "<url>"` |
| `BloodLockPolicy.validate_lock` | `(policy, manifest_text: str, lock_text: str) -> Option<str>` | Rejects local markers (`file:`, `/Users/`, `../`, `/private/`, `/tmp/`) when `reject_local_paths`; requires every `url: "<url>"`; requires `ref: "refs/tags/<tag>"` for the tag each dependency declares in the manifest when `require_manifest_tags` |

Both return `.None` on success or `.Some(reason)` with a generic human-readable reason. The host package decides how to report or act on the reason.

## `BloodPackageLock`

```blood
pub struct BloodPackageLock {
    pub repository: Repository,
    pub package_directory: str,
    pub package_name: str,
}

pub struct BloodPackageLockResult {
    pub code: u8,
    pub lock_text: str,
    pub error: str,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `BloodPackageLock.at` | `(repository: Repository, package_directory: str, package_name: str) -> BloodPackageLock` | Constructs the action |
| `BloodPackageLock.manifest_path` | `(lock) -> str` | `<root>/<package_directory>/package.blood` |
| `BloodPackageLock.generate` | `(lock) -> BloodPackageLockResult needs { Tooling } fails { std.sys.IoError, std.Malformed }` | Generates a lock in an isolated scratch copy |

`generate()` steps:

1. Computes `scratch = <repo>/.git/repokit-lock-<package_name>-<pid>` and removes any stale scratch directory.
2. Copies `package.blood` into `scratch` with `copy_bytes_if_changed`.
3. Runs `blood pkg lock` in `scratch` (label `"generate <package_name> package lock"`).
4. On non-zero exit: removes `scratch` and returns `{ code, lock_text: "", error: "" }`.
5. If `package.lock` was not produced: removes `scratch` and returns `{ code: 1, lock_text: "", error: "blood pkg lock did not produce package.lock" }`.
6. Reads `package.lock`, removes `scratch`, and returns `{ code: 0, lock_text, error: "" }`.

The checked-out package is never modified; the caller validates the returned text (for example with `BloodLockPolicy.validate_lock`) before writing `package.lock` with `write_text_if_changed`.

## `BloodToolchain` and `BloodToolchainTarget`

```blood
pub struct BloodToolchainTarget {
    pub platform: str,
    pub archive_sha256: str,
}

pub struct BloodToolchain {
    pub repository: Repository,
    pub cache_root: str,
    pub version: str,
    pub log_prefix: str = "toolchain",
}
```

| Method | Signature | Behavior |
|---|---|---|
| `BloodToolchain.ensure_cached` | `(toolchain, target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed }` | Returns the cached directory after verifying the archive digest, or `.None` |
| `BloodToolchain.cached_executable` | `(toolchain, target) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed }` | `<cached-dir>/blood` when `ensure_cached` succeeds |
| `BloodToolchain.resolve_host` | `(toolchain, macos_target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed }` | Finds a host Blood executable matching `toolchain.version` |

### `ensure_cached` behavior

1. Cache directory: `<cache_root>/<target.platform>`.
2. A cache hit requires both `<dir>/blood` and `<dir>/.archive-sha256` whose trimmed content equals `target.archive_sha256`. On a hit, returns `.Some(dir)`.
3. Otherwise:
   - creates `cache_root`;
   - archive path: `<cache_root>/blood-<version>-<platform>.tar.gz`;
   - downloads from `https://github.com/anomalyco/blood/releases/download/v<version>/blood-<version>-<platform>.tar.gz` with `curl -fL --retry 3 --retry-delay 2 -o <archive> <url>`;
   - computes SHA-256 of the downloaded archive; on mismatch removes the archive (with a warning if removal fails), prints `"<prefix>: Blood archive checksum mismatch for <platform>"`, and returns `.None`;
   - lists archive entries with `tar -tzf` and finds the `blood` executable via `blood_archive_root`; if none is found, prints a message and returns `.None`;
   - extracts to `<cache_root>/.extract-<platform>-<pid>` with `tar -xzf`;
   - replaces `<dir>` with the extracted directory (`mv`);
   - removes the temporary extract directory and archive (warning on failure);
   - writes `<dir>/.archive-sha256` containing the expected digest and returns `.Some(dir)`.

The marker binds the extracted directory to the exact archive digest, so changing the expected checksum forces a fresh download instead of silently reusing stale files.

### `resolve_host` precedence

`resolve_host(toolchain, macos_target)` tries, in order:

1. `BLOOD` environment variable (when non-empty)
2. `which blood`
3. `$HOME/.blood/toolchains/v<version>/blood` (when it exists)
4. `cached_executable(macos_target)` (which may download and verify the target archive)

The first non-empty candidate is executed with `--version` and `BLOOD_TOOLCHAIN_ACTIVE=0`, so a shim inherited from the hosting Blood process cannot force the probe onto the user's default toolchain. The function returns `.Some(candidate)` only when the trimmed output contains `toolchain.version`. Otherwise it returns `.None`.

## Complete lock-generation recipe

```blood
pub fn lock_package(
    repo: repokit.Repository,
    project_dir: str,
    package_name: str,
    policy: repokit.BloodLockPolicy,
) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let manifest_path = std.path.join(repo.path(project_dir), "package.blood")
    if !std.sys.Fs.exists(manifest_path)? {
        std.sys.Stdio.eprintln("lock-package: missing ${manifest_path}")
        return 1u8
    }
    let manifest = std.sys.Fs.read_text(manifest_path)?
    if policy.validate_manifest(manifest) is .Some(reason) {
        std.sys.Stdio.eprintln("lock-package: ${manifest_path}: ${reason}")
        return 1u8
    }
    let version = repokit.BloodManifest.from(manifest).version() ?? ""
    if version.is_empty() {
        std.sys.Stdio.eprintln("lock-package: could not read package version")
        return 1u8
    }
    let generated = repokit.BloodPackageLock.at(repo, project_dir, package_name).generate()?
    if generated.code != 0u8 {
        if !generated.error.is_empty() { std.sys.Stdio.eprintln("lock-package: ${generated.error}") }
        return generated.code
    }
    if policy.validate_lock(manifest, generated.lock_text) is .Some(reason) {
        std.sys.Stdio.eprintln("lock-package: generated lock ${reason}; refusing to write it")
        return 1u8
    }
    let _ = repokit.write_text_if_changed(std.path.join(repo.path(project_dir), "package.lock"), generated.lock_text)?
    0u8
}
```
