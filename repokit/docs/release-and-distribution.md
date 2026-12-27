# Release and distribution

`repokit` owns the deterministic mechanics behind release packaging and package-manager distribution while leaving product names, versions, templates, and guards to the host repository.

- `TargetPlatform` and `ArchiveFormat` model release targets.
- `ReleaseArtifact` packages a staged executable and updates `SHA256SUMS.txt`.
- `ArtifactDigest` resolves installer hashes with a fixed precedence.
- `ChecksumFile` reads and deterministically merges checksum files.
- `ContainerRuntime` and `LinuxContainerBuilder` build Linux artifacts inside Apple container.
- `ManifestTemplateSet`, `WinGetOptions`, and `WinGetManifestSet` render release manifests.
- `HomebrewTap` exercises a formula in a disposable local tap.

## `TargetPlatform` and `ArchiveFormat`

```blood
@derive(Copy, Eq, Show)
pub enum ArchiveFormat {
    TarGz,
    Zip,
}

pub struct TargetPlatform {
    pub platform: str,
    pub format: ArchiveFormat,
    pub executable_suffix: str,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `ArchiveFormat.extension` | `(format: ArchiveFormat) -> str` | `"tar.gz"` or `"zip"` |
| `TargetPlatform.named` | `(platform: str, format: ArchiveFormat, executable_suffix: str) -> TargetPlatform` | Project-defined target |
| `TargetPlatform.for_host` | `(os_name: str, arch_name: str) -> Option<TargetPlatform>` | Maps common host names |
| `TargetPlatform.detect_host` | `(repository: Repository) -> Option<TargetPlatform> needs { ProcessEnv } fails { std.sys.IoError }` | Detects the current host |
| `TargetPlatform.executable_name` | `(target, product: str) -> str` | `<product><executable_suffix>` |
| `TargetPlatform.archive_name` | `(target, product: str, version: str) -> str` | `<product>-<version>-<platform>.<ext>` |
| `TargetPlatform.tar_ownership_args` | `(target) -> Vec<str>` | Platform tar ownership flags |

### Host mappings

`TargetPlatform.for_host(os_name, arch_name)` trims inputs and recognizes:

| OS | Architecture | Platform | Format | Suffix |
|---|---|---|---|---|
| `Darwin` or `macOS` | `arm64` or `aarch64` | `macos-arm64` | `.TarGz` | `""` |
| `Linux` | `x86_64`, `amd64`, `AMD64` | `linux-x86_64` | `.TarGz` | `""` |
| `Linux` | `aarch64`, `arm64`, `ARM64` | `linux-arm64` | `.TarGz` | `""` |
| `MINGW*`, `MSYS*`, `CYGWIN*`, or `Windows_NT` | `x86_64`, `amd64`, `AMD64` | `windows-x86_64` | `.Zip` | `".exe"` |

`detect_host(repository)` reads `OS` and `PROCESSOR_ARCHITECTURE` from the environment when non-empty, otherwise runs `uname -s` and `uname -m` in `repository.root`.

### Tar ownership flags

`tar_ownership_args(platform)`:

- `macos-arm64` (bsdtar): `["--uid", "0", "--gid", "0", "--numeric-owner"]`
- everything else (GNU tar): `["--owner", "0", "--group", "0", "--numeric-owner"]`

## `ReleaseArtifact`

```blood
pub struct ReleaseArtifact {
    pub repository: Repository,
    pub product: str,
    pub version: str,
    pub platform: TargetPlatform,
    pub staging_dir: str,
    pub output_dir: str,
    pub license_source: str,
    pub checksum_file: str,
}

