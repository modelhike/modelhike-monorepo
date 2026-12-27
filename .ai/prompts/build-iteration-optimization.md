# Build & Tooling Iteration-Time Optimization Prompt

## Purpose

This document is a reusable prompt for an AI or engineer asked to **diagnose and reduce build, test, generation, and tooling iteration time in any repository**. Attach it when the feedback loop feels slow: long compiles, slow tests, repeated codegen, sluggish scripts, expensive e2e suites, or slow CI.

It is repository-agnostic. It contains no project-specific paths or assumptions. Everything needed to adapt it is in the "Establish context" section below.

The objective is to **shorten the developer's inner loop** (save → check → test → feedback) and secondarily pre-commit and CI time, **without weakening correctness, determinism, release behavior, or offline/standalone guarantees**.

## How to use this document

1. Fill in "Establish context" for the target repository.
2. Work through the phases in order: **measure → rank → change → verify**. Do not skip straight to changes.
3. Record every measurement and every change in the deliverable format at the end.
4. Treat the "Ground rules" and "Safety and verification" sections as hard constraints.

---

## Ground rules

- **Measure before changing.** Never optimize based on intuition alone. If you cannot measure a bottleneck, say so and propose how to instrument it.
- **Optimize wall-clock critical path, not CPU.** A task can be busy on many cores and still be the critical path; another can use one core and dominate wall time. Measure both.
- **Separate cold from warm.** The first run includes dependency resolution, cache misses, and full compilation. The warm run is the real inner loop. Report both.
- **Preserve correctness contracts.** Do not skip tests, disable proofs, weaken checks, change generated output semantics, or break determinism to save time.
- **One change at a time, measured.** Make a change, re-measure the same baseline command, record the delta. Revert changes that do not help.
- **Prefer structural wins over micro-optimizations.** Skipping work entirely beats making the same work slightly faster.
- **Do not break parallel safety, caching correctness, or failure propagation** (exit codes and error output must remain visible).

---

## Establish context

Fill this in before starting (from the repo itself and by asking the user if needed):

- **Primary pain:** what feels slow? (e.g. save→feedback, unit tests, full suite, codegen, docs build, e2e/browser tests, CI)
- **Primary loop commands:** the exact commands a developer runs most often, and the expected frequency (per save, per commit, per PR, CI-only).
- **Build/test tooling:** compiler(s), build system(s), task runner(s), package manager(s), test runner(s), code generators, bundlers, container tooling.
- **Repository structure:** monorepo or single package? package/workspace boundaries? dependency graph between packages?
- **Generated artifacts:** what is generated, where, by what command, and what consumes it.
- **Heavy external toolchains:** e2e/browser runners, generated app stacks, database/containers, language runtimes, cloud services.
- **Correctness contracts:** determinism requirements, reproducibility, offline requirements, generated-output contracts, cache-safety requirements, CI gates that must remain.
- **Known constraints:** machine specs, CI runner specs, required tools, supported platforms, network restrictions.
- **Existing instrumentation:** timing flags, profiles, test reports, CI timings, existing caches.

---

## Phase 1: Establish baseline

Do not change anything yet. Produce numbers.

### 1.1 Define the commands to measure

Pick a small set of representative commands, at minimum:

- the **fast inner-loop command** the developer wants to run frequently;
- the **pre-commit / affected** command;
- the **full verification gate**;
- the **slowest specialist command** (e2e, generated-app build, docs export, packaging).

### 1.2 Measure wall time, cold and warm

For each command:

- run once cold (clear relevant caches if safe, or note that it is cold);
- warm up at least once (discard the first warm result if startup/first-touch effects are expected);
- run at least 3–5 warm runs and report the median (also min and max if variance is high);
- use a timing wrapper (`time`, `/usr/bin/time -v`, `hyperfine`, `Measure-Command`, etc.);
- record exit code and wall time; note if the command was killed/timed out.

Measurement rigor:

