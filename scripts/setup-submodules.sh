#!/bin/sh
# Register the four canonical package repositories under src/ as submodules.
#
# Run this only after each package repository has been committed and tagged
# v0.1.0. This script stages .gitmodules and the gitlinks; it does not commit.

set -eu

ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

PACKAGES="regex_builder modelhike modelhike-blueprints modelhike-cli"
TAG=v0.1.0

if [ ! -d .git ]; then
    echo "setup-submodules: monorepo .git directory is missing" >&2
    exit 1
fi

for pkg in $PACKAGES; do
    dir="src/$pkg"
    if [ ! -e "$dir/.git" ]; then
        echo "setup-submodules: $dir is not a git repository" >&2
        exit 1
    fi
    if ! git -C "$dir" rev-parse --verify HEAD >/dev/null 2>&1; then
        echo "setup-submodules: $dir has no commit; commit it first" >&2
        exit 1
    fi
    if ! git -C "$dir" rev-parse --verify "$TAG^{commit}" >/dev/null 2>&1; then
        echo "setup-submodules: $dir is missing tag $TAG" >&2
        exit 1
    fi
    head=$(git -C "$dir" rev-parse HEAD)
    tagged=$(git -C "$dir" rev-parse "$TAG^{commit}")
    if [ "$head" != "$tagged" ]; then
        echo "setup-submodules: $dir HEAD ($head) is not $TAG ($tagged)" >&2
        exit 1
    fi
done

for pkg in $PACKAGES; do
    dir="src/$pkg"
    # Relative submodule URLs resolve against the monorepo remote. On GitHub,
    # for example, ../regex_builder.git becomes modelhike/regex_builder.git.
    git config -f .gitmodules "submodule.$dir.path" "$dir"
    git config -f .gitmodules "submodule.$dir.url" "../$pkg.git"
    git config -f .gitmodules "submodule.$dir.branch" "main"
done

git add .gitmodules
for pkg in $PACKAGES; do
    git -c advice.addEmbeddedRepo=false add "src/$pkg"
done

# Move any package git directories under the monorepo's .git/modules,
# replacing src/<pkg>/.git directories with standard submodule gitdir files.
# Already-absorbed submodules have a .git file instead and are left alone.
for pkg in $PACKAGES; do
    dir="src/$pkg"
    if [ -d "$dir/.git" ]; then
        git submodule absorbgitdirs "$dir"
    fi
done

# Register the submodules in the local monorepo configuration as well. This
# does not affect the committed tree; fresh clones still use the relative URLs
# in .gitmodules. Avoid `git submodule init` here because the monorepo may not
# have an origin yet, causing Git to resolve the relative URLs as local paths.
for pkg in $PACKAGES; do
    dir="src/$pkg"
    git config "submodule.$dir.active" true
    git config "submodule.$dir.url" "https://github.com/modelhike/$pkg.git"
done

echo "setup-submodules: staged .gitmodules and submodule gitlinks at $TAG"
echo "review 'git status', then commit the monorepo when ready"
