# ModelHike repository devtools

`tools/` is the ModelHike repository tooling package (`devtools`). It owns ModelHike-specific orchestration and depends on the reusable zero-dependency `repokit/` package through the root `workspace.blood` tooling workspace. The root `justfile` is a thin command catalog; generic repository actions live in `repokit/`, while ModelHike policy, configuration, and workflow composition live here so they are typechecked and unit-tested.

## Invariants

- `repokit/package.blood` must keep `deps: []`. `tools/` may depend only on `repokit` through the root tooling workspace, never on the canonical packages under `src/`, so tooling still compiles on a fresh or partially broken project workspace.
- Generic process, filesystem, manifest, overlay, CLI, script-project, release-archive, template-rendering, and package-manager lifecycle logic belongs in `repokit/`; keep ModelHike-specific configuration, guards, and release policy in `tools/`.
- Child processes either stream with `std.sys.Stream.Inherit` or are captured explicitly. Exit codes and signals are propagated.
- Generated files are written only when bytes differ.
- Overlay state is recovered idempotently from disk; traps are not the correctness mechanism.
- JavaScript documentation and Playwright harnesses remain JavaScript because they are ecosystem-bound. This package orchestrates them rather than reimplementing them.

Use `just --list` for the supported command surface. The repository documents and uses `just` 1.58.0.

## Architecture

The root `workspace.blood` declares a tooling workspace with two members:

- `repokit/`: reusable, zero-dependency primitives (filesystem, manifest rewriting, commands/plans, locks, overlays, script projects, release archives, digest/template rendering, Homebrew tap lifecycle, isolated Blood lock generation, Git porcelain parsing, and container/toolchain setup). See [`../repokit/docs/README.md`](../repokit/docs/README.md).
- `tools/`: ModelHike-specific configuration and orchestration (project enum, workspace members, gates, regeneration, WASM development overlay, MarkDocs script choices, website validation and preview, canonical lock policy, release build/guard logic, WinGet paths/templates, formula checks, and the local release pipeline).

`tools/package.blood` depends only on `repokit` through a workspace-relative `.Path` dependency. This keeps the bootstrap graph independent of the canonical packages under `src/` while avoiding duplicated tooling code.

### Module map

| Module | Responsibility |
|---|---|
| `tools/src/project.blood` | Eight-project `ModelHikeProject` enum, `RegenTarget`, `MarkDocsScript`, `WebsiteScript`, and project-specific policy |
| `tools/src/monorepo.blood` | `ModelHikeMonorepo` facade over `repokit.Monorepo` and `repokit.BloodWorkspace` |
| `tools/src/verification.blood` | `VerificationSuite`, focused test loops, affected selection, and gates |
| `tools/src/regeneration.blood` | `AssetRegenerator` plans and WASM overlay refresh |
| `tools/src/wasm_dev.blood` | `WasmDevOverlay` over `repokit.FileOverlay` |
| `tools/src/markdocs.blood` | `MarkDocsSite` over the Bun `repokit.ScriptProject` preset, including `publish` export sync |
| `tools/src/static_site.blood` | `StaticSite` shared static-site validation for generated exports |
| `tools/src/docs_export.blood` | `DocsExportSite` validation for the generated `web/website-docs` export |
| `tools/src/website.blood` | `WebsiteSite` static-site validation and local preview over the marketing-site repository |
| `tools/src/packaging.blood` | `ReleaseManager`, canonical locks, artifacts, WinGet, and Homebrew |
| `tools/src/pipeline.blood` | `PipelineOptions` and `ModelHikeReleasePipeline` over container/toolchain services |
| `tools/src/cli.blood` | Typed `std.cli` schema (`DevtoolsCommand`, shared `OverlayArgs`) and passthrough routing |
| `tools/src/main.blood` | Thin CLI entrypoint |
| `tools/src/*_tests.blood` | Project, verification, regeneration, overlay, markdocs, docs export, website, release, and CLI dispatch coverage |

### Domain model

