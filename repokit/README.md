# repokit

`repokit` is a zero-dependency Blood package for reusable repository and monorepo tooling. It provides the generic mechanics that host repositories compose into their own developer tools: repository context, commands and plans, file locks, recoverable overlays, project graphs and affected selection, Blood workspace/manifest handling, package-lock generation, toolchain caching, deterministic release artifacts, manifest rendering, Homebrew tap lifecycles, and Linux container builds.

`repokit/package.blood` keeps `deps: []` so the package compiles standalone and can be copied or published without depending on a host project. It contains no host-specific names, paths, URLs, or log prefixes.

## Documentation

Detailed guides live in [`docs/`](docs/README.md):

| Guide | What it covers |
|---|---|
| [Documentation index](docs/README.md) | Task-based navigation and module map |
| [Quick start](docs/quickstart.md) | Workspace integration, first commands, plans, workspaces, tests |
| [Commands and processes](docs/commands-and-processes.md) | `Env`, `Command`, `CommandPlan`, runners, parallel execution |
| [Overlays and locks](docs/overlays-and-locks.md) | `FileLock`, `FileOverlay`, statuses, recovery protocol |
| [Projects and monorepos](docs/projects-and-monorepos.md) | `Repository`, `ProjectGraph`, affected selection, `Monorepo`, `ScriptProject` |
| [Blood workspaces](docs/blood-workspaces.md) | Manifest rewriting, `BloodWorkspace`, package locks, toolchains |
| [Release and distribution](docs/release-and-distribution.md) | Targets, artifacts, digests, containers, WinGet, Homebrew |
| [Core primitives](docs/core-primitives.md) | Filesystem, text, versions, checksums, Git porcelain, CLI helpers |
| [Recipes](docs/recipes.md) | End-to-end patterns for common workflows |
| [Extending and testing](docs/extending-and-testing.md) | Conventions, test services, lint policy, Blood 0.0.25 notes |
| [API reference](docs/api-reference.md) | Complete public symbol index |

## Module map

| Module | Responsibility |
|---|---|
| `src/core/` | Capability bundles, filesystem, command execution, locks, overlays, Git porcelain, checksums, text templates, and version helpers |
| `src/project/` | `Repository`, project metadata, dependency graph and affected selection, monorepo change collection, and script-project presets |
| `src/blood/` | Manifest rewriting, typed Blood workspace commands/plans, package-lock policy, and verified toolchain caching |
| `src/release/` | Target platforms, deterministic artifacts, digest resolution, archive helpers, and Linux container builds |
| `src/distribution/` | Generic manifest-template sets, WinGet rendering, and Homebrew tap lifecycle |
| `src/cli/` | Process-style exit codes and flag/usage helpers |
| `src/main.blood` | Library entry point (returns `0`) |

## Quick start

Declare `repokit` in a host tooling workspace:

```blood
Workspace {
    members: ["tools", "repokit"]
    toolchain: "0.0.25"
}
```

Depend on it from `tools/package.blood`:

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

Run a workspace gate under a temporary overlay:

```blood
namespace devtools

pub fn gate(root: str, members: Vec<repokit.BloodMember>) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let workspace = repokit.BloodWorkspace.at(repokit.Repository.at(root), "src", members.clone())
    workspace.plan()
        .then(workspace.check())
        .then(workspace.lint())
        .then(workspace.test(true))
        .run()?
}
```

`BloodWorkspacePlan.run()` locks `.git/workspace-overlay.lock`, backs up member manifests, rewrites sibling `.Git` dependencies to `.Path`, removes member-level `toolchain:` lines, runs every command, and restores the manifests byte-for-byte.

## Core concepts

- **Objects own repository actions.** `Repository`, `Command`, `CommandPlan`, `BloodWorkspace`, `BloodWorkspacePlan`, `Monorepo`, `ProjectGraph`, `FileLock`, `FileOverlay`, `BloodPackageLock`, `BloodToolchain`, `ReleaseArtifact`, `LinuxContainerBuilder`, `HomebrewTap`, and `ScriptProject` carry their configuration and expose methods.
- **Explicit effects.** Functions declare `needs` and `fails`; `core/bundles.blood` provides `Tooling`, `FsProcess`, `ProcessStdioEnv`, `ProcessEnv`, `FsProcessEnv`, `FsProcessStdio`, `FsStdio`, and `FsEnv`.
- **Byte-preserving writes.** `write_bytes_if_changed`, `write_text_if_changed`, and `copy_bytes_if_changed` skip identical content so generated files keep stable mtimes.
- **Recoverable state.** Locks and overlays live under `.git/` and recover idempotently from disk; correctness does not depend on traps.
- **Deterministic output.** Archives normalize timestamps and ownership, checksum files sort by filename, and parallel plans replay captured output in declaration order.
- **Standalone-testable.** `provide { std.sys.MemFs }` isolates filesystem tests in memory; real subprocess behavior is tested with `std.sys.SystemProcess` and `std.sys.SystemEnv`.

## Verification

From the package directory:

```sh
cd repokit
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test .
```

From a host workspace that includes `repokit` as a member:

```sh
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test
```

See [Extending and testing](docs/extending-and-testing.md) for standalone-copy verification, lint policy (`blood-lint.json` allowing `unwired_export`), and test conventions.
