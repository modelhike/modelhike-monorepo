# ModelHike

ModelHike is a deterministic model-driven code-generation toolchain. Plain-text `.modelhike` files describe architecture, data models, APIs, workflows, rules, and generation configuration; blueprints compile those models into deterministic project scaffolding, documentation, and other artifacts.

This repository is the integration monorepo for the canonical ModelHike packages. Each package is also published as an independent repository and can be consumed directly with Blood.

## Repositories

| Repository | Package | Responsibility |
|---|---|---|
| [`modelhike/regex_builder`](https://github.com/modelhike/regex_builder) | `regex_builder` | Declarative regular-expression builder for Blood |
| [`modelhike/modelhike`](https://github.com/modelhike/modelhike) | `modelhike` | Core DSL parser, model space, rendering pipeline, semantics, and verification |
| [`modelhike/modelhike-blueprints`](https://github.com/modelhike/modelhike-blueprints) | `modelhike_blueprints` | Official embedded blueprint collection and offline WASM playground bridge/UI |
| [`modelhike/modelhike-cli`](https://github.com/modelhike/modelhike-cli) | `modelhike_cli` | Non-interactive CLI, reusable automation engine, devtester, and localhost WASM playground server |
| [`modelhike/website-docs-markdoc`](https://github.com/modelhike/website-docs-markdoc) | documentation | Markdoc, SolidJS, and Bun documentation website and browser model lab |
| [`modelhike/website-docs`](https://github.com/modelhike/website-docs) | documentation export | Generated static documentation export deployed to `docs.modelhike.com` |
| [`modelhike/website`](https://github.com/modelhike/website) | website | Static, dependency-free website for `modelhike.com` |
| [`modelhike/homebrew-tap`](https://github.com/modelhike/homebrew-tap) | Homebrew tap | Homebrew formula for macOS and Linux installs |
| [`modelhike/modelhike-monorepo`](https://github.com/modelhike/modelhike-monorepo) | workspace | Integration workspace and cross-package development environment |

## Prerequisites

- Blood (the package manifest pins the exact toolchain; Blood selects it automatically)
- Clang 16 or newer
- `just` 1.58.0 for the repository command catalog
- A POSIX shell and standard POSIX utilities on macOS 15+ arm64, Linux x86-64-v3, Linux arm64, or Windows with WSL for workspace locking and `just` recipe execution
- Node.js 20 or newer for tests that execute the JavaScript conformance harness
- Bun 1.5 or newer for the documentation site
- Python 3 for the local marketing-site preview (`just website serve`)

Blood's native Windows compiler is experimental. See the [Blood repository](https://github.com/anomalyco/blood) and the [Windows setup guide](web/website-docs-markdoc/content/windows.mdoc).

## Workspace layout

```text
workspace.blood          # tooling workspace: tools + repokit
justfile
repokit/                 # reusable zero-dependency repository maintenance DSL
tools/                   # ModelHike-specific orchestration (devtools)
src/
├── workspace.blood
├── package.lock
├── blood-lint.json
├── regex_builder/
├── modelhike/
├── modelhike-blueprints/
└── modelhike-cli/
web/
├── website/             # modelhike/website submodule
├── website-docs/        # modelhike/website-docs submodule (generated export)
└── website-docs-markdoc/ # modelhike/website-docs-markdoc submodule
ecosystem/
├── homebrew/            # modelhike/homebrew-tap submodule
├── release/             # release archive builder and asset contract
└── windows/             # WinGet manifest templates
```

The directories under `src/` are the canonical package repositories, registered in the published monorepo as Git submodules. The documentation site, its generated static export, and the marketing website are also dedicated repositories, registered at `web/website-docs-markdoc`, `web/website-docs`, and `web/website`. The Homebrew tap is registered at `ecosystem/homebrew`; the release and Windows installer templates under `ecosystem/` stay in the monorepo. See [`ecosystem/README.md`](ecosystem/README.md).

## Why the workspace overlay exists

Package manifests use canonical Git dependency URLs, for example `github:modelhike/modelhike@vX.Y.Z`, so every package works standalone. Blood intentionally refuses an external Git dependency when it has the same name as a local workspace member. The Blood tooling workspace at the repository root contains two packages: `repokit/` (the reusable zero-dependency helpers) and `tools/` (ModelHike-specific commands, which depends on `repokit` through the root `workspace.blood`). The tooling applies a development overlay for monorepo commands:

1. It backs up each member manifest.
2. It rewrites sibling Git dependencies to local `.Path` dependencies.
3. It removes member-level `toolchain:` lines because Blood workspace pins belong in `workspace.blood`.
4. It runs the requested Blood command from `src/`.
5. It restores every manifest byte-for-byte when the command exits, and recovers byte-for-byte after interrupted runs.

Most commands apply the overlay only for one invocation. For a long editing session, `just overlay-on` applies it once, after which raw `blood` commands can be run directly; use `just overlay-off` when finished. Do not edit `src/*/package.blood` while an overlay is active. If a run is interrupted before cleanup, restore with:

```sh
just overlay-restore
```

## Quick start

Run the workspace verification gate and build the CLI:

```sh
just gate
just build-cli
```

Useful development loops are exposed by the self-documenting `justfile`:

```sh
just --list          # every repository command
just fast-core       # focused core test loop
just fast-cli        # focused CLI test loop
just medium          # tests affected by current Git changes
just regen all       # regenerate embedded DSL, blueprint, and playground assets
just markdocs-verify # MarkDocs build plus non-browser smokes
just markdocs-publish # build and sync the docs export into web/website-docs
just website         # validate marketing-site pages, links, and sitemap targets
just website serve   # preview the marketing site on localhost:4000
```

For a raw workspace Blood command, use `just workspace ...`; for example `just workspace --in modelhike run modelhike.embedding.main`.

Try the HelpDesk example used throughout the documentation.

```sh
bin/modelhike validate --input web/website-docs-markdoc/public/examples/helpdesk.modelhike
bin/modelhike explain --input web/website-docs-markdoc/public/examples/helpdesk.modelhike
bin/modelhike inspect Ticket --input web/website-docs-markdoc/public/examples/helpdesk.modelhike
bin/modelhike preflight --input web/website-docs-markdoc/public/examples/helpdesk.modelhike
bin/modelhike dry-run --input web/website-docs-markdoc/public/examples/helpdesk.modelhike --container HelpDesk
```

See the [HelpDesk quickstart](web/website-docs-markdoc/content/quickstart.mdoc) for the complete workflow and the [CLI reference](https://github.com/modelhike/modelhike-cli/blob/main/docs/cli-reference.md) for command options.

## Using packages standalone

Substitute the current release tag for `vX.Y.Z` in the examples below.

`regex_builder` has no special authority requirements:

```sh
blood pkg add github:modelhike/regex_builder@vX.Y.Z
```

`modelhike` uses environment, filesystem, process, and host FFI capabilities, so Blood requires explicit authority approval. The playground WASM ABI (`pg_api_version` and `pg_run`) is exported by `modelhike-blueprints`, not by the core package:

```sh
blood pkg add github:modelhike/modelhike@vX.Y.Z --caps=Env,Fs,Process --allow-ffi
```

The blueprint and CLI repositories use hyphens in their repository names but underscores in their Blood package names, and their dependency chains require root `Grant` entries. Use the complete manifest snippets in the package guides rather than copying a bare add command:

- [`modelhike` Blood guide](https://github.com/modelhike/modelhike/blob/main/docs/using-with-blood.md)
- [`modelhike-blueprints` README](https://github.com/modelhike/modelhike-blueprints/blob/main/README.md)
- [`modelhike-cli` Blood guide](https://github.com/modelhike/modelhike-cli/blob/main/docs/using-with-blood.md)

After declaring dependencies and grants, run `blood pkg lock`.

## Generated assets

Blood has no compile-time filesystem access, so DSL schemas, blueprint resources, playground web assets, verification fixtures, and the playground WASM binary are embedded by generator tools and committed with digest-pinning tests. Do not hand-edit generated files. Run `just regen dsl`, `just regen blueprints`, `just regen playground`, or `just regen all`; the generators compare bytes before writing and use input fingerprints to skip unchanged work. Regeneration commands are also documented in each package's `AGENTS.md` and `CONTRIBUTING.md`.

The 5 MB embedded playground WASM dominates ordinary CLI compile cost. During CLI-focused development, `just wasm-dev-on` replaces only that generated embedded blob with a small development stub while keeping byte-identical backups; pass `--wasm` or set `MODELHIKE_WASM` when running the playground. Run `just wasm-dev-off` before release packaging or committing generated playground assets.

## Release preparation sequence

The package locks that depend on sibling Git repositories contain commit hashes, so they are generated after those dependency repositories have commits and tags. `regex_builder` versions independently of the ModelHike packages, so it takes its own tag (for example `v0.3.0`) while `modelhike`, `modelhike-blueprints`, and `modelhike-cli` share the release tag (for example `v0.6.0`). The intended maintainer sequence is:

1. Bump the package version in `src/regex_builder/package.blood`; commit, tag `src/regex_builder` with its own version tag, and push `main` and the tag (or use a local `BLOOD_GIT` wrapper for pre-push verification).
2. Point `src/modelhike`'s sibling dependency at the new `regex_builder` tag and bump its package version; run `just lock-package modelhike`; commit the manifest and lock, tag as `vX.Y.Z`, and push before locking downstream packages.
3. Do the same in `src/modelhike-blueprints`: update its `modelhike` dependency tag and package version, run `just lock-package modelhike-blueprints`, commit, tag as `vX.Y.Z`, and push before locking the CLI.
4. Do the same in `src/modelhike-cli` for both sibling dependency tags; run `just lock-package modelhike-cli`; commit, tag as `vX.Y.Z`, and push.
5. Stage the updated submodule gitlinks in this monorepo, commit, tag the monorepo as `vX.Y.Z`, and push `modelhike-monorepo`.

Tag commits must contain the updated sibling dependency tags: a downstream package can only be locked after its upstream tags are pushed, and cutting a tag before committing the dependency bump leaves the tagged manifest pointing at the previous release.

`just lock-package <package>` verifies that generated locks use canonical GitHub URLs, rejects locks containing local paths, and checks that every sibling dependency pins the `v`-prefixed tag declared for it in the package manifest, so the tooling needs no per-release edits. For pre-push verification, Blood can use a local `BLOOD_GIT` wrapper that maps the canonical GitHub URLs to local repositories while preserving the canonical mirror identity expected by Blood's anti-rewrite checks; such a wrapper is a local development tool and is intentionally not committed.

## Documentation

- [ModelHike documentation site](web/website-docs-markdoc/README.md) for the quickstart, guides, and package references. The site uses Markdoc and can be built locally; its generated static export lives in the `web/website-docs` submodule and is refreshed with `just markdocs publish`.
- [ModelHike marketing website](web/website/README.md) for the static `modelhike.com` site. Run `just website` to validate it or `just website serve` to preview it locally.
- Core package: [`modelhike` README](https://github.com/modelhike/modelhike/blob/main/README.md)
- Blueprints: [`modelhike-blueprints` README](https://github.com/modelhike/modelhike-blueprints/blob/main/README.md)
- CLI: [`modelhike-cli` README](https://github.com/modelhike/modelhike-cli/blob/main/README.md)
- Regex builder: [`regex_builder` README](https://github.com/modelhike/regex_builder/blob/main/README.md)
- Security policy: [`SECURITY.md`](.github/SECURITY.md)
- Contribution guide: [`CONTRIBUTING.md`](.github/CONTRIBUTING.md)
- Code of conduct: [`CODE_OF_CONDUCT.md`](.github/CODE_OF_CONDUCT.md)
- Credits and third-party attribution: [`CREDITS.md`](CREDITS.md)

## License

ModelHike is licensed under the [MIT License](LICENSE).
