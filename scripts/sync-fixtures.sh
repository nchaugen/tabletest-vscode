#!/bin/sh
# Copies the parse and format fixtures of tabletest-spec into tests/fixtures/spec and records
# the spec commit. The spec checkout defaults to ../tabletest-spec; set TABLETEST_SPEC to use
# another one. With --check it copies nothing, and fails when the copy is not the spec's.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
spec=${TABLETEST_SPEC:-$repo/../tabletest-spec}
target=$repo/tests/fixtures/spec

if [ "${1:-}" = "--check" ]; then
    for kind in parse format; do diff -r "$spec/fixtures/$kind" "$target/$kind"; done
    echo "The fixtures are those of the spec"
    exit 0
fi

if [ -n "$(git -C "$spec" status --porcelain -- fixtures)" ]; then
    echo "The spec fixtures have uncommitted changes; commit them first so SPEC_COMMIT is true" >&2
    exit 1
fi

for kind in parse format; do
    mkdir -p "$target/$kind"
    rm -f "$target/$kind"/*.json
    cp "$spec/fixtures/$kind"/*.json "$target/$kind/"
done
git -C "$spec" rev-parse HEAD > "$target/SPEC_COMMIT"
echo "Copied the parse and format fixtures of spec commit $(cat "$target/SPEC_COMMIT")"
