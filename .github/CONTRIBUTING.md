# Contributing to ModelHike

Thank you for helping improve ModelHike.

This repository is the integration monorepo for the canonical package repositories under `src/`. Package-specific contribution rules live in each package repository:

- [`regex_builder` contributing guide](https://github.com/modelhike/regex_builder/blob/main/.github/CONTRIBUTING.md)
- [`modelhike` contributing guide](https://github.com/modelhike/modelhike/blob/main/.github/CONTRIBUTING.md)
- [`modelhike-blueprints` contributing guide](https://github.com/modelhike/modelhike-blueprints/blob/main/.github/CONTRIBUTING.md)
- [`modelhike-cli` contributing guide](https://github.com/modelhike/modelhike-cli/blob/main/.github/CONTRIBUTING.md)

## Workspace development

The package manifests intentionally use canonical Git dependency URLs so each package repository works standalone. Blood 0.0.25 does not resolve external Git dependencies that shadow local workspace members, so local workspace commands use the development overlay:

```sh
just check
just lint
just test-no-cache
# or all three:
just gate
```

The Blood tooling packages in `tools/` (package `devtools`) and `repokit/` temporarily rewrite sibling Git dependencies to local path dependencies and restore every manifest byte-for-byte when the command exits. The `justfile` is the self-documenting command catalog (`just --list`, using `just` 1.58.0). Do not edit `src/*/package.blood` while an overlay command or persistent overlay is active. If a command is interrupted, run:

```sh
just overlay-restore
```

## Expectations

- Keep package repositories buildable and consumable standalone.
- Keep generated embedding files synchronized with their source assets.
- Do not commit secrets, local absolute paths, generated caches, or machine-specific output.
- By contributing, you agree that your contributions are provided under the repository's MIT license.
