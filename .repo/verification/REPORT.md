# Verification report — 2026-12-30

## Scope and revisions

This pass strengthened ModelHike's native verification mechanisms and
reorganized `src/modelhike` tests/fixtures. It did not perform a historical
commit-to-commit baseline comparison; the verification target was the current
workspace with package-owned tests, fixtures, property checks, fresh
native-vs-WASM parity, and the existing `just` gates.

| Repository | Revision | State |
|---|---|---|
| root workspace | `32563bd154cc` (`added branding assets`) | modified by this pass; pre-existing untracked/modified files preserved |
| `src/modelhike` | `8096b2fbb542` | working tree modified |
| `src/modelhike-blueprints` | `b2a1a132c566` | working tree modified |
| `src/modelhike-cli` | `2a4ee514ca9a` | working tree modified |
| `src/regex_builder` | `f6944f76a1a8` | unchanged |

No commits were created.

## Commands and observed results

| Command | Result |
|---|---|
| `just regen dsl` | Passed; all generated DSL and verification-fixture embeddings reported unchanged at their new paths. |
| `just regen playground` | Passed; playground web assets stayed byte-identical; the embedded WASM and its digest pins regenerated from the fresh build after the verifier codec and playground bridge changes. |
| Core gate (`VerificationSuite.gate`) | Passed as the first phase of the latest `just gate-full`. Check clean; lint reports 2 pre-existing advice items; **631 workspace tests** (modelhike 460, blueprints 52, CLI 68, regex_builder 51) + **133 tooling tests** (devtools 60, repokit 73) = **764 passed**. |
| `just wasm-parity` | Passed. Fresh `modelhike_playground.wasm` built; native emitter test passed; raw verifier compares 36 emitted cases, five invalid-UTF-8 ABI requests against native replacement-character outputs, exact-capacity output, and high-bit truncation. |
| `just markdocs check` | Passed; validated 47 Markdoc pages and internal links. |
| `just markdocs verify` | Passed; exported 47 pages, all 5 blueprint example smokes matched dry-run bytes, model-guide smoke passed, lab worker/WASM smoke passed. |
| `just gate-full` | Passed end to end after the final audit fixes: check/lint, 631 workspace tests, 133 tooling tests, fresh WASM parity (36 raw native/WASM cases, five invalid-UTF-8 ABI cases, exact-capacity and truncation), website check, CLI release build, MarkDocs build, all 5 blueprint example smokes with React/NestJS app builds, model-guide smoke, lab smoke, Chromium UI smoke, and standalone playground UI smoke. |

## What was compared at each stage

