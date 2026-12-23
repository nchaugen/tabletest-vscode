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
 * The cases of the spec that this extension leaves by choice, each as `<file>: <name>`.
 * A listed case fails when the extension follows it, so the list holds true differences only.
 */
const differences: Record<"parse" | "format", string[]> = {
  parse: [
    // A file with no table yet is not a mistake to warn about.
    "table-structure: Blank input",
    "table-structure: Comments and blank lines",
    "table-structure: Empty input",
    "table-structure: Only a comment"
  ],
  format: [
    // An editor aligns comments with the table, and removes the whitespace of a blank line.
    "lines: Keeps the whitespace before a comment",
    "lines: Keeps the whitespace of a blank line",
    // An editor shows a tab as wide as its tab stop.
    "width: Counts a tab inside a value as zero columns"
  ]
};

for (const { id, fixture } of casesOf<ParseCase>("parse")) {
  specTest("parse", id, () => {
    const issues = findTableIssues(fixture.input.join("\n"));
    assert.strictEqual(issues.length > 0, isRefused(fixture), JSON.stringify(issues));
  });

  test(`formatting twice changes nothing more: ${id}`, () => {
    const formatted = formatTableString(fixture.input.join("\n"));
    assert.strictEqual(formatTableString(formatted), formatted);
    assert.strictEqual(findTableIssues(formatted).length, findTableIssues(fixture.input.join("\n")).length);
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