- **Keep conditions constant** when comparing before/after: same machine, same load, same tool versions, same cwd, same environment, same cache state.
- **Separate cold vs warm explicitly.** Do not compare a cold baseline to a warm "after".
- **Watch for noise:** other builds, IDE indexing, background servers, thermal throttling, network. If variance is high, increase run count and use median, or interleave A/B runs.
- **Wall time vs CPU time vs peak memory:** report wall time primarily (that is what developers wait on), plus CPU/memory when relevant to explain it. A build using 8 cores for 60 s of CPU but 20 s wall is parallel-bound; one using 1 core for 60 s is serial-bound.
- **Record the exact command line and environment variables** used for each measurement.
- **Do not micro-benchmark** a single run and declare victory; confirm the improvement reproduces on repeat runs.

### 1.3 Break down the time

Where the tooling allows, decompose each command into phases and time each phase separately:

- dependency resolution / install / lockfile checks;
- environment or container setup;
- code generation / asset embedding / regeneration;
- manifest or configuration rewriting;
- parse / typecheck / compile / link;
- test discovery, compilation, and execution (separate compile of tests from running them);
- e2e/browser setup, server startup, test execution, teardown;
- docs build/export;
- packaging/signing;
- static analysis/lint.

If the tooling has built-in profiling, use it first (e.g. compiler timing flags, test `--slowest N`, test profiling env vars, build-system profiler, browser trace, OS sampler). Only add custom instrumentation where built-ins are missing.

#### Diagnostic command cookbook (examples — adapt to the stack)

Generic timing:

```sh
# simple wall time
time <command>

# detailed CPU/RSS/wall, Linux/macOS differences
/usr/bin/time -v <command>          # GNU/Linux
/usr/bin/time -l <command>          # macOS

# repeated runs with warmup and statistics
hyperfine --warmup 1 --runs 5 '<command>'
hyperfine --prepare '<cache-clear command>' --runs 3 '<command>'   # cold measurements
```

Shell/tool-level instrumentation:

```sh
# trace a command's syscalls to find I/O or process-spawn bottlenecks (use sparingly; output is large)
strace -f -c <command>              # Linux
dtruss -f <command>                 # macOS (may require privileges)

# inspect lingering servers/processes after a run
ps -axo pid,ppid,etime,command | rg '<pattern>'
lsof -nP -iTCP -sTCP:LISTEN
```

Compiler/build/test tool profiles (choose what the repo uses):

- **C/C++/Rust/Go/Java/C#/etc.**: compiler timing flags (`-ftime-report`, `-Z time-passes`, `-Xclang -ftime-trace`, `cargo build --timings`, `go build -x`), build-system profiles (`gradle --profile`, Maven `-Dstyle.color=never` + timing plugin, CMake/Ninja `-d stats`), sampling profilers (`perf record`/`perf report`, `samply`, macOS Instruments, `py-spy`, async-profiler/JFR).
- **JavaScript/TypeScript**: `tsc --extendedDiagnostics`/`--generateTrace`, bundler analyzers (`vite build --debug`, `webpack --profile`, `rollup-plugin-visualizer`), `node --cpu-prof`, Chrome DevTools Performance/Trace, `bun --smol`/timing where relevant.
- **Test runners**: slowest-test reports, per-test timing output, `--fail-fast`/`-x`, sharding flags, profiler flags; in Blood specifically: `blood test --slowest N`, `--failed`, `--last`, `BLOOD_TEST_PROFILE=1`.
- **Build systems**: `bazel build --profile=profile.gz` + `bazel analyze-profile`, Buck2/Pants timing output, Turborepo/nx run summaries, `make --debug=time`.
- **Containers/CI**: Docker build `--progress=plain` + layer timing, CI job step durations (GitHub Actions step timings, GitLab job traces), cache hit/miss logs.
- **Browser/e2e**: Playwright trace viewer, per-test durations, server startup timing, `page.on('console')`/network waterfalls.

Use these to answer concrete questions: which phase dominates, which target/test/file dominates, is the work serial or parallel, is cache being hit, what is re-run unnecessarily.

### 1.4 Find the biggest individual offenders

- **Slowest tests/targets/files:** use the runner's slowest/failed/profile features or parse output. Record the top 10–20.
- **Slowest scripts/phases:** time individual stages.
- **Biggest inputs:** largest source files, generated files, embedded assets, fixtures, test data. Compile time often scales with generated file size and count.
- **Cache effectiveness:** measure cache hit/miss rates and whether caches persist across invocations. Check whether the loop is re-doing work every run because of timestamp churn, path rewriting, or unconditional writes.
- **Concurrency:** are independent jobs running serially? Are they serialized by a lock, a shared directory, a port, or a mutable shared file?
- **Fixed overhead:** process startup, interpreter startup, subprocess spawning, package-manager installs, network calls, container startup.
- **Failure/timing variance:** note commands that hang, time out, or leave background processes/servers alive.

