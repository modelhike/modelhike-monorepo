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

Package manifests use `.Git` dependencies on the canonical repositories so standalone consumers receive the same dependency graph. Blood 0.0.22 refuses external dependencies that shadow workspace members, so use the overlay for workspace commands:

```sh
scripts/workspace check
scripts/workspace lint
BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
scripts/workspace build modelhike_cli.main -o ../bin/modelhike

# run a package-directory workflow while still using workspace dependency resolution
scripts/workspace --in modelhike run modelhike.embedding.main
```

`scripts/workspace` backs up `src/*/package.blood`, temporarily rewrites sibling `.Git` dependencies to `.Path`, removes member-level `toolchain:` lines, runs the requested command from `src/`, and restores the manifests on exit. Do not edit package manifests while it is running. If interrupted, run `scripts/workspace restore` and inspect the result before continuing.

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

When running those generators inside this workspace, use the overlay or invoke them in a workspace-aware shell so local sibling dependencies resolve.

## Verification

Use the workspace gate for cross-package changes:

```sh
scripts/workspace check
scripts/workspace lint
BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
```

Use package-local gates for package-focused changes. If a package's `package.lock` is absent because its sibling dependencies have not yet been tagged, verify through the workspace overlay rather than weakening the manifest or checking in local-path locks.

## Documentation site

`web/website-docs-markdoc/` is the dedicated Markdoc, SolidJS, and Bun documentation site, linked into the monorepo as a Git submodule. Cross-package guides live in `web/website-docs-markdoc/content/`. Reference routes render canonical Markdown directly from the package submodules under `src/`, so update reference material in the owning package.

Use Bun 1.5 or later. From `web/website-docs-markdoc/`, run `bun install --frozen-lockfile`, then `bun run build` to validate content and export the static site to `out/`. Use `bun run dev` for local preview. Keep `.build/`, `node_modules/`, and the static export out of Git.

Pages are static-first: `web/website-docs-markdoc/app/server.jsx` renders the document under `NoHydration`, injects pre-rendered Search and ModelLab islands with render IDs, and emits no page-wide hydration JSON. `web/website-docs-markdoc/app/enhance.js` handles tabs, copy buttons, copy-page, TOC scrollspy, and lazy island loading. Keep the static markup and island wrappers compatible when changing components. Fonts are self-hosted in `web/website-docs-markdoc/public/brand/` with their license notices; the build exports `sitemap.xml`, `robots.txt`, `llms.txt`, and `llms-full.txt` using `DOCS_ORIGIN` (default `https://docs.modelhike.com`).

After building the CLI, run `bun --cwd web/website-docs-markdoc run smoke` to check the three HelpDesk targets against the shared model at `web/website-docs-markdoc/public/examples/helpdesk.modelhike`. Add `-- --build-apps` to install and compile the generated React and NestJS projects.

Keep the core devtester example at `src/modelhike/devtester/examples/helpdesk.modelhike` and the `examples/helpdesk/helpdesk.modelhike` copies in `modelhike-cli` and `modelhike-blueprints` byte-identical to the docs example. The docs content check verifies these copies so each package can run its example from its own checkout.

Run `bun --cwd web/website-docs-markdoc run smoke:model` after changing the modeling tutorial. The check reads its Markdoc code blocks and runs them through the CLI.

Run `bun --cwd web/website-docs-markdoc run smoke:lab` after changing the model lab or playground assets. The docs export serves the canonical worker and embedded WASM from `web/website-docs-markdoc/out/lab-assets/`.

Run `bun --cwd web/website-docs-markdoc run smoke:ui` after a build to exercise static-first output, lazy search, tabs, the lab editor/evidence/simulation/blueprint flow, Try-in-lab, and mobile layout in headless Chromium. Install browsers once with `bunx playwright install chromium webkit firefox`; set `SMOKE_UI_BROWSER=webkit` or `firefox` to run the same smoke in another engine. Run `bun --cwd web/website-docs-markdoc run smoke:playground` after building the CLI to exercise the standalone playground’s generated-files tree, lazy file fetch, blueprint override, and binary metadata.

## Release and submodule notes

- `scripts/lock-package.sh <package>` generates and validates package locks during the release sequence. It must not produce locks containing local paths.
- `.gitmodules` uses relative URLs such as `../regex_builder.git` so submodule resolution follows the monorepo remote host/organization.
- Do not commit `.blood/`, `private/`, `bin/`, `artifacts/`, `out/`, `modelhike-output/`, `.DS_Store`, or other machine-specific output.

## Public-surface hygiene

This is a public open-source repository. Keep documentation and comments free of internal paths, machine-specific state, private product names, and references to non-public development artifacts. Review generated files after regeneration because they embed source text byte-for-byte.