pub struct ReleaseArtifactResult {
    pub code: u8,
    pub archive_path: str,
    pub checksum_file: str,
    pub sha256: str,
    pub message: str,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `ReleaseArtifact.binary_path` | `(artifact) -> str` | `<staging_dir>/<platform.executable_name(product)>` |
| `ReleaseArtifact.license_path` | `(artifact) -> str` | `<staging_dir>/LICENSE` |
| `ReleaseArtifact.archive_path` | `(artifact) -> str` | `<output_dir>/<platform.archive_name(product, version)>` |
| `ReleaseArtifact.package` | `(artifact) -> ReleaseArtifactResult needs { FsProcessEnv, std.sys.Stdio } fails { std.sys.IoError, std.Malformed }` | Builds the archive and updates checksums |

### Packaging steps

`ReleaseArtifact.package(artifact)`:

1. Creates `output_dir`.
2. Copies `license_source` to `<staging_dir>/LICENSE` via `copy_bytes_if_changed`.
3. Normalizes timestamps on the staged binary and license:
   ```sh
   TZ=UTC touch -t 197001010000.00 <binary> <license>
   ```
   A non-zero exit returns a failure result with that code.
4. Removes any existing archive at `archive_path`.
5. Builds the archive:
   - **`.TarGz`**: runs `tar <ownership args> -cf <tar_path> -C <staging_dir> <executable> LICENSE`, then `gzip -n -f <tar_path>`. `<tar_path>` strips the trailing `.gz` from `archive_path`.
   - **`.Zip`**: prefers `zip -q -X <archive> <executable> LICENSE` in `staging_dir`; otherwise falls back to `powershell`/`pwsh -NoProfile -Command <Compress-Archive script>`; if neither is available, returns code `1` with `message = "need zip, powershell, or pwsh to create <archive>"`.
6. Computes the archive SHA-256 and upserts `<archive_name>  <sha256>` into `checksum_file` via `ChecksumFile.upsert` (sorted, deterministic).
7. Returns `{ code: 0, archive_path, checksum_file, sha256, message: "" }`.

Non-zero touch or archive steps return a failure result with `sha256 = ""` and empty `message`; callers should print `message` when non-empty and propagate `code`.

Example:

```blood
let artifact = repokit.ReleaseArtifact {
    repository: repo.clone(),
    product: "app",
    version: "1.2.3",
    platform: repokit.TargetPlatform.named("linux-x86_64", .TarGz, ""),
    staging_dir: stage.clone(),
    output_dir: output.clone(),
    license_source: repo.path("LICENSE"),
    checksum_file: std.path.join(output, "SHA256SUMS.txt"),
}
let result = artifact.package()?
if result.code != 0u8 {
    if !result.message.is_empty() { std.sys.Stdio.eprintln("release: ${result.message}") }
    return result.code
}
```

## `ChecksumFile` and checksum helpers

```blood
pub struct ChecksumFile {
    pub path: str,
}
```

| Function | Signature | Behavior |
|---|---|---|
| `ChecksumFile.at` | `(path: str) -> ChecksumFile` | Binds a checksum file path |
| `ChecksumFile.lookup` | `(file, archive_name: str) -> Option<str> needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` | Finds a hash; `.None` when the file or entry is missing |
| `ChecksumFile.upsert` | `(file, archive_name: str, hash: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` | Replaces/inserts one entry and sorts lines; returns whether bytes changed |
| `checksum_entry` | `(text: str, archive_name: str) -> Option<str>` | Finds a hash, accepting standard and binary (`*filename`) entries |
| `merge_checksum_text` | `(existing: str, archive: str, hash: str) -> str` | Deduplicates by filename, inserts `<hash>  <archive>`, sorts by filename |
| `checksum_file_name` | `(line: str) -> str` | Returns the filename portion after `"  "` |
| `compare_checksum_lines` | `(a: str, b: str) -> std.Ordering` | Orders lines by filename |

`ChecksumFile.upsert` uses `write_text_if_changed`, so rewriting an identical checksum set leaves the file's mtime untouched.

## `ArtifactDigest`

```blood
pub struct ArtifactDigest {
    pub repository: Repository,
    pub artifact_name: str,
    pub explicit_sha256: str,
    pub archive_path: str,
    pub checksum_file: str,
}

pub struct ArtifactDigestResult {
    pub sha256: str,
    pub error: str,
}
```

`ArtifactDigest.resolve(digest) -> ArtifactDigestResult needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` resolves a digest with this precedence:

1. **`explicit_sha256`** when non-empty.
2. **`archive_path`** when non-empty:
   - resolves relative to `repository.root` via `root_relative`;
   - errors with `"archive not found: <path>"` when missing;
   - errors with `"archive basename '<base>' does not match expected '<artifact_name>'"` on mismatch;
   - hashes the archive bytes.
3. **`checksum_file`** otherwise:
   - resolves relative to `repository.root`;
   - errors with `"checksums file not found: <path>"` when missing;
   - looks up `artifact_name` with `ChecksumFile.lookup`;
   - errors with `"no SHA-256 entry for <artifact_name> in <checksums>"` when absent.
4. Validates `valid_sha256_hex(hash)`; errors with `"invalid SHA-256 '<hash>'"` when invalid.
5. Returns `{ sha256: uppercase_ascii(hash), error: "" }`.

Callers should check `result.error` before using `result.sha256`.

## `LinuxContainerBuilder` and `ContainerRuntime`

```blood
pub struct ContainerRuntime {
    pub repository: Repository,
    pub log_prefix: str = "container",
}

pub struct LinuxContainerTarget {
    pub container_arch: str,
    pub platform: str,
    pub blood_dir: str,
}

pub struct LinuxContainerSpec {
    pub repository: Repository,
    pub output_dir: str,
    pub temp_dir: str,
    pub product: str,
    pub version: str,
    pub image: str = "docker.io/library/ubuntu:24.04",
    pub cpus: str = "4",
    pub memory: str = "4G",
    pub snapshot_excludes: Vec<str>,
    pub workdir_in_container: str,
    pub build_command: str,
    pub verify_args: str = "",
    pub verify_expected: str = "",
    pub verify: bool = false,
    pub log_prefix: str = "release",
}

pub struct LinuxContainerBuilder {
    pub spec: LinuxContainerSpec,
}
```

### `ContainerRuntime`

| Method | Signature | Behavior |
|---|---|---|
| `ContainerRuntime.ensure_ready` | `(runtime) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Ensures Apple `container` CLI and service are available |
| `ContainerRuntime.ensure_rosetta` | `(runtime) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Ensures Rosetta is available for x86_64 builds |

`ensure_ready()`:

1. If `container` is not on `PATH`:
   - if `brew` is available, runs `brew install container`; non-zero returns that code;
   - otherwise prints `"<prefix>: Apple container CLI is missing"` and returns `1`.
2. Runs `container system status`; if non-zero, runs `container system start --enable-kernel-install`; non-zero returns that code.

`ensure_rosetta()` probes `arch -x86_64 /usr/bin/true`; when non-zero it runs `softwareupdate --install-rosetta --agree-to-license` and returns that code on failure.

### `LinuxContainerBuilder.render_script(archive)`

Generates the POSIX shell script executed inside the container:

1. `set -eu` and `DEBIAN_FRONTEND=noninteractive`.
2. Installs build dependencies: `clang build-essential git ca-certificates tar gzip gawk`.
3. Copies `/opt/blood-src` (the mounted cached Blood toolchain) to `/opt/blood`.
4. Creates `/workspace` and `/out`.
5. Snapshots `/repo` into `/tmp/repository.tar` with up to 3 attempts:
   ```sh
   tar --warning=no-file-changed --warning=no-file-removed -C /repo \
       --exclude='...' \
       -cf /tmp/repository.tar .
   ```
   Excludes come from `spec.snapshot_excludes` and are shell-quoted. A changed source tree retries after `sleep 2`; after 3 failures the script exits `1`.
6. Extracts the snapshot into `/workspace`, removes the tar, and creates `/workspace/.git` so repository locks work inside the container.
7. `cd <spec.workdir_in_container>`, runs `spec.build_command`, and verifies `/out/<archive>` exists.
8. When `spec.verify` is true, extracts the archive into `/tmp/verify`, runs `/tmp/verify/<product> <verify_args>`, and fails unless stdout matches `*<verify_expected>*`.

### `LinuxContainerBuilder.build(target)`

1. Computes `archive = <product>-<version>-<target.platform>.tar.gz` and `stage = <temp_dir>/container-<target.platform>`.
2. Removes and recreates `stage`, writes `container-build.sh` from `render_script(archive)`.
3. Runs:
   ```text
   container run --rm
     --arch <target.container_arch>
     --cpus <spec.cpus>
     --memory <spec.memory>
     --volume <repo.root>:/repo:ro
     --volume <target.blood_dir>:/opt/blood-src:ro
     --volume <stage>:/out
     --env BLOOD=/opt/blood/blood
     --env BLOOD_PKG_CACHE=/tmp/blood-pkg-cache
     --workdir /tmp
     <spec.image> /bin/sh /out/container-build.sh
   ```
4. Returns the container exit code on failure.
5. Verifies `<stage>/<archive>` exists; computes its SHA-256. If `<stage>/SHA256SUMS.txt` exists and contains an entry for `<archive>` that differs from the computed hash, returns `1`.
6. Creates `output_dir`, copies the archive with `copy_bytes_if_changed`, upserts the checksum into `<output_dir>/SHA256SUMS.txt`, and returns `0`.

## `ManifestTemplateSet`

```blood
pub struct ManifestRenderResult {
    pub code: u8,
    pub message: str,
    pub output_dir: str,
}

pub struct ManifestTemplateSet {
    pub repository: Repository,
    pub template_dir: str,
    pub output_dir: str,
    pub files: Vec<str>,
    pub values: Vec<(str, str)>,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `ManifestTemplateSet.at` | `(repository: Repository) -> ManifestTemplateSet` | Empty template set |
| `ManifestTemplateSet.from_directory` | `(move set, directory: str) -> ManifestTemplateSet` | Sets template directory |
| `ManifestTemplateSet.to_directory` | `(move set, directory: str) -> ManifestTemplateSet` | Sets output directory |
| `ManifestTemplateSet.with_files` | `(move set, files: [str]) -> ManifestTemplateSet` | Sets template basenames (without `.in`) |
| `ManifestTemplateSet.with_value` | `(move set, key: str, value: str) -> ManifestTemplateSet` | Adds or replaces a substitution |
| `ManifestTemplateSet.render` | `(set) -> ManifestRenderResult needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` | Renders all files |

`render()`:

1. Resolves `output_dir` and `template_dir` relative to `repository.root` via `root_relative`.
2. Creates `output_dir`.
3. For each file:
   - reads `<template_dir>/<file>.in`; missing -> `{ code: 1, message: "missing template <path>", output_dir }`;
   - renders `@KEY@` placeholders with `TextTemplate`;
   - if the rendered text still contains `@KEY@` for any configured key -> `{ code: 1, message: "unsubstituted placeholder @KEY@ in <file>", output_dir }`;
   - writes `<output_dir>/<file>` with `write_text_if_changed`.
4. Returns `{ code: 0, message: "", output_dir }`.

Note: the placeholder check covers only keys supplied via `with_value`; it does not detect arbitrary unconfigured `@...@` tokens.

## WinGet helpers

### `WinGetOptions`

```blood
pub struct WinGetOptions {
    pub version: str = "",
    pub checksums: str = "",
    pub archive: str = "",
    pub sha256: str = "",
    pub out: str = "",
    pub root: str,
    pub help: bool = false,
    pub usage_error: bool = false,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `WinGetOptions.empty` | `(default_root: str) -> WinGetOptions` | Defaults all options and sets `root` |
| `WinGetOptions.parse` | `(args: Vec<str>, start: u64, default_root: str) -> WinGetOptions` | Parses `--version`, `--checksums`, `--archive`, `--sha256`, `--out`, `--root`, `--help`/`-h` |
| `WinGetOptions.usage` | `(command_name: str) -> str` | Standard usage line |

`parse` sets `usage_error = true` on unknown flags or missing option values, and `help = true` for `--help` / `-h`. `repokit` exposes this parser for hosts that dispatch flags manually; hosts using `std.cli` can construct `WinGetOptions` directly and rely on defaults.

### `WinGetManifestSet`

```blood
pub struct WinGetManifestSet {
    pub repository: Repository,
    pub template_dir: str,
    pub output_dir: str,
    pub files: Vec<str>,
    pub version: str,
    pub sha256: str,
}
```

`WinGetManifestSet.render(set) -> ManifestRenderResult needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }`:

1. Validates `valid_version(set.version)`; invalid -> `{ code: 1, message: "invalid version '<version>'" }`.
2. Validates `valid_sha256_hex(set.sha256)`; invalid -> `{ code: 1, message: "invalid SHA-256 '<sha256>'" }`.
3. Delegates to `ManifestTemplateSet` with `VERSION = strip_version_prefix(version)` and `SHA256 = uppercase_ascii(sha256)`.

Example:

```blood
let result = repokit.WinGetManifestSet {
    repository: repo.clone(),
    template_dir: "packaging/winget/templates",
    output_dir: "packaging/winget/manifests/1.2.3",
    files: ["App.yaml", "App.installer.yaml", "App.locale.en-US.yaml"].to_vec(),
    version: version.clone(),
    sha256: digest.sha256,
}.render()?
if result.code != 0u8 {
    std.sys.Stdio.eprintln("render-winget: ${result.message}")
    return result.code
}
```

## `HomebrewTap`

```blood
pub struct HomebrewTap {
    pub repository: Repository,
    pub name: str,
    pub formula_name: str,
    pub directory: str,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `HomebrewTap.at` | `(repository: Repository, name: str, formula_name: str, directory: str) -> HomebrewTap` | Creates the lifecycle object |
| `HomebrewTap.list_contains_formula` | `(text: str, formula_name: str) -> bool` | Exact match or `.../<formula_name>` per line |
| `HomebrewTap.formula_is_installed` | `(tap) -> bool needs { ProcessEnv } fails { std.sys.IoError }` | Checks `brew list --formula` output |
| `HomebrewTap.formula_path` | `(tap) -> str` | `<directory>/Formula/<formula_name>.rb` |
| `HomebrewTap.prepare` | `(tap, formula_source: str) -> u8 needs { FsProcessEnv, std.sys.Stdio } fails { std.sys.IoError }` | Builds and registers a temporary tap |
| `HomebrewTap.install` | `(tap) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | `brew install <name>/<formula_name>` |
| `HomebrewTap.test` | `(tap) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | `brew test <name>/<formula_name>` |
| `HomebrewTap.installed_program` | `(tap) -> Command needs { ProcessEnv } fails { std.sys.IoError }` | `<brew --prefix>/bin/<formula_name>` command |
| `HomebrewTap.cleanup` | `(tap) -> bool needs { FsProcessEnv }` | Best-effort uninstall, untap, untrust, and directory removal |

`prepare()` performs:

1. Removes existing `directory` and creates `<directory>/Formula`.
2. Copies `formula_source` to `formula_path()` with `copy_bytes_if_changed`.
3. Runs in sequence:
   - `git -C <directory> init -q`
   - `git -C <directory> add Formula/<formula_name>.rb`
   - `git -C <directory> -c user.name=Repository Test -c user.email=test@repokit.invalid commit -qm "Local formula test"`
   - `brew tap <name> <directory>`
   - `brew trust --tap <name>`

`cleanup()` runs best-effort `brew uninstall --force <name>/<formula_name>`, `brew untap <name>`, `brew untrust --tap <name>`, and removes `directory`; command failures are ignored and it always returns `true`.

Example:

```blood
let tap = repokit.HomebrewTap.at(repo, "example/local-test", "app", temp_path)
if tap.formula_is_installed()? {
    std.sys.Stdio.eprintln("a formula is already installed; uninstall it first")
    return 1u8
}
errdefer { let _ = tap.cleanup() }
let code = tap.prepare(repo.path("Formula/app.rb"))?
if code != 0u8 { return code }
let code = tap.install()?
if code != 0u8 { return code }
let code = tap.test()?
if code != 0u8 { return code }
let code = tap.installed_program()?.with_args(["--version"]).run()?
let _ = tap.cleanup()
code
```

## Archive helpers

| Function | Signature | Behavior |
|---|---|---|
| `blood_archive_root` | `(listing: str) -> Option<str>` | Finds the directory containing `blood` in `tar -tzf` output; returns `.Some("")` for a flat archive or `.None` when absent |
| `powershell_quote` | `(text: str) -> str` | Single-quotes and doubles embedded `'` for PowerShell |
| `compress_archive_powershell_script` | `(binary_path, license_path, archive_path) -> str` | Builds `Compress-Archive -LiteralPath ... -DestinationPath ... -Force` |
| `tar_ownership_args` | `(platform: str) -> Vec<str>` | Platform-specific ownership normalization flags |
| `tar_path_for_gzip_archive` | `(archive_path: str) -> str` | Removes a trailing `.gz` suffix |
| `verify_archive_command` | `(archive_path, work, binary_name, move args, expected_text) -> bool needs { FsProcessEnv } fails { std.sys.IoError }` | Extracts a tar.gz, runs the packaged binary, and checks stdout for `expected_text`; returns `false` on tool/launch/expectation failures |

`verify_archive_command` removes and recreates `work`, extracts with `tar -xzf <archive> -C <work>`, runs `<work>/<binary_name> <args>` in `work`, and returns `true` only when the process exits `0` and stdout contains `expected_text`.
