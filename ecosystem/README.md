# ModelHike ecosystem installers

This folder holds the install and test surfaces for developers who want to try
ModelHike without building the monorepo by hand. Each subfolder owns one
distribution channel; keep release versions and toolchain pins in sync with the
package repositories under `src/`.

## Contents

| Path | Purpose |
|---|---|
| [`homebrew/`](homebrew/README.md) | Homebrew tap formula for macOS arm64 and Linux (x86-64 and arm64) |
| [`windows/`](windows/README.md) | WinGet manifest templates and renderer for Windows x86-64 |
| [`release/`](release/README.md) | Release archive builder and asset/checksum contract |

## Repository layout

`homebrew/` is the `modelhike/homebrew-tap` repository, registered in the
monorepo as the `ecosystem/homebrew` Git submodule. Commit tap changes in that
repository, then bump the submodule pointer in the monorepo.

`release/` and `windows/` are ordinary folders in the monorepo. The release
builder is coupled to the monorepo tooling and package versions, and WinGet
manifests are submitted as pull requests to `microsoft/winget-pkgs` rather
than published from a ModelHike repository. Generated output stays out of Git:
`ecosystem/release/dist/`, `ecosystem/release/.cache/`, and
`ecosystem/windows/winget/manifests/`.

## Install paths

| Platform | Method | Notes |
|---|---|---|
| macOS 15+ arm64 | Homebrew | `ecosystem/homebrew` builds from source using the Blood toolchain pinned by the release |
| Linux x86-64 / arm64 | Homebrew on Linux | Uses the `llvm` formula for Clang |
| Windows 10/11 x86-64 | WinGet (`ModelHike.CLI`) | Uses a published release ZIP; no admin rights required |
| Any platform | Build from source | Follow the root [quickstart](../README.md) |

The Homebrew formula is usable today. WinGet needs a published
`modelhike-<version>-windows-x86_64.zip` release asset plus its SHA-256 so the
manifests can be rendered and submitted to winget-pkgs; until the first release
exists, Windows users can use WSL and the root quickstart or build an archive
locally with `just release-artifact`.

## Homebrew

```sh
brew tap modelhike/tap
brew trust modelhike/tap   # Homebrew 7 requires trusting third-party taps
brew install modelhike
```

The formula is maintained in `ecosystem/homebrew/Formula/modelhike.rb`. Test it
from a checkout with:

```sh
just test-homebrew
```

The Blood devtools command creates a throwaway tap, builds and installs the formula, runs
`brew test`, runs `modelhike devtester`, and cleans up. See
[`homebrew/README.md`](homebrew/README.md) for platform support and formula
maintenance.

## Windows

Once the `ModelHike.CLI` manifest is published to winget-pkgs:

```powershell
winget install --id ModelHike.CLI --exact
```

WinGet verifies the release ZIP checksum, extracts `modelhike.exe`, and adds
the `modelhike` command to PATH. The manifest templates and renderer live in
`ecosystem/windows/winget/`; see [`windows/README.md`](windows/README.md) for
local manifest testing, rendering from release checksums, and submitting to
winget-pkgs.

## Test the installed CLI

`modelhike devtester` is self-contained and exercises validation, explanation,
preflight, and generation over the embedded blueprints:

```sh
modelhike devtester
```

A quick stdin validation check that needs no repository files:

```sh
printf '===\nDemo #blueprint(web-react-app)\n====\n+ App\n\n=== App ===\n\nWidget\n======\n** id: ID\n* name: String\n' \
  | modelhike validate --input -
```

To test the HelpDesk example from a checkout, run:

```sh
modelhike validate --input web/website-docs-markdoc/public/examples/helpdesk.modelhike
modelhike preflight --input web/website-docs-markdoc/public/examples/helpdesk.modelhike
modelhike dry-run --input web/website-docs-markdoc/public/examples/helpdesk.modelhike --container HelpDesk
```

## Release artifacts

`just release-artifact` builds the CLI for the current platform
and writes the archive plus `SHA256SUMS.txt` into `ecosystem/release/dist/`.
On an Apple silicon Mac, `just release-pipeline` builds the macOS
arm64 archive natively and the Linux arm64/x86_64 archives in Apple containers
in one command. The WinGet manifests point at those archives from the GitHub
release for tag `v<version>`, where `<version>` comes from
`src/modelhike-cli/package.blood`. See [`release/README.md`](release/README.md)
for the asset names, checksum format, and publishing checklist.

## Maintenance notes

- Release versions come from `src/modelhike-cli/package.blood`; tags use the
  `v<version>` form.
- The Homebrew formula pins the `modelhike-cli` source archive; the build
  uses the Blood toolchain pinned by that source's `package.blood`. When
  cutting a release, update the archive pin, commit in
  `modelhike/homebrew-tap`, and commit the updated `ecosystem/homebrew`
  submodule pointer.
- The WinGet installer manifest pins the Windows ZIP SHA-256; render it from
  `SHA256SUMS.txt` after each release and never publish a manifest whose hash
  does not match the uploaded archive.
- Run `just test-homebrew` after changing the formula, and keep
  `brew style ecosystem/homebrew/Formula/modelhike.rb` clean.
