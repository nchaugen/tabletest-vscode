import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import { findTableIssues, formatTableString } from "../src/parser";

type ParsedTable = { headers: unknown[]; rows: unknown[][] };

type ParseCase = { name: string; input: string[]; expect: ParsedTable | { error: string } };

type FormatCase = { name: string; input: string[]; expect: "unchanged" | { output: string[] } };

const fixturesFolder = path.resolve(__dirname, "../../tests/fixtures/spec");

/**
 * The cases of the spec that this extension does not follow, each as `<file>: <name>`.
 * A listed case fails when the extension follows it, so the list holds true differences only.
 */
const differences: Record<"parse" | "format", string[]> = {
  parse: [
    "cells: A leading pipe",
    "cells: A trailing pipe",
    "cells: An empty cell between pipes",
    "cells: Double quoted pipe",
    "cells: Nothing but pipes",
    "cells: One pipe",
    "cells: Single quoted pipe",
    "cells: Spaced pipes",
    "cells: Unspaced pipes",
    "elements: Colon inside a list element",
    "elements: Opening brace inside a list element",
    "elements: Opening bracket inside a list element",
    "elements: Quote inside an unquoted element",
    "elements: Text after a quoted element",
    "known-issues: A marker above a blank line",
    "known-issues: A marker above a comment",
    "known-issues: A marker above the header row",
    "known-issues: A marker on the last line",
    "known-issues: Two markers above one row",
    "lists: Whitespace between brackets",
    "maps: Closing brace inside a key",
    "maps: Duplicate keys",
    "maps: Duplicate quoted key",
    "maps: Opening brace inside a key",
    "maps: Quote inside a key",
    "maps: Same key with different value types",
    "maps: Space inside a key",
    "maps: Whitespace in an empty map",
    "sets: Whitespace between braces",
    "single-values: A backslash does not escape a quote",
    "single-values: Text after a closing quote",
    "table-structure: A header of control characters",
    "table-structure: A row that does not parse",
    "table-structure: Blank first header",
    "table-structure: Blank input",
    "table-structure: Blank last header",
    "table-structure: Blank middle header",
    "table-structure: Comments and blank lines",
    "table-structure: Empty input",
    "table-structure: Fewer cells than headers",
    "table-structure: More cells than headers",
    "table-structure: Only a comment"
  ],
  format: [
    "cells: Keeps a repeated set element",
    "cells: Keeps a set element repeated in another quote style",
    "cells: Keeps the order of map pairs",
    "cells: Keeps the quotes of elements",
    "cells: Keeps the quotes of map keys",
    "cells: Keeps whitespace inside an element",
    "cells: Removes the spaces around a colon and a comma",
    "cells: Removes the spaces inside an empty map",
    "cells: Removes the spaces just inside brackets",
    "cells: Spaces a map inside a list",
    "cells: Spaces the elements of a list",
    "cells: Spaces the elements of a set",
    "cells: Spaces the elements of nested collections",
    "cells: Spaces the pairs of a map",
    "cells: Spaces three levels of nesting",
    "layout: Leaves a table of one column without padding",
    "lines: Keeps the ending of each line when they differ",
    "lines: Keeps the whitespace before a comment",
    "lines: Keeps the whitespace of a blank line",
    "unformattable: Leaves a table with a blank header cell unchanged",
    "unformattable: Leaves a table with a missing cell in a row unchanged",
    "unformattable: Leaves a table with an extra cell in a row unchanged",
    "unformattable: Leaves a value with a backslash-escaped quote unchanged",
    "width: Counts a soft hyphen as zero columns",
    "width: Counts a syllable of joined Hangul letters as two columns",
    "width: Counts a tab inside a value as zero columns",
    "width: Counts a Tangut ideograph as two columns"
  ]
};

for (const { id, fixture } of casesOf<ParseCase>("parse")) {
  specTest("parse", id, () => {
    const issues = findTableIssues(fixture.input.join("\n"));
    assert.strictEqual(issues.length > 0, isRefused(fixture), JSON.stringify(issues));
  });
}

for (const { id, fixture } of casesOf<FormatCase>("format")) {
  specTest("format", id, () => {
    const input = fixture.input.join("\n");
    const expected = fixture.expect === "unchanged" ? input : fixture.expect.output.join("\n");
    assert.strictEqual(formatTableString(input), expected);
  });
}

function specTest(kind: "parse" | "format", id: string, followsSpec: () => void): void {
  if (differences[kind].includes(id)) {
    test(`spec ${kind}, listed as different: ${id}`, () => assert.throws(followsSpec, assert.AssertionError));
  } else {
    test(`spec ${kind}: ${id}`, followsSpec);
  }
}

test("each listed difference is a case of the spec", () => {
  for (const kind of ["parse", "format"] as const) {
    const ids = casesOf(kind).map(({ id }) => id);
    assert.deepStrictEqual(differences[kind].filter((id) => !ids.includes(id)), []);
  }
});

/** A runner also refuses a row of another width than the header row (SPEC.md 3.2). */
function isRefused({ expect }: ParseCase): boolean {
  return "error" in expect || expect.rows.some((row) => row.length !== expect.headers.length);
}

function casesOf<T extends { name: string }>(kind: "parse" | "format"): { id: string; fixture: T }[] {
  const folder = path.join(fixturesFolder, kind);
  return fs.readdirSync(folder).sort().flatMap((file) => {
    const fixtures = JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")) as T[];
    return fixtures.map((fixture) => ({ id: `${path.basename(file, ".json")}: ${fixture.name}`, fixture }));
  });
}