- **`ModelHikeProject`** is the single source of truth for all eight `.gitmodules` entries: `RegexBuilder` (`src/regex_builder`), `Core` (`src/modelhike`), `Blueprints` (`src/modelhike-blueprints`), `Cli` (`src/modelhike-cli`), `MarkDocs` (`web/website-docs-markdoc`), `Docs` (`web/website-docs`), `Website` (`web/website`), and `HomebrewTap` (`ecosystem/homebrew`). It maps each variant to id, directory name, repository path, project kind, Blood package name, dependency edges, canonical repository URL, fast test args, generator entry, and canonical lock policy. `RegenTarget.projects()` maps regeneration targets to projects.
- **`ModelHikeMonorepo`** holds `repo: repokit.Monorepo` (the `ProjectGraph` of all eight projects plus `tooling` and `repo` watch groups) and `workspace: repokit.BloodWorkspace` (derived with `blood_workspace("src")` and legacy overlay header compatibility). It exposes `repository()`, `graph()`, `affected()`, and `package_version(project)` helpers plus focused service accessors: `verify()`, `regenerator()`, `wasm_dev()`, `markdocs()`, `website()`, `release()`, and `pipeline()`.
- **Services hold one shared context.** `VerificationSuite`, `AssetRegenerator`, `ReleaseManager`, and `ModelHikeReleasePipeline` each carry a single `ModelHikeMonorepo` instead of copying repository/workspace fields. `WasmDevOverlay` wraps `repokit.FileOverlay`; `MarkDocsSite` wraps `repokit.ScriptProject`; `DocsExportSite` and `WebsiteSite` share `StaticSite` validation over the generated docs export and the marketing site.
- **Generic mechanics stay in `repokit`.** Graphs, overlays, script commands, release artifacts, lock generation, container builds, and toolchain caching are delegated through `repokit` APIs.

```blood
let monorepo = ModelHikeMonorepo.at(root)
let selection = monorepo.verify().affected()?
monorepo.verify().medium()?
```

## Command catalog

Every repository command is available from the root `justfile`; run `just` or `just --list` to print this catalog with its recipe descriptions.

| Command | Purpose |
|---|---|
| `just` / `just --list` | List all recipes. |
| `just projects` | List all eight submodules and their dependency relationships. |
| `just workspace *args` | Apply the overlay for one raw Blood command, for example `just workspace check` or `just workspace --in modelhike run modelhike.embedding.main`. |
| `just overlay <action>` | Run `on`, `off`, `restore`, or `status` for the Blood workspace overlay. |
| `just overlay-on` | Enable a persistent overlay for a development session. |
| `just overlay-off` | Disable the persistent overlay and restore canonical manifests. |
| `just overlay-restore` | Restore canonical manifests after an interrupted command. |
| `just overlay-status` | Report overlay state (`inactive`, `active-persistent`, `active-temporary`, or `interrupted`). |
| `just wasm-dev-on` | Replace the embedded playground WASM with the development stub. |
| `just wasm-dev-off` | Restore the real embedded playground WASM. |
| `just wasm-dev-status` | Report the WASM development-overlay state. |
| `just wasm-dev <action>` | Run `on`, `off`, `restore`, or `status` for the playground overlay. |
| `just check` | Workspace compile/typecheck gate. |
| `just lint` | Workspace lint gate. |
| `just test` | Workspace tests using Blood's verdict cache. |
| `just test-no-cache` | Workspace tests with `BLOOD_NO_VERDICT_CACHE=1`. |
| `just gate` | `check`, `lint`, and `test-no-cache` in sequence, followed by uncached `repokit`/`tools` tests. |
| `just gate-full` | Core gate plus fresh native-vs-WASM parity, website check, CLI build, MarkDocs build, generated-app builds, and browser/playground smokes. |
| `just wasm-parity` | Build fresh playground WASM, emit native expected outputs, and compare raw `pg_run` bytes, five invalid-UTF-8 cases, exact-capacity output, and truncation protocol. |
| `just fast <target>` | Focused loop for `regex`, `core`, `blueprints`, `cli`, `markdocs`, `docs`, `website`, or `homebrew`. |
| `just fast-markdocs` | Run the MarkDocs site's focused check. |
| `just fast-website` | Validate the marketing site's required pages, local HTML/CSS/manifest/script references, and sitemap targets. |
| `just test-project <project>` | Run the complete test/check target for one project. |
| `just fast-core` | Alias for `just fast core`. |
| `just fast-blueprints` | Alias for `just fast blueprints`. |
| `just fast-cli` | Alias for `just fast cli`. |
| `just fast-regex` | Alias for `just fast regex`. |
| `just select` | Print affected package/markdocs/docs/website targets from Git status. |
| `just medium` | Run affected package tests, MarkDocs checks, and website checks. |
| `just regen [target]` | Regenerate embedded artifacts: `dsl`, `blueprints`, `playground`, or `all` (default). |
| `just build-playground-wasm` | Build the full playground WASM artifact. |
| `just build-cli` | Build the debug CLI to `bin/modelhike`. |
| `just build-cli-release` | Build the release CLI to `bin/modelhike`. |
| `just markdocs-install` | Install MarkDocs documentation-site dependencies. |
| `just markdocs [script] *args` | Run a MarkDocs script: `check` (default), `install`, `build`, `dev`, `preview`, `smoke`, `smoke:model`, `smoke:lab`, `smoke:ui`, `smoke:playground`, `verify`, or `publish`; extra flags pass through directly. |
| `just markdocs-verify` | Build MarkDocs and run non-browser content/example/lab smokes. |
| `just markdocs-publish` | Build MarkDocs, sync the export into `web/website-docs`, and validate it. |
| `just markdocs-smoke-build-apps` | Run MarkDocs example smokes including generated React/NestJS builds. |
| `just website [script] *args` | Run a marketing-website script: `check` (default) or `serve [port]`. |
| `just lock-package <package>` | Generate and validate a package lock for `regex_builder`, `modelhike`, `modelhike-blueprints`, or `modelhike-cli`. |
| `just release-artifact [--out DIR]` | Build the current platform release archive and update `SHA256SUMS.txt`. |
| `just render-winget [options]` | Render WinGet manifests; supports `--version`, `--checksums`, `--archive`, `--sha256`, and `--out`. |
| `just test-homebrew` | Exercise the Homebrew formula in a temporary local tap. |
| `just release-pipeline [options]` | Build the local multi-platform release pipeline; supports `--out DIR`, `--verify`, and `--skip-macos`. |

