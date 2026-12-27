# Projects, graphs, and monorepos

`repokit` models a repository as a `Repository`, individual components as `Project` values, dependency relationships and watch areas as a `ProjectGraph`, and a multi-package checkout as a `Monorepo`. `ScriptProject` wraps script-runner projects (Bun, npm, pnpm, or custom).

## `Repository`

```blood
pub struct Repository {
    pub root: str,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `Repository.at` | `(root: str) -> Repository` | Stores a relative or absolute checkout root |
| `Repository.resolve` | `(move repository: Repository) -> Repository needs { std.sys.Fs } fails { std.sys.IoError }` | Resolves `root` to an absolute path |
| `Repository.path` | `(repository: Repository, relative: str) -> str` | Joins `relative` under `root` unless it is already absolute |
| `Repository.relative` | `(repository: Repository, path: str) -> str` | Normalizes both paths and strips the root prefix; returns `""` for the root itself and the normalized target when outside the root |
| `Repository.command` | `(repository: Repository, label: str, program: str) -> Command` | `Command.new(label, program, repository.root)` |
| `Repository.blood` | `(repository: Repository, label: str) -> Command needs { std.sys.Env }` | Command whose program is `BLOOD` or `"blood"`, with inherited `BLOOD_TOOLCHAIN_ACTIVE` state neutralized |
| `Repository.git` | `(repository: Repository) -> GitRepo` | Git context rooted at `repository.root` |
| `Repository.file_lock` | `(repository: Repository, lock_name: str) -> FileLock` | `FileLock.in_git(repository.root, lock_name)` |

Use `repository.resolve()?` when passing repository paths to child processes that change working directory, mount paths into containers, or compare against absolute filesystem paths.

## `Project`, `ProjectKind`, and `WatchGroup`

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

- `id`: short identifier used in dependency edges (`depends_on`) and `AffectedSet`.
- `name`: package name (for `BloodPackage`) or display name.
- `dir_name`: directory name under the workspace directory (used by `Monorepo.blood_workspace`).
- `path`: repository-relative path, normalized when matched.
- `kind`: `.BloodPackage` members are included in derived Blood workspaces; `.ScriptSite` and `.Custom` are not.
- `is_submodule`: when `true` and `<project_dir>/.git` exists, `Monorepo.collect_changes()` scans the submodule's own Git status.
- `depends_on`: IDs of projects this project depends on (upstream). Changes propagate downstream.
- `canonical_repo_url`: optional metadata for host tooling (for example, lock policy validation).
- `WatchGroup`: named set of repository paths that affect a non-project area (for example `"tooling"` or `"repo"`).

## `ProjectGraph`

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

### Construction and lookup

| Function | Signature | Behavior |
|---|---|---|
| `ProjectGraph.of` | `(move projects: Vec<Project>) -> ProjectGraph` | Builds a graph |
| `ChangeSet.from_paths` | `(paths: [str]) -> ChangeSet` | Builds a change set |
| `ProjectGraph.find` | `(graph: ProjectGraph, id: str) -> Option<Project>` | First project matching `id` |
| `ProjectGraph.by_kind` | `(graph: ProjectGraph, kind: ProjectKind) -> Vec<Project>` | Projects of a kind in declaration order |

### Ordering and dependents

`ProjectGraph.topological_order(graph) -> Vec<Project>` orders dependencies before dependents:

- Computes indegree from `depends_on`, ignoring edges that reference unknown project IDs.
- Repeatedly selects the first zero-indegree project in declaration order, preserving stable ties.
- If the graph contains a cycle, remaining projects are appended in declaration order rather than failing.

`ProjectGraph.direct_dependents(graph, id) -> Vec<Project>` returns projects whose `depends_on` contains `id` (declaration order).

`ProjectGraph.transitive_dependents(graph, id) -> Vec<Project>` returns `id` (when present in the graph) plus every downstream dependent, in topological order.

### Path matching

`ProjectGraph.match_path(graph, path) -> Option<Project>`:

1. Normalizes backslashes to `/`.
2. Selects projects where `path_is_within(normalized_path, normalized_project_path)` holds at a path-component boundary.
3. Chooses the project with the longest `path` prefix.
4. Returns `.None` when no project contains the path.

Example: with projects at `packages` and `packages/child`, `packages/child/src/a.blood` matches `packages/child`.

### Affected selection

```blood
let affected = graph.select_affected(
    repokit.ChangeSet.from_paths([
        "packages/alpha/src/a.blood",
        "justfile",
    ]),
    [
        repokit.WatchGroup { name: "repo", paths: ["justfile", "workspace.blood"].to_vec() },
    ].to_vec(),
)
```

`ProjectGraph.select_affected(graph, changes, watch_groups) -> AffectedSet`:

1. For every changed path, runs `match_path`; unique matched project IDs become `direct_ids` in first-match order.
2. Propagates transitively through dependencies in topological order, producing `project_ids` (direct projects and all downstream dependents, topologically ordered).
3. Matches watch groups: a group matches when any changed path is inside (`path_is_within(normalized_changed, normalized_watch_path)`) any of its paths. `watch_groups` contains unique matched names in declaration order.

`AffectedSet` helpers:

| Method | Signature | Behavior |
|---|---|---|
| `AffectedSet.has_project` | `(affected: AffectedSet, id: str) -> bool` | Membership in `project_ids` |
| `AffectedSet.has_watch_group` | `(affected: AffectedSet, name: str) -> bool` | Membership in `watch_groups` |
| `AffectedSet.is_empty` | `(affected: AffectedSet) -> bool` | No affected projects and no affected watch groups |

## `Monorepo`

```blood
pub struct Monorepo {
    pub repository: Repository,
    pub graph: ProjectGraph,
    pub watch_groups: Vec<WatchGroup>,
}
```

| Method | Signature | Behavior |
|---|---|---|
| `Monorepo.new` | `(move repository, move graph, move watch_groups) -> Monorepo` | Constructs a monorepo context |
| `Monorepo.resolve` | `(move monorepo: Monorepo) -> Monorepo needs { std.sys.Fs } fails { std.sys.IoError }` | Resolves `repository.root` to an absolute path |
| `Monorepo.project_dir` | `(monorepo: Monorepo, project: Project) -> str` | `repository.path(project.path)` |
| `Monorepo.collect_changes` | `(monorepo: Monorepo) -> ChangeSet needs { FsProcessEnv } fails { std.sys.IoError }` | Root and submodule Git status |
| `Monorepo.affected` | `(monorepo: Monorepo) -> AffectedSet needs { FsProcessEnv } fails { std.sys.IoError }` | `collect_changes()` + `select_affected()` |
| `Monorepo.blood_workspace` | `(monorepo: Monorepo, workspace_dir: str) -> BloodWorkspace` | Derives a workspace from `.BloodPackage` projects |

### Change collection

`Monorepo.collect_changes()`:

1. Runs `git status --porcelain=v1 --untracked-files=all` in `monorepo.repository.root` and parses paths with `GitRepo.changed_paths("")`.
2. For each project with `is_submodule == true` whose `<project_dir>/.git` exists, runs `GitRepo.at(project_dir).changed_paths(prefix)` where `prefix` is `project.path` plus a trailing `/` when needed.
3. Appends newly discovered paths, preserving order and avoiding duplicates.

Paths are normalized to `/` separators.

### Deriving a Blood workspace

`Monorepo.blood_workspace("src")`:

1. Iterates `graph.topological_order()`.
2. Keeps projects with `kind == .BloodPackage`.
3. Creates `BloodMember { dir: project.dir_name, package_name: project.name }` for each.
4. Returns `BloodWorkspace.at(repository, "src", members)`.

This makes `Project` definitions the single source of truth for both change selection and workspace overlays.

### Example

```blood
let monorepo = repokit.Monorepo.new(
    repokit.Repository.at(root),
    repokit.ProjectGraph.of([
        repokit.Project { id: "alpha", name: "alpha", dir_name: "alpha", path: "src/alpha", kind: .BloodPackage, is_submodule: true },
        repokit.Project { id: "beta", name: "beta", dir_name: "beta", path: "src/beta", kind: .BloodPackage, is_submodule: true, depends_on: ["alpha"].to_vec() },
        repokit.Project { id: "docs", name: "docs", dir_name: "docs", path: "web/docs", kind: .ScriptSite, is_submodule: true },
    ].to_vec()),
    [
        repokit.WatchGroup { name: "tooling", paths: ["tools", "repokit", "workspace.blood"].to_vec() },
    ].to_vec(),
)

