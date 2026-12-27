# Type-Local Refactoring & Cleanup Prompt (ModelHike)

Use this prompt when cleaning up ModelHike code that has drifted toward
centralized "mega-functions", global switches, duplicated dispatch, stale
facades, or test/file names that no longer match the implementation.

The goal is not merely fewer lines or prettier files. The primary goal is
**compiler-enforced completeness**: the compiler, not a developer's memory or a
runtime check, must force required work to exist.

Concretely, that means:

- Every required behavior is an abstract trait method with no permissive default
  body. A type that omits the behavior does not compile.
- Every closed set of variants is handled by exhaustive `match` with no `_ =>`
  wildcard. Adding a variant breaks compilation in every dispatcher that must
  handle it.
- Every generic driver states the exact bounds it needs (`T: ModelJson`,
  `T: ModelType<Id>`, `W: ModelWrapper`). Calling it with an incomplete type
  does not compile.
- Adding a new model type or variant must fail compilation in the places that
  must be updated. It must not rely on remembering to edit a central function,
  a runtime list, or a comment.

Co-locating behavior in the owning type's file is how we make those compile
errors point at the right place. The test suite is a safety net for behavior
and parity, not a substitute for compile-time enforcement.

---

## 0. Compiler-enforced completeness (primary rule)

When there is a choice between "the code checks/handles it" and "the compiler
forces it", choose the compiler.

1. **Required operations are abstract trait methods.**
   - `ModelJson.to_json_value`, `ToTemplateValue.to_template_value`,
     `ModelWrapper.wrapper_resolve_member` / `to_template_value`,
     `ModelType<Id>.validate_into` / `lower_into`, and
     `ModelBlockParser<T>.can_parse_block` / `parse_block` have no default body.
   - A type that legitimately needs no-op validation/lowering still writes an
     explicit empty implementation, so the omission is visible and intentional.
   - Default trait bodies are allowed only when the behavior is genuinely
     identical and derived from another required method (for example
     `wrapper_member_candidates` delegating to `wrapper_known_members`). Do not
     add default no-op bodies for required behavior.
2. **Closed variants are exhaustive.**
   - `match` on `TemplateValue` and model enums must enumerate every variant.
   - Do not use `_ => .None` / `_ => false` / `_ => {}` on model-facing enums
     when a new variant should require a decision.
   - Prefer one-line delegation to the owning wrapper/type method.
3. **Generic drivers carry the exact bounds they need.**
   - Good:
     ```blood
     pub fn encode_arena_json<T: ModelJson>(arena: [T]) -> JsonValue
     pub fn validate_arena<Id: std.arena.Ordinal, T: ModelType<Id>>(arena: [T], ms: ModelSpace, mut out: Vec<Diagnostic>)
     pub fn lower_arena<Id: std.arena.Ordinal, T: ModelType<Id>>(arena: [T], ms: ModelSpace, mut ir: SemanticIr)
     ```
   - Bad: adding unused `Id`/`W` parameters just to "enforce" something. That
     makes call sites noisy and does not express a real requirement.
4. **No runtime registration or reflection substitute.**
   - Blood has no reflection. Do not build string-keyed dispatch tables, type
     name checks (`if type_name == "Entity"`), or manual registration maps to
     avoid explicit compile-time contracts.
   - Central lists are acceptable only where the data itself is a fixed schema
     or deterministic order (for example `ModelSpace` arena fields, canonical
     JSON top-level fields, validation/lowering order). Keep those in one
     owner (`ModelSpace`) and cover them with contract tests; do not scatter
     them across passes.
5. **Compile-time contract tests are backup, not primary enforcement.**
   - `model_contract_tests.blood` should instantiate generic bounds for every
     arena type, wrapper, and parser. If the primary traits/bounds are right,
     this catches accidental coverage gaps in drivers and documents the
     contract.

---

## 0.1 Non-negotiables