## CLI contract

The `devtools` CLI is defined by `DevtoolsCommand` in `tools/src/cli.blood` using `std.cli` derivation. `tools/src/main.blood` delegates to `cli_dispatch(std.os.args())?`.

- **Help:** `devtools --help`, `devtools help`, and `devtools help <subcommand>` print generated help and exit `0`. `devtools <subcommand> --help` prints that subcommand's help.
- **Exit codes:** `0` success, `1` failure, `64` usage error (`repokit.ExitCode.Usage`, also used to map `std.cli` parse errors via `repokit.cli_usage_report`).
- **Shared overlay arguments:** `overlay` and `wasm-dev` both use `OverlayArgs`:
  ```text
  devtools overlay <on|off|restore|status> [root] [--root PATH]
  devtools wasm-dev <on|off|restore|status> [root] [--root PATH]
  ```
  `--root` takes precedence over positional `root`, which defaults to `..`.
- **Workspace passthrough:** `devtools workspace [root] [--root PATH] [--in <project>] <blood args...>`. A positional `root` is recognized only when it is path-like (`.`, `..`, `./...`, `../...`, `/...`); `--root` overrides it. `--in` accepts project IDs, aliases, or directory names (`core`/`modelhike` -> `modelhike`, `modelhike_blueprints` -> `modelhike-blueprints`, etc.). Missing Blood arguments return `64`. `workspace --help` shows `devtools` help, while `workspace check --help` forwards `--help` to `blood check`.
- **MarkDocs passthrough:** `devtools markdocs [script] [--root PATH] [extra flags...]`. Scripts include `check` (default), `install`, `build`, `dev`, `preview`, `smoke`, `smoke:model`, `smoke:lab`, `smoke:ui`, `smoke:playground`, `verify`, and `publish`; both colon and hyphen smoke aliases parse. Extra flags such as `--build-apps` are forwarded without requiring `--`. `markdocs --help` shows `devtools` help, while `markdocs smoke --help` forwards to the script.
- **WASM parity:** `devtools wasm-parity [--root PATH]` builds a fresh `modelhike_playground.wasm`, runs the `MH_WASM_PARITY_DIR` native emitter test, and invokes `node src/modelhike-blueprints/tools/verify_wasm_parity.mjs` to compare raw `pg_run` bytes, verify five invalid-UTF-8 replacement cases and exact-capacity output, and check the high-bit truncation protocol. It exits non-zero on any mismatch.
- **Website scripts:** `devtools website [script] [--root PATH] [extra...]`. Scripts include `check` (default) and `serve` (alias `preview`); `serve` runs a local static server from `web/website` on port `4000` by default and accepts an optional port as its first extra argument.
- **Project discovery:** `devtools projects` prints a TSV table with header `id\tkind\tpath\tdeps` in topological order.
- **Affected selection:** `devtools select` prints:
  ```text
  packages=<comma-separated dir names in dependency order>
  markdocs=<true|false>
  docs=<true|false>
  website=<true|false>
  homebrew=<true|false>
  devtools=<true|false>
  repo=<true|false>
  ```
