# Contributing to ModelHike

Thank you for helping improve ModelHike.

This repository is the integration monorepo for the canonical package repositories under `src/`. Package-specific contribution rules live in each package repository:

- [`regex_builder` contributing guide](https://github.com/modelhike/regex_builder/blob/main/.github/CONTRIBUTING.md)
- [`modelhike` contributing guide](https://github.com/modelhike/modelhike/blob/main/.github/CONTRIBUTING.md)
- [`modelhike-blueprints` contributing guide](https://github.com/modelhike/modelhike-blueprints/blob/main/.github/CONTRIBUTING.md)
- [`modelhike-cli` contributing guide](https://github.com/modelhike/modelhike-cli/blob/main/.github/CONTRIBUTING.md)

## Workspace development

The package manifests intentionally use canonical Git dependency URLs so each package repository works standalone. Blood 0.0.22 does not resolve external Git dependencies that shadow local workspace members, so local workspace commands use the development overlay:

```sh
scripts/workspace check
scripts/workspace lint
BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
```

The overlay temporarily rewrites sibling Git dependencies to local path dependencies and restores every manifest when the command exits. Do not edit `src/*/package.blood` while an overlay command is running. If a command is interrupted, run:

```sh
scripts/workspace restore
```

## Expectations

- Keep package repositories buildable and consumable standalone.
- Keep generated embedding files synchronized with their source assets.
- Do not commit secrets, local absolute paths, generated caches, or machine-specific output.
- By contributing, you agree that your contributions are provided under the repository's MIT license.
