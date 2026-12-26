# ModelHike

ModelHike is a deterministic model-driven code-generation toolchain. Plain-text `.modelhike` files describe architecture, data models, APIs, workflows, rules, and generation configuration; blueprints compile those models into deterministic project scaffolding, documentation, and other artifacts.

This repository is the integration monorepo for the canonical ModelHike packages. Each package is also published as an independent repository and can be consumed directly with Blood.

## Repositories

| Repository | Package | Responsibility |
|---|---|---|
| [`modelhike/regex_builder`](https://github.com/modelhike/regex_builder) | `regex_builder` | Declarative regular-expression builder for Blood |
| [`modelhike/modelhike`](https://github.com/modelhike/modelhike) | `modelhike` | Core DSL parser, model space, rendering pipeline, semantics, verification, and WASM playground core |
| [`modelhike/modelhike-blueprints`](https://github.com/modelhike/modelhike-blueprints) | `modelhike_blueprints` | Official embedded blueprint collection |
| [`modelhike/modelhike-cli`](https://github.com/modelhike/modelhike-cli) | `modelhike_cli` | Non-interactive CLI, reusable automation engine, devtester, and localhost WASM playground server |
| [`modelhike/modelhike-monorepo`](https://github.com/modelhike/modelhike-monorepo) | workspace | Integration workspace and cross-package development environment |

## Prerequisites

- Blood 0.0.22
- Clang 16 or newer
- macOS 15+ arm64, Linux x86-64-v3, or Linux arm64
- Node.js 20 or newer for tests that execute the JavaScript conformance harness

## Workspace layout

```text
src/
├── workspace.blood
├── package.lock
├── blood-lint.json
├── regex_builder/
├── modelhike/
├── modelhike-blueprints/
└── modelhike-cli/
```

The directories under `src/` are the canonical package repositories, registered in the published monorepo as Git submodules at their `v0.2.0` tags.

## Why the workspace overlay exists

Package manifests use canonical Git dependency URLs, for example `github:modelhike/modelhike@v0.2.0`, so every package works standalone. Blood 0.0.22 intentionally refuses an external Git dependency when it has the same name as a local workspace member. The `scripts/workspace` helper is therefore used for monorepo development:

1. It backs up each member manifest.
2. It temporarily rewrites sibling Git dependencies to local `.Path` dependencies.
3. It removes member-level `toolchain:` lines because Blood workspace pins belong in `workspace.blood`.
4. It runs the requested Blood command from `src/`.
5. It restores every manifest byte-for-byte when the command exits, including after most interruptions.

Do not edit `src/*/package.blood` while an overlay command is active. If a run is interrupted before cleanup, restore with:

```sh
scripts/workspace restore
```

## Quick start

Run the workspace verification gate:

```sh
scripts/workspace check
scripts/workspace lint
BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
```

Build the CLI:

```sh
mkdir -p bin
scripts/workspace build modelhike_cli.main -o ../bin/modelhike

# run a package-directory workflow while still using workspace dependency resolution
scripts/workspace --in modelhike run modelhike.embedding.main
```

Try the included shop example:

```sh
bin/modelhike validate --input src/modelhike-cli/examples/shop
bin/modelhike explain --input src/modelhike-cli/examples/shop
bin/modelhike inspect Customer --input src/modelhike-cli/examples/shop
bin/modelhike preflight --input src/modelhike-cli/examples/shop
bin/modelhike dry-run --input src/modelhike-cli/examples/shop --container APIs
```

See [`modelhike-cli` README](https://github.com/modelhike/modelhike-cli/blob/main/README.md) for the complete CLI quick start and [CLI reference](https://github.com/modelhike/modelhike-cli/blob/main/docs/cli-reference.md) for the command reference.

## Using packages standalone

`regex_builder` has no special authority requirements:

```sh
blood pkg add github:modelhike/regex_builder@v0.2.0
```

`modelhike` exports the playground WASM ABI (`pg_api_version` and `pg_run`) and its host boundary uses environment, filesystem, and process capabilities, so Blood requires explicit authority approval:

```sh
blood pkg add github:modelhike/modelhike@v0.2.0 --caps=Env,Fs,Process --allow-ffi --allow-callback pg_api_version --allow-callback pg_run
```

The blueprint and CLI repositories use hyphens in their repository names but underscores in their Blood package names, and their dependency chains require root `Grant` entries. Use the complete manifest snippets in the package guides rather than copying a bare add command:

- [`modelhike` Blood guide](https://github.com/modelhike/modelhike/blob/main/docs/using-with-blood.md)
- [`modelhike-blueprints` README](https://github.com/modelhike/modelhike-blueprints/blob/main/README.md)
- [`modelhike-cli` Blood guide](https://github.com/modelhike/modelhike-cli/blob/main/docs/using-with-blood.md)

After declaring dependencies and grants, run `blood pkg lock`.

## Generated assets

Blood has no compile-time filesystem access, so DSL schemas, blueprint resources, playground web assets, verification fixtures, and the playground WASM binary are embedded by generator tools and committed with digest-pinning tests. Do not hand-edit generated files. Regeneration commands are documented in each package's `AGENTS.md` and `CONTRIBUTING.md`.

## Release preparation sequence

The package locks that depend on sibling Git repositories contain commit hashes, so they are generated after those dependency repositories have commits and tags. The intended maintainer sequence is:

1. Bump the package version in `src/regex_builder/package.blood`; commit, tag `src/regex_builder` as `v0.2.0`, and push `main` and the tag (or use a local `BLOOD_GIT` wrapper for pre-push verification).
2. Point `src/modelhike`'s sibling dependency at the new tag and bump its package version; run `scripts/lock-package.sh modelhike`; commit the manifest and lock, tag as `v0.2.0`, and push before locking downstream packages.
3. Do the same in `src/modelhike-blueprints`: update its `modelhike` dependency tag and package version, run `scripts/lock-package.sh modelhike-blueprints`, commit, tag as `v0.2.0`, and push before locking the CLI.
4. Do the same in `src/modelhike-cli` for both sibling dependency tags; run `scripts/lock-package.sh modelhike-cli`; commit, tag as `v0.2.0`, and push.
5. Stage the updated submodule gitlinks in this monorepo, commit, tag the monorepo as `v0.2.0`, and push `modelhike-monorepo`.

Tag commits must contain the updated sibling dependency tags: a downstream package can only be locked after its upstream tags are pushed, and cutting a tag before committing the dependency bump leaves the tagged manifest pointing at the previous release. `scripts/setup-submodules.sh` performs the one-time initial submodule registration and is not part of per-release updates.

`scripts/lock-package.sh` verifies that generated locks use canonical GitHub URLs and the release tag (currently `refs/tags/v0.2.0`; update the pin in the script when the release tag changes), and rejects locks containing local paths. For pre-push verification, Blood can use a local `BLOOD_GIT` wrapper that maps the canonical GitHub URLs to local repositories while preserving the canonical mirror identity expected by Blood's anti-rewrite checks; such a wrapper is a local development tool and is intentionally not committed.

## Documentation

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