1. **Preserve external behavior exactly unless the task explicitly allows a
   change.**
   - Canonical JSON shape and canonical key ordering.
   - Diagnostic codes, messages, spans, and emission order.
   - Semantic IR node order, coverage order, source digests, and
     `stored_semantic_digest`.
   - Template/wrapper member resolution, diagnostics, and suggestions.
   - Blueprint output and generated target output.
2. **Never hand-edit generated files.**
   - `src/modelhike/src/embedding/dsl_embedded*.blood`
   - `src/modelhike/src/fixtures/verify_embedded*.blood`
   - `src/modelhike/src/semantics/leave_ref.blood`
   Regenerate only through their owning generators when the task requires it.
3. **Use the package/workspace workflow documented in `AGENTS.md`.** From the
   monorepo root:
   ```sh
   scripts/workspace check
   scripts/workspace lint
   BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
   ```
   Focused package test:
   ```sh
   scripts/workspace --in modelhike test src/modelling/model_contract_tests.blood
   ```
   Do not weaken manifests, add local-path locks, or bypass the overlay to make
   checks pass.
4. **No reflection.** Blood has no reflection; central arena/type lists belong
   in `ModelSpace` or in explicit compile-time-tested drivers. Do not invent
   runtime metadata tables to avoid explicit lists.

---

## 1. Decide whether a cleanup is appropriate

Use a type-local cleanup when you see one or more of these smells:

- A central serializer or document builder enumerates every model type
  (`ModelDocument.*`, one giant `to_json_value` with per-type helpers).
- A central wrapper/dispatch service has large `if`/`match` chains over every
  reference variant (`TemplateWrappers.*`, `TemplateValue.resolve_member`).
- Adding one new model type requires editing several unrelated central
  functions and it is easy to forget one.
- Parsing, hydration, validation, or lowering for one model type is scattered
  across `pipeline/`, `semantics/`, and `modelling/` instead of living with the
  type.
- Per-type behavior is duplicated in multiple `match` arms with subtle drift.
- Legacy public facades (`ModelDocument`, `TemplateWrappers`, test-only shims)
  remain after their implementation moved elsewhere.
- Test files are named after deleted/renamed concepts.

Do **not** start a broad rename/restructure when a small targeted fix is enough.
If the cleanup changes many files, do it in reviewable phases (see §6).

---

## 2. Baseline first

Before editing:

```sh
git status --short
scripts/workspace check
BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
```

Record:
- current file list and package boundaries;
- which files are generated;
- current test count and any pre-existing lint advice;
- the canonical JSON shape and any parity fixtures that exist.

If the baseline is red, fix or document that separately before refactoring.

---

## 3. Inventory before designing

Search for central dispatch and model-type lists. Useful patterns:

- `match .*TemplateValue` / `TemplateValue\.`
- `ModelDocument`, `TemplateWrappers`
- `pub fn (Hydrate|PassDown|Validate|SemanticLowerer)\.`
- `match .*TypeKind`, `match .*ArtifactKind`
- `ModelSpace` fields and `add_*` / `*_view` methods
- `pub fn ModelSpace.to_json`
- `ModelSpace.systems|containers|entities|dtos|flows|rules|...`

Build a matrix before writing code:

