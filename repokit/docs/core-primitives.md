# Core primitives

This guide documents the low-level helpers in `src/core/` and `src/cli/`.

## Capability bundles

`core/bundles.blood` declares reusable `needs` combinations:

| Bundle | Members |
|---|---|
| `repokit.Tooling` | `std.sys.Fs`, `std.sys.Process`, `std.sys.Stdio`, `std.sys.Env` |
| `repokit.FsProcess` | `std.sys.Fs`, `std.sys.Process` |
| `repokit.ProcessStdioEnv` | `std.sys.Process`, `std.sys.Stdio`, `std.sys.Env` |
| `repokit.ProcessEnv` | `std.sys.Process`, `std.sys.Env` |
| `repokit.FsProcessEnv` | `std.sys.Fs`, `std.sys.Process`, `std.sys.Env` |
| `repokit.FsProcessStdio` | `std.sys.Fs`, `std.sys.Process`, `std.sys.Stdio` |
| `repokit.FsStdio` | `std.sys.Fs`, `std.sys.Stdio` |
| `repokit.FsEnv` | `std.sys.Fs`, `std.sys.Env` |

Use a bundle in a host function signature:

```blood
pub fn gate(root: str) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    // ...
}
```

## Filesystem helpers (`core/fs.blood`)

| Function | Signature | Behavior |
|---|---|---|
| `normalize_path` | `(path: str) -> str` | Replaces `\` with `/` |
| `path_is_within` | `(path: str, directory: str) -> bool` | Lexical containment at a path-component boundary: `directory` empty -> `false`; equal -> `true`; otherwise `path` starts with `directory/` (or `directory` if it already ends in `/`). Callers should normalize both sides |
| `bytes_equal` | `(a: [u8], b: [u8]) -> bool` | Same length and identical bytes |
| `sha256_bytes_hex` | `(bytes: [u8]) -> str` | Lowercase hexadecimal SHA-256 |
| `write_bytes_if_changed` | `(path: str, bytes: [u8]) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Returns `false` when the file exists with identical bytes; otherwise writes atomically with `std.sys.Fs.write_atomic` and returns `true`. Parent directories must already exist |
| `write_text_if_changed` | `(path: str, content: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | UTF-8 wrapper over `write_bytes_if_changed` |
| `copy_bytes_if_changed` | `(from: str, to: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Reads `from` and writes `to` only when bytes differ |
| `copy_tree_if_changed` | `(from: str, to: str) -> u64 needs { std.sys.Fs } fails { std.sys.IoError }` | Recursively copies files from `from` into `to`, writing only when bytes differ; returns the number of written or updated files |
| `sync_tree_if_changed` | `(from: str, to: str, keep: Vec<str>) -> u64 needs { std.sys.Fs } fails { std.sys.IoError }` | Mirrors `from` into `to`, preserving root entries named in `keep`, removing stale entries, and writing only changed files; returns the number of written, updated, or removed entries |
| `remove_tree_if_exists` | `(path: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Removes a directory tree when it exists; returns whether anything was removed |
| `remove_file_if_exists` | `(path: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` | Removes a file when it exists; returns whether it was removed |
| `temp_dir` | `() -> str needs { std.sys.Env }` | Returns `TMPDIR` when non-empty, otherwise `"/tmp"` |
| `path_basename` | `(path: str) -> str` | Final component after normalizing separators and splitting on `/` |
| `root_relative` | `(root: str, path: str) -> str` | Returns `path` when it starts with `/`; otherwise `std.path.join(root, path)` |

### Byte-preserving writes

```blood
let changed = repokit.write_text_if_changed(path, rendered)?
if changed {
    // the file was created or its bytes changed
}
```

Generated files and manifests use these helpers so repeated runs with identical inputs do not touch mtimes or invalidate downstream caches.

## Text templates (`core/text.blood`)

```blood
pub struct TextTemplate {
    pub source: str,
    pub values: Vec<(str, str)>,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `TextTemplate.from` | `(source: str) -> TextTemplate` | Wraps template text |
| `TextTemplate.with_value` | `(move template, key: str, value: str) -> TextTemplate` | Replaces an existing key in place; otherwise appends |
| `TextTemplate.render` | `(template) -> str` | Replaces every `@KEY@` in declaration order |
| `TextTemplate.has_unresolved` | `(template, key: str) -> bool` | Whether `render()` still contains `@KEY@` |

`push_unique(mut items: Vec<str>, item: str)` appends `item` when it is not already present.

Example:

```blood
let rendered = repokit.TextTemplate.from("version: @VERSION@\nsha: @SHA256@\n")
    .with_value("VERSION", "1.2.3")
    .with_value("SHA256", "ABCD")
    .render()
```

Because substitutions run in declaration order, avoid overlapping placeholders where one value could introduce another key.

## Version and hash helpers (`core/version.blood`)

| Function | Signature | Behavior |
|---|---|---|
| `strip_version_prefix` | `(version: str) -> str` | Removes one leading `v` or `V` |
| `valid_version` | `(version: str) -> bool` | Requires three numeric components separated by `.` (each at least one digit), optionally followed by `.` or `-` and at least one character from `[A-Za-z0-9.-]` |
| `valid_sha256_hex` | `(text: str) -> bool` | Exactly 64 hexadecimal characters (upper or lower case) |
| `uppercase_ascii` | `(text: str) -> str` | Uppercases ASCII `a`–`z` and leaves other scalars unchanged |

`valid_version` examples:

| Input | Valid |
|---|---|
| `1.2.3` | yes |
| `0.0.25` | yes |
| `1.2.3-beta.1` | yes |
| `1.2.3.4` | yes |
| `v1.2.3` | no (strip prefix first) |
| `1.2` | no |
| `1.2.3-` | no |
| `1.2.3+meta` | no |

## Checksums (`core/checksum.blood`)

| Function | Signature | Behavior |
|---|---|---|
| `ChecksumFile.at` | `(path: str) -> ChecksumFile` | Binds a checksum file |
| `ChecksumFile.lookup` | `(file, archive_name: str) -> Option<str> needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` | Looks up one archive hash |
| `ChecksumFile.upsert` | `(file, archive_name: str, hash: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` | Replaces/inserts one entry, sorts by filename, writes only if changed |
| `checksum_entry` | `(text: str, archive_name: str) -> Option<str>` | Finds a hash, accepting both `<hash>  <name>` and `<hash>  *<name>` |
| `merge_checksum_text` | `(existing: str, archive: str, hash: str) -> str` | Drops empty lines and existing entries for `archive`, appends `<hash>  <archive>`, sorts by filename |
| `checksum_file_name` | `(line: str) -> str` | Returns text after `"  "` or the line itself when absent |
| `compare_checksum_lines` | `(a: str, b: str) -> std.Ordering` | Orders checksum lines by filename |

Example:

```blood
let file = repokit.ChecksumFile.at(std.path.join(output, "SHA256SUMS.txt"))
let _ = file.upsert("app-1.2.3-linux-x86_64.tar.gz", hash)?
assert file.lookup("app-1.2.3-linux-x86_64.tar.gz")? == .Some(hash)
```

## Git porcelain (`core/git.blood`)

```blood
pub struct GitRepo {
    pub root: str,
}
```

| Function | Signature | Behavior |
|---|---|---|
| `GitRepo.at` | `(root: str) -> GitRepo` | Git context for a directory |
| `GitRepo.changed_paths` | `(repository: GitRepo, prefix: str) -> Vec<str> needs { ProcessEnv } fails { std.sys.IoError }` | Runs `git_porcelain(repository.root, prefix)` |
| `git_porcelain` | `(cwd: str, prefix: str) -> Vec<str> needs { ProcessEnv } fails { std.sys.IoError }` | Runs `git status --porcelain=v1 --untracked-files=all`; returns `[]` when Git exits non-zero |
| `porcelain_paths` | `(text: str, prefix: str) -> Vec<str>` | Parses porcelain lines and prepends `prefix` |
| `porcelain_path_text` | `(move raw: str) -> str` | Extracts the effective path, handling `"old -> new"` renames and surrounding double quotes |

Parsing rules:

- Lines shorter than 4 characters are skipped.
- The first 3 characters are the porcelain status and separator (`XY `); the path starts at index 3.
- Rename lines keep the destination path after `" -> "`.
- Surrounding double quotes are stripped when both first and last characters are `"`.
- Paths are normalized with `normalize_path` after prepending `prefix`.

`Monorepo.collect_changes()` uses these helpers to combine root and submodule changes. See [Projects, graphs, and monorepos](projects-and-monorepos.md).

## CLI helpers (`cli/cli.blood`)

```blood
@derive(Copy, Eq, Show)
pub enum ExitCode {
    Success,
    Failure,
    Usage,
}
```

| Function | Signature | Behavior |
|---|---|---|
| `ExitCode.as_u8` | `(code: ExitCode) -> u8` | `Success -> 0`, `Failure -> 1`, `Usage -> 64` |
| `cli_usage_report` | `(move usage: cli.Usage) -> u8 needs { std.sys.Stdio }` | Reports a `std.cli` usage error; maps non-zero report codes to `64` and zero to `0` |
| `root_option` | `(args: Vec<str>, start: u64, default_root: str) -> str` | Scans from `start`; returns the value after the **last** `--root` with a following token, else `default_root` |
| `flag_value` | `(args: Vec<str>, start: u64, flag: str) -> Option<str>` | Returns the token after the first occurrence of `flag` at or after `start`; `.None` when absent or missing its value |
| `flag_present` | `(args: Vec<str>, start: u64, flag: str) -> bool` | Whether `flag` appears at or after `start` |

These helpers are for host packages that keep explicit `match` dispatch or parse passthrough arguments before invoking `std.cli`:

```blood
let root = repokit.root_option(args, 1u64, "..")
let verbose = repokit.flag_present(args, 1u64, "--verbose")
if repokit.flag_value(args, 1u64, "--out") is .Some(out) {
    // use out
}
```

Host packages using `@derive(cli.Command)` and `@derive(cli.Value)` should let `std.cli` parse typed commands and use `repokit.cli_usage_report(usage)` to map parse failures to exit code `64`:

```blood
let command = try { cli.parse<DevtoolsCommand>(args)? } catch {
    usage => return repokit.cli_usage_report(usage),
}
```

`OverlayAction` (`On`, `Off`, `Restore`, `Status`) already derives `cli.Value`, so it can be used directly as a positional or option field in a `std.cli` command schema.