- **Release commands:** `render-winget` accepts `--version`, `--checksums`, `--archive`, `--sha256`, `--out`, and `--root`; `release-pipeline` accepts `--out`, `--verify`, `--skip-macos`, and `--root`.

## Workflow details

### Selection and medium gate

`ModelHikeMonorepo.repo` owns a `repokit.ProjectGraph` of all eight submodules plus `tooling` and `repo` watch groups. `VerificationSuite.affected()` combines root and submodule Git status via `Monorepo.affected()`. `select` reports affected packages in dependency order (`regex_builder` -> `modelhike` -> `modelhike-blueprints` -> `modelhike-cli`), plus markdocs, docs, website, Homebrew, tooling, and repository-wide targets. `medium` runs member-scoped package tests under one overlay, runs the root tooling workspace tests when tooling or repository files changed, runs MarkDocs checks when `web/website-docs-markdoc` changed, validates the export when `web/website-docs` changed, and runs website checks when the marketing site changed. A Homebrew change prints a `just test-homebrew` reminder; it never installs a formula automatically.

### Verification tiers

| Tier | Command | Purpose |
|---|---|---|
| Fast loops | `just fast-core`, `just fast-blueprints`, `just fast-cli`, `just fast-regex`, `just fast-markdocs`, `just fast-website` | Focused package/site checks (`fast` also accepts `markdocs`, `docs`, `website`, and `homebrew`) |
| Pre-commit loop | `just medium` | Tests packages affected by current Git changes; MarkDocs and website checks when those sites change |
| Core gate | `just gate` | Workspace `check`, `lint`, and uncached tests in sequence, then uncached root tooling workspace tests |
| Release-quality gate | `just gate-full` | Core gate plus fresh native-vs-WASM parity, website check, CLI build, MarkDocs build (`MarkDocsSite.full_verify`), generated React/NestJS builds, and parallel model-guide, lab, Chromium UI, and standalone playground smokes |

Child steps use inherited stdio for sequential commands. Parallel smokes capture and replay output in declaration order so terminal output is deterministic. `just test-project <project>` runs a project's full test/check target; `just fast <project>` runs its focused inner loop.

### Regeneration and fingerprints

`AssetRegenerator.plan(target)` maps `RegenTarget` (`dsl`, `blueprints`, `playground`, `all`) to approved package generators and runs them through one workspace overlay. For playground regeneration it resolves `MODELHIKE_PLAYGROUND_WASM` (defaulting to `src/modelhike-blueprints/modelhike_playground.wasm`). Each package generator compares output bytes and maintains package-local `.blood/*.fingerprint` caches: unchanged inputs and outputs skip writes, while modified or corrupted generated files are rewritten. Fingerprint caches are machine-local compiler state and must not be committed. `regen playground` refreshes the WASM development-overlay backup when that overlay is active.

### Playground WASM development overlay

`src/modelhike-cli/src/wasm_playground/wasm_assets_embedded.blood` is about 5 MB and dominates CLI compile cost. Blood has no dev/release feature gating or conditional module inclusion, so `just wasm-dev-on` provides an explicit development overlay built on `repokit.FileOverlay`:

- state lives under `.git/wasm-dev-overlay` with lock `.git/wasm-dev-overlay.lock`;
- it backs up the real generated WASM module and generated tests byte-for-byte;
- it replaces the embedded blob with a small API-compatible stub (`needs { std.sys.Env, std.sys.Fs }`) and rewrites the generated digest test to an overlay-aware test;
- playground runtime override precedence is unchanged (`--wasm`, then `MODELHIKE_WASM`, then embedded bytes);
- `just regen playground` while active regenerates the real assets, refreshes the backup, and reapplies the stub;
- `just wasm-dev-off` restores the real generated files byte-for-byte;
- release packaging refuses to run while the overlay is active and rejects/rebuilds suspiciously small embedded WASM assets.

Do not commit the development stub. Use `just wasm-dev-status` when in doubt.

### Documentation and release

`MarkDocsSite` wraps the Bun `repokit.ScriptProject` preset; the CLI forwards script flags such as `devtools markdocs smoke --build-apps` without requiring a `--` separator. `ModelHikeProject.MarkDocs` tracks `web/website-docs-markdoc`, while `ModelHikeProject.Docs` tracks the generated static export repository at `web/website-docs`. `just markdocs publish` builds MarkDocs, mirrors `out/` into `web/website-docs` via `repokit.sync_tree_if_changed` while preserving `.git`, `.gitignore`, `.assetsignore`, `wrangler.jsonc`, and the export repository's `README.md`, then validates the result with `DocsExportSite`; `fast docs` and `medium` validate the export repository. `DocsExportSite` and `WebsiteSite` share `StaticSite`, which checks required files, local HTML/CSS/manifest/script references, directory index pages, and sitemap targets. `WebsiteSite` builds the `python3 -m http.server` preview command for the static marketing site; the CLI forwards `serve`'s optional port argument. `lock-package` delegates isolated `blood pkg lock` generation to `repokit.BloodPackageLock`, then applies the selected project's canonical-URL and manifest-tag policy before writing. `release-artifact` keeps the ModelHike build and WASM guard in `tools/`, then uses `repokit.ReleaseArtifact` for timestamp normalization, archive creation, and checksum publication. `render-winget` resolves ModelHike's archive/hash inputs and delegates common digest/template work to repokit. The generic temporary-tap lifecycle lives in repokit; the ModelHike action supplies its formula (from `ModelHikeProject.HomebrewTap.repo_path()`) and `devtester` check. `release-pipeline` composes `ContainerRuntime`, `BloodToolchain`, and `LinuxContainerBuilder` to invoke ModelHike's own release command in isolated containers; the container snapshot excludes the marketing website, the generated docs export, and MarkDocs build outputs.

### Workspace overlay

The workspace overlay rewrites canonical sibling `.Git` dependencies to local `.Path` dependencies and removes member-level toolchain pins. It is implemented by `repokit.BloodWorkspace` over `repokit.FileOverlay` and `repokit.FileLock`; manifest backups live under `.git/workspace-overlay`, and the shell-compatible lock directory is `.git/workspace-overlay.lock`. See [`../repokit/docs/overlays-and-locks.md`](../repokit/docs/overlays-and-locks.md) for the lock/overlay state machine.

- `just workspace ...` applies the overlay for one Blood command and restores it afterward.
- `just overlay-on` keeps the overlay applied for a development session; run raw `blood` commands directly, then `just overlay-off`.
- `just overlay-restore` recovers interrupted state.
- `just overlay-status` reports `inactive`, `active-persistent`, `active-temporary`, or `interrupted`.

Restore is byte-identical. Double-`on` is idempotent, `off` while inactive is safe, and stale lock directories are reclaimed only when their recorded PID is no longer alive (or a pending lock has no PID after repeated reads).

## Verification

Run the root tooling workspace checks from the repository root:

```sh
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test
```

For repository smoke coverage, use `just --list`, `just projects`, `just select`, the overlay status commands, `just fast-regex`, `just website`, and `just check`.

To verify `repokit` standalone (including the copy-without-host-workspace check), follow [`../repokit/docs/extending-and-testing.md`](../repokit/docs/extending-and-testing.md). `repokit/package.blood` remains `deps: []`, and its generic source tree contains no ModelHike-specific policy.
