# repokit documentation

`repokit` is a zero-dependency Blood package for reusable repository and monorepo tooling. It provides the generic mechanics that host repositories compose into their own developer tools: repository context, process commands and plans, file locks, recoverable overlays, project graphs and affected selection, Blood workspace/manifest handling, package-lock generation, toolchain caching, deterministic release artifacts, manifest rendering, Homebrew tap lifecycles, and Linux container builds.

`repokit` never hard-codes host repository names, paths, URLs, or log prefixes. Host packages supply project definitions and policy; `repokit` supplies the reusable objects and actions.

## Documentation map

| Guide | What it covers |
|---|---|
| [Quick start](quickstart.md) | Adding `repokit` to a host workspace, first commands, plans, effects, and tests |
| [Commands and processes](commands-and-processes.md) | `Env`, `Command`, `CommandPlan`, low-level runners, parallel execution, and exit-code handling |
| [Overlays and locks](overlays-and-locks.md) | `FileLock`, `LockPidState`, `FileOverlay`, overlay modes/status/actions, and crash recovery |
| [Projects, graphs, and monorepos](projects-and-monorepos.md) | `Repository`, `Project`, `ProjectGraph`, affected selection, `Monorepo`, and `ScriptProject` presets |
| [Blood workspaces](blood-workspaces.md) | Manifest rewriting, `BloodWorkspace`/`BloodWorkspacePlan`, `BloodLockPolicy`, `BloodPackageLock`, and `BloodToolchain` |
| [Release and distribution](release-and-distribution.md) | `TargetPlatform`, `ReleaseArtifact`, `ArtifactDigest`, `ChecksumFile`, `LinuxContainerBuilder`, `ManifestTemplateSet`, WinGet, and Homebrew |
| [Core primitives](core-primitives.md) | Filesystem, text, version, checksum, Git porcelain, capability bundles, and CLI helpers |
| [Recipes](recipes.md) | End-to-end patterns for gates, overlays, affected runs, locks, releases, WinGet, Homebrew, containers, and docs sites |
| [Extending and testing](extending-and-testing.md) | Module placement, effect conventions, test `provide` patterns, lint policy, standalone verification, and Blood 0.0.25 pitfalls |
| [API reference](api-reference.md) | Complete symbol index by module with exact signatures |

## Module map

```text
repokit/
├── package.blood          # zero dependencies: deps: []
├── docs/                  # this documentation set
└── src/
    ├── main.blood         # library entry point (returns 0)
    ├── core/
    │   ├── bundles.blood  # reusable needs {} bundles
    │   ├── checksum.blood # ChecksumFile and SHA256SUMS helpers
    │   ├── command.blood  # Env, Command, CommandPlan, low-level runners
    │   ├── fs.blood       # path, byte, SHA-256, and guarded-write helpers
    │   ├── git.blood      # GitRepo and git status --porcelain parsing
    │   ├── lock.blood     # FileLock and LockPidState
    │   ├── overlay.blood  # FileOverlay, OverlayMode, OverlayStatus, OverlayAction
    │   ├── text.blood     # TextTemplate and push_unique
    │   └── version.blood  # version and SHA-256 validation
    ├── project/
    │   ├── project.blood        # Project, ProjectKind, WatchGroup
    │   ├── repository.blood     # Repository context
    │   ├── graph.blood          # ProjectGraph, ChangeSet, AffectedSet
    │   ├── monorepo.blood       # Monorepo change collection and workspace derivation
    │   └── script_project.blood # ScriptProject and ScriptCommand presets
    ├── blood/
    │   ├── manifest.blood       # BloodManifest and workspace rewrite helpers
    │   ├── workspace.blood      # BloodWorkspace, BloodCommand, BloodWorkspacePlan
    │   ├── package_lock.blood   # BloodLockPolicy and BloodPackageLock
    │   └── toolchain.blood      # BloodToolchain and BloodToolchainTarget
    ├── release/
    │   ├── target.blood         # TargetPlatform and ArchiveFormat
    │   ├── artifact.blood       # ReleaseArtifact and deterministic packaging
    │   ├── digest.blood         # ArtifactDigest resolution
    │   ├── archive.blood        # tar/ZIP/verification helpers
    │   └── container.blood      # ContainerRuntime, LinuxContainerBuilder, spec/target types
    ├── distribution/
    │   ├── manifest_set.blood   # ManifestTemplateSet and ManifestRenderResult
    │   ├── winget.blood         # WinGetOptions and WinGetManifestSet
    │   └── homebrew.blood       # HomebrewTap lifecycle
    └── cli/
        └── cli.blood            # ExitCode and flag/usage helpers
```

## Start here by task

| I want to… | Read |
|---|---|
| Run a repository command and propagate its exit code | [Commands and processes](commands-and-processes.md) |
| Run `check`/`lint`/`test` across a Blood workspace with local sibling dependencies | [Blood workspaces](blood-workspaces.md) |
| Temporarily or persistently rewrite files with crash recovery | [Overlays and locks](overlays-and-locks.md) |
| Select only projects affected by Git changes | [Projects, graphs, and monorepos](projects-and-monorepos.md) |
| Generate a package lock without touching the checkout | [Blood workspaces](blood-workspaces.md) |
| Package a deterministic release archive and update checksums | [Release and distribution](release-and-distribution.md) |
| Render WinGet manifests or test a Homebrew formula | [Release and distribution](release-and-distribution.md) |
| Build Linux release artifacts from macOS with Apple container | [Release and distribution](release-and-distribution.md) |
| Wrap a Bun/npm/pnpm script project | [Projects, graphs, and monorepos](projects-and-monorepos.md) |
| Add a new generic primitive or test | [Extending and testing](extending-and-testing.md) |
| Look up an exact signature | [API reference](api-reference.md) |

## Package-wide conventions

- **Namespace:** every file uses `namespace repokit`.
- **Zero dependencies:** `repokit/package.blood` keeps `deps: []`. The package compiles standalone and can be copied into another repository unchanged.
- **Objects own actions:** `Repository`, `Command`, `CommandPlan`, `BloodWorkspace`, `BloodWorkspacePlan`, `Monorepo`, `ProjectGraph`, `FileOverlay`, `FileLock`, `BloodPackageLock`, `BloodToolchain`, `ReleaseArtifact`, `LinuxContainerBuilder`, `HomebrewTap`, and `ScriptProject` carry their own configuration and expose methods.
- **Explicit effects:** functions declare `needs` and `fails`. Reusable `pub bundle` declarations in `core/bundles.blood` keep common signatures short.
- **Byte-preserving writes:** `write_bytes_if_changed`, `write_text_if_changed`, `copy_bytes_if_changed`, `copy_tree_if_changed`, and `sync_tree_if_changed` skip identical content so generated files keep stable mtimes.
- **Disk-based recovery:** locks and overlay state live under `.git/` and are recovered idempotently from disk; correctness does not depend on traps.
- **Return conventions:** fallible I/O and parsing use `?` with `fails`; multi-step runners return a `u8` child exit code; lookup helpers return `Option`; mutating helpers return `bool` when the caller needs to know whether anything changed.

## Verification

```sh
cd repokit
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test .
```

Inside a host workspace that declares `repokit` as a member, run the workspace-wide checks from the workspace root instead (bare `blood test` in `repokit/` may discover the parent `workspace.blood`). See [Extending and testing](extending-and-testing.md) for standalone-copy verification.