| Construct | Model struct | Typed ID | Wrapper struct | Owning file |
|---|---|---|---|---|
| System | `System` | `SystemId` | `SystemWrapper` | `system.blood` |
| VirtualGroup | `VirtualGroup` | `VirtualGroupId` | `VirtualGroupWrapper` | `system.blood` |
| InfraNode | `InfraNode` | `InfraNodeId` | `InfraNodeWrapper` | `system.blood` |
| Container | `Container` | `ContainerId` | `ContainerWrapper` | `container.blood` |
| Module | `Module` | `ModuleId` | `ModuleWrapper` | `container.blood` |
| Entity | `Entity` | `EntityId` | `EntityWrapper` | `entity.blood` |
| Dto | `Dto` | `DtoId` | `DtoWrapper` | `dto.blood` |
| Property | `Property` | member | `PropertyWrapper` | `property.blood` |
| Method | `Method` | member | `MethodWrapper` | `method.blood` |
| MethodParam | `MethodParam` | member | `ParamWrapper` | `method.blood` |
| Api | `Api` | `ApiId` | `ApiWrapper` | `api.blood` |
| Flow | `Flow` | `FlowId` | `FlowWrapper` | `flow.blood` |
| Rules | `Rules` | `RulesId` | `RulesWrapper` | `rules.blood` |
| UiView | `UiView` | `UiViewId` | `UiViewWrapper` | `ui_view.blood` |
| Printable | `Printable` | `PrintableId` | `PrintableWrapper` | `printable.blood` |
| Config | `Config` | `ConfigId` | `ConfigWrapper` | `config_obj.blood` |
| Hierarchy | `Hierarchy` | `HierarchyId` | `HierarchyWrapper` | `hierarchy.blood` |
| Agent | `Agent` | `AgentId` | `AgentWrapper` | `agent.blood` |

Also inventory:
- all `ModelSpace` arenas;
- all `TemplateValue` variants;
- all `TemplateValue` switches with wildcard `_ =>` arms;
- all top-level block parsers;
- all public entry points that downstream packages/tests actually call.

---

## 4. Preferred architecture

### 4.1 Contracts live in `src/modelhike/src/modelling/model_contract.blood`

Use Blood `trait` + `impl`; do **not** use `service`/`layer` for this (those are
for algebraic effects / `needs` / `provide`).

Recommended contracts:

```blood
pub trait ModelJson {
    fn to_json_value(x: Self) -> JsonValue
}

pub trait ToTemplateValue {
    fn to_template_value(x: Self) -> TemplateValue
}

pub trait ModelWrapper {
    fn wrapper_type_name(w: Self) -> str
    fn wrapper_display_str(w: Self) -> str
    fn wrapper_identity(w: Self) -> str
    fn wrapper_known_members(w: Self) -> Vec<str>
    fn wrapper_member_candidates(w: Self, ms: ModelSpace) -> Vec<str> {
        w.wrapper_known_members()
    }
    fn wrapper_resolve_member(w: Self, member: str, ms: ModelSpace) -> Option<TemplateValue>
    fn to_template_value(w: Self) -> TemplateValue
}

pub trait ModelType<Id> {
    fn validate_into(x: Self, id: Id, ms: ModelSpace, mut out: Vec<Diagnostic>)
    fn lower_into(x: Self, id: Id, ms: ModelSpace, mut ir: SemanticIr)
}

pub trait ModelBlockParser<T> {
    fn can_parse_block(parser: LineParser) -> bool
    fn parse_block(mut parser: LineParser) -> Option<T>
}
```

Generic drivers:

```blood
pub fn encode_arena_json<T: ModelJson>(arena: [T]) -> JsonValue
pub fn validate_arena<Id: std.arena.Ordinal, T: ModelType<Id>>(arena: [T], ms: ModelSpace, mut out: Vec<Diagnostic>)
pub fn lower_arena<Id: std.arena.Ordinal, T: ModelType<Id>>(arena: [T], ms: ModelSpace, mut ir: SemanticIr)
```

Rules:
- **Required operations stay abstract.** Do not give required trait methods a
  default no-op body. If a type has no validation or lowering behavior, write
  an explicit empty implementation so the decision is visible in review.
- **Do not add unused type parameters** to drivers. If a driver only needs
  `T: ModelJson`, do not pass `Id` or `W` "for enforcement".
- Enforce `ModelType<Id>` through `validate_arena` / `lower_arena`.
- Enforce `ModelWrapper` through exhaustive `TemplateValue` dispatch and
  wrapper contract tests.
- Use trait default bodies only for genuinely identical behavior (e.g.
  `wrapper_member_candidates`). Keep explicit no-op `validate_into` /
  `lower_into` implementations so a new type author consciously decides they
  are no-ops.
