# Extending and testing

Guidelines for adding primitives to `repokit` and keeping its standalone test suite healthy.

## Design rules

1. **Keep `deps: []`.** `repokit/package.blood` must never gain dependencies. If a host needs a third-party library, the host owns that dependency.
2. **Stay host-agnostic.** Do not add project names, repository URLs, fixed directory names, log prefixes, or environment variable names tied to one consuming repository. Hosts supply configuration and policy.
3. **Place primitives in the narrowest module.**
   - `core/`: filesystem, text, versions, checksums, Git porcelain, commands, locks, overlays, capability bundles.
   - `project/`: repository context, project metadata/graphs, monorepo change collection, script projects.
   - `blood/`: manifests, workspaces, package locks, toolchains.
   - `release/`: targets, archives, artifacts, digests, containers.
   - `distribution/`: manifest template sets, WinGet, Homebrew.
   - `cli/`: exit codes and flag/usage helpers.
4. **Objects own actions.** Group related state and behavior on a struct (`FileOverlay`, `BloodWorkspace`, `Monorepo`, `ReleaseArtifact`, `HomebrewTap`, `LinuxContainerBuilder`, …) rather than passing long parameter lists to free functions.
5. **Write bytes only when changed.** Use `write_bytes_if_changed`, `write_text_if_changed`, or `copy_bytes_if_changed` for generated files, manifests, and backups.
6. **Recover from disk, not traps.** Durable state (locks, overlays) must be self-describing and idempotently recoverable after a crash.
7. **Keep effects explicit.** Declare `needs` and `fails` on every public function. Use the bundles in `core/bundles.blood` instead of repeating long service lists.

## Effects and bundles

`core/bundles.blood` defines the capability bundles used across `repokit`. Add a new bundle only when at least two public functions need the exact same combination.

When composing host code:

- Prefer the smallest bundle that covers the operation.
- Propagate `std.sys.IoError` and `std.Malformed` with `?` when reading/writing files or parsing text.
- Return child exit codes as `u8` rather than converting them into thrown failures; callers need to preserve the original status.
- Use `Option` for lookups that may legitimately be absent (`.None`) and `bool` for mutators where the caller only needs to know whether something changed.

## Adding a new primitive

1. Pick the module and file.
2. Add the type/functions with doc comments (`///`) explaining behavior and effects.
3. Add a sibling `*_tests.blood` file or extend the existing one.
4. Update `docs/api-reference.md` (and the relevant guide) with the new signature.
5. Run `blood check`, `blood lint`, and `BLOOD_NO_VERDICT_CACHE=1 blood test .` from `repokit/`.
6. Run a standalone-copy check (below) to confirm the package still compiles without the host workspace.

## Lint policy

`repokit/blood-lint.json` contains:

```json
{
  "allow": [
    "unwired_export"
  ]
}
```

`unwired_export` flags public functions that are not called inside the package itself. That is expected for a reusable library: consumers call these functions from other packages. Host tooling workspaces that include `repokit` should keep the same allowance (or configure lint accordingly) so the library surface is not reported as dead code.

## Testing patterns

Tests in `repokit/src/**/*_tests.blood` use Blood's `provide` blocks to supply services.

### Pure logic

No `provide` needed:

```blood
test "valid_version accepts release grammar" {
    assert repokit.valid_version("1.2.3")
    assert repokit.valid_version("1.2.3-beta.1")
    assert !repokit.valid_version("v1.2.3")
}
```

### Filesystem logic

Use `std.sys.MemFs` for deterministic, isolated filesystem tests:

```blood
test "workspace overlay rewrites and restores manifests" {
    provide { std.sys.MemFs, std.sys.SystemProcess } {
        std.sys.Fs.make_dir_all("/repo/.git")?
        // seed manifests, run overlay, assert rewritten bytes, restore, assert original bytes
    }
}
```

`std.sys.MemFs` supports the same `std.sys.Fs` API as the real filesystem, so guarded writes, `resolve`, `stat`, and `remove_tree` behave predictably without touching disk.

### Subprocess behavior

Use real system services when exercising `Command`/`CommandPlan`:

```blood
test "command plans stop at the first failure" {
    provide { std.sys.SystemProcess, std.sys.SystemEnv, std.sys.SystemStdio } {
        let plan = repokit.command_plan()
            .then(repokit.Command.new("ok", "/bin/sh", "").with_args(["-c", "exit 0"]))
            .then(repokit.Command.new("fail", "/bin/sh", "").with_args(["-c", "exit 5"]))
            .then(repokit.Command.new("never", "/bin/sh", "").with_args(["-c", "exit 9"]))
        assert plan.run()? == 5u8
    }
}
```

Use `/bin/sh -c` with `exit <n>` to test exit-code propagation without depending on host tools. For parallel execution, assert the first non-zero code in declaration order.

### Environment and stdio capture

- `provide { std.sys.SystemEnv }` / `std.sys.Env.Test` for environment-dependent helpers (`blood_program`, `temp_dir`, `TargetPlatform.detect_host`).
- `provide { std.sys.Stdio.Capture }` captures output for host CLI dispatch tests that call `repokit.cli_usage_report` or print status lines.

### Testing overlays and locks

- Create `/repo/.git` with `std.sys.Fs.make_dir_all("/repo/.git")?` before calling `FileLock.acquire` or `BloodWorkspace.overlay_on`; lock acquisition requires `.git` to exist as a directory.
- Seed state directories and backup files directly to test interrupted recovery.
- Assert both `overlay_status()` values and restored file bytes.
- Call `begin_unlocked()` twice to verify persistent re-entry returns `false`.

### Testing lock PID states

`FileLock.pid_state()` probes `/bin/kill -0 <pid>`. With `std.sys.MemFs` and `std.sys.SystemProcess`:

- Missing/empty `pid` file -> `.Pending`
- Current process PID -> `.Live`
- A PID that is certainly not alive (for example a very large unused PID) -> `.Stale`

## Verification

### From `repokit/` directly

```sh
cd repokit
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test .
```

Inside a host workspace that lists `repokit` in `workspace.blood`, running bare `blood test` from `repokit/` may discover the parent workspace and run the host's tests too. Passing `.` (`blood test .`) targets the `repokit` package scope; use the workspace-root command when you want the full workspace.

### From the host workspace root

```sh
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test
```

### Standalone-copy verification

To prove `repokit` has no hidden dependency on the host workspace:

```sh
tmp="$(mktemp -d)"
cp -R repokit "$tmp/repokit"
rm -rf "$tmp/repokit/.blood"
cd "$tmp/repokit"
blood check
BLOOD_NO_VERDICT_CACHE=1 blood test
```

This mirrors how an external consumer copies or pins the package.

## Blood 0.0.25 notes

These constraints were encountered while building `repokit`:

- **Closures cannot forward `fails`.** A closure parameter typed `() -> ()` cannot contain `?` that propagates a failure; the compiler rejects `fails` in closure types. Keep fallible transform logic inline in the calling function or pass data instead of callbacks.
- **`??` yields a borrowed view.** `let value = option ?? ""` borrows a view; clone it (`(option ?? "").clone()`) when storing it in an owned struct field or passing it where ownership is required.
- **`std.sys.Fs.read_text` can raise `std.Malformed`.** If a helper's `fails` row lists only `std.sys.IoError`, catch `std.Malformed` explicitly (for example, return `.None` on invalid UTF-8) or add it to `fails`.
- **Resolve roots before crossing working directories.** `Repository.at("..")` is fine for commands launched in the caller's directory, but resolve with `.resolve()?` before constructing paths passed to child processes with a different `cwd`, mounted into containers, or compared to absolute paths.
- **Use `defer` for lock release.** `overlay.lock.acquire()?` followed by `defer overlay.lock.release()?` releases on return, `?`, and `fail`. Use `errdefer { let _ = try overlay.restore_unlocked() }` when the normal path also calls `restore_unlocked()` explicitly, so rollback happens only on error.
- **Normalize before `path_is_within`.** The containment check is lexical and expects matching separator styles; call `normalize_path` on both arguments.
- **`std.cli` capabilities.** `@derive(cli.Command)` works on enums and structs, and enum variants can carry a shared `@derive(cli.Command)` struct for repeated argument groups. `@derive(cli.Value)` handles clean enum values (for example `OverlayAction`); alias or colon-bearing command names should be parsed explicitly in the host package.
- **Lint `unwired_export`.** Library packages trigger `unwired_export` for public API functions that only downstream packages call; allow it in `blood-lint.json`.
