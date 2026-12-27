# Tooling to Justfile & Blood Migration Prompt

## Purpose

This document is a reusable handoff brief for an AI or engineer converting a repository's development tooling — shell scripts, ad-hoc JS scripts, or nothing at all — to a **thin `justfile` catalog backed by Blood-language tooling packages**.

It is written to be **copied into any repository**. It is fully repository-agnostic: keep repository-specific notes in a separate local migration notes file (use the "Customize for your repository" section to fill it in), not in this prompt.

The goal is to make the repository's tooling faster, testable, and maintained in the language the project actually owns — replacing shell scripts and non-ecosystem-bound JavaScript scripting with Blood, while leaving JS in place where the tooling ecosystem requires it.

The target architecture is a thin `justfile` backed by a Blood tooling package. Add a separate reusable `repokit/` package only when the inventory shows enough generic mechanics to justify that boundary:

```text
developer / CI
    ↓
justfile                      thin command catalog — one-line recipes only, no logic
    ↓
tools/ (Blood package)         project-specific orchestration, CLI, policy, tests
    ├── internal helpers       when a separate reusable package is not justified
    └── repokit/ (optional)    reusable zero-dependency primitives shared across tooling
blood / bun / playwright / generated-project builds
```

Decision rule: create `repokit/` when generic repository primitives have multiple consumers, are likely to be reused by other repositories, or are substantial enough to deserve an independently tested API. Otherwise keep the small implementation in `tools/`, avoid an empty abstraction package, and revisit extraction when a second consumer appears. In either layout, tooling must not depend on the project packages it repairs.

Shell syntax is eliminated from the repository except inside `just` recipe lines that merely invoke `blood run` / `blood test` / `bun`. JavaScript is **not** eliminated where the surrounding tooling ecosystem requires it: e.g. Playwright browser automation, a Markdoc/SolidJS docs pipeline, Bun-based harnesses, and any external tool that only exists as a JS/npm package must stay JavaScript. Those are invoked *from* `justfile` recipes or Blood orchestration, not reimplemented in Blood.

## How to use this document

1. Fill in "Customize for your repository" for the target repository; keep those answers in a separate local migration notes file, not in this prompt.
2. Read the "Why this architecture" and "Current architecture conventions" sections so you follow the established design instead of inventing a parallel one.
3. Read "Blood capabilities: what was measured and verified" so you build on facts, not assumptions.
4. Use the reference skeleton as a pattern; follow its `repokit/` + `tools/` split only if the decision rule below supports a reusable package.
5. Follow "Migration procedure" step by step for the target repository.
6. Use the "Checklist" at the end as acceptance criteria and record before/after measurements in the migration measurement template.

Do not skip the measurement and probe steps. The architecture was validated experimentally on Blood 0.0.22; the same probes should be re-run in the target repository to confirm the compiler version behaves identically.

## Why this architecture

### 1. `just` cannot replace shell — it can only catalog commands

`just` is a task runner, not a build system. Every recipe body is executed by a shell. Moving complex logic into a `justfile` does not remove shell syntax; it embeds it in a worse environment:

- sed/awk regexes now also fight `{{ }}` interpolation and indentation rules;
- no functions, no shared local state across recipes;
- trap/lock/restore logic becomes harder to test than a standalone file;
- the repository gains a second bootstrap dependency (`just`) on top of the script interpreter.

Therefore: **logic belongs in Blood. `just` is only a menu.**

### 2. Blood is the right language for the logic

The target repository is written in or adopts Blood. Tooling written in Blood gets:

- **Typechecked correctness.** File, process, and environment failures are part of the function signature. The compiler rejects unhandled failure modes at check time. This was observed during validation: a script using `std.sys.write_text` and `std.sys.Fs.read_text` was refused until `main` declared `fails { std.sys.IoError, std.Malformed }`. Shell would have discovered those failure paths only at runtime.
- **Unit testability.** Tooling lives in Blood packages and is covered by `blood test`. Shell scripts have no tests; logic like path normalization, manifest rewriting, and digest comparison silently rots. Existing Blood generators in the repository are the model to follow.
- **Determinism.** Sorted traversal, canonical digests, explicit error handling. Keep the target repository's own determinism invariants. It is inconsistent to demand determinism from the compiler while the tooling around it is the least deterministic technology available (POSIX shell with locale/BSD-vs-GNU dialect differences).
- **Dogfooding as a forcing function.** Every script written in Blood is a real benchmark of the compile-run loop. If `blood run` on a small tooling script is slow, that is a bug in Blood's caching that should be fixed — and fixing it improves the iteration time the project moved to Blood for. Routing around Blood with shell removes that pressure and the feedback signal.
- **One language for the repository.** A contributor who knows Blood can read the source code and the build tooling. No shell semantics, trap behavior, or sed dialect knowledge required.

### 3. No bootstrap circularity (the key discovery)

The strongest objection to moving tooling to Blood was: *the tooling script must run on a fresh clone or broken tree when nothing compiles yet, so it must be shell.*

This was tested and disproven for the specific cases that matter:

- `blood run script.blood` runs a **standalone single-file script with no `package.blood` anywhere**. File, environment, process, and stdio operations all work.
- A **zero-dependency package** (`deps: []`) compiles without resolving any workspace or sibling package. When a reusable `repokit/` package is justified, keeping it dependency-free lets it implement a workspace overlay that rewrites manifests without depending on that overlay.
- `blood test` inside a zero-dependency package runs its tests and caches verdicts automatically.
- The project tooling package (`tools/`) depends only on `repokit/` through a root `workspace.blood` `.Path` dependency when that package exists. It never depends on the project packages it repairs, so it still compiles when those packages are broken.

The one remaining hard case is "Blood itself is not installed yet". That belongs to the installer/CI bootstrap, not to repository tooling.

### 4. Cold/warm performance is acceptable

Measured on the development machine with Blood 0.0.22:

| Operation | Cold (first compile) | Warm (cached) |
|---|---:|---:|
| `blood run` standalone script | 2.7 s | 23–40 ms |
| `blood run` zero-dep package entry | 0.9 s | 34 ms |
| `blood test` zero-dep package (2 tests) | 2.0 s | 7 ms (verdicts cached) |

Warm invocations are indistinguishable from shell startup in practice. Cold compiles cost 1–3 s and only occur when the tool itself changed — which is exactly when you want it rechecked.

### 5. Where shell and JS still belong