- When adding a new required behavior, add an abstract trait method first and
  let `blood check` report every missing implementation. Do not add a central
  `if type_name == ...` fallback or a manual list to "cover" it.

### 4.2 Co-locate each construct in its owning file

Each construct file owns:
- the struct and its nested sub-structs;
- parsing functions;
- `impl ModelJson`;
- `impl ToTemplateValue` for nested records;
- wrapper struct + `impl ModelWrapper`;
- `impl ModelType<Id>` for arena types;
- `impl ModelBlockParser<T>` for top-level parsers;
- type-local hydration, validation, and lowering methods.

Keep files focused. Split very large "god files" by construct when they grow
beyond one coherent responsibility (for example, `property.blood`,
`method.blood`, `entity.blood`, `dto.blood` rather than one giant
`domain.blood`).

### 4.3 Rename to first-class types when collisions are clear

Before renaming, verify zero collisions across all workspace packages:
`modelhike`, `modelhike-blueprints`, `modelhike-cli`, and regex/verify deps.

Good examples from this repo:
- `C4System` -> `System`
- `C4Container` -> `Container`
- `C4Component` -> `Module`
- `DomainObject` -> `Entity`
- `DtoObject` -> `Dto`
- `MethodObject` -> `Method`
- `FlowObject` -> `Flow`
- `RulesObject` -> `Rules`
- `PrintableObject` -> `Printable`
- `ConfigObject` -> `Config`
- `HierarchyObject` -> `Hierarchy`
- `AgentObject` -> `Agent`

Also rename parser companion names to match
(`DomainObjectParser` -> `EntityParser`, `DtoObjectParser` -> `DtoParser`,
`ConfigObjectParser` -> `ConfigParser`, `AgentParser.can_parse_agent` ->
`AgentParser.can_parse`).

### 4.4 Collapse central dispatch into thin exhaustive dispatch

`TemplateValue` should carry one variant per wrapper struct:

```blood
pub enum TemplateValue {
    Null,
    Bool(bool),
    Int(i64),
    Float(f64),
    Str(str),
    List(Vec<TemplateValue>),
    Map(std.OrderedMap<str, TemplateValue>),
    System(SystemWrapper),
    VirtualGroup(VirtualGroupWrapper),
    InfraNode(InfraNodeWrapper),
    Container(ContainerWrapper),
    Module(ModuleWrapper),
    Entity(EntityWrapper),
    Dto(DtoWrapper),
    Property(PropertyWrapper),
    Method(MethodWrapper),
    Param(ParamWrapper),
    Api(ApiWrapper),
    Flow(FlowWrapper),
    Rules(RulesWrapper),
    UiView(UiViewWrapper),
    Printable(PrintableWrapper),
    Config(ConfigWrapper),
    Hierarchy(HierarchyWrapper),
    Agent(AgentWrapper),
    FlatLogicLine(FlatLogicLineData),
    TypeValue(TypeInfo),
    Loop(LoopState),
    MockData,
}
```

Every `TemplateValue` dispatcher (`type_name`, `to_display_str`, `identity`,
`known_members`, `member_candidates`, `resolve_member`, `type_is_truthy`)
should:
- match all variants explicitly;
- have **zero `_ =>` wildcard arms** on `TemplateValue`;
- delegate in one line to `w.wrapper_*`.

This makes adding a new `TemplateValue` variant a compile error everywhere it
must be handled.

**Owner-scoped wrappers and nested records (avoid variant explosion):**

- If a construct is only exposed as a nested record (for example
  `VirtualGroup`, `InfraNode`, `FlowState`, `DecisionTableRow`), implement
  `ToTemplateValue` and return `.Map(...)` records. Do **not** add a fake
  standalone `TemplateValue` variant or wrapper just to match a pattern.