### 1.5 Produce the baseline table

```text
Command | Cold | Warm median (min–max) | Phases (top 3) | Slowest items | Cache hit rate | Notes
```

Also record: machine/CI specs (CPU, RAM, disk type), tool versions, environment variables, date, and exact commands.

### 1.6 Instrumentation and cache inspection checklist

- Does the build/test tool report its own timings or profiles? Enable them before writing custom timers.
- Is there a cache directory (compiler cache, build cache, test cache, package cache)? Measure its size, hit rate, and whether it persists between runs.
- Which files change between runs (check mtimes/hashes before and after)? Unexpected changes often explain cache misses.
- Are there background processes/daemons/servers from previous runs still alive or holding locks/ports?
- Are parallel jobs actually overlapping (measure CPU utilization and wall time)?
- Is the critical path serialized by a lock, a shared temp dir, a fixed port, a global manifest rewrite, or a single-threaded step?
- Is the loop paying for work that is irrelevant to the changed files (full build/full test/full e2e)?
- Is the toolchain's incremental mode enabled and actually used?
- Does CI run the same commands as local? Compare timings to spot environment/cache differences.

---

## Phase 2: Rank bottlenecks

List bottlenecks in descending order of wall-clock impact on the primary loop. For each, state:

- **evidence** (measurement or profile);
- **cause** (why the time is spent);
- **fix class** (see Phase 3);
- **expected impact** (high/medium/low, with reasoning);
- **risk** (correctness/cache/parallel-safety).

Apply Amdahl's law: optimizing a 10% stage by 90% saves 9%; optimizing a 50% stage by 50% saves 25%. Prefer the latter.

---

## Phase 3: Fix patterns

Use these as a menu, matched to the measured bottleneck. Do not apply all of them blindly.

### A. Avoid work entirely (highest leverage)