This is a migration of *scripting and orchestration*, not a crusade against every other language. Some tooling **must** remain JavaScript because it is bound to the JS ecosystem (adjust this list for the target repository; record the repo's own list in your local migration notes file):

- **Playwright** — browser automation, DOM interaction, screenshots, multi-browser smoke tests. There is no Blood equivalent and reimplementing one would be a separate project. Keep Playwright specs and helpers in JS.
- **JS-based docs pipelines** — e.g. Markdoc/SolidJS, Docusaurus, VitePress, or any JS content compiler/JSX renderer/static exporter. Keep them in JS; Blood orchestrates *when* they run.
- **Bun-based test/build harnesses** — anything that imports npm packages, uses the DOM, or depends on Bun/Node APIs stays JS.
- **External toolchain requirements** — generated application stacks (e.g. React/Vite, NestJS, Spring Boot, Java, Gradle) are built with their own ecosystem tools, invoked as subprocesses.
- **Anything required by a tooling dependency** — if a third-party tool only ships a JS API/CLI, its adapter stays JS even if orchestration around it is Blood.

**Shell** should shrink to at most the CI bootstrap that installs the Blood toolchain, if even that. Everything with branching, state, cleanup, locking, or data transformation moves to Blood.

Rule of thumb: **Blood decides *what* runs and *in what order*; JS runs what only JS can run.**

## Blood capabilities: what was measured and verified

Re-run these probes in the target repository before starting the migration. They establish the load-bearing assumptions.

### Probe 1: standalone script outside any package

Create a temporary directory outside the repository, write a script with no `package.blood`, and run it.

```blood
pub fn main() -> u8 needs { std.sys.Fs, std.sys.Env, std.sys.Stdio, std.sys.Process } fails { std.sys.IoError, std.Malformed } {
    std.sys.write_text("out.txt", "hello")?
    let read_back = std.sys.Fs.read_text("out.txt")?
    if read_back != "hello" { return 1u8 }
    if std.sys.Fs.exists("out.txt")? is false { return 1u8 }
    let entries = std.sys.Fs.list(".")?
    if entries.len() < 1 { return 1u8 }
    if std.sys.Env.var_non_empty("PATH") is .None { return 1u8 }
    let cmd = std.sys.command("/bin/echo")
    std.sys.arg(mut cmd, "process-ok")
    try {
        std.sys.Process.run(cmd)?
    } catch {
        std.sys.IoError { .. } | std.sys.Nonzero { .. } => { return 1u8 },
    }
    0u8
}
```

Run:

```sh
time blood run probe.blood
time blood run probe.blood
```

Expected: exit 0 both times; first run seconds, second run tens of milliseconds.

Verified results: all four capabilities work (`Fs` write/read/exists/list, `Env` read and custom variables, `Process` command+arg+run, `Stdio` output); cold 2.7 s, warm 23–40 ms.

### Probe 2: tests require a package

`blood test probe_test.blood` outside any package fails with:

```text
error: no Blood workspace or package found ... (no workspace.blood or package.blood)
```

Conclusion: testable tooling must live in a Blood package. A standalone zero-dependency package is one option for reusable primitives, not a requirement; single-file scripts remain suitable for throwaway or bootstrap utilities that need no tests.

### Probe 3: package/workspace boundary (optional reusable package)

This probe validates the split-package reference design. It does not imply that every repository needs both packages: use the decision rule in "Current architecture conventions" and omit `repokit/` when its abstraction boundary is not justified.

`repokit/package.blood`:

```blood
Package {
    name: "repokit"
    version: "0.1.0"
    entry: "repokit.main"
    ffi: Ffi {}
    deps: []
}
```

`tools/package.blood`:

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

Root `workspace.blood`:

```blood
Workspace {
    members: ["tools", "repokit"]
    toolchain: "0.0.22"
}
```

For the split layout, run `blood test` twice in `repokit/` and `blood run devtools.main` twice from `tools/`. For the single-package layout, run the tests and entry point twice from `tools/`; measure that package instead.

Verified results: cold test 2.0 s; warm test 7 ms with `cached=2`; cold run 0.9 s; warm run 34 ms. The zero-dep package compiles with no workspace and no sibling dependencies, and the host `tools/` package compiles through the root tooling workspace without touching project packages.

### Probe 4: child process output (resolved)

The earlier probe used `std.sys.Process.run(cmd)` with default streams and did not see child stdout in the terminal. The mechanism is now confirmed:

- `std.sys.Command` has `stdout` and `stderr` fields of type `std.sys.Stream` (`Capture`, `Null`, `File { path, append }`, `Inherit`, `MergeStdout`). The default captures output.
- To **stream** child output live: set `cmd.stdout = std.sys.Stream.Inherit` and `cmd.stderr = std.sys.Stream.Inherit`, then call `std.sys.Process.run_status(cmd)?`.
- To **capture** output: leave defaults and read `output.stdout`, `output.stderr`, `output.status` (`.Code { code }`, `.Signal { number }`, `.Unknown`), `output.timed_out`, `output.elapsed_ms`.
- `std.sys.Process.run_status(cmd)` returns `std.sys.Output` and only fails with `std.sys.IoError`; it does not fail on non-zero exit codes, so the caller must map `.Code { code }` to the process exit code.
- For **parallel execution**: `std.sys.run_batch(cmds: Vec<Command>, width: u64) -> Vec<Output>` (and `std.sys.run_argvs`, `std.sys.run_bytes_batch`, `std.sys.run_capture_batch`) runs commands concurrently and returns outputs in order.

Verified probe output:

```text
ARGC=2
ARG=one
ARG=two
inherited-child-output
INHERIT-STATUS=code(0)
CAPTURE-STDOUT=captured-child-output
CAPTURE-STDERR=
BATCH=batch-one
BATCH=batch-two
```

Use `Inherit` for gate/orchestration steps that should stream output live; use capture when the tool needs to inspect, parse, or filter output. `repokit` wraps both patterns in `Command`, `CommandPlan`, and `BloodWorkspacePlan`; prefer those objects over raw `std.sys.command` calls.

### Probe 5: interruption recovery

Signal trap behavior in Blood was not verified. Design crash safety as **idempotent recovery instead of traps**: keep backup state on disk; on every invocation, detect leftover state from an interrupted run and restore before proceeding. If the existing tooling relies on this recovery pattern, the Blood implementation must preserve it. Verified in the reference implementation: `repokit.FileOverlay` + `FileLock` make double-`on` idempotent and `restore`/`off` restore original files byte-for-byte, including after a deleted session marker or abandoned temporary session.

### Probe 6: entry-point arguments

`std.os.args()` returns the arguments passed after `--` when running `blood run <entry> -- <args>`; the program name is not included. Verified: `blood run probe_args.blood -- one two` produced `ARGC=2`, `ARG=one`, `ARG=two`.

Entry points can declare `fails { ... }` and use `?`; e.g. `pub fn main() -> u8 needs { ... } fails { std.sys.IoError, std.Malformed } { ... }`. `std.Malformed` (not `std.sys.Malformed`) is the parse/UTF-8 failure.

### Probe 7: `just` recipe execution semantics

Verified with `just 1.58.0`:

- By default, **each recipe line runs in its own shell**. A `cd dir` on one line does not affect the next line. Use a single line (`cd tools && blood run ...`) or the `[script]` attribute for a multi-line script body.
- `[script]` recipes run the entire recipe body as one script (e.g. a `#!/bin/sh` body with `set -eu`); this is the escape hatch if a recipe ever truly needs multiple shell lines, though logic should live in Blood instead.
- `just --list` documents recipes using `#` comments immediately above each recipe.
- `just` is a separate install (`brew install just`, cargo, prebuilt binary, etc.); pin/document the version in CI and contributor docs. `just` recipes call a shell, so on Windows either ensure `sh` is available or configure `set windows-shell` in the justfile.

## Current architecture conventions

These conventions are the reference design validated in this repository. Use the single-package `tools/` layout by default; adopt the optional `repokit/` split only when the decision rule in "Why this architecture" supports it. When `repokit/` is selected, see its reference docs for the generic API.

### Workspace and package layout

The tree below shows the split-package option. If you do not create `repokit/`, omit that subtree and dependency, and keep the root workspace limited to the tooling package (or omit the workspace manifest if it is not needed).

```text
workspace.blood                  root tooling workspace; include repokit only when selected
justfile                         thin command catalog; one-line recipes; `devtools := "cd tools && blood run devtools.main --"`
repokit/ (optional)              reusable zero-dependency Blood package (namespace repokit)
    package.blood                deps: [] — must never depend on the host repository
    blood-lint.json              {"allow": ["unwired_export"]} (library exports)
    README.md                    landing page linking to docs/
    docs/                        detailed usage guides + API reference
    src/
        main.blood               library placeholder entry point (returns 0)
        core/                    bundles, fs, text, version, checksum, git, command, lock, overlay
        project/                 repository, project, graph, monorepo, script_project
        blood/                   manifest, workspace, package_lock, toolchain
        release/                 target, archive, artifact, digest, container
        distribution/            manifest_set, winget, homebrew
        cli/                     cli (ExitCode, flag/usage helpers)
        **/*_tests.blood         sibling unit tests for every module
tools/                           repository-specific tooling package (namespace devtools)
    package.blood                depends on repokit via .Path only when that package exists
    README.md                    architecture, module map, CLI contract, command catalog, workflow details
    src/
        project.blood            single Project enum + typed policy enums (RegenTarget, DocsScript, …)
        monorepo.blood           <Repo>Monorepo facade over shared repository/workspace context
        verification.blood       VerificationSuite (check/lint/test/fast/select/medium/gate/full_gate)
        regeneration.blood       AssetRegenerator (regen targets → generator commands)
        wasm_dev.blood           WasmDevOverlay over repokit.FileOverlay (if applicable)
        docs.blood               DocsSite over repokit.ScriptProject (if applicable)
        packaging.blood          release/distribution services, only when needed
        pipeline.blood           <Repo>ReleasePipeline over container/toolchain services, only when needed
        cli.blood                typed std.cli schema (DevtoolsCommand, shared arg structs) + passthrough
        main.blood               thin entrypoint: cli_dispatch(std.os.args())?
        *_tests.blood            project, verification, regeneration, overlay, docs, release, CLI tests
```

Rules:

- When `repokit/` is selected, its `package.blood` stays `deps: []`, every file uses `namespace repokit`, and its source contains no host-specific strings, paths, URLs, project names, or log prefixes.
- `tools/package.blood` never depends on the project packages it repairs. If `repokit/` exists, depend on it through `.Path { path: "../repokit" }` and include the required capabilities; otherwise keep the small internal helpers in `tools/`.
- Root `workspace.blood` includes `tools` and, only when selected, `repokit`, plus the Blood toolchain version.
- If `repokit/` exists, document it under `repokit/docs/` with an index and keep `repokit/README.md` as a concise landing page. Keep `tools/README.md` current with the module map, domain model, CLI contract, command catalog, and workflow details. Keep root `AGENTS.md` command catalog aligned with the `justfile`.

### `repokit/` generic package conventions

Apply this section only when the optional `repokit/` package is selected. Include only modules and APIs justified by actual consumers; the full tree below is the reference implementation, not a required checklist.

- **Objects own repository actions.** `Repository`, `Command`, `CommandPlan`, `Env`, `FileLock`, `FileOverlay`, `ProjectGraph`, `Monorepo`, `BloodWorkspace`, `BloodWorkspacePlan`, `ScriptProject`, `ReleaseArtifact`, `LinuxContainerBuilder`, `HomebrewTap`, `WinGetManifestSet` carry their configuration and expose methods.
- **Explicit effects.** Declare `needs` and `fails` on every function. Use capability bundles from `core/bundles.blood` instead of repeating service lists:
  `Tooling` (Fs, Process, Stdio, Env), `FsProcess`, `ProcessStdioEnv`, `ProcessEnv`, `FsProcessEnv`, `FsProcessStdio`, `FsStdio`, `FsEnv`.
- **Return conventions.** Fallible I/O/parsing propagates with `?`; multi-step runners return `u8` child exit codes (signals/unknown → `1` with stderr diagnostic); lookups return `Option`; mutators return `bool` when callers need to know whether anything changed.
- **Byte-preserving writes.** Use `write_bytes_if_changed`, `write_text_if_changed`, `copy_bytes_if_changed` so unchanged files keep stable mtimes.
- **Disk-based recovery.** Locks and overlays live under `.git/` and recover idempotently from disk; traps are not the correctness mechanism.
- **Lock protocol.** `FileLock.acquire()` validates `.git`, writes a PID, waits for live owners, reclaims stale PIDs and pending locks after repeated empty reads; `release()` is idempotent. Always pair with `defer lock.release()?`.
- **Overlay protocol.** `FileOverlay` uses `begin_unlocked()` → caller transforms files → `commit_unlocked(mode)`; `restore_unlocked()`/`restore()` restore byte-for-byte; `refresh_backups_unlocked()` refreshes backups for regeneration. Persistent re-entry returns `false`; interrupted/stale non-persistent state is restored automatically. Session headers support `compat_headers` for legacy state.
- **Project model.** `Project` + `ProjectKind` (`.BloodPackage`, `.ScriptSite`, `.Custom`) + `WatchGroup`; `ProjectGraph` provides topological ordering, longest-prefix path matching, direct/transitive dependents, and `select_affected(changes, watch_groups)`. `Monorepo` scans root and submodule Git status and derives `BloodWorkspace`.
- **Blood workspaces.** `BloodWorkspace` derives from `Monorepo.blood_workspace("src")` or is constructed with `BloodWorkspace.at(repo, "src", members)`; `overlay_on()`/`overlay_off()`/`overlay_status()` manage the persistent overlay; `BloodWorkspacePlan.run()` holds one temporary overlay across the whole command sequence. `BloodLockPolicy` + `BloodPackageLock` generate/validate locks in isolated copies. `BloodToolchain` verifies cached archives by SHA-256 and resolves host executables.
- **Release/distribution.** `TargetPlatform`/`ArchiveFormat`, deterministic `ReleaseArtifact` (timestamp normalization, tar.gz/ZIP, checksum upsert), `ArtifactDigest`, `LinuxContainerBuilder`/`ContainerRuntime`, `ManifestTemplateSet`, `WinGetOptions`/`WinGetManifestSet`, `HomebrewTap`.
- **CLI helpers.** `ExitCode` (`Success = 0`, `Failure = 1`, `Usage = 64`), `cli_usage_report(usage)` maps non-zero `std.cli` parse errors to `64`, plus `root_option`, `flag_value`, `flag_present`.
- **Lint policy.** `repokit/blood-lint.json` allows `unwired_export` (library APIs are consumed by other packages). Keep the same allowance in the host tooling workspace if needed.
- **Tests.** Sibling `*_tests.blood` for every module; use `provide { std.sys.MemFs }` for filesystem tests, `std.sys.SystemProcess`/`SystemEnv`/`SystemStdio` for subprocess tests, `std.sys.Stdio.Capture` for output capture, `std.sys.Env.Test` for controlled environments.

### `tools/` project package conventions

The reference uses `repokit` types when that package is selected. Without it, preserve the same ownership and testing principles with the smallest project-private types needed; omit conversion methods and services that have no use case.

- **Project model when needed.** For a multi-project repository, define one enum (e.g. `RepoProject`) with one variant per project/submodule. It is the single source of truth for:
  - `id` (short CLI id), `dir_name`, `repo_path`, kind, Blood package name (`Option<str>`), dependency edges (`Vec<Self>`), and canonical repository URL when relevant;
  - `parse(raw)` supporting id, directory name, and hyphen/underscore aliases;
  - `to_repokit_project()` mapping into `repokit.Project` when the reusable package is selected;
  - focused test args and generator entry when those workflows exist; use `repokit.BloodLockPolicy` for lock policy only when the reusable package is selected.
  - typed policy enums such as `RegenTarget` (`@derive(cli.Value)`) and `DocsScript` (with explicit `.parse` for colon/hyphen names).
  For a single-package repository, skip the enum and graph unless they simplify a real workflow.
- **Monorepo facade.** When the repository has multiple projects, use a `<Repo>Monorepo` context to own shared repository/graph/workspace state. With `repokit/`, it can hold `repo: repokit.Monorepo` and `workspace: repokit.BloodWorkspace`; without it, keep only the small private context the workflows need. Expose helpers only when they remove repeated setup:
  `repository()`, `graph()`, `affected()`, `package_version(project)`, plus service accessors `verify()`, `regenerator()`, `wasm_dev()`, `docs()`, `release()`, `pipeline()`.
- **Focused services with shared context.** When those workflows exist, `VerificationSuite`, `AssetRegenerator`, `ReleaseManager`, and `<Repo>ReleasePipeline` hold one shared `<Repo>Monorepo` context rather than duplicate repository/workspace fields. `WasmDevOverlay` and `DocsSite` are optional focused wrappers; use `repokit.FileOverlay` and `repokit.ScriptProject` when available.
- **Pure helpers stay free functions.** Formatting, parsing, and validation that do not need context (e.g. `format_affected`, `resolve_dist_dir`, `RepoProject.parse`) remain free functions.
- **No behavior callbacks in plans.** Plans contain data (`Command`, `BloodCommand`); CLI dispatch stays an explicit `match`.
- **Safe ecosystem policy.** For any package-manager or external integration test, make side effects explicit and opt-in; do not install or publish implicitly from a general verification gate.

### CLI conventions

- Define the CLI schema in `tools/src/cli.blood` with `@derive(cli.Command)` on an enum (`DevtoolsCommand`). Use `@cli.Command(...)` for `name`, `about`, `after_help`, per-subcommand `help`, `long`, `positional`, `last_wins`, `trailing_var_arg`.
- Use `@derive(cli.Value)` only for clean single-token enum values (for example, an action enum). Parse aliases or separator-bearing values (for example, `<short-alias>` or `<command>:<scenario>`) explicitly in the host package.
- When commands share options, use a `@derive(cli.Command)` struct and tuple variants; `OverlayArgs` shared by overlay commands is one example. Keep only the fields and commands the repository needs.
- Provide a `help` shim (`devtools help` / `devtools help <subcommand>`) over `cli.describe<T>()` / `cli.help(...)`.
- Map `std.cli` parse errors to exit code `64`; use `repokit.cli_usage_report(usage)` and `repokit.ExitCode` when that package is selected, or define a small local helper otherwise.
- For passthrough commands that forward arbitrary flags (`workspace`, `docs`):
  - route them before `cli.parse` unless `--help`/`-h` is **immediately** after the subcommand (`args.len() == 2` and `args[1]` is `--help`/`-h`);
  - `workspace check --help` and `docs smoke --help` forward `--help` to the underlying tool;
  - `workspace --help` and `docs --help` print `devtools` help;
  - `workspace` accepts an optional path-like positional root (`.`, `..`, `./...`, `../...`, `/...`) and `--root PATH`; `--in <project>` resolves project ids, aliases, or directory names; missing Blood args return `64`;
  - `docs [script] [--root PATH] [extra flags...]` forwards extra flags without requiring `--`; unknown scripts return `64`.
- Keep output contracts stable and documented:
  - `projects`: TSV header `id\tkind\tpath\tdeps` in topological order (`kind` = `blood|script|custom`).
  - `select`: key=value lines `packages=...`, `docs=...`, `homebrew=...`, `devtools=...`, `repo=...` (packages in dependency order).
  - `overlay` / `wasm-dev` statuses: `inactive`, `active-persistent`, `active-temporary`, `interrupted`; action messages `on`, `already active`, `off`, `restored`.
- `main.blood` is thin: `cli_dispatch(std.os.args())?`.

### `justfile` conventions

- Define `devtools := "cd tools && blood run devtools.main --"` and write one-line recipes invoking `{{devtools}} <subcommand> ...`.
- Every recipe has a `#` comment immediately above it so `just --list` is self-documenting.
- `default:` runs `@just --list`.
- When workspace passthrough exists, forward `--root ..` explicitly (`{{devtools}} workspace --root .. {{args}}`). Add overlay/WASM-dev actions and status/on/off/restore convenience recipes only for overlays the repository actually uses.
- Include recipes for the repository's actual workflows: discovery and project-scoped checks where useful; verification tiers; regeneration, docs, build, and release commands only when those workflows exist.
- Do not make `gate-full` the default developer loop. Keep recipes thin; any `if`, loop, or cleanup belongs in Blood.
- Document the command catalog and detailed behavior in `tools/README.md` and keep root `AGENTS.md` aligned.

### Documentation conventions

- If `repokit/` exists, `repokit/docs/` contains an index, quickstart, guides for the modules actually shipped, recipes, extending/testing, and an API reference. Keep `repokit/README.md` as a concise landing page linking to the docs.
- `tools/README.md` documents invariants, architecture/module map, domain model, CLI contract, command catalog, applicable workflow details, and verification.
- Update docs and `AGENTS.md` in the same change as behavior or command-surface changes.

## Reference implementation skeleton (verified patterns; illustrative)

The current reference implementation in this repository uses the `repokit/` zero-dependency package plus the `tools/` (`devtools`) project package. The snippets below show that split-package option; adapt names, project paths, and commands to the target repository, and omit the reusable package if the decision rule does not justify it. Some blocks show signatures or omit surrounding implementation and are not independently compilable. Compile the code in the target workspace and re-run the Blood probes before relying on any example. The `repokit/` API documentation is available when you adopt that package.

### Workspace files

If the optional reusable package is selected, `workspace.blood` may look like this; otherwise use only the `tools` member or omit the workspace when it is unnecessary:

```blood
Workspace {
    members: ["tools", "repokit"]
    toolchain: "0.0.22"
}
```

`repokit/package.blood`:

```blood
Package {
    name: "repokit"
    version: "0.1.0"
    entry: "repokit.main"
    ffi: Ffi {}
    deps: []
}
```

`tools/package.blood`:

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

### `repokit/` representative code

`repokit/src/core/bundles.blood`:

```blood
namespace repokit

pub bundle Tooling = { std.sys.Fs, std.sys.Process, std.sys.Stdio, std.sys.Env }
pub bundle FsProcess = { std.sys.Fs, std.sys.Process }
pub bundle ProcessStdioEnv = { std.sys.Process, std.sys.Stdio, std.sys.Env }
pub bundle ProcessEnv = { std.sys.Process, std.sys.Env }
pub bundle FsProcessEnv = { std.sys.Fs, std.sys.Process, std.sys.Env }
pub bundle FsProcessStdio = { std.sys.Fs, std.sys.Process, std.sys.Stdio }
pub bundle FsStdio = { std.sys.Fs, std.sys.Stdio }
pub bundle FsEnv = { std.sys.Fs, std.sys.Env }
```

`repokit/src/core/fs.blood` (byte-preserving writes, hashing, path helpers):

```blood
namespace repokit

pub fn normalize_path(path: str) -> str {
    std.text.replace(path, "\\", "/")
}

pub fn sha256_bytes_hex(bytes: [u8]) -> str {
    std.enc.hex_32(std.crypto.sha256(bytes))
}

pub fn write_text_if_changed(path: str, content: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError } {
    write_bytes_if_changed(path, std.bytes.of_str(content))?
}

pub fn copy_bytes_if_changed(from: str, to: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError } {
    let bytes = std.sys.Fs.read(from)?
    write_bytes_if_changed(to, bytes)?
}
```

`repokit/src/core/command.blood` (fluent commands and plans):

```blood
pub fn env(body: (mut Env) -> ()) -> Env { ... }

pub fn Command.with_args(move step: Command, args: [str]) -> Command { ... }
pub fn Command.arg(move step: Command, arg: str) -> Command { ... }
pub fn Command.in_dir(move step: Command, directory: str) -> Command { ... }
pub fn Command.with_env(move step: Command, move env: Env) -> Command { ... }
pub fn Command.env_var(move step: Command, key: str, value: str) -> Command { ... }
pub fn Command.run(move step: Command) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError } { ... }
pub fn Command.capture(move step: Command) -> std.sys.Output needs { ProcessEnv } fails { std.sys.IoError } { ... }
pub fn Command.succeeds(move step: Command) -> bool needs { ProcessEnv } { ... }

pub fn command_plan() -> CommandPlan { ... }
pub fn CommandPlan.then(move plan: CommandPlan, move step: Command) -> CommandPlan { ... }
pub fn CommandPlan.then_if(move plan: CommandPlan, condition: bool, move command: Command) -> CommandPlan { ... }
pub fn CommandPlan.run(move plan: CommandPlan) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError } { ... }
pub fn CommandPlan.run_parallel(move plan: CommandPlan, width: u64) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError } { ... }
```

`repokit/src/core/overlay.blood` + `lock.blood` (recoverable overlay protocol):

```blood
pub enum OverlayMode { Persistent, Temporary }
pub enum OverlayStatus { Inactive, Active(OverlayMode), Interrupted }
@derive(cli.Value, std.Eq, Copy, std.Show)
pub enum OverlayAction { On, Off, Restore, Status }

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

// Example caller in tools/ (repokit exposes the unlocked primitives):
pub fn enable_overlay(overlay: repokit.FileOverlay, target: str, rewritten: str) -> bool needs { repokit.FsProcess } fails { std.sys.IoError } {
    overlay.lock.acquire()?
    defer overlay.lock.release()?
    errdefer { let _ = try overlay.restore_unlocked() }
    if !overlay.begin_unlocked()? { return false }
    let _ = repokit.write_text_if_changed(target, rewritten)?
    overlay.commit_unlocked(.Persistent)?
    true
}
```

`repokit/src/project/graph.blood` + `monorepo.blood` (dependency propagation and workspace derivation):

```blood
pub struct Project {
    pub id: str,
    pub name: str,
    pub dir_name: str,
    pub path: str,
    pub kind: ProjectKind,
    pub is_submodule: bool = false,
    pub depends_on: Vec<str> = [],
    pub canonical_repo_url: str = "",
}

pub struct ProjectGraph {
    pub projects: Vec<Project>,
}

pub struct WatchGroup {
    pub name: str,
    pub paths: Vec<str>,
}

pub fn ProjectGraph.select_affected(graph: ProjectGraph, changes: ChangeSet, watch_groups: Vec<WatchGroup>) -> AffectedSet { ... }

pub struct Monorepo {
    pub repository: Repository,
    pub graph: ProjectGraph,
    pub watch_groups: Vec<WatchGroup>,
}
pub fn Monorepo.collect_changes(monorepo: Monorepo) -> ChangeSet needs { FsProcessEnv } fails { std.sys.IoError } { ... }
pub fn Monorepo.affected(monorepo: Monorepo) -> AffectedSet needs { FsProcessEnv } fails { std.sys.IoError } { ... }
pub fn Monorepo.blood_workspace(monorepo: Monorepo, workspace_dir: str) -> BloodWorkspace { ... }
```

`repokit/src/blood/workspace.blood` (Blood workspace overlay + commands):

```blood
pub struct BloodMember {
    pub dir: str,
    pub package_name: str,
}

pub struct BloodWorkspace {
    pub repository: Repository,
    pub workspace_dir: str,
    pub members: Vec<BloodMember>,
    pub overlay_header: str,
    pub compat_headers: Vec<str>,
}
pub fn BloodWorkspace.at(repository: Repository, workspace_dir: str, move members: Vec<BloodMember>) -> BloodWorkspace { ... }
pub fn BloodWorkspace.overlay_on(workspace: BloodWorkspace) -> bool needs { FsProcess } fails { std.sys.IoError, std.Malformed } { ... }
pub fn BloodWorkspace.overlay_off(workspace: BloodWorkspace) -> bool needs { FsProcess } fails { std.sys.IoError } { ... }
pub fn BloodWorkspace.overlay_status(workspace: BloodWorkspace) -> OverlayStatus needs { std.sys.Fs } fails { std.sys.IoError } { ... }
pub fn BloodWorkspace.check(workspace: BloodWorkspace) -> BloodCommand { ... }
pub fn BloodWorkspace.lint(workspace: BloodWorkspace) -> BloodCommand { ... }
pub fn BloodWorkspace.test(workspace: BloodWorkspace, no_cache: bool) -> BloodCommand { ... }
pub fn BloodWorkspace.plan(workspace: BloodWorkspace) -> BloodWorkspacePlan { ... }
pub fn BloodWorkspacePlan.run(move plan: BloodWorkspacePlan) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed } { ... }
```

`repokit/src/blood/package_lock.blood` and `toolchain.blood`:

```blood
pub struct BloodLockPolicy {
    pub required_urls: Vec<str>,
    pub require_synchronized_tag: bool,
    pub reject_local_paths: bool,
}
pub fn BloodLockPolicy.validate_manifest(policy: BloodLockPolicy, manifest_text: str) -> Option<str> { ... }
pub fn BloodLockPolicy.validate_lock(policy: BloodLockPolicy, version: str, lock_text: str) -> Option<str> { ... }

pub struct BloodPackageLock {
    pub repository: Repository,
    pub package_directory: str,
    pub package_name: str,
}
pub fn BloodPackageLock.generate(lock: BloodPackageLock) -> BloodPackageLockResult needs { Tooling } fails { std.sys.IoError, std.Malformed } { ... }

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
pub fn BloodToolchain.ensure_cached(toolchain: BloodToolchain, target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed } { ... }
pub fn BloodToolchain.resolve_host(toolchain: BloodToolchain, macos_target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed } { ... }
```

`repokit/src/release/` and `distribution/` (release artifacts, container builds, WinGet, Homebrew):

```blood
pub enum ArchiveFormat { TarGz, Zip }
pub struct TargetPlatform {
    pub platform: str,
    pub format: ArchiveFormat,
    pub executable_suffix: str,
}

pub struct ReleaseArtifact {
    pub repository: Repository,
    pub product: str,
    pub version: str,
    pub platform: TargetPlatform,
    pub staging_dir: str,
    pub output_dir: str,
    pub license_source: str,
    pub checksum_file: str,
}
pub fn ReleaseArtifact.package(artifact: ReleaseArtifact) -> ReleaseArtifactResult needs { FsProcessEnv, std.sys.Stdio } fails { std.sys.IoError, std.Malformed } { ... }

pub struct ContainerRuntime {
    pub repository: Repository,
    pub log_prefix: str = "container",
}

pub struct LinuxContainerTarget {
    pub container_arch: str,
    pub platform: str,
    pub blood_dir: str,
}

pub struct LinuxContainerSpec {
    pub repository: Repository,
    pub output_dir: str,
    pub temp_dir: str,
    pub product: str,
    pub version: str,
    // Defaults: image = ubuntu:24.04, cpus = "4", memory = "4G",
    // verify_args = "", verify_expected = "", verify = false, log_prefix = "release".
}

pub struct LinuxContainerBuilder {
    pub spec: LinuxContainerSpec,
}
pub fn LinuxContainerBuilder.build(builder: LinuxContainerBuilder, target: LinuxContainerTarget) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed } { ... }

pub struct WinGetOptions {
    pub version: str = "",
    pub checksums: str = "",
    pub archive: str = "",
    pub sha256: str = "",
    pub out: str = "",
    pub root: str,
    pub help: bool = false,
    pub usage_error: bool = false,
}

pub struct WinGetManifestSet {
    pub repository: Repository,
    pub template_dir: str,
    pub output_dir: str,
    pub files: Vec<str>,
    pub version: str,
    pub sha256: str,
}

pub struct HomebrewTap {
    pub repository: Repository,
    pub name: str,
    pub formula_name: str,
    pub directory: str,
}
```

`repokit/src/cli/cli.blood`:

```blood
pub enum ExitCode { Success, Failure, Usage }
pub fn ExitCode.as_u8(code: ExitCode) -> u8 { ... }  // 0, 1, 64
pub fn cli_usage_report(move usage: cli.Usage) -> u8 needs { std.sys.Stdio } { ... }  // 0 or 64
```

### `tools/` representative code

`tools/src/project.blood` (single project enum):

```blood
namespace devtools

@derive(Copy, Eq, Ord, Hash, Show)
pub enum RepoProject {
    Core,
    Cli,
    Docs,
    // Add one variant per project/submodule in the target repository.
}

@derive(cli.Value, std.Eq, Copy, std.Show)
pub enum RegenTarget { Dsl, Assets, Playground, All }

@derive(Copy, Eq, Show)
pub enum DocsScript { Install, Check, Build, Dev, Preview, Smoke, SmokeModel, SmokeUi, Verify }

pub fn RepoProject.all() -> Vec<RepoProject> { [RepoProject.Core, RepoProject.Cli, RepoProject.Docs].to_vec() }
pub fn RepoProject.id(project: RepoProject) -> str { match project { .Core => "core", .Cli => "cli", .Docs => "docs" } }
pub fn RepoProject.dir_name(project: RepoProject) -> str { match project { .Core => "core", .Cli => "cli", .Docs => "docs" } }
pub fn RepoProject.repo_path(project: RepoProject) -> str { match project { .Core => "src/core", .Cli => "src/cli", .Docs => "web/docs" } }
pub fn RepoProject.kind(project: RepoProject) -> repokit.ProjectKind {
    match project { .Core | .Cli => .BloodPackage, .Docs => .ScriptSite }
}
pub fn RepoProject.blood_package(project: RepoProject) -> Option<str> {
    match project { .Core => .Some("core"), .Cli => .Some("cli"), .Docs => .None }
}
pub fn RepoProject.dependencies(project: RepoProject) -> Vec<RepoProject> {
    match project { .Core | .Docs => Vec.new<RepoProject>(), .Cli => [RepoProject.Core].to_vec() }
}
pub fn RepoProject.parse(raw: str) -> Option<RepoProject> {
    match raw {
        "core" | "src/core" => .Some(.Core),
        "cli" | "src/cli" => .Some(.Cli),
        "docs" | "web/docs" => .Some(.Docs),
        _ => .None,
    }
}
pub fn RepoProject.to_repokit_project(project: RepoProject) -> repokit.Project {
    let deps = Vec.new<str>()
    for dependency in project.dependencies() { deps.push(dependency.id()) }
    repokit.Project {
        id: project.id(), name: project.blood_package() ?? project.dir_name(),
        dir_name: project.dir_name(), path: project.repo_path(), kind: project.kind(),
        is_submodule: true, depends_on: deps,
    }
}
```

`tools/src/monorepo.blood` (facade + shared context):

```blood
namespace devtools

pub struct RepoMonorepo {
    pub repo: repokit.Monorepo,
    pub workspace: repokit.BloodWorkspace,
}

pub fn RepoMonorepo.at(root: str) -> RepoMonorepo {
    let projects = Vec.new<repokit.Project>()
    for project in RepoProject.all() { projects.push(project.to_repokit_project()) }
    let repo = repokit.Monorepo.new(
        repokit.Repository.at(root),
        repokit.ProjectGraph.of(projects),
        [
            repokit.WatchGroup { name: "tooling", paths: ["tools", "repokit", "workspace.blood"].to_vec() },
            repokit.WatchGroup { name: "repo", paths: ["justfile", "workspace.blood"].to_vec() },
        ].to_vec(),
    )
    // Add .with_compat_headers([...]) only when migrating existing overlay state.
    let workspace = repo.blood_workspace("src")
    RepoMonorepo { repo, workspace }
}

pub fn RepoMonorepo.repository(monorepo: RepoMonorepo) -> repokit.Repository { monorepo.repo.repository.clone() }
pub fn RepoMonorepo.graph(monorepo: RepoMonorepo) -> repokit.ProjectGraph { monorepo.repo.graph.clone() }
pub fn RepoMonorepo.affected(monorepo: RepoMonorepo) -> repokit.AffectedSet needs { repokit.FsProcessEnv } fails { std.sys.IoError } { monorepo.repo.affected()? }
pub fn RepoMonorepo.package_version(monorepo: RepoMonorepo, project: RepoProject) -> Option<str> needs { std.sys.Fs } fails { std.sys.IoError } {
    let path = monorepo.repository().path("${project.repo_path()}/package.blood")
    if !std.sys.Fs.exists(path)? { return .None }
    let manifest = try { std.sys.Fs.read_text(path)? } catch {
        std.Malformed { .. } => return .None,
        _ => ?,
    }
    let version = repokit.BloodManifest.from(manifest).version() ?? ""
    if version.is_empty() { .None } else { .Some(version) }
}

pub fn RepoMonorepo.verify(monorepo: RepoMonorepo) -> VerificationSuite { VerificationSuite { monorepo: monorepo.clone() } }
pub fn RepoMonorepo.docs(monorepo: RepoMonorepo) -> DocsSite { DocsSite.bun(monorepo.repository()) }
```

`tools/src/verification.blood` (services hold one shared context):

```blood
namespace devtools

pub struct VerificationSuite {
    pub monorepo: RepoMonorepo,
}

pub fn VerificationSuite.check(suite: VerificationSuite) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let workspace = suite.monorepo.workspace
    workspace.run(workspace.check())?
}

pub fn VerificationSuite.affected(suite: VerificationSuite) -> repokit.AffectedSet needs { repokit.FsProcessEnv } fails { std.sys.IoError } {
    suite.monorepo.affected()?
}

pub fn VerificationSuite.medium(suite: VerificationSuite) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let affected = suite.affected()?
    let workspace = suite.monorepo.workspace
    let plan = workspace.plan()
    for project in suite.monorepo.graph().topological_order() {
        if project.kind == .BloodPackage && affected.project_ids.contains(project.id) {
            plan = plan.then(workspace.blood("test ${project.dir_name}", project.dir_name).with_args(["test", "."]))
        }
    }
    if !plan.is_empty() {
        let code = plan.run()?
        if code != 0u8 { return code }
    }
    0u8
}

pub fn VerificationSuite.gate(suite: VerificationSuite) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let workspace = suite.monorepo.workspace
    workspace.plan().then(workspace.check()).then(workspace.lint()).then(workspace.test(true)).run()?
}
```

`tools/src/wasm_dev.blood` (overlay wrapper with `defer` + `errdefer`):

```blood
pub struct WasmDevOverlay {
    pub repository: repokit.Repository,
    pub files: repokit.FileOverlay,
}

pub fn WasmDevOverlay.on(overlay: WasmDevOverlay) -> bool needs { repokit.FsProcess } fails { std.sys.IoError, std.Malformed } {
    let resolved = overlay.resolve()?
    let files = resolved.files
    files.lock.acquire()?
    defer files.lock.release()?
    if !files.begin_unlocked()? { return false }
    resolved.apply()?
    files.commit_unlocked(.Persistent)?
    true
}

pub fn WasmDevOverlay.off(overlay: WasmDevOverlay) -> bool needs { repokit.FsProcess } fails { std.sys.IoError } {
    overlay.resolve()?.files.restore()?
}
```

`tools/src/cli.blood` (typed schema, shared args, passthrough):

```blood
namespace devtools

@derive(cli.Command)
@cli.Command(about: "Overlay action and optional root.")
pub struct OverlayArgs {
    @cli.Command(positional: true, value_name: "action")
    pub action: repokit.OverlayAction,
    @cli.Command(positional: true, value_name: "root")
    pub root: Option<str>,
    @cli.Command(long: "root", value_name: "path", last_wins: true)
    pub root_option: Option<str>,
}

pub fn OverlayArgs.resolved_root(args: OverlayArgs) -> str {
    match args.root_option {
        .Some(value) => value.clone(),
        .None => match args.root {
            .Some(root) => root.clone(),
            .None => "..",
        },
    }
}

@derive(cli.Command)
@cli.Command(name: "devtools", about: "Maintain and verify the repository.", after_help: "Use 'devtools <subcommand> --help' for command options.")
pub enum DevtoolsCommand {
    @cli.Command(help: "List all repository projects.")
    Projects {
        @cli.Command(long: "root", value_name: "path", last_wins: true)
        root: str = "..",
    },
    @cli.Command(help: "Manage the Blood workspace dependency overlay.")
    Overlay(OverlayArgs),
    @cli.Command(help: "Manage the embedded playground WASM development overlay.")
    WasmDev(OverlayArgs),
    @cli.Command(help: "Run the core verification gate.")
    Gate {
        @cli.Command(long: "root", value_name: "path", last_wins: true)
        root: str = "..",
    },
    // Add the remaining subcommands following the same pattern.
}

priv fn subcommand_help_requested(args: Vec<str>) -> bool {
    args.len() == 2u64 && (args[1] == "--help" || args[1] == "-h")
}

pub fn cli_dispatch(args: Vec<str>) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    if args.len() > 0u64 && args[0] == "workspace" && !subcommand_help_requested(args) {
        return dispatch_workspace_passthrough(args)?
    }
    if args.len() > 0u64 && args[0] == "docs" && !subcommand_help_requested(args) {
        return dispatch_docs_passthrough(args)?
    }
    if cli_help_shim(args)? is .Some(code) { return code }
    let command = try { cli.parse<DevtoolsCommand>(args)? } catch {
        usage => return repokit.cli_usage_report(usage),
    }
    dispatch_command(command)?
}
```

`dispatch_workspace_passthrough`, `dispatch_docs_passthrough`, `cli_help_shim`, and `dispatch_command` follow the reference implementation: path-like positional roots, missing-argument exit `64`, and `--help` forwarding only after the subcommand check above.

`tools/src/main.blood`:

```blood
namespace devtools

pub fn main() -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    cli_dispatch(std.os.args())?
}
```

### `justfile` skeleton

```just
# Repository command catalog.
# Recipes are intentionally thin: workflow logic lives in the tools Blood package.

devtools := "cd tools && blood run devtools.main --"

# List available recipes.
default:
    @just --list

# List all repository projects and their dependency paths.
projects:
    {{devtools}} projects

# Run any Blood workspace command with automatic manifest overlay.
workspace *args:
    {{devtools}} workspace --root .. {{args}}

# Manage the workspace dependency overlay.
overlay action *args:
    {{devtools}} overlay {{action}} {{args}}

# Show workspace overlay state.
overlay-status:
    {{devtools}} overlay status ..

# Fast workspace compile/typecheck gate.
check:
    {{devtools}} check

# Workspace lint gate.
lint:
    {{devtools}} lint

# Full core gate: check, lint, and uncached tests.
gate:
    {{devtools}} gate

# Release-quality gate.
gate-full:
    {{devtools}} gate-full

# Focused inner loop for one project.
fast project:
    {{devtools}} fast {{project}}

# Select projects affected by current Git changes.
select:
    {{devtools}} select
```

### How to test orchestration scripts

- **Pure logic** (project enum mappings, manifest rewriting, path handling, digest comparison, graph propagation): `blood test` in the owning package with no `provide` needed.
- **Filesystem logic** (overlay backup/restore, package locks, manifest rewrites): use `provide { std.sys.MemFs }` for deterministic in-memory tests; assert restored content is byte-identical and state directories are removed.
- **Subprocess logic** (command plans, gate runner, lock PID probing): use `provide { std.sys.SystemProcess, std.sys.SystemEnv, std.sys.SystemStdio }` with harmless commands such as `/bin/sh -c 'exit 7'` or `/bin/echo`; assert exit codes, signal/non-zero handling, and parallel replay order.
- **CLI dispatch and output**: use `provide { std.sys.MemFs, std.sys.SystemProcess, std.sys.Env.Test, std.sys.Stdio.Capture }` and assert exit codes (`0`, `64`), captured stdout/stderr, and passthrough parsing.
- **Orchestration end-to-end**: run the built tooling entry on a fixture repository and assert file contents and exit codes; for `repokit`, also run a standalone-copy check (copy `repokit/` without `.blood/` into a temp directory and run `blood check` and `blood test`).
- **Test scope note:** inside a host workspace, running bare `blood test` from a member directory may discover the parent `workspace.blood`. Use `blood test .` from `repokit/` for package scope, or run `BLOOD_NO_VERDICT_CACHE=1 blood test` from the workspace root for full coverage.

### Migration measurement template

Record before/after for the same commands (run each at least twice; warm where applicable):

```text
Command                         | Before cold | Before warm | After cold | After warm | Notes
--------------------------------|-------------|-------------|------------|------------|----------------------
<fast inner-loop command>       |             |             |            |            |
<regenerate / embed command>    |             |             |            |            |
<overlay-on + one command>      |             |             |            |            |
<pre-commit / affected command> |             |             |            |            |
<full gate>                     |             |             |            |            |
```

Use `time` / `/usr/bin/time -v` / `hyperfine`. Record machine specs and tool versions.

### Rollback plan

- Keep the old scripts in place until the Blood replacements pass equivalence checks; the `justfile` recipes can call the old scripts during transition.
- Migrate one script/area at a time; commit each independently so it can be reverted without reverting the whole migration.
- For overlay-style scripts, ensure `restore` works from any state and that the old script and new tool agree on the state directory format — or migrate when no overlay is active.
- Keep the full verification gate green at every step; run it before deleting each old script.
- If a Blood tooling regression is found, the `justfile` can point back at the old script while the fix lands.

## Target architecture

### 1. `justfile` — thin catalog

Rules:

- One-line recipes. If a recipe grows an `if`, a loop, or error handling, move it to Blood.
- Recipes are the documented public interface. Run `just --list` to discover commands.
- Do not make a full-gate recipe the default developer loop.
- Do not embed shell logic in recipes.
- Remember that `just` runs **each recipe line in a separate shell** by default; write `cd dir && cmd` on one line. Use `[script]` only when a recipe genuinely needs a multi-line script body (prefer moving logic to Blood instead).
- Standardize on a `devtools := "cd tools && blood run devtools.main --"` variable and one-line `{{devtools}} <subcommand>` recipes.

### 2. `tools/` and optional `repokit/` — Blood tooling packages

See "Current architecture conventions" for the full layout and rules. Summary:

- `tools/` is the repository-specific orchestration package (`devtools` or repo-specific name). It defines the single project enum, monorepo facade, focused services, and typed CLI; it never depends on the project packages it repairs.
- `repokit/` is optional. When justified, it is a reusable zero-dependency package (`deps: []`) with layered generic modules (`core/`, `project/`, `blood/`, `release/`, `distribution/`, `cli/`) and sibling tests. It owns generic mechanics and contains no host-specific policy.
- If `repokit/` is omitted, keep the implementation small and internal to `tools/`; do not create a speculative package solely to match this reference layout.
- Never depend on the canonical application/package members that the tooling is intended to repair; the optional `repokit` dependency is allowed when selected.
- Every function declares `needs { ... }` and `fails { ... }` explicitly; use `repokit` capability bundles when that package is present.
- All logic is tested with `blood test`. Pure functions get unit tests first.
- Keep state on disk in `.git/` (locks, overlays) so interrupted runs are recoverable.
- Use `std.sys.Stream.Inherit` for streaming child output, capture + `run_status` for inspecting it, and `std.sys.run_batch` for parallel independent commands; prefer `repokit.Command` / `CommandPlan` / `BloodWorkspacePlan` when available, otherwise keep equivalent helpers focused and local.
- Document `repokit/` under `repokit/docs/` + `repokit/README.md` only when it exists; document `tools/` in `tools/README.md`; keep `AGENTS.md` command catalog in sync.

### 3. What stays in JS / shell

| Tool | Language | Reason |
|---|---|---|
| Playwright browser smokes / browser automation | JS (Bun) | browser automation is bound to the JS/Playwright ecosystem |
| JS docs content pipeline (e.g. Markdoc/SolidJS, Docusaurus, VitePress) | JS (Bun/Node) | docs compilers are JS libraries; parsing/rendering is ecosystem-native |
| JS docs site + static export | JS (Bun/Node) | JSX/JS docs build; orchestrated by Blood, executed by its runtime |
| Docs smoke harnesses | JS (Bun) | Playwright-based, same as above |
| Bun/npm-based tests or tooling | JS | anything importing npm packages or Bun/Node APIs |
| Generated project builds (e.g. React/Vite, NestJS, Spring Boot/Gradle) | JS/Java/their own tools | external ecosystem; Blood orchestrates invocation only |
| Blood toolchain installer | shell | must run before Blood exists |
| everything else | Blood | typechecked, tested, dogfooded |

**Important:** "stay in JS" means *do not rewrite these in Blood*. Blood should still be the orchestrator: a `just` recipe invokes a Blood tool, which spawns the JS/Bun/Playwright process and propagates its output and exit code. Never reimplement Playwright, a docs compiler, or a JS library's behavior in Blood — call it.

Blood tooling decides *when* those processes run (fast vs full tier, changed-files selection) and runs them as subprocesses from `justfile` recipes.

## Migration procedure

### Step 1: inventory and classify existing scripts

List every script in the repository (shell, JS, Makefile targets, ad-hoc commands in docs). For each, classify:

| Class | Examples | Destination |
|---|---|---|
| Stateful orchestration | workspace overlay, locking, cleanup | reusable package if justified; otherwise focused internal helpers in `tools` |
| Data transformation | manifest rewriting, JSON/TOML edits, digesting | reusable package if shared; otherwise focused internal helpers in `tools` |
| Generation | embedding tools, codegen wrappers | command/script primitives in the reusable package when justified + `tools` policy |
| Test selection / verification tiers | affected-package runs, gate orchestration | generic graph mechanics in the reusable package when justified + `tools` policy |
| Browser automation | Playwright smokes | keep JS; orchestrate from Blood/just |
| Docs content pipeline | Markdoc, SolidJS build/export | keep JS (Bun); orchestrate from Blood/just |
| Ecosystem-bound tooling | npm packages, Bun APIs, generated-project builds | keep their language; Blood invokes them |
| Toolchain bootstrap | installer, CI setup before Blood exists | keep shell (minimal) |
| Trivial one-liners | `bun --cwd docs run build` | `justfile` recipe only |

### Step 2: create the `justfile` skeleton

Add recipes for every command a developer or CI job is expected to run. Initially each recipe may call the old script — that is fine as a transitional step. This makes the interface stable while implementations move.

### Step 3: create the tooling package and choose the reusable boundary

1. Create the project-specific `tools/` Blood package. Add a root `workspace.blood` if needed; it can contain only `tools` when there is no reusable package.
2. Apply the decision rule in "Why this architecture". If a reusable package is justified, create `repokit/package.blood` with `deps: []`, add it as a workspace member, and let `tools/package.blood` depend on it through `.Path { path: "../repokit" }` with only the required capabilities. Otherwise, keep shared helpers private and local to `tools/`.
3. Add `repokit/blood-lint.json` allowing `unwired_export` only when `repokit/` exists; do not copy the library lint allowance to project-only tooling.
4. Add the `devtools := "cd tools && blood run devtools.main --"` variable and initial thin recipes (`check`, `lint`, `test`, `gate`, and the repository's actual workflows).

### Step 4: port pure logic first

Start with the easiest, most valuable pure functions. Put repository-specific policy in `tools/`; extract generic primitives into `repokit/` only when the reusable boundary is justified:

1. path normalization and joining, guarded writes, digest comparison;
2. manifest rewriting (parse, rewrite, render) — replace sed regexes with explicit code (for example, `repokit.BloodManifest` when using the reusable package);
3. project model (`<Repo>Project` enum, dependency graph, affected selection, watch groups);
4. script-project presets for Bun/npm/pnpm/custom docs and tooling harnesses when multiple consumers justify them (`repokit.ScriptProject` in the reference package).

Write `blood test` tests for each function before or alongside the implementation. Verify the Blood implementation produces **byte-identical** output to the shell implementation on real inputs from the repository.

### Step 5: port the overlay / stateful orchestration

Port the overlay logic using `repokit.BloodWorkspace` and `repokit.FileOverlay` when `repokit/` is selected. Otherwise, keep the equivalent lock/overlay implementation private to `tools/`; do not create a public abstraction without a reuse case.

- back up current manifests/state files to a deterministic state directory under `.git/`;
- acquire the lock with deferred release; on startup, detect and restore leftover state from an interrupted run (idempotent recovery);
- rewrite only when bytes differ (`write_text_if_changed` or the equivalent local helper);
- provide explicit `on` / `off` / `restore` / `status` subcommands when a persistent overlay is useful, and use a temporary overlay for one-shot commands;
- preserve byte-for-byte restore behavior and test it, including interrupted/stale-session recovery and double-`on` idempotence.

### Step 6: port generation and regeneration orchestration

If the repository has generated artifacts, move `write_generated`-style logic into Blood helpers and `AssetRegenerator`-style plans that:

- compare existing target bytes to new bytes;
- skip the write when identical;
- fingerprint inputs and skip regeneration when the fingerprint is unchanged;
- refresh overlay backups when regeneration runs while an overlay is active.

Point the `justfile` regeneration recipes at the new Blood tools.

### Step 7: port the gate and typed CLI

Implement a fast inner loop and a complete verification gate in `tools/` (for example, `VerificationSuite`). Add affected-selection and release-quality tiers only when the repository's project graph and workflows need them:

```text
fast   → single-package/project check + focused tests (or docs check)
medium → affected packages + tooling/docs checks if affected
gate   → workspace check, lint, no-cache tests
full   → gate + CLI build + docs build + generated-app/browser/playground smokes
```

Move CLI dispatch into a typed `std.cli` schema (`DevtoolsCommand`) with shared arg structs (`OverlayArgs`), a `help` shim, usage-error mapping to exit `64` (use `repokit.cli_usage_report` if `repokit/` exists), and explicit passthrough routing for commands such as `workspace` and `docs`. Keep `main.blood` thin.

### Step 8: remove old scripts and verify

- Delete each shell/JS script only after its Blood replacement passes the equivalence checks.
- Run the repository's full verification gate and compare outputs to the pre-migration baseline.
- Verify `just --list` documents every developer command.
- Verify a fresh clone can run the documented fast command without relying on a retired script.
- If overlays exist, simulate an interrupted run and confirm recovery on the next invocation.
- If `repokit/` exists, verify it standalone with `cd repokit && blood check && blood lint && BLOOD_NO_VERDICT_CACHE=1 blood test .` and confirm no host-specific strings appear in `repokit/src/`.
- Update documentation for the chosen architecture (`repokit/README.md` and `repokit/docs/` only when present), `tools/README.md`, and root `AGENTS.md`.

## Anti-patterns to avoid

1. **Logic in the `justfile`.** Recipes are one-liners. `if`, loops, traps, and sed pipelines belong in Blood.
2. **Project dependencies in tooling.** Keep any `repokit/` package at `deps: []`; let `tools/` depend on it only when it exists, and never make bootstrap tooling depend on the project packages it repairs.
3. **Host-specific policy in `repokit/`.** No project names, paths, URLs, or log prefixes in the generic package; host policy belongs in `tools/`.
4. **Duplicating context across services.** In a multi-project repository, each focused service should hold one shared monorepo context instead of copying repository/workspace fields. Thin wrappers hold only the state of the abstraction they wrap.
5. **Duplicating established overlay/lock logic.** Compose `repokit.FileOverlay` + `FileLock` + `BloodWorkspace` when `repokit/` is selected; otherwise implement the smallest tested internal helper needed rather than introducing a package solely for this workflow.
6. **Traps as the primary safety mechanism.** Use idempotent recovery from on-disk state; traps are best-effort at most.
7. **Rewriting generated files unconditionally.** Compare bytes first; skip unchanged writes.
8. **Running the full gate as the inner loop.** Provide tiered commands; make the fast tier genuinely fast.
9. **Hiding child output.** Use inherited stdio (`Command.run`) or explicit capture with ordered replay (`CommandPlan.run_parallel`); never silently drop output.
10. **Rewriting JS-ecosystem tooling in Blood.** Playwright, JS docs tooling (Markdoc/SolidJS and similar), and anything required by a JS/npm/Bun dependency must stay JS. Blood orchestrates it; it does not replace it.
11. **Leaving JavaScript for build scripting that is not ecosystem-bound.** Build logic, generation, fingerprinting, and test selection belong in Blood even if the current script happens to be JS.
12. **Manual string dispatch and ad-hoc exit codes.** Use `@derive(cli.Command)` + `@derive(cli.Value)` where suitable, explicit parsing for aliases/separator-bearing names, and a shared exit-code helper (`repokit.ExitCode` when available; `0`, `1`, `64` for success, failure, usage).
13. **Putting host strings or machine-specific paths in public code/docs.** Keep public open-source surfaces clean.
14. **Replacing `just` with a heavier build system prematurely.** Custom Blood fingerprinting covers the current needs. Consider Bazel/nx/Turborepo only if measurement shows custom logic is becoming unmaintainable.

## Checklist / acceptance criteria

- [ ] `justfile` exists; every recipe is a one-line invocation; `just --list` is self-documenting; `just` version is pinned/documented; if a workspace passthrough recipe exists, it passes `--root ..` explicitly.
- [ ] The architecture decision is recorded: use one `tools/` package unless a separately reusable generic layer is justified; do not create an empty `repokit/`.
- [ ] If `repokit/` is selected, root `workspace.blood` includes both packages, `repokit/package.blood` has `deps: []`, and `tools/package.blood` depends on it via `.Path { path: "../repokit" }`.
- [ ] If `repokit/` is selected, it remains host-agnostic, has focused generic modules and tests, and its own `blood-lint.json` allows `unwired_export`; otherwise, project tooling is tested/linted without a placeholder library package.
- [ ] For multi-project repositories, one project enum is the source of truth for actual members, and focused services share a monorepo context instead of duplicating repository/workspace state; omit these abstractions for a simple single-package repository.
- [ ] CLI uses typed `std.cli` for its command surface, shared argument structs where repeated, and exit codes `0`/`1`/`64`; add a help shim or passthrough handling only where needed.
- [ ] If discovery/selection or overlay commands exist, their output and status contracts are documented and stable.
- [ ] `blood check`, `blood lint`, and uncached tests pass in the tooling workspace; if `repokit/` exists, its standalone checks and package-scoped tests (`blood test .`) also pass.
- [ ] Cold and warm `blood run` timings are recorded; investigate warm runs that are unexpectedly slow for the measured environment.
- [ ] If workflows mutate files through overlays, persistent and temporary modes recover idempotently after interruption; restore is byte-identical, repeated enable is safe, and inactive restore is safe.
- [ ] If generated artifacts exist, regeneration skips unchanged outputs (verified by mtime/content stability) and tracks relevant inputs; active overlays refresh backups as needed.
- [ ] Verification has a genuinely fast inner loop and a complete gate; add affected-selection (`medium`) or release-quality (`gate-full`) tiers only when useful.
- [ ] Child processes stream output with `std.sys.Stream.Inherit` (or capture explicitly) and exit codes/signals are propagated; parallel steps replay output in declaration order.
- [ ] No shell scripts remain except the minimal toolchain bootstrap (if any).
- [ ] Any browser/docs harnesses and other JS-ecosystem tooling remain in JS and are invoked from `justfile` recipes or Blood orchestration.
- [ ] When Blood tooling invokes JS/Playwright/Bun processes, it preserves output and exit codes rather than reimplementing their behavior.
- [ ] Orchestration has unit tests (pure helpers), filesystem tests (`MemFs`), subprocess tests (`SystemProcess`), CLI dispatch tests (`Stdio.Capture`), and an end-to-end fixture-repo check.
- [ ] Documentation for the chosen layout is updated and consistent: `tools/README.md` and root `AGENTS.md`, plus `repokit/README.md` and `repokit/docs/` if that package exists.
- [ ] Rollback is possible: old scripts remain until equivalence is proven and each migration commit is independently revertible.
- [ ] Old scripts are deleted only after equivalence verification; repository full gate passes.
- [ ] Measured before/after timings are recorded in the migration measurement template.

## Customize for your repository

When copying this prompt to another repository, keep everything above this section and answer these questions in a separate local migration notes file (not in this prompt):

1. **Repository name / layout** — package locations, workspace or monorepo structure, package manager(s), build tool(s), submodule/project list for the project enum.
2. **Project enum and graph** — each project's id, directory name, repository path, kind (`BloodPackage`/`ScriptSite`/`Custom`), package name, dependencies, canonical URL, fast test args, generator entry, lock policy, and watch groups (`tooling`, `repo`, etc.).
3. **Existing scripts** — list every shell/JS/just/Makefile script to be classified or replaced.
4. **Overlay / manifest-rewriting needs** — if the repo uses local-path overlays, describe the current mechanism and its state directory and compatibility headers; if not, omit `WasmDevOverlay`/`BloodWorkspace` overlay recipes.
5. **Generated artifacts and generators** — paths, generation commands, fingerprint inputs, and the skip-unchanged rules they need; whether a WASM/asset dev overlay is useful.
6. **JS-ecosystem tooling that must stay JS** — Playwright suites, docs pipeline (Markdoc, SolidJS, etc.), npm/Bun-dependent tools, generated-project builds.
7. **Verification tiers and CLI surface** — exact `fast`/`medium`/`gate`/`gate-full` commands, cache-disabling env vars, CLI subcommands, flags, passthrough commands, and output contracts.
8. **Repository invariants** — link or summarize the repo's AGENTS.md / CONTRIBUTING rules that the migration must not violate.
9. **Measured baseline** — record cold/warm timings and probe results for the target repo.

## Measured evidence summary (reference measurement, 2026-12-27, Blood 0.0.22)

These rows are properties of Blood itself and should hold in any repository (re-measure to confirm).

| Probe | Result |
|---|---|
| Standalone `blood run` outside any package, using Fs/Env/Process/Stdio | works |
| Standalone cold / warm latency | 2.7 s / 23–40 ms |
| `blood test file.blood` outside a package | rejected — requires package/workspace |
| Zero-dep package `blood test` cold / warm | 2.0 s / 7 ms (verdicts cached) |
| Zero-dep package `blood run` cold / warm | 0.9 s / 34 ms |
| Unhandled `IoError` / `Malformed` in `?` expressions | rejected at check time unless declared in `fails { ... }` |
| `std.sys.Process.run` child stdout (default) | captured; use `cmd.stdout = std.sys.Stream.Inherit` to stream live; `run_status` returns `Output { status, stdout, stderr, timed_out, elapsed_ms }` |
| `std.os.args()` | returns args after `--`; `blood run script.blood -- one two` → `["one","two"]` |
| `std.sys.run_batch(cmds, width)` | runs commands in parallel and returns outputs in order |
| `just 1.58.0` recipe semantics | each line runs in its own shell; use `cd dir && cmd` on one line or `[script]` for a multi-line body |
| Closures with `fails E` | rejected in Blood 0.0.22 closure types; keep fallible transforms inline or pass data |
| `??` on `Option<str>` | yields a borrowed view; clone when storing in owned struct fields or moving across calls |
| Reference implementation | `repokit/` zero-dep package + `tools/` (`devtools`) workspace package: layered generic modules, project enum + monorepo facade + focused services, typed `std.cli` with passthrough, `FileLock`/`FileOverlay` overlays, `BloodWorkspace`, package locks, toolchains, release/distribution, docs in `repokit/docs/`; 68 repokit tests and 107 workspace tests pass, `blood check`/`blood lint` clean |

Re-run the probes in the target repository before migrating; record the results there.
