# API reference

Complete public surface of `repokit`, organized by module. All symbols live in `namespace repokit`.

Conventions used in signatures:

- `needs` and `fails` clauses are listed when present.
- Methods are written as `Type.method`.
- Struct fields with defaults are shown with `= value`.

## `src/main.blood`

The package entry point exists to satisfy package metadata; it is not a repository-tooling helper.

| Symbol | Signature | Behavior |
|---|---|---|
| `main` | `() -> u8` | Returns success (`0`) without side effects |

## `core/bundles.blood`

```blood
pub bundle Tooling = { std.sys.Fs, std.sys.Process, std.sys.Stdio, std.sys.Env }
pub bundle FsProcess = { std.sys.Fs, std.sys.Process }
pub bundle ProcessStdioEnv = { std.sys.Process, std.sys.Stdio, std.sys.Env }
pub bundle ProcessEnv = { std.sys.Process, std.sys.Env }
pub bundle FsProcessEnv = { std.sys.Fs, std.sys.Process, std.sys.Env }
pub bundle FsProcessStdio = { std.sys.Fs, std.sys.Process, std.sys.Stdio }
pub bundle FsStdio = { std.sys.Fs, std.sys.Stdio }
pub bundle FsEnv = { std.sys.Fs, std.sys.Env }
```

## `core/fs.blood`