| Stage | Evidence / assertions | Comparison style |
|---|---|---|
| Parse / recovery | `tests/refactor_regression_tests.blood`: malformed fixtures (`malformed_recovery`, `malformed_method`, `malformed_annotation`, `malformed_tag`, `malformed_ownership`), surviving declarations, exact diagnostic codes/messages/locations. | Exact values and spans |
| Hydrate / annotate | Hydrated `artifact_kind`, mixins, DTO derived properties/overrides, module APIs, container pass-down APIs, module ports. | Exact values |
| Validate | Ordered diagnostic codes (`W304`, `W305`, `W306`, `W301`, `W308`; `E605`, `E606`, `E615`, `E618`, `E621`), exact line/column/byte spans and `line_content` for BOM/CRLF/UTF-8 fixture. | Exact values |
| Lower / model document | `ModelSpace.to_json()` and semantic fingerprint determinism, IR entity/field source spans, resolved constraints, explicit opaque coverage items, BFS tie-breaking (`states=6`, `edges=7`, exact violation ID/trace). | Exact canonical values |
| Semantics / replay | `BfsExplorer` vs `IrVerifyModel` agreement over 600 exhaustively enumerated compact profiles plus seeded profiles, including exact failure IDs, witness action keys, replay, and bounded/exhaustive state-edge counts; `Playground.verify_json` and `BehavioralDiff` agreement with `BfsExplorer` at exact state/depth cutoffs and depth-boundary violations; repeated-trigger behavior, decision-table/scoring/classification/reject outputs. | Exact outputs + invariants |
| Monitor / codecs | Uninterrupted vs checkpoint/resume equivalence (property test), checkpoint round-trip, all `RuntimeVal` state-codec variants including `Absent` and delimiter-bearing Unicode strings/keys, canonical/pretty JSON top-level and nested key-order invariance, escaping/empty containers, URL/date modifiers. | Exact byte/value equality |
| Render / persistence | Inline and container `ArtifactPlan` paths/tree/content/mode, deterministic repeated render, dry-run zero-write, rollback, symlink escape rejection, strict-publish gate denial and tamper detection, and host mode preservation (`0644` default and `0755` executable artifacts) through lenient and strict publication. | Exact outputs + invariants |
| Playground / blueprints | Native repeated `--model--`/delimiter handling, extreme `i64` bounds, repeated-run canonical JSON equality, deterministic sorted artifact plans and digests across all 5 official blueprints, local binary/mode preservation, and path-traversal rejection. | Byte/value equality |
| Native vs WASM | Freshly built WASM `pg_run` raw UTF-8 bytes vs native `BlueprintsPlayground.handle` outputs before `JSON.parse`, five invalid-byte sequences against native replacement-character requests, exact-capacity output, high-bit truncation, and exact state/depth cutoff responses. | Byte-for-byte |
| CLI | `--blueprints` vs `MODELHIKE_BLUEPRINTS` non-merging precedence, local blueprint shadowing during `dry-run`/`generate`, repeated-run byte-identical `validate`/`dry-run`/`generate` output. | Exact stdout/files |
| Regression corpus / goldens | All 437 pre-existing modelhike tests remain discovered and pass; regex golden corpus compared byte-for-byte. | Byte-for-byte |

### Byte-for-byte comparisons

- Canonical JSON (`JsonValue.encode_canonical`), pretty JSON (`encode_pretty`), `ModelSpace.to_json()`, and semantic fingerprint output.
- Diagnostics, source spans (`line`, `col`, `start_byte`, `end_byte`, `line_content`), and fixture default/description text.
- Rendered artifact contents, artifact paths/tree, modes, and repeated-run outputs.
- Official blueprint artifact SHA-256 digests and modes across repeated runs.
- Regex golden corpus expected files.
- Raw `pg_run` UTF-8 output bytes from freshly built WASM against native handler outputs (36 cases), plus five invalid-byte replacement equivalence cases, exact-capacity output, and truncation high-bit check.

## Behaviors verified unchanged

- All pre-existing package behavior covered by the 437 modelhike tests, 42 original blueprint tests, 65 original CLI tests, 51 regex tests, and 131 tooling tests continued to pass (with new tests added on top; 460 modelhike, 52 blueprint, 68 CLI, 51 regex, and 133 tooling tests now pass).
- Existing diagnostic ordering/locations for validation, W301/W302/W304/W305/W306/W308 behavior, E605/E606/E615/E618/E621 behavior, BFS/verifier cross-checking, monitor checkpoint behavior, persistence safety boundaries, and CLI exit/output contracts.
- Generated DSL and verification-fixture embeddings remained byte-identical after the fixture move. Playground web assets stayed byte-identical; the WASM embedding and digest pins intentionally changed to include the corrected verifier state codec and playground bridge fixes.

## Behaviors intentionally corrected and why

