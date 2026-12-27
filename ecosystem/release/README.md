# Release artifacts

`just release-artifact` packages the `modelhike` CLI for the current platform and
updates the release checksum file. Installers consume these assets from the
`modelhike/modelhike-monorepo` GitHub releases.

## Asset contract

Artifacts are published on the `modelhike/modelhike-monorepo` release for tag
`v<version>`, where `<version>` matches `src/modelhike-cli/package.blood`:

| Platform | Asset |
|---|---|
| macOS 15+ arm64 | `modelhike-<version>-macos-arm64.tar.gz` |
| Linux x86-64 | `modelhike-<version>-linux-x86_64.tar.gz` |
| Linux arm64 | `modelhike-<version>-linux-arm64.tar.gz` |
| Windows x86-64 | `modelhike-<version>-windows-x86_64.zip` |
| Checksums | `SHA256SUMS.txt` |

Each archive contains the executable (`modelhike`, or `modelhike.exe` on
Windows) and `LICENSE` at its root. `SHA256SUMS.txt` uses the standard
`<sha256>  <filename>` format, one line per archive, so it works with
`shasum -a 256 -c` and `sha256sum -c`.

## Build an artifact

Run on the target platform (or in a native CI matrix job for that platform):

```sh
just release-artifact
```

The Blood devtools implementation reads the version from
`src/modelhike-cli/package.blood`, builds `modelhike_cli.main` in release mode
through the workspace overlay, writes the archive to
`ecosystem/release/dist/`, and updates `ecosystem/release/dist/SHA256SUMS.txt`
in place. It also refreshes the ignored workspace `src/package.lock` so Blood
can resolve its first-party packages. Pass `--out DIR` (for example
`just release-artifact --out /tmp/artifacts`) to write somewhere else. Existing
checksum lines for other platforms are preserved, so artifacts can be built on
separate machines and merged by copying the `SHA256SUMS.txt` lines together.
Archive timestamps, uid/gid, and gzip metadata are normalized so identical
binary contents produce byte-identical `tar.gz` archives.

Blood needs the target platform's native SDK/sysroot to link an executable, so
build natively rather than cross-compiling. Building the Windows archive
requires Blood 0.0.22's experimental native Windows compiler under Git Bash;
the packager uses `zip` when available and otherwise falls back to PowerShell
`Compress-Archive`.

## Local pipeline (macOS + Linux)

On an Apple silicon Mac running macOS 26 or later, `just release-pipeline` builds
the macOS arm64 archive natively and the Linux arm64 and x86_64 archives inside
Apple containers:

```sh
just release-pipeline
just release-pipeline --verify
```

The pipeline:

1. Installs Apple's `container` CLI with Homebrew when it is missing, starts
   the container service (the first start downloads the default Linux kernel),
   and installs Rosetta when the Linux x86_64 build needs it.
2. Caches the pinned Blood 0.0.22 toolchains under
   `ecosystem/release/.cache/blood-0.0.22/` and verifies their SHA-256 digests.
3. Runs the release-artifact builder on the host for macOS arm64.
4. Runs the release-artifact builder inside `ubuntu:24.04` containers for Linux arm64
   (native) and Linux x86_64 (Rosetta translation). Each container copies the
   source tree to a scratch workspace, so the host working tree is not modified
   by the Linux builds.
5. Writes the archives and merged `SHA256SUMS.txt` to
   `ecosystem/release/dist/` (or `--out DIR`).

`--verify` runs `modelhike devtester` on each built binary, including the Linux
binaries inside their containers. `--skip-macos` builds only the Linux archives.
The Linux archives are built on Ubuntu 24.04 and therefore require glibc 2.39 or
newer at runtime. The x86_64 container runs under Rosetta, so it is slower than
the arm64 build.

## Publish a release

1. Follow the release preparation sequence in the root `README.md` and push the
   `v<version>` tags and monorepo tag.
2. On each supported build host, check out the monorepo at the release tag and
   run `just release-artifact`.
3. Merge the resulting `SHA256SUMS.txt` files into one file containing all
   platform lines.
4. Create the GitHub release for `v<version>` on `modelhike/modelhike-monorepo`
   and upload the four archives plus `SHA256SUMS.txt`.
5. Update the Homebrew formula pins if the release changes the source tag or the
   Blood toolchain, then run `just test-homebrew`.
6. Render the WinGet manifests from the release checksums with
   `just render-winget --checksums <SHA256SUMS.txt>`,
   validate them with `winget validate`, and submit the version folder to
   `microsoft/winget-pkgs`.

## Consumers

- `ecosystem/windows/winget/` renders multi-file `ModelHike.CLI` manifests from
  the Windows ZIP checksum. WinGet downloads and verifies that archive, then
  exposes the portable `modelhike.exe` command.
- `ecosystem/homebrew/Formula/modelhike.rb` currently builds from the tagged
  `modelhike-cli` source archive and does not consume these artifacts. Binary
  bottles can be added later if the tap needs faster installs.
