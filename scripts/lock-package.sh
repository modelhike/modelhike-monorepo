#!/bin/sh
# Generate and validate a package lock during the ModelHike release sequence.
#
# Usage: scripts/lock-package.sh <regex_builder|modelhike|modelhike-blueprints|modelhike-cli>
#
# Blood itself honors BLOOD_GIT. Maintainers may point BLOOD_GIT at a local,
# non-committed wrapper for pre-push verification that maps canonical GitHub
# URLs to local repositories while preserving canonical mirror identity for
# Blood's anti-rewrite checks. Do not commit such a wrapper or any lock that
# contains local paths.

set -eu

ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
PKG=${1:-}

usage() {
    echo "usage: $0 <regex_builder|modelhike|modelhike-blueprints|modelhike-cli>" >&2
    exit 64
}

case "$PKG" in
    regex_builder|modelhike|modelhike-blueprints|modelhike-cli) ;;
    *) usage ;;
esac

PKGDIR="$ROOT/src/$PKG"
if [ ! -f "$PKGDIR/package.blood" ]; then
    echo "lock-package: missing $PKGDIR/package.blood" >&2
    exit 1
fi

if [ -d "$ROOT/.git/workspace-overlay" ] || [ -d "$ROOT/.git/workspace-overlay.lock" ]; then
    echo "lock-package: the workspace overlay is active or interrupted; run scripts/workspace restore and retry after it finishes" >&2
    exit 1
fi

require_manifest_url() {
    url=$1
    if ! grep -F "url: \"${url}\"" "$PKGDIR/package.blood" >/dev/null 2>&1; then
        echo "lock-package: $PKGDIR/package.blood is missing canonical dependency URL $url" >&2
        echo "lock-package: refusing to generate a lock from a local-path or partially rewritten manifest" >&2
        exit 1
    fi
}

case "$PKG" in
    regex_builder)
        ;;
    modelhike)
        require_manifest_url "https://github.com/modelhike/regex_builder.git"
        ;;
    modelhike-blueprints)
        require_manifest_url "https://github.com/modelhike/modelhike.git"
        ;;
    modelhike-cli)
        require_manifest_url "https://github.com/modelhike/modelhike.git"
        require_manifest_url "https://github.com/modelhike/modelhike-blueprints.git"
        ;;
esac

BLOOD_BIN=${BLOOD:-blood}
# Lock in an isolated directory so the monorepo's workspace.blood does not
# treat the canonical standalone manifest as a workspace member. Only the
# manifest is needed for dependency resolution; the generated lock is copied
# back into the package repository.
TMPDIR_WORK=$(mktemp -d "${TMPDIR:-/tmp}/modelhike-lock.XXXXXX")
trap 'rm -rf "$TMPDIR_WORK"' EXIT HUP INT TERM
cp "$PKGDIR/package.blood" "$TMPDIR_WORK/package.blood"
(
    cd "$TMPDIR_WORK"
    "$BLOOD_BIN" pkg lock
)
cp "$TMPDIR_WORK/package.lock" "$PKGDIR/package.lock"

LOCK="$PKGDIR/package.lock"
if [ ! -f "$LOCK" ]; then
    echo "lock-package: blood pkg lock did not produce $LOCK" >&2
    exit 1
fi

if grep -E 'file:|/Users/|\.\./|/private/|/tmp/' "$LOCK" >/dev/null 2>&1; then
    echo "lock-package: $LOCK contains a local path; refusing to accept it" >&2
    exit 1
fi

require_url() {
    url=$1
    if ! grep -F "url: \"$url\"" "$LOCK" >/dev/null 2>&1; then
        echo "lock-package: $LOCK is missing canonical URL $url" >&2
        exit 1
    fi
}

case "$PKG" in
    regex_builder)
        ;;
    modelhike)
        require_url "https://github.com/modelhike/regex_builder.git"
        ;;
    modelhike-blueprints)
        require_url "https://github.com/modelhike/modelhike.git"
        ;;
    modelhike-cli)
        require_url "https://github.com/modelhike/modelhike.git"
        require_url "https://github.com/modelhike/modelhike-blueprints.git"
        ;;
esac

if [ "$PKG" != "regex_builder" ] && ! grep -F 'ref: "refs/tags/v0.1.0"' "$LOCK" >/dev/null 2>&1; then
    echo "lock-package: $LOCK does not pin refs/tags/v0.1.0" >&2
    exit 1
fi

echo "lock-package: $PKG package.lock generated and validated"
