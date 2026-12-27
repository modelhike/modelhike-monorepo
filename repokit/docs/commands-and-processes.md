# Commands and processes

`repokit` models child processes as immutable value-style `Command` objects, ordered `Env` overrides, and composable `CommandPlan` sequences.

## `Env`

`Env` stores ordered environment overrides with last-write-wins semantics for duplicate keys.

```blood
let overrides = repokit.env { e =>
    e.set("MODE", "debug")
    e.set("BLOOD_NO_VERDICT_CACHE", "1")
    e.set("MODE", "release")
}
assert overrides.get("MODE") == .Some("release")
assert overrides.get("BLOOD_NO_VERDICT_CACHE") == .Some("1")
assert overrides.get("MISSING") == .None
```

| Function | Signature | Notes |
|---|---|---|
| `empty_env` | `() -> Env` | Empty override set |
| `env` | `(body: (mut Env) -> ()) -> Env` | Scoped builder; preferred at call sites |
| `Env.set` | `(mut env: Env, key: str, value: str)` | Replaces an existing key in place; otherwise appends |
| `Env.get` | `(env: Env, key: str) -> Option<str>` | Looks up an override |

When a command runs, `command_set_envs` merges `Env` over the current process environment: existing keys are replaced in place, new keys are appended. Unspecified variables are inherited.

## `Command`

A `Command` carries everything needed to launch one process:

```blood
pub struct Command {
    pub label: str,
    pub program: str,
    pub args: Vec<str>,
    pub cwd: str,
    pub env: Env,
}
```

### Construction

```blood
let direct = repokit.Command.new("check workspace", "blood", "/repo")
let from_vec = repokit.simple_step("git status", "git", ["status", "--short"].to_vec(), "/repo")
```

| Constructor | Signature |
|---|---|
| `Command.new` | `(label: str, program: str, cwd: str) -> Command` |
| `simple_step` | `(label: str, program: str, move args: Vec<str>, cwd: str) -> Command` |

`cwd = ""` inherits the caller's working directory.

### Fluent configuration

All fluent methods take ownership (`move`) and return the updated command, so they compose naturally:

```blood
let command = repo.command("build", "blood")
    .with_args(["build", "app.main", "--release"])
    .arg("--verbose")
    .in_dir(repo.path("tools"))
    .with_env(repokit.env { e => e.set("CI", "1") })
    .env_var("RUST_LOG", "info")
```

| Method | Signature | Behavior |
|---|---|---|
| `Command.with_args` | `(move step: Command, args: [str]) -> Command` | Replaces the entire argument vector |
| `Command.arg` | `(move step: Command, arg: str) -> Command` | Appends one argument |
| `Command.in_dir` | `(move step: Command, directory: str) -> Command` | Sets working directory |
| `Command.with_env` | `(move step: Command, move env: Env) -> Command` | Replaces environment overrides |
| `Command.env_var` | `(move step: Command, key: str, value: str) -> Command` | Sets one environment override |

`Repository.command(label, program)` is shorthand for `Command.new(label, program, repository.root)`; `Repository.blood(label)` resolves `BLOOD` or `"blood"` and neutralizes inherited `BLOOD_TOOLCHAIN_ACTIVE` state so nested commands re-resolve workspace toolchain pins.

### Execution

| Method | Signature | Behavior |
|---|---|---|
| `Command.run` | `(move step: Command) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Prints `==> label`, inherits stdout/stderr, returns child exit code |
| `Command.capture` | `(move step: Command) -> std.sys.Output needs { ProcessEnv } fails { std.sys.IoError }` | Runs silently and captures stdout/stderr/status |
| `Command.capture_trimmed` | `(move step: Command) -> str needs { ProcessEnv } fails { std.sys.IoError }` | Trimmed stdout; returns `""` on non-zero status |
| `Command.succeeds` | `(move step: Command) -> bool needs { ProcessEnv }` | `true` only for exit code `0`; I/O errors return `false` |

`run` maps termination by signal or unknown status to exit code `1` and prints a diagnostic to stderr:

```text
step 'my label' killed by signal 9
step 'my label' ended with unknown status
```

`capture_trimmed` is useful for probes such as `which` or `--version`.

## `CommandPlan`

`CommandPlan` chains commands for deterministic execution.

```blood
let plan = repokit.command_plan()
    .then(repo.blood("check").with_args(["check"]))
    .then(repo.blood("lint").with_args(["lint"]))
    .then_if(run_tests, repo.blood("test").with_args(["test"])
        .env_var("BLOOD_NO_VERDICT_CACHE", "1"))