1. **`TemplateModifiers.format_date` UTF-8 stepping** (`src/modelhike/src/scripting/modifiers.blood`): previously advanced one byte per literal character, which could split multibyte UTF-8 literals in date patterns; now advances by full UTF-8 character width. Covered by a multibyte date-format regression test.
2. **Local blueprint loading determinism** (`src/modelhike/src/scripting/blueprint.blood`): `load_dir_recursive` now sorts directory entries and skips `.DS_Store`, so local blueprint asset order is deterministic across filesystems. Covered by a sorted local-directory test.
3. **`FiniteExploration.input_combos` at `i64::MAX`** (`src/modelhike/src/semantics/verifier.blood`): previously incremented past `i64::MAX`, trapping/overflowing; now emits `bound.hi` and breaks safely. Covered by an `i64::MAX` regression test.
4. **`Playground.profile_for` extreme bound clamping** (`src/modelhike-blueprints/src/wasm/playground.blood`): previously computed `high - low` and `low + 16` without overflow checks; now clamps safely for extreme signed bounds. Covered by an extreme-bounds playground test.
5. **Finite-state codec completeness** (`src/modelhike/src/semantics/verifier.blood`): `decode_state` discarded `RuntimeVal.Absent`, and structural delimiters in names/string values could corrupt parsing. The decoder restores `Absent`, and the encoder escapes `%`, `,`, `|`, `:`, and `>` in all string components; deterministic and seeded round trips pin every runtime variant and delimiter-bearing Unicode data.
6. **BFS cutoff safety and state-budget accounting** (`src/modelhike/src/semantics/verifier.blood`): the independent BFS checker previously stopped before checking invariant failures at the depth boundary and stopped as soon as its state count reached the cap, which could hide reachable violations and disagree with the reference verifier's bounded counts. It now checks boundary states and stops adding states only when the next unseen state would exceed the cap; fixed tests cover boundary counterexamples and a no-counterexample bounded graph against `IrVerifyModel`.
7. **WASM parity temporary cleanup on errors** (`tools/src/verification.blood`): emitter and Node spawn errors after creating the parity corpus now trigger cleanup. A tooling test forces a missing-executable spawn error and asserts the error propagates and the generated tree is removed.
8. **Playground verification cutoff alignment** (`src/modelhike-blueprints/src/wasm/playground.blood`): `Playground.verify_json` previously checked the depth limit before inspecting invariants, allowed states past `max_states`, and marked exact-capacity exhaustive spaces as cutoff. It now mirrors `BfsExplorer`/`IrVerifyModel` state and depth budgets, including boundary violations; tests compare counts, cutoffs, verdicts, and violation IDs across all three fixtures plus a depth-boundary violation model, and the behavior is pinned in raw WASM parity.
9. **Behavioral diff cutoff alignment** (`src/modelhike/src/semantics/behavioral_diff.blood`): the diff explorer had the same depth-boundary and state-cap drift. It now aligns with `BfsExplorer`, reports exact-capacity spaces as `Identical`, and tests compare reported state counts against BFS for exact and under-cap profiles.
10. **Playground step duplicate input keys** (`src/modelhike-blueprints/src/wasm/playground.blood`): repeated input names in one step produced duplicate JSON object keys in `trace[].inputs`. Inputs are now deduplicated with last-value-wins semantics matching `Command.args`.
11. **Blueprint overlay path traversal and non-directory entries** (`src/modelhike/src/scripting/blueprint.blood`): `BlueprintAggregator.bundle_named` could resolve names such as `../outside` outside the configured local overlay root, and a regular file at the target path caused a list error. Path-like names are rejected, non-directory targets are skipped, and local root discovery is sorted for deterministic `local_names`; regression tests cover traversal, absolute paths, dot names, backslash names, and a non-directory entry.
12. **Local blueprint binary and permission preservation** (`src/modelhike/src/scripting/blueprint.blood`): local blueprint loading silently dropped non-UTF-8 files and reset every asset mode to `0644`. It now preserves binary content and host permission bits (including executable scripts) with a `0644` fallback for virtual filesystems, matching embedded bundle semantics; tests cover binary bytes and executable mode.
13. **Monitor and conformance malformed input arrays** (`src/modelhike/src/semantics/monitor.blood`, `src/modelhike/src/semantics/conformance.blood`): malformed checkpoints or events with more input names than values could index out of bounds. Both paths now process the shared prefix safely; tests cover mismatched buffered checkpoint arrays and event encoding/expectations.
14. **Playground lowering uses annotation-processed model** (`src/modelhike-blueprints/src/wasm/playground.blood`): `lower_and_validate` validated an annotation-processed clone but lowered the original unprocessed model. It now lowers the same processed `ModelSpace`, matching the production pipeline.
15. **Empty lifecycle names in state codec** (`src/modelhike/src/semantics/verifier.blood`): the decoder discarded encoded empty lifecycle names; the canonical round trip now preserves empty names and values alongside delimiter-bearing strings.
16. **Artifact permission persistence** (`src/modelhike/src/pipeline/persist.blood`, `src/modelhike/src/pipeline/strict_publish.blood`): lenient and strict publication previously wrote every generated file with mode `0644`, discarding executable blueprint assets such as `gradlew`; the old test pinned that behavior despite constructing a `0o755` artifact. Publication now applies each artifact's permission bits with a `0644` zero-mode fallback, and strict staging/promotion carries the modes through `StagedPlan.modes`. Tests assert `0755` executable and `0644` default files on disk, plus strict stage/promote mode preservation; the CLI ad hoc test confirmed `generate` writes `run.sh` as `0755`.
17. **E621 diagnostic text** (`src/modelhike/src/pipeline/validate.blood`): the empty-parentheses tag message rendered `##tag()` and duplicated a second explanation after the first sentence; it now reports `#tag()` with one clear instruction. The exact-message test and the malformed-tag regression now pin the corrected text.