- If a construct can be owned by `Entity`, `Dto`, or `Module` (properties,
  methods, parameters, APIs), use one wrapper struct with an owner enum:
  ```blood
  @derive(Copy, Eq, Ord, Hash, Show)
  pub enum MemberOwner { Entity(EntityId), Dto(DtoId), Module(ModuleId) }

  @derive(Copy, Eq, Ord, Hash, Show)
  pub enum ApiOwner { Entity(EntityId), Dto(DtoId), Module(ModuleId), Standalone(ApiId) }
  ```
  Then `PropertyWrapper`, `MethodWrapper`, `ParamWrapper`, and `ApiWrapper`
  each implement `ModelWrapper` once. Do not recreate separate variants like
  `DtoPropertyRef`, `ModulePropertyRef`, `DtoApiRef`, etc.
- Owner enums also keep identity formats explicit and testable:
  `property:<entity>:<idx>`, `dto-property:<dto>:<idx>`,
  `module-property:<module>:<idx>`, `dto-method:<dto>:<idx>`,
  `dto-param:<dto>:<method>:<param>`, `standalone-api:<api>`.

### 4.5 Thin pass orchestrators; centralized arena order in `ModelSpace`

`ModelSpace` owns:
- fields for every arena;
- `add_*` and `*_view` accessors;
- `to_json_value` / `to_json`;
- `validate_all` / `lower_all` (exact deterministic order).

Then:
- `ValidateModelsPass.validate` runs cross-model checks and calls
  `ms.validate_all(mut out)`.
- `SemanticLowerer.lower` seeds source digests and calls
  `ms.lower_all(mut ir)`.
- Adding a new arena type touches `ModelSpace` plus the new type's own file,
  not every pass.

Keep pass order deterministic. Do not reorder arenas casually: JSON,
diagnostics, IR, and digests are contractual. Different passes have different
contractual orders (for example JSON field order vs diagnostic order vs IR
order); do not merge them into one generic list unless their order is proven
identical.

**Checklist when adding a new arena type to `ModelSpace`:**

1. Add the arena field to `ModelSpace`.
2. Add `ModelSpace.add_<name>` returning the new typed ID.
3. Add `ModelSpace.<name>_view` returning `Option<view T> from { m }`.
4. Add the JSON field in `ModelSpace.to_json_value` via
   `model_space_arena_json("<jsonName>", x.<field>)`.
5. Add `validate_arena<Id, T>(...)` in `ModelSpace.validate_all` at the exact
   required diagnostic order.
6. Add `lower_arena<Id, T>(...)` in `ModelSpace.lower_all` at the exact
   required IR/digest order.
7. Implement `ModelJson`, `ModelType<Id>`, and (if template-referenced)
   `TemplateValue` + `ModelWrapper` in the new type's owning file.
8. Add the new arena to `model_contract_tests.blood`: contract bounds, view
   access, JSON key, and `validate_all`/`lower_all` coverage.
9. Add a typed ID in `ids.blood` deriving `std.arena.Ordinal`, and
   `impl ModelJson` for that ID.

The compiler enforces the trait implementations at the generic driver call
sites; the contract tests catch missing `ModelSpace` list entries.

### 4.6 Delete facades instead of maintaining them

Remove public shims that only delegate to the new architecture when callers can
be updated cheaply:
- delete `ModelDocument`; use `ModelSpace.to_json()` / `ModelSpace.to_json_value()`;
- delete `struct TemplateWrappers {}`; use wrapper methods and package-private
  helpers;
- remove test-only wrappers (`api_annotation_values`, `custom_api_properties`,
  `is_entity_annotation_name`) and call the owning model methods in tests;
- remove unused `ModelType` methods (`type_label`, `to_wrapper`) when no caller
  needs them.

Update every caller in the same change. Do not leave compatibility facades
"just in case" unless an external package actually needs them.

### 4.7 Compile-time contract tests

Keep one contract test file (for example
`src/modelhike/src/modelling/model_contract_tests.blood`) with generic
assertion helpers. These helpers must take the same bounds as production
drivers so they fail to compile if a type is missing a contract:

```blood
priv fn assert_model_contract<Id: std.arena.Ordinal, T: ModelJson + ModelType<Id>>() -> bool {
    true
}

priv fn assert_wrapper_contract<W: ModelWrapper>() -> bool {
    true
}

priv fn assert_parser_contract<T, P: ModelBlockParser<T>>() -> bool {
    true
}
```

Call them for every type, wrapper, and parser:

```blood
assert assert_model_contract<EntityId, Entity>()
assert assert_wrapper_contract<EntityWrapper>()
assert assert_parser_contract<Entity, EntityParser>()
```

Also test:
- all wrapper metadata (`type_name`, `display_str`, `known_members` non-empty);
- every `ModelSpace.*_view` accessor;
- canonical JSON top-level keys for all arenas;
- exact empty-document canonical JSON snapshot;
- `ms.validate_all` and `ms.lower_all` execute against a populated
  `ModelSpace`;
- representative wrapper behavior for newly added owner enums and identity
  strings;
- hierarchy/parser block behavior where applicable.

### 4.8 Readability, reviewability, and long-term maintainability

Apply these rules to every cleanup:

- **One concept per file; file names match the primary type.** If a file holds
  multiple unrelated constructs, split it (`property.blood`, `method.blood`,
  `entity.blood`, `dto.blood`).
- **Test filenames mirror source filenames.** Rename or split tests when a
  source file is renamed, split, or deleted. Examples:
  - `model_document_tests.blood` -> `model_space_json_tests.blood`;
  - `domain_tests.blood` -> `property_tests.blood`,
    `method_tests.blood`, `entity_dto_tests.blood`.
- **Short, named helpers over repeated inline blocks.** Extract shared logic
  into small helpers (for example `wrapper_common_value`,
  `constraint_to_template`, `container_module_ids`) and keep them near their
  owner. Use free `priv fn` only for cross-file package-private helpers.
- **Small traits per capability.** `ModelJson`, `ToTemplateValue`,
  `ModelWrapper`, `ModelType<Id>`, and `ModelBlockParser<T>` each own one
  responsibility. Do not create one giant trait.
- **Explicit over clever.** Prefer early returns and direct helper calls over
  nested `if`/`match` pyramids. Avoid abbreviations and one-letter names
  except conventional loop indices (`i`, `j`) or generic parameters (`T`,
  `Id`, `W`).
- **Deterministic ordering.** Iterate `Vec`/`std.OrderedMap` in insertion or
  sorted order; never rely on unordered map iteration for diagnostics, JSON,
  IR, or template output.
- **No dead contract surface.** Delete unused trait methods (`type_label`,
  `to_wrapper`), unused helpers, compatibility facades, and dead fields.
- **Separate mechanical moves from behavior changes.** Do renames/codemods in
  one phase; move code in another; change logic only when required and cover it
  with parity tests. This keeps diffs reviewable.
- **Document ownership.** Update `AGENTS.md` source map and subsystem docs
  when files move or contracts change. Do not document internal implementation
  details in public README files.
- **Review checklist:** every file has a clear owner; no central mega-switch;
  no wildcard model-enum arms; no unused type parameters; no stale test or
  facade names; generated files untouched; tests/check/lint pass.

---

## 5. Blood 0.0.22 constraints and traps

These were learned the hard way; check them before designing traits.

1. **Traits support default method bodies.** Use them for identical behavior,
   but keep contract-forcing methods explicit when omission could hide a bug.
2. **Traits support static methods** (no `Self` parameter):
   ```blood
   pub trait ModelBlockParser<T> {
       fn can_parse_block(parser: LineParser) -> bool
       fn parse_block(mut parser: LineParser) -> Option<T>
   }
   ```
   Call them as `SystemParser.can_parse_block(parser)`.
3. **No associated types.** If a trait method needs to return a wrapper type,
   either use a generic trait parameter or avoid returning it from the trait.
   Prefer removing unused generic parameters over carrying them "for later".
