# ModelHike repository command catalog.
# Recipes are intentionally thin: repository workflow logic lives in the tools Blood package.

devtools := "cd tools && blood run devtools.main --"

# List available recipes.
default:
    @just --list

# List all monorepo projects and their dependency paths.
projects:
    {{devtools}} projects

# Run any Blood workspace command with automatic manifest overlay.
workspace *args:
    {{devtools}} workspace --root .. {{args}}

# Manage the workspace dependency overlay.
overlay action *args:
    {{devtools}} overlay {{action}} {{args}}

# Show workspace overlay state.
overlay-status:
    {{devtools}} overlay status ..

# Enable a persistent workspace overlay for a focused editing session.
overlay-on:
    {{devtools}} overlay on ..

# Disable the persistent workspace overlay and restore canonical manifests.
overlay-off:
    {{devtools}} overlay off ..

# Restore canonical manifests after an interrupted overlay command.
overlay-restore:
    {{devtools}} overlay restore ..

# Omit the 5 MB embedded playground WASM from normal CLI dev compiles.
wasm-dev-on:
    {{devtools}} wasm-dev on ..

# Restore the embedded playground WASM before release packaging.
wasm-dev-off:
    {{devtools}} wasm-dev off ..

# Show playground WASM development-overlay state.
wasm-dev-status:
    {{devtools}} wasm-dev status ..

# Manage the playground WASM overlay.
wasm-dev action *args:
    {{devtools}} wasm-dev {{action}} {{args}}

# Fast workspace compile/typecheck gate.
check:
    {{devtools}} check

# Workspace lint gate.
lint:
    {{devtools}} lint

# Workspace tests using Blood's verdict cache.
test:
    {{devtools}} test

# Workspace tests with verdict caching disabled.
test-no-cache:
    {{devtools}} test-no-cache

# Full core gate: check, lint, and uncached tests.
gate:
    {{devtools}} gate

# Release-quality gate including docs, browser, and generated-app smokes.
gate-full:
    {{devtools}} gate-full

# Focused loop for regex, core, blueprints, cli, docs, or homebrew.
fast target:
    {{devtools}} fast {{target}}

# Focused core compiler/parser test loop.
fast-core:
    {{devtools}} fast core

# Focused blueprint test loop.
fast-blueprints:
    {{devtools}} fast blueprints

# Focused CLI test loop.
fast-cli:
    {{devtools}} fast cli

# Focused regex_builder test loop.
fast-regex:
    {{devtools}} fast regex

# Focused documentation-site check.
fast-docs:
    {{devtools}} fast docs

# Run one project's test/check target.
test-project target:
    {{devtools}} test-project {{target}}

# Select package/docs targets affected by current Git changes.
select:
    {{devtools}} select

# Medium gate for currently affected packages and docs content.
medium:
    {{devtools}} medium

# Regenerate embedded artifacts: dsl, blueprints, playground, or all.
regen target="all":
    {{devtools}} regen {{target}}

# Build the full playground WASM artifact.
build-playground-wasm:
    {{devtools}} build-playground-wasm

# Build the debug CLI into bin/modelhike.
build-cli:
    {{devtools}} build-cli

# Build the release CLI into bin/modelhike.
build-cli-release:
    {{devtools}} build-cli --release

# Install documentation-site dependencies.
docs-install:
    {{devtools}} docs install

# Run a docs-site script and forward any extra flags.
docs script="check" *args:
    {{devtools}} docs {{script}} {{args}}

# Build the docs site and run non-browser example/content/lab smokes.
docs-verify:
    {{devtools}} docs verify

# Run docs example smokes including generated React/NestJS app builds.
docs-smoke-build-apps:
    {{devtools}} docs smoke --build-apps

# Generate and validate a package lock during the release sequence.
lock-package package:
    {{devtools}} lock-package {{package}}

# Build the current platform release archive and update SHA256SUMS.txt.
release-artifact *args:
    {{devtools}} release-artifact {{args}}

# Render WinGet manifests; pass --sha256 HEX for a local preview.
render-winget *args:
    {{devtools}} render-winget {{args}}

# Exercise the Homebrew formula in a temporary local tap.
test-homebrew:
    {{devtools}} test-homebrew

# Run the local multi-platform release pipeline; pass --verify or --skip-macos as needed.
release-pipeline *args:
    {{devtools}} release-pipeline {{args}}