assert plan.len() == 2u64
let code = plan.run()?
```

| Method | Signature | Behavior |
|---|---|---|
| `CommandPlan.new` / `command_plan` | `() -> CommandPlan` | Empty plan |
| `CommandPlan.then` | `(move plan: CommandPlan, move step: Command) -> CommandPlan` | Appends a step |
| `CommandPlan.then_if` | `(move plan: CommandPlan, condition: bool, move command: Command) -> CommandPlan` | Appends only when `condition` is true |
| `CommandPlan.is_empty` | `(plan: CommandPlan) -> bool` | No steps |
| `CommandPlan.len` | `(plan: CommandPlan) -> u64` | Step count |
| `CommandPlan.run` | `(move plan: CommandPlan) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Runs in order, stops at the first non-zero code |
| `CommandPlan.run_parallel` | `(move plan: CommandPlan, width: u64) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Runs up to `width` steps concurrently and replays output in declaration order |

### Sequential vs parallel

- **Sequential (`run`)**: each step streams directly to the terminal with its `==> label` banner. The first non-zero exit code is returned immediately; remaining steps do not run.
- **Parallel (`run_parallel`)**: independent steps are launched through `std.sys.run_batch`. Output is captured and replayed **in declaration order** after completion so concurrent output never interleaves. The first non-zero exit code in declaration order is returned; all steps still run to completion.

```blood
let smokes = repokit.command_plan()
    .then(site.script("smoke").command())
    .then(site.script("smoke:model").command())
    .then(site.script("smoke:ui").command())
    .run_parallel(3u64)?
```

## Low-level runners and helpers

Use these when you need control beyond the fluent plan API.

| Function | Signature | Behavior |
|---|---|---|
| `run_step` | `(step: Command) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Same as `Command.run` |
| `run_steps` | `(steps: Vec<Command>) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Sequential steps, first non-zero wins |
| `run_steps_parallel` | `(steps: Vec<Command>, width: u64) -> u8 needs { ProcessStdioEnv } fails { std.sys.IoError }` | Parallel steps with ordered replay |
| `capture_step` | `(step: Command) -> std.sys.Output needs { ProcessEnv } fails { std.sys.IoError }` | Silent capture, no banner |
| `capture_trimmed` | `(program: str, move args: Vec<str>, cwd: str) -> str needs { ProcessEnv } fails { std.sys.IoError }` | Captures trimmed stdout; `""` on non-zero |
| `command_exists` | `(program: str, cwd: str) -> bool needs { ProcessEnv }` | Probes `which <program>`; never throws |
| `blood_program` | `() -> str needs { std.sys.Env }` | `BLOOD` env var when non-empty, else `"blood"` |
| `command_set_envs` | `(mut cmd: std.sys.Command, envs: Env) needs { std.sys.Env }` | Merges `Env` over the current environment onto a `std.sys.Command` |
| `output_text` | `(output: std.sys.Output) -> str` | Captured stdout as `str` |
| `output_code` | `(output: std.sys.Output) -> u8` | Exit code; signal/unknown map to `1` without printing |

### Reading captured output

```blood
let output = repo.command("check version", "blood").with_args(["--version"]).capture()?
if repokit.output_code(output) != 0u8 {
    let detail = repokit.output_text(output)
    // handle non-zero status
}
```

`capture_step` and `Command.capture` do not print the `==> label` banner; only `run_step` / `Command.run` and parallel replay do.

## Effects summary

| Operation | `needs` | `fails` |
|---|---|---|
| Configure `Env` / `Command` | none | none |
| `Command.run` / `run_step` / `run_steps` | `ProcessStdioEnv` | `std.sys.IoError` |
| `CommandPlan.run_parallel` / `run_steps_parallel` | `ProcessStdioEnv` | `std.sys.IoError` |
| `Command.capture` / `capture_step` / `capture_trimmed` | `ProcessEnv` | `std.sys.IoError` |
| `Command.succeeds` / `command_exists` | `ProcessEnv` | none |
| `blood_program` | `std.sys.Env` | none |

Host entry points that run commands typically declare `needs { repokit.Tooling }` and `fails { std.sys.IoError, std.Malformed }` when they also read files.
