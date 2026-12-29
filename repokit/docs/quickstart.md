# Quick start

This guide adds `repokit` to a host repository and walks through the core workflow: repository context, commands, plans, a Blood workspace, and tests.

## Requirements

- Blood (the consuming workspace's `toolchain` pin selects the exact version).
- A host package that will consume `repokit` (for example a `tools` package).

`repokit/package.blood` declares `deps: []` and must stay that way. It has no dependency on any host package.

## Add repokit to a host workspace

### 1. Declare the tooling workspace

Create a root `workspace.blood` with both the host tooling package and `repokit` as members:

```blood
Workspace {
    members: ["tools", "repokit"]
}
```

Keeping `repokit` in the same workspace lets the host package depend on it through a workspace-relative `.Path` dependency without touching the host project's own packages.

### 2. Depend on repokit from the host package

In `tools/package.blood`:

```blood
Package {
    name: "devtools"
    version: "0.0.1"
    entry: "devtools.main"
    ffi: Ffi {}
    deps: [
        Dep { name: "repokit", source: .Path { path: "../repokit" }, caps: [.Env, .Fs, .Process] }
    ]
}
```

`caps` must cover the capabilities your host entry point uses. A tool that runs processes, reads files, and reads environment variables needs `.Env`, `.Fs`, and `.Process`; add `.Stdio` if required by your Blood version/package policy.

For a standalone consumer outside a shared workspace, pin `repokit` as a Git dependency instead:

```blood
Dep { name: "repokit", source: .Git { url: "https://github.com/<org>/repokit.git", tag: "v<repokit-version>" }, caps: [.Env, .Fs, .Process] }
```

## First repository command

Every file in your package uses `namespace devtools` (or whatever your package is named) and calls `repokit` types through the package namespace.

```blood
namespace devtools

pub fn check(repository: repokit.Repository) -> u8 needs { repokit.ProcessStdioEnv } fails { std.sys.IoError } {
    let command = repository.blood("workspace check").with_args(["check"])
    command.run()?
}

pub fn main() -> u8 needs { repokit.Tooling } fails { std.sys.IoError } {
    check(repokit.Repository.at(".."))?
}
```

- `Repository.at(root)` stores the checkout root (relative or absolute).
- `Repository.blood(label)` resolves the `BLOOD` environment variable or falls back to `"blood"`, and neutralizes inherited `BLOOD_TOOLCHAIN_ACTIVE` state so the child resolves the toolchain pin for its own working directory.
- `.with_args(["check"])` sets the argument vector.
- `.run()?` streams inherited stdio, prints `==> workspace check`, and returns the child exit code.

## First command plan

Chain sequential steps with `CommandPlan`:

```blood
let plan = repokit.command_plan()
    .then(repository.blood("check").with_args(["check"]))
    .then(repository.blood("lint").with_args(["lint"]))
    .then(repository.blood("uncached tests").with_args(["test"])
        .with_env(repokit.env { e => e.set("BLOOD_NO_VERDICT_CACHE", "1") }))

let code = plan.run()?
```

`plan.run()` stops at the first non-zero step and returns that exit code. For independent steps, use `plan.run_parallel(width)`; it captures each child's output and replays it in declaration order.

## First Blood workspace

A `BloodWorkspace` models the members under a workspace directory and owns the manifest overlay that rewrites sibling `.Git` dependencies to `.Path`.

```blood
let repo = repokit.Repository.at(root)
let members = [
    repokit.BloodMember { dir: "alpha", package_name: "alpha" },
    repokit.BloodMember { dir: "beta", package_name: "beta" },
].to_vec()
let workspace = repokit.BloodWorkspace.at(repo, "src", move members)

workspace.plan()
    .then(workspace.check())
    .then(workspace.lint())
    .then(workspace.test(true))
    .run()?
```

`BloodWorkspacePlan.run()` holds a temporary overlay for the whole command sequence: it locks `.git/workspace-overlay.lock`, backs up manifests, rewrites `.Git` dependencies to `.Path`, removes member-level `toolchain:` lines, runs each step from the workspace root or member directory, and restores manifests byte-for-byte on exit.

`workspace.test(true)` sets `BLOOD_NO_VERDICT_CACHE=1`. `workspace.test_member("alpha")` runs `blood test .` inside `src/alpha`.

## Effects and bundles

`repokit` uses explicit Blood effect declarations. Instead of repeating long `needs` lists, use the bundles from `core/bundles.blood`:

| Bundle | Members |
|---|---|
| `repokit.Tooling` | `Fs`, `Process`, `Stdio`, `Env` |
| `repokit.FsProcess` | `Fs`, `Process` |
| `repokit.ProcessStdioEnv` | `Process`, `Stdio`, `Env` |
| `repokit.ProcessEnv` | `Process`, `Env` |
| `repokit.FsProcessEnv` | `Fs`, `Process`, `Env` |
| `repokit.FsProcessStdio` | `Fs`, `Process`, `Stdio` |
| `repokit.FsStdio` | `Fs`, `Stdio` |
| `repokit.FsEnv` | `Fs`, `Env` |

A host function that composes workspace plans, reads environment variables, and streams output typically writes:

```blood
pub fn gate(root: str) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let workspace = repokit.BloodWorkspace.at(
        repokit.Repository.at(root),
        "src",
        [repokit.BloodMember { dir: "alpha", package_name: "alpha" }].to_vec(),
    )
    workspace.plan().then(workspace.check()).run()?
}
```

Errors use Blood's `fails` rows: I/O and parsing errors propagate with `?`; expected child-process failures are returned as `u8` exit codes rather than thrown.

## Testing your integration

Tests can provide deterministic in-memory filesystem and process services:

```blood
namespace devtools

test "workspace overlay rewrites manifests and restores them" {
    provide { std.sys.MemFs, std.sys.SystemProcess } {
        std.sys.Fs.make_dir_all("/repo/.git")?
        std.sys.Fs.make_dir_all("/repo/src/alpha")?
        std.sys.write_text("/repo/src/alpha/package.blood",
            "Package {\n    name: \"alpha\"\n    version: \"${repokit.TEST_DUMMY_VERSION}\"\n    toolchain: \"${repokit.TEST_DUMMY_VERSION}\"\n    deps: []\n}\n")?
        let workspace = repokit.BloodWorkspace.at(
            repokit.Repository.at("/repo"),
            "src",
            [repokit.BloodMember { dir: "alpha", package_name: "alpha" }].to_vec(),
        )
        assert workspace.overlay_on()?
        assert workspace.overlay_status()? == .Active(.Persistent)
        assert !workspace.overlay_on()?
        assert workspace.overlay_off()?
        assert workspace.overlay_status()? == .Inactive
    }
}
```

- `repokit.TEST_DUMMY_VERSION` is the shared dummy version for fixture manifests, tags, and archive names; it is not a real Blood or package release.
- `provide { std.sys.MemFs }` isolates filesystem writes in memory.
- `provide { std.sys.SystemProcess, std.sys.SystemEnv }` runs real subprocesses (useful for `/bin/sh` exit-code tests).
- `provide { std.sys.Stdio.Capture }` captures stdout/stderr for CLI assertions.
- `provide { std.sys.Env.Test }` supplies a controlled environment.

## Next steps

- [Commands and processes](commands-and-processes.md) — full `Env`, `Command`, and `CommandPlan` reference.
- [Overlays and locks](overlays-and-locks.md) — custom overlays and crash recovery.
- [Projects, graphs, and monorepos](projects-and-monorepos.md) — affected selection and `Monorepo`.
- [Blood workspaces](blood-workspaces.md) — manifest rewriting, package locks, and toolchain caching.
- [Recipes](recipes.md) — complete end-to-end patterns.