- **Skip unchanged writes.** Generators and exporters should compare existing output bytes with new output and skip the write (and downstream recompilation) when identical.
- **Fingerprint inputs.** Hash/digest inputs (files, configs, dependencies, tool versions) and skip regeneration/builds when the fingerprint is unchanged.
- **Per-target fingerprints.** Regenerate only the bundle/asset that changed, not every target.
- **Affected-only selection.** Run tests/builds only for packages/targets affected by changed files (use the repo's dependency graph).
- **Incremental caches.** Use the compiler/build system's incremental cache; make sure it persists between runs and is not invalidated by avoidable file churn.
- **Lazy loading.** Do not load or embed large assets unless the path that needs them runs.
- **Avoid redundant installs.** Cache dependencies; skip reinstall when lockfile unchanged.

### B. Do less per loop

- **Tiered verification.** Provide explicit fast / medium / full commands:
  - fast: check + focused tests for the touched area;
  - medium: affected packages/targets + relevant smoke;
  - full: everything, cache-disabled where correctness requires, plus e2e and generated-app builds.
- **Selective tests.** Use file-scoped runs, name filters (`-k`, `--filter`), failed-only (`--failed`), last-run (`--last`), tags, and sharding.
- **Keep expensive tests out of the inner loop.** Browser/e2e suites, generated-app builds, packaging, and docs export belong to medium/full/CI tiers unless the change touches them.
- **Reduce generated/compile input.** Split or externalize huge generated files and embedded blobs so ordinary builds do not pay for them; load large runtime artifacts from disk in development while keeping self-contained release builds.
- **Minimal dev profile.** If the toolchain supports it, use a dev build profile that omits release-only assets/checks; keep release unchanged.

### C. Parallelize safely

- Identify independent jobs (packages, test files, targets) and run them concurrently **only after** removing shared mutable state.
- Remove global locks, shared output directories, fixed ports, and shared temp files that serialize or race jobs.
- Shard the slowest test suite if it dominates and cannot be reduced otherwise.
- Respect machine core count; do not oversubscribe.
- Verify parallel runs produce identical results to serial runs.

### D. Reduce fixed overhead

- **Persistent state instead of per-command setup.** If every command rewrites/restores manifests, configs, or environments, provide an explicit session mode (apply once, run many commands, restore once).
- **Avoid timestamp churn.** Copy/rewrite operations that change file mtimes without changing content can invalidate caches; compare bytes before replacing.
- **Reuse long-lived servers and daemons** instead of starting/stopping per invocation, with reliable cleanup.
- **Prefer compiled/long-lived tooling for hot orchestration**; measure interpreter/process startup cost first.
- **Avoid network in the inner loop**; cache or vendor what is needed.

### E. Feedback and workflow

- **Watch mode** for fast feedback on file changes, running only the fast tier.
- **Fast failure** (`--fail-fast`/`-x`) for inner loop; full collection for CI if desired.
- **Stream child output** and propagate exit codes; never swallow errors.
- **CI alignment:** CI should run the same recipes/commands as developers, with caching (dependency, build, and remote caches where available), fail-fast ordering (cheapest checks first), and the full gate only there.
- **Instrument regularly** (timing summaries, slow-test reports) so regressions are visible.

---

## Cache design and invalidation

Any caching/fingerprinting you add must be **correct first, fast second**. Design it explicitly:

### What goes into a cache/fingerprint key

Include every input that can change the output:

- **Content inputs:** source files, resources, templates, generated artifacts, config files, lockfiles, test fixtures.
- **Toolchain identity:** compiler/build-tool/test-runner versions and relevant flags/options (release vs dev, target, feature flags, environment variables that alter output).
- **Environment that affects output:** OS/arch, target triple, locale where relevant, env vars read by generators/builds.
- **Dependency versions:** resolved lockfile/dependency graph digest, not just top-level versions.
- **Output-affecting configuration:** build profiles, feature toggles, codegen settings.
- **Schema/format version of your own cache** — bump it when cache semantics change.

Do **not** key on: file mtimes alone (churn/staleness), cwd unless it affects output, or partial inputs (e.g. file contents without tool version).

### Hash strategy

- Prefer **content hashing** (SHA-256 or similar) over mtime/size when correctness matters; use mtime as a cheap first filter only if you also handle the content-change-with-same-mtime case.
- Hash the **inputs** to decide whether to regenerate/rebuild; hash the **outputs** to decide whether a write is needed (skip unchanged writes).
- Keep fingerprints deterministic: sorted file paths, normalized line endings, no timestamps in hashed content, no absolute machine paths unless required.

### Cache invalidation test matrix

Test these explicitly:

| Scenario | Expected behavior |
|---|---|
| No inputs changed, run again | cache hit; work skipped; output byte-identical |
| One input file content changed | cache miss for affected target only; rebuild/regenerate |
| Input file touched (mtime only) | content-based cache still hits (if content hashing) |
| Tool version / flags changed | cache miss |
| Config/env that affects output changed | cache miss |
| Output file deleted manually | regenerated |
| Cache directory deleted | cold rebuild works |
| Interrupted run leaves partial cache/state | next run detects/recovers, no stale result served |
| Concurrent runs with same cache key | no corruption; identical results |

### Remote caches / CI caches

- CI cache keys should include dependency lockfile hash + tool versions + OS/arch + relevant config; restore-keys for partial fallback are fine only if correctness is unaffected.
- Remote cache must be content-addressed or keyed by the same inputs as local; never trust a cache entry without verifying the key.
- Cache retention/size: prune old entries, document where caches live, and make cache clearing easy (`just clean-cache` or equivalent).

### Incremental build / cache failure debugging

When an incremental build or cache produces wrong results:

1. Reproduce with cache enabled vs disabled; if disabling fixes it, the cache is the culprit.
2. Check whether the cache key missed an input (tool version, config, env var, generated file, dependency lock).
3. Check for timestamp churn or partial writes (interrupted generator left a file rewritten without content change or a half-written output).
4. Check for shared mutable directories between parallel jobs or between old and new tooling.
5. Check for non-deterministic ordering in generated outputs (causing false cache misses or churn).
6. Check for stale lock/state files from a previous crashed run.
7. Add a test for the failing scenario (change input → must rebuild; unchanged → must hit) before fixing.
8. If a custom fingerprint is unreliable, consider hashing the full input set (content + tool versions + config) until the narrower key is proven correct.

---

## When to stop and how to prioritize

Optimization has diminishing returns; stop when the loop meets the team's practical target or when the next change has poor cost/benefit or unacceptable risk.

Suggested target bands (adjust to project):

- **Fast inner loop (save→feedback):** ideally < 10 seconds; acceptable up to ~30 seconds if it is the full check for the area.
- **Pre-commit / affected:** < 1–2 minutes.
- **Full gate:** whatever correctness requires; run in CI/pre-push, not every save.
- **Slow specialist suites** (e2e, generated apps, docs export): keep out of the inner loop; optimize separately only if they block PR turnaround.

Prioritize by:

1. Wall-clock impact on the **most frequent** loop (developer time × frequency).
2. Confidence in the measurement and fix.
3. Risk to correctness/parallel safety.
4. Effort and maintainability.

Do not spend a day optimizing a 5-second step by 1 second when a 60-second step runs every save and can be cut by 30. Record remaining opportunities rather than gold-plating.

---

## Team rollout

- Announce the new fast/medium/full commands; update README/CONTRIBUTING/AGENTS and any onboarding docs.
- Keep existing command names working (aliases/recipes) so muscle memory and scripts do not break abruptly.
- Make CI run the same recipes as developers so "works locally" matches CI behavior.
- Add timing visibility (e.g. gate prints per-step durations; watch mode shows elapsed time).
- Give developers the watch-mode command and the fast loop; make the full gate a deliberate pre-push/CI step.
- Watch for regressions after rollout (cache misses, stale artifacts, hanging servers) and keep the rollback path simple.
- Re-measure after a week of real use; adjust tiers/targets based on observed timings.

---

## Safety and verification

Every optimization must be verified against these checks:

- [ ] **Correctness equivalence:** generated outputs remain byte-identical for identical inputs where determinism is required; test results unchanged.
- [ ] **Cache correctness:** the cache invalidation test matrix passes (no-op hit, content change miss, mtime-only touch hit if content hashing, tool/flags change miss, config/env change miss, output deleted, cache deleted, interrupted state recovery, concurrent runs safe).
- [ ] **Full gate still exists and passes** (including any cache-disabled correctness mode the repo requires).
- [ ] **Determinism preserved:** repeated runs produce identical artifacts/ordering.
- [ ] **Failure visibility preserved:** errors, exit codes, and child output are not hidden.
- [ ] **Parallel safety verified** if concurrency was added (no races, identical results serial vs parallel).
- [ ] **Release/offline/standalone behavior preserved** (embedded assets, packaged artifacts, installers).
- [ ] **No stale background processes/servers/locks** left behind.
- [ ] **Before/after numbers recorded** for the same commands and conditions (same machine/load/tool versions, cold and warm, median of multiple runs).

---

## Deliverable format

Report your work in this structure:

1. **Context** — repository, tooling, primary loop, correctness constraints.
2. **Baseline** — table of measured commands (cold/warm/phases/slowest items), machine specs, tool versions.
3. **Bottleneck ranking** — evidence, cause, fix class, expected impact, risk.
4. **Changes made** — for each: file/path, what changed, why, measured before/after delta.
5. **Correctness evidence** — equivalence checks, cache invalidation test, full gate result, determinism check.
6. **Remaining opportunities** — ranked, with expected impact and effort, not yet done.
7. **Recommended inner-loop commands** — the fast/medium/full commands developers should now use.

Keep changes small and independently revertible where possible.

### Sample deliverable report (illustrative — replace with real data)

```text
## Context
Repo: example-monorepo (packages: core, api, web). Tooling: make + tsc + jest + Playwright.
Primary pain: save→test loop takes ~90s; full `make test` takes 7m.
Correctness constraints: generated API client must stay byte-identical; CI runs `make gate`.

## Baseline (2026-01-01, M3 Pro 12-core, 32 GB, warm cache unless noted)
Command              | Cold    | Warm median (min–max) | Top phases                     | Slowest items
---------------------|---------|-----------------------|--------------------------------|------------------------------
make test-core       | 4m10s   | 1m30s (1m25s–1m40s)   | tsc 55s, jest 30s, setup 5s    | core/tests/parser.test.ts 18s
make test (all)      | 7m40s   | 4m50s                 | core 1m30s, api 2m10s, web 1m | web/e2e 2m
make gate            | 12m     | 9m                    | + lint 2m, Playwright 2m       | 3 flaky e2e specs

## Bottleneck ranking
1. Full suite runs on every save (all packages + e2e) — evidence: `make test` breakdown; fix: tiered commands + affected-only selection; high impact, low risk.
2. tsc recompiles generated client on every run (3.8 MB generated file) — evidence: `tsc --extendedDiagnostics`; fix: split generated types / incremental `tsbuildinfo`; high impact.
3. jest runs serial across packages — evidence: CPU util 15%, wall 1m30s; fix: run packages in parallel; medium impact, medium risk (shared temp dirs).
4. Generated client rewritten every build even when unchanged — evidence: mtime changes; fix: compare bytes before write; medium impact.

## Changes made
- `Makefile`/`justfile`: added `just fast-core` (tsc --incremental + core jest) — 1m30s → 22s warm (6.8x).
- `scripts/gen-client.mjs`: skip write when output unchanged — eliminates downstream tsc rebuild when inputs unchanged (22s → 11s warm).
- `scripts/select-tests.mjs`: affected-package selection from `git diff` — `just affected` 4m50s → 55s for typical PR.
- `packages/api`: jest `--maxWorkers=2` per package, run packages concurrently — 2m10s → 50s.
- Added `just watch-core` (tsc --watch + jest --watch on core) — feedback ~2s after save.

## Correctness evidence
- Generated client bytes identical before/after on 5 fixture models.
- Cache invalidation: touching source without content change → cache hit; changing content → rebuild; tool version bump → rebuild.
- Full gate: `make gate` passes (12m, unchanged correctness); CI parity confirmed.
- Parallel runs match serial results; no stray processes after runs.

## Remaining opportunities
- web e2e 2m: keep out of inner loop; shard in CI (medium effort).
- api jest 50s: investigate top 3 slow tests with `--slowest 10` (low effort).
- tsc 11s: evaluate project references (medium effort, medium risk).

## Recommended inner-loop commands
- Save: `just watch-core` (or `just fast-core`)
- Pre-commit: `just affected`
- Full: `just gate` (pre-push/CI only)
```

---

## Anti-patterns to avoid

1. **Optimizing without measurement** — or optimizing a stage that is not the critical path.
2. **Weakening gates** — skipping tests, disabling proofs/checks, or removing correctness modes to go faster.
3. **Unsafe caching** — returning stale results when inputs changed, or hashing insufficient inputs (missing tool versions, config, env).
4. **Unconditional rewrites** of generated or config files that invalidate caches.
5. **Serializing everything through one lock or shared directory**, then calling it "safe".
6. **Parallelizing shared mutable state** without fixing the shared state first.
7. **Hiding errors or child output** to reduce noise.
8. **Optimizing only CI** while the local inner loop stays slow.
9. **Moving expensive e2e/generated-app builds into the inner loop** for convenience.
10. **Adding a heavier build system before exhausting skip/scope/caching/parallelism fixes**, unless measurement shows custom logic is unmaintainable.
11. **Comparing cold baseline to warm after** (or vice versa), or single-run benchmarking in a noisy environment.
12. **Keying caches on mtime alone** or missing tool versions/config/env in cache keys.
13. **Ignoring incremental-build failures** — stale cache hits and partial writes must be debugged and tested, not papered over.
14. **Rolling out new commands without docs/aliases** — developers revert to old slow habits or break CI.

---

## Final checklist

- [ ] Context filled in.
- [ ] Baseline measured cold and warm (median of multiple runs), with phase breakdown, slowest items, cache hit rates, and machine/tool details.
- [ ] Bottlenecks ranked with evidence.
- [ ] Changes implemented one at a time with before/after measurements under constant conditions.
- [ ] Cache/fingerprint keys include all output-affecting inputs; invalidation test matrix passes.
- [ ] Incremental-build failure scenarios (stale cache, partial write, shared dir, lock leakage) considered and tested.
- [ ] Fast/medium/full command tiers documented and rolled out (aliases/docs/CI parity/watch mode).
- [ ] Correctness and cache-safety checks passed.
- [ ] Full gate passes.
- [ ] Deliverable report written in the required format (with before/after numbers and remaining opportunities).
- [ ] Decision recorded on when to stop / next highest-value opportunity.