let affected = monorepo.affected()?
let workspace = monorepo.blood_workspace("src")
```

## `ScriptProject` and `ScriptCommand`

`ScriptProject` wraps a JavaScript/TypeScript or custom script runner directory.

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

### Presets

| Constructor | `program` | `script_prefix` | `install_args` | `forwarded_separator` |
|---|---|---|---|---|
| `ScriptProject.bun(repo, dir)` | `bun` | `["run"]` | `["install", "--frozen-lockfile"]` | `"--"` |
| `ScriptProject.npm(repo, dir)` | `npm` | `["run"]` | `["ci"]` | `"--"` |
| `ScriptProject.pnpm(repo, dir)` | `pnpm` | `["run"]` | `["install", "--frozen-lockfile"]` | `"--"` |
| `ScriptProject.custom(repo, dir, program)` | caller-supplied | `[]` | `[]` | `""` |

### Builders and commands

| Method | Signature | Behavior |
|---|---|---|
| `ScriptProject.with_script_prefix` | `(move project, args: [str]) -> ScriptProject` | Overrides prefix tokens before the script name |
| `ScriptProject.with_install_args` | `(move project, args: [str]) -> ScriptProject` | Overrides dependency-install arguments |
| `ScriptProject.with_forwarded_separator` | `(move project, separator: str) -> ScriptProject` | Separator inserted before forwarded arguments when non-empty |
| `ScriptProject.directory_path` | `(project) -> str` | `repository.path(directory)` |
| `ScriptProject.command` | `(project, label: str) -> Command` | Command in `directory_path()` running `program` |
| `ScriptProject.install_command` | `(project) -> Command` | Command with label `"install project dependencies"` and `install_args` |
| `ScriptProject.script` | `(project, name: str) -> ScriptCommand` | Script invocation with empty forwarded args |
| `ScriptCommand.with_args` | `(move command, args: [str]) -> ScriptCommand` | Sets forwarded arguments |
| `ScriptCommand.command` | `(command) -> Command` | Builds the final `Command` |
| `ScriptCommand.run` | `(command) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Runs the built command |