4. **`priv fn Type.method` is file-private.** Cross-file package-internal
   helpers must be free `priv fn` (visible across sibling files in
   `namespace modelhike`). Do not try to call `priv fn Type.method` from
   another file; Blood rejects it as missing a trait impl.
   - Free `priv fn` helpers are preferable to adding `pub fn Type.method`
     public API just to share code across files.
   - Document why package-private helpers exist when reviewing.
5. **`priv struct` is usable across files in the same package.** Zero-sized
   parser structs can be `priv struct` and still have `pub fn` companion
   methods.
6. **Closures may not propagate generic trait bounds.** In generic helpers such
   as `encode_arena_json<T: ModelJson>`, prefer an explicit `for` loop over
   `.map { item => item.to_json_value() }` if Blood reports missing trait impl
   for `T`.
7. **`mut` non-receiver parameters are valid in trait methods**
   (`fn validate_into(x: Self, ..., mut out: Vec<Diagnostic>)`).
8. **Do not alias a `mut` receiver and a read borrow of the same owner.**
   Example rejected by Blood:
   ```blood
   ms.dtos[i].derive_properties(ms) // aliased_call_arguments
   ```
   Use a local copy:
   ```blood
   let dto_copy = ms.dtos[i].clone()
   dto_copy.derive_properties(ms)
   ms.dtos[i] = move dto_copy
   ```
9. **Generic impls are valid with concrete heads** for local traits:
   `impl<T: ModelJson> ModelJson for Vec<T>` and `for Option<T>` are legal.
   Blanket impls and orphan impls are not.
10. **`view` returns need `from { ms }`** on `ModelSpace.*_view` methods.
11. **Never use reflection.** There is none. Keep explicit arena lists in
    `ModelSpace` and test the contracts directly.

---

## 6. Execution plan (keep the tree reviewable)

### Phase 1 — Contracts and renames
1. Add `model_contract.blood` with traits and generic drivers.
2. Add missing `ModelSpace.*_view` accessors, `to_json`, `validate_all`,
   `lower_all`.
3. Rename structs/parsers with a mechanical codemod; update all callers and
   tests.
4. Run `scripts/workspace check`.

### Phase 2 — Co-locate per-type behavior
1. Move `ModelJson` impls into owning files.
2. Move `ToTemplateValue` impls into owning files.
3. Move `ModelType<Id>` methods (hydration/validation/lowering) into owning
   files.
4. Add wrapper structs and `ModelWrapper` impls in owning files.
5. Add `ModelBlockParser<T>` impls.
6. Split oversized files if they mix unrelated constructs, and rename/split
   their test files to match.
7. Run `scripts/workspace check` after each group.

### Phase 3 — Collapse orchestrators and delete facades
1. Replace central serializer with `ModelSpace.to_json_value`.
2. Replace `TemplateValue` switches with exhaustive wrapper delegation.
3. Replace per-type loops in `hydrate.blood`, `validate.blood`, `lower.blood`
   with type methods and `ModelSpace.validate_all` / `lower_all`.
4. Delete removed facade files/structs and update callers.
5. Rename stale test files and update test names.
6. Run `scripts/workspace check`.

### Phase 4 — Contract and parity tests
1. Add compile-time contract tests:
   - every arena type satisfies `ModelJson + ModelType<Id>`;
   - every wrapper satisfies `ModelWrapper`;
   - every parser satisfies `ModelBlockParser<T>`.
2. Add behavioral tests for newly filled wrapper/identity/view gaps.
3. Pin canonical JSON:
   - exact empty-document canonical snapshot;
   - all 15 arena keys present;
   - determinism (`ms.to_json() == ms.to_json()`).
4. If possible, compare old vs new output once with the legacy implementation
   before deleting it, then remove the temporary legacy file.
5. Run focused tests and then the full suite.

