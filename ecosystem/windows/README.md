# Windows

Windows 10/11 x86-64 users install the ModelHike CLI with WinGet. The package
uses the published `modelhike-<version>-windows-x86_64.zip` release asset and
exposes the `modelhike` command.

## Install with WinGet

WinGet ships with Windows 10 1809+ and Windows 11. Once the `ModelHike.CLI`
manifest is published to winget-pkgs:

```powershell
winget install --id ModelHike.CLI --exact
```

WinGet downloads the ZIP, verifies its SHA-256, extracts `modelhike.exe`, and
adds the `modelhike` command to PATH. No administrator rights or Blood
toolchain are needed at runtime.

Verify the CLI:

```powershell
modelhike help
modelhike devtester
```

The CLI has no `--version` flag; `winget list --id ModelHike.CLI` reports the
installed package version.

## Current release status

The WinGet manifests pin the Windows release archive and its SHA-256, so they
are rendered from the published release checksum rather than committed with a
placeholder. Until the first Windows release is published and the manifest is
merged into winget-pkgs, use WSL and the root quickstart, or test a locally
built archive with a local manifest as described below.

## Test manifests locally

Build the Windows archive and checksum file with
`just release-artifact` on Windows x86-64 under Git Bash (or
point at a published archive). Then render the multi-file manifests:

```sh
just render-winget
```

The devtools command reads the version from `src/modelhike-cli/package.blood` and the
`modelhike-<version>-windows-x86_64.zip` hash from
`ecosystem/release/dist/SHA256SUMS.txt`. Use `--archive PATH` to hash a local
ZIP, `--sha256 HEX` to supply the digest directly, or `--out DIR` to choose the
output directory. By default it writes the winget-pkgs folder layout:

```text
ecosystem/windows/winget/manifests/m/ModelHike/CLI/<version>/
├── ModelHike.CLI.yaml
├── ModelHike.CLI.installer.yaml
└── ModelHike.CLI.locale.en-US.yaml
```

The generated `manifests/` directory is gitignored; copy the version folder to a
`winget-pkgs` fork when submitting.

On Windows, validate and test the manifest directory:

```powershell
winget validate --manifest .\ecosystem\windows\winget\manifests\m\ModelHike\CLI\0.2.0
winget settings --enable LocalManifestFiles   # once, elevated
winget install --manifest .\ecosystem\windows\winget\manifests\m\ModelHike\CLI\0.2.0
```

Uninstall with `winget uninstall --id ModelHike.CLI --exact`.

## Publish to winget-pkgs

The manifest templates live in `ecosystem/windows/winget/templates/` and target
schema `1.28.0`. After a release:

1. Render the manifests from the release checksums:
   `just render-winget --checksums <SHA256SUMS.txt>`.
2. Copy `ecosystem/windows/winget/manifests/m/ModelHike/CLI/<version>/` into a
   fork of `microsoft/winget-pkgs` at the same path.
3. Open a PR titled `New package: ModelHike.CLI version <version>` (or
   `Update: ModelHike.CLI to <version>`).
4. For later releases, `wingetcreate update ModelHike.CLI --version <version> --urls <zip-url> --submit --token <pat>`
   can update the existing manifest instead.

The installer checksum must match the uploaded ZIP exactly, so regenerate the
manifests whenever the release asset changes.

Blood 0.0.25's native Windows compiler is experimental; see the
[Windows setup guide](../../web/website-docs-markdoc/content/windows.mdoc) for the supported WSL
build workflow.