`ScriptCommand.command()` constructs arguments in this order:

1. `script_prefix` tokens
2. `script_name`
3. `forwarded_separator`, only when `args` is non-empty and the separator is non-empty
4. `args`

The resulting `Command` uses label `"project script <script_name>"` and working directory `directory_path()`.

Example:

```blood
let site = repokit.ScriptProject.bun(repo, "web/docs")
site.install_command().run()?

let smoke = site.script("smoke").with_args(["--build-apps"])
smoke.run()?                                    // bun run smoke -- --build-apps

let plan = repokit.command_plan()
    .then(site.script("smoke:model").command())
    .then(site.script("smoke:ui").command())
plan.run_parallel(2u64)?
```

`ScriptCommand` converts to `Command` so it composes directly with `CommandPlan` for sequential or parallel execution.

## Testing project graphs

`ProjectGraph` functions are pure and need no services:

```blood
test "project graph propagates transitive dependents" {
    let graph = repokit.ProjectGraph.of([
        repokit.Project { id: "alpha", name: "alpha", dir_name: "alpha", path: "packages/alpha", kind: .BloodPackage },
        repokit.Project { id: "beta", name: "beta", dir_name: "beta", path: "packages/beta", kind: .BloodPackage, depends_on: ["alpha"].to_vec() },
        repokit.Project { id: "gamma", name: "gamma", dir_name: "gamma", path: "packages/gamma", kind: .BloodPackage, depends_on: ["beta"].to_vec() },
    ].to_vec())
    let affected = graph.select_affected(
        repokit.ChangeSet.from_paths(["packages/alpha/src/a.blood"]),
        Vec.new<repokit.WatchGroup>(),
    )
    assert affected.direct_ids == ["alpha"].to_vec()
    assert affected.project_ids == ["alpha", "beta", "gamma"].to_vec()
}
```