| Symbol | Signature |
|---|---|
| `normalize_path` | `(path: str) -> str` |
| `path_is_within` | `(path: str, directory: str) -> bool` |
| `bytes_equal` | `(a: [u8], b: [u8]) -> bool` |
| `sha256_bytes_hex` | `(bytes: [u8]) -> str` |
| `write_bytes_if_changed` | `(path: str, bytes: [u8]) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `write_text_if_changed` | `(path: str, content: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `copy_bytes_if_changed` | `(from: str, to: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `remove_tree_if_exists` | `(path: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `remove_file_if_exists` | `(path: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `temp_dir` | `() -> str needs { std.sys.Env }` |
| `path_basename` | `(path: str) -> str` |
| `root_relative` | `(root: str, path: str) -> str` |

## `core/text.blood`

```blood
pub struct TextTemplate {
    pub source: str,
    pub values: Vec<(str, str)>,
}
```

| Symbol | Signature |
|---|---|
| `TextTemplate.from` | `(source: str) -> TextTemplate` |
| `TextTemplate.with_value` | `(move template: TextTemplate, key: str, value: str) -> TextTemplate` |
| `TextTemplate.render` | `(template: TextTemplate) -> str` |
| `TextTemplate.has_unresolved` | `(template: TextTemplate, key: str) -> bool` |
| `push_unique` | `(mut items: Vec<str>, item: str)` |

## `core/version.blood`

| Symbol | Signature |
|---|---|
| `strip_version_prefix` | `(version: str) -> str` |
| `valid_version` | `(version: str) -> bool` |
| `valid_sha256_hex` | `(text: str) -> bool` |
| `uppercase_ascii` | `(text: str) -> str` |

## `core/checksum.blood`

```blood
pub struct ChecksumFile {
    pub path: str,
}
```

| Symbol | Signature |
|---|---|
| `ChecksumFile.at` | `(path: str) -> ChecksumFile` |
| `ChecksumFile.lookup` | `(file: ChecksumFile, archive_name: str) -> Option<str> needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` |
| `ChecksumFile.upsert` | `(file: ChecksumFile, archive_name: str, hash: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` |
| `checksum_file_name` | `(line: str) -> str` |
| `compare_checksum_lines` | `(a: str, b: str) -> std.Ordering` |
| `merge_checksum_text` | `(existing: str, archive: str, hash: str) -> str` |
| `checksum_entry` | `(text: str, archive_name: str) -> Option<str>` |

## `core/git.blood`

```blood
pub struct GitRepo {
    pub root: str,
}
```

| Symbol | Signature |
|---|---|
| `GitRepo.at` | `(root: str) -> GitRepo` |
| `GitRepo.changed_paths` | `(repository: GitRepo, prefix: str) -> Vec<str> needs { ProcessEnv } fails { std.sys.IoError }` |
| `porcelain_path_text` | `(move raw: str) -> str` |
| `porcelain_paths` | `(text: str, prefix: str) -> Vec<str>` |
| `git_porcelain` | `(cwd: str, prefix: str) -> Vec<str> needs { ProcessEnv } fails { std.sys.IoError }` |

## `core/lock.blood`

```blood
@derive(Copy, Eq, Show)
pub enum LockPidState {
    Pending,
    Live,
    Stale,
}

pub struct FileLock {
    pub path: str,
    pub git_dir: str,
}
```

| Symbol | Signature |
|---|---|
| `FileLock.in_git` | `(repo_root: str, lock_name: str) -> FileLock` |
| `FileLock.exists` | `(lock: FileLock) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `FileLock.pid_state` | `(lock: FileLock) -> LockPidState needs { FsProcess }` |
| `FileLock.acquire` | `(lock: FileLock) needs { FsProcess } fails { std.sys.IoError }` |
| `FileLock.release` | `(lock: FileLock) needs { std.sys.Fs } fails { std.sys.IoError }` |

## `core/overlay.blood`

```blood
@derive(Copy, Eq, Show)
pub enum OverlayMode {
    Persistent,
    Temporary,
}

@derive(Copy, Eq, Show)
pub enum OverlayStatus {
    Inactive,
    Active(OverlayMode),
    Interrupted,
}

@derive(cli.Value, std.Eq, Copy, std.Show)
pub enum OverlayAction {
    On,
    Off,
    Restore,
    Status,
}

pub struct OverlayEntry {
    pub target_path: str,
    pub backup_name: str,
}

pub struct FileOverlay {
    pub state_dir: str,
    pub lock: FileLock,
    pub header: str,
    pub compat_headers: Vec<str>,
    pub entries: Vec<OverlayEntry>,
}
```

| Symbol | Signature |
|---|---|
| `OverlayMode.as_str` | `(mode: OverlayMode) -> str` |
| `OverlayStatus.as_str` | `(status: OverlayStatus) -> str` |
| `OverlayStatus.is_active` | `(status: OverlayStatus) -> bool` |
| `FileOverlay.at` | `(state_dir: str, move lock: FileLock, header: str, move entries: Vec<OverlayEntry>) -> FileOverlay` |
| `FileOverlay.with_compat_headers` | `(move overlay: FileOverlay, headers: [str]) -> FileOverlay` |
| `FileOverlay.session_path` | `(overlay: FileOverlay) -> str` |
| `FileOverlay.active_path` | `(overlay: FileOverlay) -> str` |
| `FileOverlay.backup_path` | `(overlay: FileOverlay, name: str) -> str` |
| `FileOverlay.session_mode` | `(overlay: FileOverlay) -> Option<OverlayMode> needs { std.sys.Fs } fails { std.sys.IoError }` |
| `FileOverlay.is_active` | `(overlay: FileOverlay) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `FileOverlay.status` | `(overlay: FileOverlay) -> OverlayStatus needs { std.sys.Fs } fails { std.sys.IoError }` |
| `FileOverlay.begin_unlocked` | `(overlay: FileOverlay) -> bool needs { FsProcess } fails { std.sys.IoError }` |
| `FileOverlay.commit_unlocked` | `(overlay: FileOverlay, mode: OverlayMode) needs { FsProcess } fails { std.sys.IoError }` |
| `FileOverlay.restore_unlocked` | `(overlay: FileOverlay) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |
| `FileOverlay.restore` | `(overlay: FileOverlay) -> bool needs { FsProcess } fails { std.sys.IoError }` |
| `FileOverlay.refresh_backups_unlocked` | `(overlay: FileOverlay) -> bool needs { std.sys.Fs } fails { std.sys.IoError }` |

## `core/command.blood`

```blood
pub struct Env { /* private entries */ }

pub struct Command {
    pub label: str,
    pub program: str,
    pub args: Vec<str>,
    pub cwd: str,
    pub env: Env,
}

pub struct CommandPlan { /* private commands */ }
```

| Symbol | Signature |
|---|---|
| `empty_env` | `() -> Env` |
| `env` | `(body: (mut Env) -> ()) -> Env` |
| `Env.set` | `(mut env: Env, key: str, value: str)` |
| `Env.get` | `(env: Env, key: str) -> Option<str>` |
| `Command.new` | `(label: str, program: str, cwd: str) -> Command` |
| `simple_step` | `(label: str, program: str, move args: Vec<str>, cwd: str) -> Command` |
| `Command.with_args` | `(move step: Command, args: [str]) -> Command` |
| `Command.arg` | `(move step: Command, arg: str) -> Command` |
| `Command.in_dir` | `(move step: Command, directory: str) -> Command` |
| `Command.with_env` | `(move step: Command, move env: Env) -> Command` |
| `Command.env_var` | `(move step: Command, key: str, value: str) -> Command` |
| `Command.run` | `(move step: Command) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `Command.capture` | `(move step: Command) -> std.sys.Output needs { ProcessEnv } fails { std.sys.IoError }` |
| `Command.capture_trimmed` | `(move step: Command) -> str needs { ProcessEnv } fails { std.sys.IoError }` |
| `Command.succeeds` | `(move step: Command) -> bool needs { ProcessEnv }` |
| `CommandPlan.new` / `command_plan` | `() -> CommandPlan` |
| `CommandPlan.then` | `(move plan: CommandPlan, move step: Command) -> CommandPlan` |
| `CommandPlan.then_if` | `(move plan: CommandPlan, condition: bool, move command: Command) -> CommandPlan` |
| `CommandPlan.is_empty` | `(plan: CommandPlan) -> bool` |
| `CommandPlan.len` | `(plan: CommandPlan) -> u64` |
| `CommandPlan.run` | `(move plan: CommandPlan) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `CommandPlan.run_parallel` | `(move plan: CommandPlan, width: u64) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `command_set_envs` | `(mut cmd: std.sys.Command, envs: Env) needs { std.sys.Env }` |
| `output_text` | `(output: std.sys.Output) -> str` |
| `output_code` | `(output: std.sys.Output) -> u8` |
| `run_step` | `(step: Command) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `run_steps` | `(steps: Vec<Command>) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `run_steps_parallel` | `(steps: Vec<Command>, width: u64) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `capture_step` | `(step: Command) -> std.sys.Output needs { ProcessEnv } fails { std.sys.IoError }` |
| `blood_program` | `() -> str needs { std.sys.Env }` |
| `capture_trimmed` | `(program: str, move args: Vec<str>, cwd: str) -> str needs { ProcessEnv } fails { std.sys.IoError }` |
| `command_exists` | `(program: str, cwd: str) -> bool needs { ProcessEnv }` |

## `project/repository.blood`

```blood
pub struct Repository {
    pub root: str,
}
```

| Symbol | Signature |
|---|---|
| `Repository.at` | `(root: str) -> Repository` |
| `Repository.resolve` | `(move repository: Repository) -> Repository needs { std.sys.Fs } fails { std.sys.IoError }` |
| `Repository.path` | `(repository: Repository, relative: str) -> str` |
| `Repository.relative` | `(repository: Repository, path: str) -> str` |
| `Repository.command` | `(repository: Repository, label: str, program: str) -> Command` |
| `Repository.blood` | `(repository: Repository, label: str) -> Command needs { std.sys.Env }` |
| `Repository.git` | `(repository: Repository) -> GitRepo` |
| `Repository.file_lock` | `(repository: Repository, lock_name: str) -> FileLock` |

## `project/project.blood`

```blood
@derive(Copy, Eq, Show)
pub enum ProjectKind {
    BloodPackage,
    ScriptSite,
    Custom,
}

pub struct Project {
    pub id: str,
    pub name: str,
    pub dir_name: str,
    pub path: str,
    pub kind: ProjectKind,
    pub is_submodule: bool = false,
    pub depends_on: Vec<str> = [],
    pub canonical_repo_url: str = "",
}

pub struct WatchGroup {
    pub name: str,
    pub paths: Vec<str>,
}
```

## `project/graph.blood`

```blood
pub struct ProjectGraph {
    pub projects: Vec<Project>,
}

pub struct ChangeSet {
    pub paths: Vec<str>,
}

pub struct AffectedSet {
    pub direct_ids: Vec<str>,
    pub project_ids: Vec<str>,
    pub watch_groups: Vec<str>,
}
```

| Symbol | Signature |
|---|---|
| `ProjectGraph.of` | `(move projects: Vec<Project>) -> ProjectGraph` |
| `ChangeSet.from_paths` | `(paths: [str]) -> ChangeSet` |
| `AffectedSet.has_project` | `(affected: AffectedSet, id: str) -> bool` |
| `AffectedSet.has_watch_group` | `(affected: AffectedSet, name: str) -> bool` |
| `AffectedSet.is_empty` | `(affected: AffectedSet) -> bool` |
| `ProjectGraph.find` | `(graph: ProjectGraph, id: str) -> Option<Project>` |
| `ProjectGraph.by_kind` | `(graph: ProjectGraph, kind: ProjectKind) -> Vec<Project>` |
| `ProjectGraph.topological_order` | `(graph: ProjectGraph) -> Vec<Project>` |
| `ProjectGraph.direct_dependents` | `(graph: ProjectGraph, id: str) -> Vec<Project>` |
| `ProjectGraph.transitive_dependents` | `(graph: ProjectGraph, id: str) -> Vec<Project>` |
| `ProjectGraph.match_path` | `(graph: ProjectGraph, path: str) -> Option<Project>` |
| `ProjectGraph.select_affected` | `(graph: ProjectGraph, changes: ChangeSet, watch_groups: Vec<WatchGroup>) -> AffectedSet` |

## `project/monorepo.blood`

```blood
pub struct Monorepo {
    pub repository: Repository,
    pub graph: ProjectGraph,
    pub watch_groups: Vec<WatchGroup>,
}
```

| Symbol | Signature |
|---|---|
| `Monorepo.new` | `(move repository: Repository, move graph: ProjectGraph, move watch_groups: Vec<WatchGroup>) -> Monorepo` |
| `Monorepo.resolve` | `(move monorepo: Monorepo) -> Monorepo needs { std.sys.Fs } fails { std.sys.IoError }` |
| `Monorepo.project_dir` | `(monorepo: Monorepo, project: Project) -> str` |
| `Monorepo.collect_changes` | `(monorepo: Monorepo) -> ChangeSet needs { FsProcessEnv } fails { std.sys.IoError }` |
| `Monorepo.affected` | `(monorepo: Monorepo) -> AffectedSet needs { FsProcessEnv } fails { std.sys.IoError }` |
| `Monorepo.blood_workspace` | `(monorepo: Monorepo, workspace_dir: str) -> BloodWorkspace` |

## `project/script_project.blood`

```blood
pub struct ScriptProject {
    pub repository: Repository,
    pub directory: str,
    pub program: str,
    pub script_prefix: Vec<str>,
    pub install_args: Vec<str>,
    pub forwarded_separator: str,
}

pub struct ScriptCommand {
    pub project: ScriptProject,
    pub script_name: str,
    pub args: Vec<str>,
}
```

| Symbol | Signature |
|---|---|
| `ScriptProject.custom` | `(repository: Repository, directory: str, program: str) -> ScriptProject` |
| `ScriptProject.bun` | `(repository: Repository, directory: str) -> ScriptProject` |
| `ScriptProject.npm` | `(repository: Repository, directory: str) -> ScriptProject` |
| `ScriptProject.pnpm` | `(repository: Repository, directory: str) -> ScriptProject` |
| `ScriptProject.with_script_prefix` | `(move project: ScriptProject, args: [str]) -> ScriptProject` |
| `ScriptProject.with_install_args` | `(move project: ScriptProject, args: [str]) -> ScriptProject` |
| `ScriptProject.with_forwarded_separator` | `(move project: ScriptProject, separator: str) -> ScriptProject` |
| `ScriptProject.directory_path` | `(project: ScriptProject) -> str` |
| `ScriptProject.command` | `(project: ScriptProject, label: str) -> Command` |
| `ScriptProject.install_command` | `(project: ScriptProject) -> Command` |
| `ScriptProject.script` | `(project: ScriptProject, name: str) -> ScriptCommand` |
| `ScriptCommand.with_args` | `(move command: ScriptCommand, args: [str]) -> ScriptCommand` |
| `ScriptCommand.command` | `(command: ScriptCommand) -> Command` |
| `ScriptCommand.run` | `(command: ScriptCommand) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |

## `blood/manifest.blood`

```blood
pub struct BloodManifest {
    pub text: str,
}
```

| Symbol | Signature |
|---|---|
| `BloodManifest.from` | `(text: str) -> BloodManifest` |
| `BloodManifest.version` | `(manifest: BloodManifest) -> Option<str>` |
| `BloodManifest.rewrite_for_workspace` | `(manifest: BloodManifest, local_paths: Vec<(str, str)>) -> str` |
| `dep_name` | `(line: str) -> Option<str>` |
| `local_path_for` | `(name: str, local_paths: Vec<(str, str)>) -> Option<str>` |
| `rewrite_dep_line` | `(line: str, local_paths: Vec<(str, str)>) -> Option<str>` |
| `rewrite_manifest` | `(text: str, local_paths: Vec<(str, str)>) -> str` |
| `first_quoted` | `(text: str) -> Option<str>` |
| `dependency_tag` | `(line: str) -> Option<str>` |
| `dependency_tag_for_url` | `(manifest: str, url: str) -> Option<str>` |
| `package_version` | `(manifest: str) -> Option<str>` |

## `blood/workspace.blood`

```blood
pub struct BloodMember {
    pub dir: str,
    pub package_name: str,
}

pub struct BloodCommand {
    pub label: str,
    pub member: str,
    pub args: Vec<str>,
    pub env: Env,
}

pub struct BloodWorkspace {
    pub repository: Repository,
    pub workspace_dir: str,
    pub members: Vec<BloodMember>,
    pub overlay_header: str,
    pub compat_headers: Vec<str>,
}

pub struct BloodWorkspacePlan { /* private workspace and commands */ }
```

| Symbol | Signature |
|---|---|
| `BloodWorkspace.at` | `(repository: Repository, workspace_dir: str, move members: Vec<BloodMember>) -> BloodWorkspace` |
| `BloodWorkspace.resolve` | `(workspace: BloodWorkspace) -> BloodWorkspace needs { std.sys.Fs } fails { std.sys.IoError }` |
| `BloodWorkspace.with_compat_headers` | `(move workspace: BloodWorkspace, headers: [str]) -> BloodWorkspace` |
| `BloodWorkspace.root_dir` | `(workspace: BloodWorkspace) -> str` |
| `BloodWorkspace.member_dir` | `(workspace: BloodWorkspace, member: str) -> str` |
| `BloodWorkspace.manifest_path` | `(workspace: BloodWorkspace, member: str) -> str` |
| `BloodWorkspace.local_paths` | `(workspace: BloodWorkspace) -> Vec<(str, str)>` |
| `BloodWorkspace.overlay` | `(workspace: BloodWorkspace) -> FileOverlay` |
| `BloodWorkspace.overlay_on` | `(workspace: BloodWorkspace) -> bool needs { FsProcess } fails { std.sys.IoError, std.Malformed }` |
| `BloodWorkspace.overlay_off` | `(workspace: BloodWorkspace) -> bool needs { FsProcess } fails { std.sys.IoError }` |
| `BloodWorkspace.overlay_status` | `(workspace: BloodWorkspace) -> OverlayStatus needs { std.sys.Fs } fails { std.sys.IoError }` |
| `BloodWorkspace.blood` | `(workspace: BloodWorkspace, label: str, member: str) -> BloodCommand` |
| `BloodCommand.with_args` | `(move command: BloodCommand, args: [str]) -> BloodCommand` |
| `BloodCommand.arg` | `(move command: BloodCommand, arg: str) -> BloodCommand` |
| `BloodCommand.with_env` | `(move command: BloodCommand, move env: Env) -> BloodCommand` |
| `BloodCommand.env_var` | `(move command: BloodCommand, key: str, value: str) -> BloodCommand` |
| `BloodWorkspace.check` | `(workspace: BloodWorkspace) -> BloodCommand` |
| `BloodWorkspace.lint` | `(workspace: BloodWorkspace) -> BloodCommand` |
| `BloodWorkspace.test` | `(workspace: BloodWorkspace, no_cache: bool) -> BloodCommand` |
| `BloodWorkspace.test_member` | `(workspace: BloodWorkspace, member: str) -> BloodCommand` |
| `BloodWorkspace.plan` | `(workspace: BloodWorkspace) -> BloodWorkspacePlan` |
| `BloodWorkspacePlan.then` | `(move plan: BloodWorkspacePlan, move command: BloodCommand) -> BloodWorkspacePlan` |
| `BloodWorkspacePlan.is_empty` | `(plan: BloodWorkspacePlan) -> bool` |
| `BloodWorkspacePlan.planned_commands` | `(plan: BloodWorkspacePlan) -> Vec<BloodCommand>` |
| `BloodWorkspace.run` | `(workspace: BloodWorkspace, move command: BloodCommand) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed }` |
| `BloodWorkspacePlan.run` | `(move plan: BloodWorkspacePlan) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed }` |

## `blood/package_lock.blood`

```blood
pub struct BloodLockPolicy {
    pub required_urls: Vec<str>,
    pub require_manifest_tags: bool,
    pub reject_local_paths: bool,
}

pub struct BloodPackageLock {
    pub repository: Repository,
    pub package_directory: str,
    pub package_name: str,
}

pub struct BloodPackageLockResult {
    pub code: u8,
    pub lock_text: str,
    pub error: str,
}
```

| Symbol | Signature |
|---|---|
| `BloodLockPolicy.validate_manifest` | `(policy: BloodLockPolicy, manifest_text: str) -> Option<str>` |
| `BloodLockPolicy.validate_lock` | `(policy: BloodLockPolicy, manifest_text: str, lock_text: str) -> Option<str>` |
| `BloodPackageLock.at` | `(repository: Repository, package_directory: str, package_name: str) -> BloodPackageLock` |
| `BloodPackageLock.manifest_path` | `(lock: BloodPackageLock) -> str` |
| `BloodPackageLock.generate` | `(lock: BloodPackageLock) -> BloodPackageLockResult needs { Tooling } fails { std.sys.IoError, std.Malformed }` |

## `blood/toolchain.blood`

```blood
pub struct BloodToolchainTarget {
    pub platform: str,
    pub archive_sha256: str,
}

pub struct BloodToolchain {
    pub repository: Repository,
    pub cache_root: str,
    pub version: str,
    pub log_prefix: str = "toolchain",
}
```

| Symbol | Signature |
|---|---|
| `BloodToolchain.ensure_cached` | `(toolchain: BloodToolchain, target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed }` |
| `BloodToolchain.cached_executable` | `(toolchain: BloodToolchain, target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed }` |
| `BloodToolchain.resolve_host` | `(toolchain: BloodToolchain, macos_target: BloodToolchainTarget) -> Option<str> needs { Tooling } fails { std.sys.IoError, std.Malformed }` |

## `release/target.blood`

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

| Symbol | Signature |
|---|---|
| `ArchiveFormat.extension` | `(format: ArchiveFormat) -> str` |
| `TargetPlatform.named` | `(platform: str, format: ArchiveFormat, executable_suffix: str) -> TargetPlatform` |
| `TargetPlatform.for_host` | `(os_name: str, arch_name: str) -> Option<TargetPlatform>` |
| `TargetPlatform.detect_host` | `(repository: Repository) -> Option<TargetPlatform> needs { ProcessEnv } fails { std.sys.IoError }` |
| `TargetPlatform.executable_name` | `(target: TargetPlatform, product: str) -> str` |
| `TargetPlatform.archive_name` | `(target: TargetPlatform, product: str, version: str) -> str` |
| `TargetPlatform.tar_ownership_args` | `(target: TargetPlatform) -> Vec<str>` |

## `release/archive.blood`

| Symbol | Signature |
|---|---|
| `blood_archive_root` | `(listing: str) -> Option<str>` |
| `powershell_quote` | `(text: str) -> str` |
| `compress_archive_powershell_script` | `(binary_path: str, license_path: str, archive_path: str) -> str` |
| `tar_ownership_args` | `(platform: str) -> Vec<str>` |
| `tar_path_for_gzip_archive` | `(archive_path: str) -> str` |
| `verify_archive_command` | `(archive_path: str, work: str, binary_name: str, move args: Vec<str>, expected_text: str) -> bool needs { FsProcessEnv } fails { std.sys.IoError }` |

## `release/artifact.blood`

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

| Symbol | Signature |
|---|---|
| `ReleaseArtifact.binary_path` | `(artifact: ReleaseArtifact) -> str` |
| `ReleaseArtifact.license_path` | `(artifact: ReleaseArtifact) -> str` |
| `ReleaseArtifact.archive_path` | `(artifact: ReleaseArtifact) -> str` |
| `ReleaseArtifact.package` | `(artifact: ReleaseArtifact) -> ReleaseArtifactResult needs { FsProcessEnv, std.sys.Stdio } fails { std.sys.IoError, std.Malformed }` |

## `release/digest.blood`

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

| Symbol | Signature |
|---|---|
| `ArtifactDigest.resolve` | `(digest: ArtifactDigest) -> ArtifactDigestResult needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` |

## `release/container.blood`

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

| Symbol | Signature |
|---|---|
| `ContainerRuntime.ensure_ready` | `(runtime: ContainerRuntime) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `ContainerRuntime.ensure_rosetta` | `(runtime: ContainerRuntime) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `LinuxContainerBuilder.render_script` | `(builder: LinuxContainerBuilder, archive: str) -> str` |
| `LinuxContainerBuilder.build` | `(builder: LinuxContainerBuilder, target: LinuxContainerTarget) -> u8 needs { Tooling } fails { std.sys.IoError, std.Malformed }` |

## `distribution/manifest_set.blood`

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

| Symbol | Signature |
|---|---|
| `ManifestTemplateSet.at` | `(repository: Repository) -> ManifestTemplateSet` |
| `ManifestTemplateSet.from_directory` | `(move set: ManifestTemplateSet, directory: str) -> ManifestTemplateSet` |
| `ManifestTemplateSet.to_directory` | `(move set: ManifestTemplateSet, directory: str) -> ManifestTemplateSet` |
| `ManifestTemplateSet.with_files` | `(move set: ManifestTemplateSet, files: [str]) -> ManifestTemplateSet` |
| `ManifestTemplateSet.with_value` | `(move set: ManifestTemplateSet, key: str, value: str) -> ManifestTemplateSet` |
| `ManifestTemplateSet.render` | `(set: ManifestTemplateSet) -> ManifestRenderResult needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` |

## `distribution/winget.blood`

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

pub struct WinGetManifestSet {
    pub repository: Repository,
    pub template_dir: str,
    pub output_dir: str,
    pub files: Vec<str>,
    pub version: str,
    pub sha256: str,
}
```

| Symbol | Signature |
|---|---|
| `WinGetOptions.empty` | `(default_root: str) -> WinGetOptions` |
| `WinGetOptions.parse` | `(args: Vec<str>, start: u64, default_root: str) -> WinGetOptions` |
| `WinGetOptions.usage` | `(command_name: str) -> str` |
| `WinGetManifestSet.render` | `(set: WinGetManifestSet) -> ManifestRenderResult needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed }` |

## `distribution/homebrew.blood`

```blood
pub struct HomebrewTap {
    pub repository: Repository,
    pub name: str,
    pub formula_name: str,
    pub directory: str,
}
```

| Symbol | Signature |
|---|---|
| `HomebrewTap.at` | `(repository: Repository, name: str, formula_name: str, directory: str) -> HomebrewTap` |
| `HomebrewTap.list_contains_formula` | `(text: str, formula_name: str) -> bool` |
| `HomebrewTap.formula_is_installed` | `(tap: HomebrewTap) -> bool needs { ProcessEnv } fails { std.sys.IoError }` |
| `HomebrewTap.formula_path` | `(tap: HomebrewTap) -> str` |
| `HomebrewTap.prepare` | `(tap: HomebrewTap, formula_source: str) -> u8 needs { FsProcessEnv, std.sys.Stdio } fails { std.sys.IoError }` |
| `HomebrewTap.install` | `(tap: HomebrewTap) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `HomebrewTap.test` | `(tap: HomebrewTap) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` |
| `HomebrewTap.installed_program` | `(tap: HomebrewTap) -> Command needs { ProcessEnv } fails { std.sys.IoError }` |
| `HomebrewTap.cleanup` | `(tap: HomebrewTap) -> bool needs { FsProcessEnv }` |

## `cli/cli.blood`

```blood
@derive(Copy, Eq, Show)
pub enum ExitCode {
    Success,
    Failure,
    Usage,
}
```

| Symbol | Signature |
|---|---|
| `ExitCode.as_u8` | `(code: ExitCode) -> u8` |
| `cli_usage_report` | `(move usage: cli.Usage) -> u8 needs { std.sys.Stdio }` |
| `root_option` | `(args: Vec<str>, start: u64, default_root: str) -> str` |
| `flag_value` | `(args: Vec<str>, start: u64, flag: str) -> Option<str>` |
| `flag_present` | `(args: Vec<str>, start: u64, flag: str) -> bool` |
