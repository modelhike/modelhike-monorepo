# ModelHike monorepo agent notes

This repository is the integration workspace for the canonical ModelHike package repositories. Keep this file current when workspace structure, release workflow, generated assets, or verification commands change.

## Canonical package repositories

The directories under `src/` are the package repositories:

| Path | Package | Repository |
|---|---|---|
| `src/regex_builder` | `regex_builder` | `modelhike/regex_builder` |
| `src/modelhike` | `modelhike` | `modelhike/modelhike` |
| `src/modelhike-blueprints` | `modelhike_blueprints` | `modelhike/modelhike-blueprints` |
| `src/modelhike-cli` | `modelhike_cli` | `modelhike/modelhike-cli` |

Treat the package repositories as canonical and independently consumable. Do not add monorepo-only assumptions to package code, package documentation, or package manifests.

## Workspace dependency overlay

Package manifests use `.Git` dependencies on the canonical repositories so each package is consumable standalone. Blood 0.0.25 refuses external dependencies that shadow workspace members, so use the Blood devtools overlay for workspace commands:

```sh
just check
just lint
just test-no-cache
just build-cli

# run a package-directory workflow while still using workspace dependency resolution
just workspace --in modelhike run modelhike.embedding.main
```

`tools/` (the Blood package `devtools`) backs up `src/*/package.blood`, temporarily rewrites sibling `.Git` dependencies to `.Path`, removes member-level `toolchain:` lines, runs the requested command from `src/`, and restores the manifests byte-for-byte on exit. The reusable generic primitives live in `repokit/`; `tools/` depends on it through the root `workspace.blood` tooling workspace. Keep `repokit/package.blood` at `deps: []` and keep the tooling dependency graph independent of the canonical packages under `src/`. Most `just` recipes use a temporary per-command overlay. `just overlay-on` keeps a persistent overlay for a focused editing session and `just overlay-off` restores it. Do not edit package manifests while either form is active. If interrupted, run `just overlay-restore` and inspect the result before continuing.

Repository workflow logic lives in the root tooling workspace: generic, reusable maintenance actions in the zero-dependency package `repokit/`, and ModelHike-specific orchestration in `tools/` (`devtools`); the `justfile` is only a thin, self-documenting command catalog. `ModelHikeProject` is the single source of truth for the six `.gitmodules` entries, and `ModelHikeMonorepo` composes `repokit.Monorepo` with `repokit.BloodWorkspace`. Use focused lifecycle objects such as `VerificationSuite`, `AssetRegenerator`, `WasmDevOverlay`, `DocsSite`, `ReleaseManager`, and `ModelHikeReleasePipeline` for repository actions. Keep free functions for pure parsing, validation, and formatting. Use `just --list` before inventing a new command. `just` is pinned/documented at version 1.58.0. Do not add shell or JavaScript build orchestration unless it is ecosystem-bound; put generic mechanics in `repokit/` and project-specific branching, state, filesystem policy, fingerprinting, process composition, and test selection in `tools/`, with tests for both layers.

## Command catalog

All repository workflows are exposed by the root `justfile`; `just --list` prints the same catalog with recipe descriptions. Detailed behavior and arguments are documented in `tools/README.md`.

| Area | Commands |
|---|---|
| Discovery | `just`, `just --list` |
| Projects | `just projects` |
| Overlay | `just workspace *args`, `just overlay <action>`, `just overlay-on`, `just overlay-off`, `just overlay-restore`, `just overlay-status` |
| Playground WASM overlay | `just wasm-dev <action>`, `just wasm-dev-on`, `just wasm-dev-off`, `just wasm-dev-status` |
| Core verification | `just check`, `just lint`, `just test`, `just test-no-cache`, `just gate`, `just gate-full` |
| Focused loops | `just fast <project>`, `just fast core`, `just fast blueprints`, `just fast cli`, `just fast regex`, `just fast-docs`, `just fast-core`, `just fast-blueprints`, `just fast-cli`, `just fast-regex`, `just test-project <project>` |
| Selection | `just select`, `just medium` |
| Generation | `just regen dsl`, `just regen blueprints`, `just regen playground`, `just regen all`, `just build-playground-wasm` |
| Builds | `just build-cli`, `just build-cli-release` |
| Documentation | `just docs-install`, `just docs [script]`, `just docs-verify`, `just docs-smoke-build-apps` |
| Release | `just lock-package <package>`, `just release-artifact [--out DIR]`, `just render-winget [options]`, `just test-homebrew`, `just release-pipeline [--out DIR] [--verify] [--skip-macos]` |