### Phase 5 — Docs and finish gate
Update:
- `src/modelhike/AGENTS.md` source map and invariants;
- `src/modelhike/docs/architecture.md`;
- `src/modelhike/docs/modelling-and-dsl.md`;
- `src/modelhike/docs/pipeline-and-diagnostics.md`;
- `src/modelhike/docs/semantics-and-verification.md`;
- downstream API references if public signatures changed.

Finish gate:
```sh
scripts/workspace check
scripts/workspace lint
BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test
```
Report test counts and any pre-existing lint advice separately from new work.

---

## 7. Anti-patterns to avoid

- **Mega `match`/`if` chains over all model types** in a central service.
- **Runtime checks where the compiler can enforce.** Avoid `if type_name == ...`,
  string-keyed registration maps, manual "remember to update" lists, or
  reflection-like tables for dispatch. Use abstract trait methods, generic
  bounds, and exhaustive `match`.
- **Default no-op trait methods for required behavior.** They let a new type
  compile without deciding what it must do.
- **Wildcard `_ =>` arms on closed model enums** (`TemplateValue`, model kind
  enums, wrapper dispatch). Adding a variant must fail compilation until every
  dispatcher is updated.
- **Passing unused type parameters** to generic drivers just to "force"
  contracts. Example to avoid:
  `encode_arena_json<SystemId, SystemWrapper, System>(x.systems)`.
  Prefer `encode_arena_json(x.systems)`.
- **`type_label` / `to_wrapper` methods with no callers.** Delete them rather
  than maintaining dead contract surface.
- **Keeping `ModelDocument` / `TemplateWrappers` as compatibility facades**
  after all callers have moved. Delete them.
- **Test-only public wrappers** around production logic. Test the owning
  methods directly.
- **Duplicated JSON field lists** across multiple files. One `ModelJson` impl
  per type; one `ModelSpace` top-level schema.
- **Duplicated `match` arms with wildcards** on `TemplateValue`. Use exhaustive
  matches and one-line wrapper delegation.
- **Editing generated files** (`dsl_embedded*`, `verify_embedded*`,
  `leave_ref.blood`).
- **Reordering diagnostic/IR/JSON passes** without a parity test.
- **Stale test filenames** after deleting/renaming source concepts.
- **Using `priv fn Type.method` across files.** It is file-private in Blood.
- **Using reflection-like metadata tables** to avoid explicit arena lists.
  Centralize schema/order lists in `ModelSpace` and verify with contract tests.

---

## 8. Definition of done

- [ ] Required behaviors are abstract trait methods; no permissive default
      no-op bodies hide missing implementations.
- [ ] Adding a new arena type without `ModelJson` or `ModelType<Id>` fails
      `blood check` at `encode_arena_json` / `validate_arena` / `lower_arena`.
- [ ] Adding a new `TemplateValue` variant fails `blood check` in every
      dispatcher because matches are exhaustive (no `_ =>`).
- [ ] All arena types implement `ModelJson + ModelType<Id>` and have a wrapper
      implementing `ModelWrapper`.
- [ ] All top-level parsers implement `ModelBlockParser<T>`.
- [ ] `TemplateValue` dispatch has zero `_ =>` wildcard arms and delegates to
      wrapper methods.
- [ ] Each model type's parsing, serialization, wrapper resolution, validation,
      and lowering live in its owning file.
- [ ] `ModelSpace` owns arena fields, views, JSON, `validate_all`, and
      `lower_all`; no other pass keeps a duplicate arena-order list.
- [ ] No runtime type-name dispatch or registration map substitutes for trait
      bounds or exhaustive matching.
- [ ] Legacy facades and stale test filenames are removed/renamed.
- [ ] Generated files are untouched.
- [ ] Contract tests cover all types/wrappers/parsers.
- [ ] Canonical JSON and semantic IR parity are verified.
- [ ] `scripts/workspace check`, `scripts/workspace lint`, and
      `BLOOD_NO_VERDICT_CACHE=1 scripts/workspace test` pass (or only known
      pre-existing advice remains).
- [ ] Package docs and `AGENTS.md` describe the new ownership and contracts.
