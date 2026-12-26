#!/bin/sh
# Copies the parse and format fixtures of tabletest-spec into tests/fixtures/spec, and names
# the spec version of the copy in the SPEC_VERSION file.
#
#   scripts/sync-fixtures.sh 0.1.0     copies the fixtures of the published version 0.1.0
#   scripts/sync-fixtures.sh --check   copies nothing, and fails when the copy is not that of
#                                      the version in SPEC_VERSION
#
# For work on a change of the spec, set TABLETEST_SPEC to a checkout and give no version. The
# script then uses the commit of the checkout, and SPEC_VERSION names that commit.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
target=$repo/tests/fixtures/spec
url=${TABLETEST_SPEC_URL:-https://github.com/nchaugen/tabletest-spec.git}

usage() {
    sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//' >&2
    exit 2
}

# Sets spec to a clone of the published version $1, and version to $1.
use_published_version() {
    version=$1
    spec=$(mktemp -d)
    trap 'rm -rf "$spec"' EXIT
    git -c init.defaultBranch=main init --quiet "$spec"
    # A fetch can start a clean-up in the background, which writes while the trap removes.
    git -C "$spec" config gc.auto 0
    git -C "$spec" config maintenance.auto false
    if ! git -C "$spec" fetch --quiet --depth 1 "$url" "refs/tags/$version:refs/tags/$version"; then
        echo "tabletest-spec has no version $version at $url" >&2
        exit 1
    fi
    git -C "$spec" -c advice.detachedHead=false checkout --quiet "$version"
}

# Sets spec to the checkout in TABLETEST_SPEC, and version to the description of its commit.
use_checkout() {
    spec=$TABLETEST_SPEC
    if [ -n "$(git -C "$spec" status --porcelain -- fixtures)" ]; then
        echo "The spec fixtures have uncommitted changes; commit them first so SPEC_VERSION is true" >&2
        exit 1
    fi
    version=$(git -C "$spec" describe --tags --always)
}

mode=sync
if [ "${1:-}" = "--check" ]; then
    mode=check
    shift
fi

if [ -n "${TABLETEST_SPEC:-}" ]; then
    [ $# -eq 0 ] || usage
    use_checkout
elif [ "$mode" = check ]; then
    [ $# -eq 0 ] || usage
    if [ ! -f "$target/SPEC_VERSION" ]; then
        echo "No SPEC_VERSION in $target: copy the fixtures of a version first" >&2
        exit 1
    fi
    use_published_version "$(cat "$target/SPEC_VERSION")"
else
    [ $# -eq 1 ] || usage
    use_published_version "$1"
fi

if [ "$mode" = check ]; then
    for kind in parse format; do diff -r "$spec/fixtures/$kind" "$target/$kind"; done
    echo "The fixtures are those of spec $version"
    exit 0
fi

for kind in parse format; do
    mkdir -p "$target/$kind"
    rm -f "$target/$kind"/*.json
    cp "$spec/fixtures/$kind"/*.json "$target/$kind/"
done
rm -f "$target/SPEC_COMMIT"
echo "$version" > "$target/SPEC_VERSION"
echo "Copied the parse and format fixtures of spec $version"
