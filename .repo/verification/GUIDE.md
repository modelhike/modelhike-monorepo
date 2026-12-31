# ModelHike refactor verification guide

This repository uses package-owned Blood tests and existing `just` gates to
verify large refactors. There is no separate external verification harness:
fixtures and assertions live with the packages that own the behavior, and
repository orchestration lives in `tools/` and the root `justfile`.

## Test layout

- **Unit tests** stay co-located with their implementation files
  (`src/<package>/src/**/*_tests.blood`).
- **Integration tests** live under `src/modelhike/tests/` and exercise
  cross-subsystem behavior and fixture files.
- **Fixtures** live under `src/modelhike/tests/fixtures/`:
  - `verify/` — `leave`, `inventory`, `order_payment` verification models.
  - `regex_golden/` — regex golden corpus and expected captures.
  - `react/` — realistic React blueprint input (`app.modelhike`,
    `common.modelhike`, `main.tconfig`).
  - `refactor_corpus/` — malformed recovery/syntax, Unicode/CRLF spans,
    precedence/duplicates/lowering, adversarial semantics, and realistic mixed
    model fixtures; see `src/modelhike/tests/fixtures/refactor_corpus/README.md`.
- Blood treats every `*/tests/*` file as test-only. Do not put library/public
  API code under `tests/`; the generated public `VerifyFixtures` API stays in
  `src/modelhike/src/embedding/verify_embedded.blood`.

## Fast local gate

Use during development and for focused subsystem changes:

```sh
# Focused package loops
just fast-core
just fast-blueprints
just fast-cli
just fast-regex

# Targeted integration/property tests
just workspace --in modelhike test tests/refactor_regression_tests.blood
just workspace --in modelhike test tests/refactor_property_tests.blood
just workspace --in modelhike-blueprints test src/wasm/playground_tests.blood
just workspace --in modelhike-blueprints test src/wasm/blueprints_playground_tests.blood
just workspace --in modelhike-cli test src/cli/cli_tests.blood
```

`just fast <project>` and `just workspace ...` apply the temporary dependency
overlay automatically. Run overlay-using commands sequentially; never edit
`package.blood` manifests while an overlay is active. If interrupted, run
`just overlay-restore` and inspect `src/*/package.blood` before continuing.

## Full refactor gate

Run before accepting a large refactor. Run the commands sequentially so the
workspace overlay is never held by two commands at once:

```sh
just gate
just wasm-parity
just markdocs check
just markdocs verify
```

- `just gate` runs `check`, `lint`, uncached workspace tests (all four
  packages), then uncached `repokit`/`tools` tests.
- `just wasm-parity` builds a fresh `modelhike_playground.wasm`, emits native
  expected responses for the parity corpus, and compares raw `pg_run` bytes
  (before JSON parsing), five invalid-UTF-8 replacement cases, exact-capacity
  output, and the high-bit truncation protocol.
- `just markdocs check` validates Markdoc content and links.
- `just markdocs verify` builds MarkDocs and runs the non-browser example,
  model-guide, and lab worker/WASM smokes.
- For release-quality verification, `just gate-full` additionally runs website
  checks, CLI build, generated-app builds, browser UI smoke, and standalone
  playground smoke. It passed end to end in the latest verification pass.

Prerequisites: the Blood toolchain matching the workspace manifests, `node`
for `verify_wasm_parity.mjs`, Bun for MarkDocs scripts, and `just`. Observed
runtimes on a local run: `just gate` about 35 seconds (workspace tests ~32 s,
tooling tests ~1.7 s), `just wasm-parity` about 20 seconds (fresh WASM build
~6 s, native emitter ~12 s, raw verifier under 1 s), and MarkDocs check/verify
under a minute combined.

## Choosing a baseline

There is no built-in commit-to-commit comparison runner. Choose the baseline
explicitly from repository history:

1. Record the baseline and candidate revisions for the root and every nested
   package repository (`git rev-parse HEAD` and working-tree status).
2. For historical comparison, check out each revision in an isolated
   temporary directory (or temporary worktree) and run the same focused and
   full gates there; never switch or overwrite the active working tree.
3. Compare the resulting test results and any byte-for-byte artifacts
   (canonical JSON, diagnostics, rendered plans, golden files, WASM bytes)
   using `git diff --no-index` or the package tests.
4. Treat the baseline as evidence of current behavior, not as the
   specification. Investigate every divergence before accepting it.

## Adding a fixture

1. Place data files under the owning package's fixture directory
   (`src/modelhike/tests/fixtures/<group>/`). Keep fixture data out of `src/`.
2. Add a row to `src/modelhike/tests/fixtures/README.md` (and the group
   `README.md`) explaining the behavior and invariants it pins.
3. In package tests, load fixtures through a helper that probes package,
   workspace, sibling, and parent-workspace relative paths
   (`tests/fixtures/...`, `modelhike/tests/fixtures/...`,
   `../modelhike/tests/fixtures/...`, `../tests/fixtures/...`).
4. Prefer exact assertions for deliberate byte contracts (spans, diagnostics,
   canonical JSON, digests, rendered paths/modes) and structural/invariant
   assertions for semantic properties. Avoid opaque snapshots and assertions
   that only restate the implementation.

## Reproducing a failure

1. Run the narrowest test file or test name:
   ```sh
   just workspace --in modelhike test tests/refactor_regression_tests.blood
   just workspace --in modelhike test -k '<test-name-substring>' tests/refactor_property_tests.blood
   ```
2. Add `--show-output` for diagnostic output. Seeded property failures print
   the suite name, seed, replay token, and shrunk draws; reproduce with the
   printed token/seed where supported.
3. Read the first failing assertion (file, line, expected/actual values). If a
   test fails after a refactor, reduce the input and find the first divergent
   stage before changing code or assertions.
4. Do not refresh goldens, delete cases, or loosen assertions to get a green
   run.

## Reviewing an intentional behavior change

1. Reduce the change to a small reproducible fixture or test.
2. Identify the first stage where behavior differs (parse, hydrate, annotate,
   validate, lower, verify, monitor, render, persist, playground, CLI).
3. Classify it: candidate regression, confirmed pre-existing bug, incidental
   difference, or unresolved ambiguity. Use documented intent,
   architectural invariants, independent implementation agreement, or a
   concrete incorrect outcome as evidence.
4. Restore candidate regressions. For confirmed bugs, add a targeted test for
   the intended behavior and keep the correction separately reviewable from
   harness or cleanup changes.
5. Record the intentional difference and evidence in `.repo/verification/REPORT.md`.

## Simplicity review checklist

- Did the refactor remove duplication rather than move it?
- Did it clarify ownership (who owns state, effects, and public APIs)?
- Did it make effects or control flow more explicit?
- Did it use built-ins with genuinely equivalent semantics (including edge
  cases, ordering, Unicode, and numeric bounds)?
- Did it avoid unnecessary wrappers, adapters, or indirection?
- Are comments and docs still accurate and free of machine-specific details?

Fewer lines are useful evidence, not the definition of better code.