`just docs [script] *args` accepts `check` (default), `install`, `build`, `dev`, `preview`, `smoke`, `smoke:model`, `smoke:lab`, `smoke:ui`, `smoke:playground`, or `verify`; additional flags are passed through without requiring a separator. `just render-winget` accepts `--version`, `--checksums`, `--archive`, `--sha256`, and `--out`.

## Package-first workflow

Read the package-local `AGENTS.md` before editing a package:

- `src/regex_builder/AGENTS.md`
- `src/modelhike/AGENTS.md`
- `src/modelhike-blueprints/AGENTS.md`
- `src/modelhike-cli/AGENTS.md`

Package-local generated assets are contractual:

- `src/modelhike/src/embedding/*` and `src/modelhike/src/fixtures/verify_embedded*.blood` come from `src/modelhike/dsl/*.dsl.md` and `src/modelhike/src/fixtures/verify/` through `blood run modelhike.embedding.main`.
- `src/modelhike-blueprints/src/embedded/*` and `src/modelhike-blueprints/src/official_finder.blood` come from `src/modelhike-blueprints/resources/blueprints/` through `blood run modelhike_blueprints.embedding.main`.
- `src/modelhike-cli/src/wasm_playground/*embedded*.blood` comes from the `modelhike-blueprints/src/wasm/web` assets, `modelhike` verification fixtures, and the built full-playground WASM artifact (`modelhike_blueprints.blueprints_playground`) through `blood run modelhike_cli.embedding.main` with `MODELHIKE_PLAYGROUND_WASM` set.

When running those generators inside this workspace, use `just regen dsl`, `just regen blueprints`, `just regen playground`, or `just regen all` so the overlay and sibling dependency resolution are correct. The generators compare output bytes before writing and use input fingerprints to skip unchanged regeneration work.

## Verification

Use the workspace gate for cross-package changes:

```sh
just check
just lint
just test-no-cache
# or all three:
just gate
```

Use tiered loops during development: `just fast-core`, `just fast-blueprints`, `just fast-cli`, `just fast-regex`, or `just fast-docs` for focused inner loops, and `just medium` for packages/docs affected by current Git changes. `just gate` remains the core pre-release gate because it disables verdict caching for tests. `just gate-full` additionally builds the CLI and runs docs, browser, and generated-application smokes; reserve it for release-quality verification. `just medium` prints a reminder to run `just test-homebrew` when the Homebrew tap changes; it never installs a formula implicitly.

Use package-local gates for package-focused changes. If a package's `package.lock` is absent because its sibling dependencies have not yet been tagged, verify through the workspace overlay rather than weakening the manifest or checking in local-path locks.

The playground WASM embedded in `modelhike-cli` is about 5 MB and dominates CLI compile cost. For CLI-focused development, `just wasm-dev-on` replaces only that embedded WASM module with a small stub while keeping byte-identical backups and compatible generated tests; use `--wasm` or `MODELHIKE_WASM` when running the playground. `just regen playground` refreshes the real backup and reapplies the stub when the overlay is active. The equivalent `just wasm-dev on|off|restore|status` and `just overlay on|off|restore|status` commands accept optional roots. Always run `just wasm-dev-off` before release packaging or committing generated playground files; release packaging refuses to run while the overlay is active.