## Behaviors not yet verified

- **Historical commit-to-commit baseline comparison** (for example comparing old cleanup commits directly against each other) was not run in this pass; verification is repo-native tests/gates on the current workspace.
- **Performance/scaling measurements** were not run; no benchmark or memory/runtime scaling assertion is included.
- **CI workflow execution** was not run because no `.github/workflows` configuration exists in the repository.
- **WASM parity** covers the 36-case corpus and selected raw ABI boundary cases, including five malformed UTF-8 sequences, exact-capacity output, and a small-capacity truncation; it does not cover every possible byte sequence, output size, or allocator condition.
- **Malformed-input diagnostics per file** reflect current behavior: `ValidateModelsPass.syntax_file` reports the first syntax error per file (with E618 pre-scanned first), so additional malformed constructs are pinned in separate fixtures (`malformed_method`, `malformed_annotation`, `malformed_tag`, `malformed_ownership`) rather than all in one file.
- **Unbounded input spaces remain out of scope for exhaustive tests.** Seeded finite profiles and fixed fixtures pin representative behavior and boundary classes; they do not enumerate arbitrary model text, every integer interval, every filesystem topology, or all platform/runtime combinations.

## Controlled mismatch proof

A temporary harmless mutation changed `LineParser.current_span` column
initialization from `1` to `2` (`src/modelhike/src/modelling/line_parser.blood`).
Running:

```sh
just workspace --in modelhike test tests/refactor_regression_tests.blood
```

reported `2 failed of 11`:

- `malformed recovery preserves surviving declarations and pins E605 span` failed at `tests/refactor_regression_tests.blood:87` with `left 2 / right 1`.
- `unicode CRLF BOM fixture pins exact byte offsets and display columns` failed at `tests/refactor_regression_tests.blood:136` with `left 2 / right 1`.

The mutation was reverted; `just gate` subsequently passed.

## What the old process would have missed

- Multibyte UTF-8 date-pattern corruption (untested previously).
- Local blueprint loading order varying by filesystem and `.DS_Store` inclusion.
- `i64::MAX` overflow in bounded exploration and extreme playground bounds.
- Raw WASM/native byte or truncation drift because prior tests checked native substrings or pre-embedded WASM through `JSON.parse`.
- BOM/CRLF byte-offset vs display-column drift and diagnostic span/order changes across malformed input.
- BFS tie-breaking/witness replay drift, monitor checkpoint/resume divergence, and JSON key-order/empty-container codec drift.
- Loss of `RuntimeVal.Absent` when decoding canonical exploration state keys, and disagreement between the independent BFS checker and reference verifier at state/depth cutoffs.
- State-key collisions/corruption from comma/pipe/colon/arrow delimiters in runtime strings, keys, and lifecycle values.
- Missing bounded-verifier cross-checks for combinations of input intervals, role sets, state caps, and depth caps; a deterministic 600-profile matrix now complements seeded trials.
- CLI `--blueprints` vs `MODELHIKE_BLUEPRINTS` merging/precedence errors, local blueprint shadowing regressions, and repeated-run output nondeterminism.
- Playground/behavioral-diff cutoff drift, duplicate JSON input keys, blueprint overlay traversal/binary/mode loss, malformed monitor/conformance input arrays, unprocessed annotation lowering, empty lifecycle-name codec loss, and discarded executable modes during host publication.