## Documentation site

`web/website-docs-markdoc/` is the dedicated Markdoc, SolidJS, and Bun documentation site, linked into the monorepo as a Git submodule. Cross-package guides live in `web/website-docs-markdoc/content/`. Reference routes render canonical Markdown directly from the package submodules under `src/`, so update reference material in the owning package.

Use Bun 1.5 or later. From `web/website-docs-markdoc/`, run `bun install --frozen-lockfile`, then `bun run build` to validate content and export the static site to `out/`. Use `bun run dev` for local preview. Keep `.build/`, `node_modules/`, and the static export out of Git.

Pages are static-first: `web/website-docs-markdoc/app/server.jsx` renders the document under `NoHydration`, injects pre-rendered Search and ModelLab islands with render IDs, and emits no page-wide hydration JSON. `web/website-docs-markdoc/app/enhance.js` handles tabs, copy buttons, copy-page, TOC scrollspy, and lazy island loading. Keep the static markup and island wrappers compatible when changing components. Fonts are self-hosted in `web/website-docs-markdoc/public/brand/` with their license notices; the build exports `sitemap.xml`, `robots.txt`, `llms.txt`, and `llms-full.txt` using `DOCS_ORIGIN` (default `https://docs.modelhike.com`).

After building the CLI with `just build-cli`, run `just docs smoke` to check the blueprint targets against the shared model at `web/website-docs-markdoc/public/examples/helpdesk.modelhike`. Use `just docs-smoke-build-apps` to install and compile the generated React and NestJS projects. Direct Bun invocations should use `bun run --cwd web/website-docs-markdoc <script>`.

Keep the core devtester example at `src/modelhike/devtester/examples/helpdesk.modelhike` and the `examples/helpdesk/helpdesk.modelhike` copies in `modelhike-cli` and `modelhike-blueprints` byte-identical to the docs example. The docs content check verifies these copies so each package can run its example from its own checkout.

Run `just docs smoke:model` after changing the modeling tutorial. The check reads its Markdoc code blocks and runs them through the CLI.

Run `just docs smoke:lab` after changing the model lab or playground assets. The docs export serves the canonical worker and embedded WASM from `web/website-docs-markdoc/out/lab-assets/`.

Run `just docs smoke:ui` after a build to exercise static-first output, lazy search, tabs, the lab editor/evidence/simulation/blueprint flow, Try-in-lab, and mobile layout in headless Chromium. Install browsers once with `bunx playwright install chromium webkit firefox`; set `SMOKE_UI_BROWSER=webkit` or `firefox` to run the same smoke in another engine. Run `just docs smoke:playground` after building the CLI to exercise the standalone playground’s generated-files tree, lazy file fetch, blueprint override, and binary metadata. Browser/docs harnesses remain JavaScript because they are ecosystem-bound; Blood devtools only orchestrates them with inherited output and propagated exit codes.

## Release and submodule notes

- `just lock-package <package>` generates and validates package locks during the release sequence. It must not produce locks containing local paths.
- `.gitmodules` uses relative URLs such as `../regex_builder.git` so submodule resolution follows the monorepo remote host/organization.
- `ecosystem/homebrew` is the `modelhike/homebrew-tap` submodule (relative URL `../homebrew-tap.git`). Update the formula in the tap repository, then commit the updated submodule pointer in the monorepo. `ecosystem/release/` and `ecosystem/windows/` are ordinary monorepo folders; keep their generated output (`release/dist/`, `release/.cache/`, `windows/winget/manifests/`) out of Git.
- Do not commit `.blood/`, `private/`, `bin/`, `artifacts/`, `out/`, `modelhike-output/`, `.DS_Store`, or other machine-specific output.

## Public-surface hygiene

This is a public open-source repository. Keep documentation and comments free of internal paths, machine-specific state, private product names, and references to non-public development artifacts. Review generated files after regeneration because they embed source text byte-for-byte.
