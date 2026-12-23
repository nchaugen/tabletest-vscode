import * as assert from "node:assert/strict";
import test from "node:test";
import { findKnownIssueMarkers } from "../src/knownIssueMarkers";
import { collectKnownIssueRowSpans } from "../src/knownIssueRows";
import { findTableIssues, formatTableString } from "../src/parser";

function markedRows(tableText: string): (string | null)[] {
  const lines = tableText.split("\n");
  return findKnownIssueMarkers(lines).map((marker) => (marker.rowLine === null ? null : lines[marker.rowLine] ?? null));
}

function rowSpans(text: string, languageId: "java" | "kotlin" | "tabletest"): string[] {
  return collectKnownIssueRowSpans(text, languageId).map((span) => text.slice(span.start, span.end));
}

test("a marker marks the data row on the next line", () => {
  assert.deepStrictEqual(markedRows("a | b\n1 | 2\n// @known-issue: reason\n3 | 4\n5 | 6"), ["3 | 4"]);
});

test("the reason, the colon and the space after the slashes are optional", () => {
  assert.deepStrictEqual(
    markedRows("a | b\n//@known-issue\n1 | 2\n  //  @known-issue no colon\n3 | 4\n// @known-issue\r\n5 | 6"),
    ["1 | 2", "3 | 4", "5 | 6"]
  );
});

test("other comments are not markers", () => {
  assert.deepStrictEqual(markedRows("a | b\n// @known-issues\n1 | 2\n// see @known-issue\n3 | 4"), []);
});

for (const [place, table] of [
  ["the header row", "// @known-issue\na | b\n1 | 2"],
  ["a blank line", "a | b\n// @known-issue\n\n1 | 2"],
  ["a comment", "a | b\n// @known-issue\n// comment\n1 | 2"],
  ["nothing", "a | b\n1 | 2\n// @known-issue"]
] as const) {
  test(`a marker above ${place} is misplaced`, () => {
    assert.deepStrictEqual(markedRows(table), [null]);

    const issues = findTableIssues(table);
    assert.deepStrictEqual(issues.map((issue) => table.slice(issue.start, issue.end)), ["@known-issue"]);
    assert.match(issues[0]?.message ?? "", /directly above a data row/);
    assert.equal(issues[0]?.kind, "misplacedKnownIssue");
  });
}

test("a marker above its row is not an issue", () => {
  assert.deepStrictEqual(findTableIssues("a | b\n// @known-issue: reason\n1 | 2"), []);
});

test("formatting keeps a marker above its row", () => {
  assert.equal(
    formatTableString("a|b\n1|2\n  // @known-issue: reason\nlong value|3\n"),
    "a          | b\n1          | 2\n// @known-issue: reason\nlong value | 3\n"
  );
});

test("formatting leaves a table with a misplaced marker unchanged", () => {
  const table = "a|b\n// @known-issue: reason\n\nlong value|3\n";
  assert.equal(formatTableString(table), table);
});

test("finds the marked rows of a .table file", () => {
  assert.deepStrictEqual(rowSpans("a | b\r\n// @known-issue\r\n  3 | 4  \r\n5 | 6\r\n", "tabletest"), ["3 | 4"]);
});

test("finds the marked rows of a Java text block", () => {
  const source = 'class T {\n  @TableTest("""\n    a | b\n    // @known-issue: x\n    3 | 4\n    """)\n  void t() {}\n}\n';
  assert.deepStrictEqual(rowSpans(source, "java"), ["3 | 4"]);
});

test("finds the marked rows of a Java string array", () => {
  const source = 'class T {\n  @TableTest({\n    "a | b",\n    "// @known-issue: x",\n    " \\"3\\" | 4 ",\n    "5 | 6"\n  })\n  void t() {}\n}\n';
  assert.deepStrictEqual(rowSpans(source, "java"), ['\\"3\\" | 4']);
});

test("finds the marked rows of a Kotlin raw string", () => {
  const source = 'class T {\n  @TableTest("""\n    a | b\n    // @known-issue: x\n    3 | 4\n    """)\n  fun t() {}\n}\n';
  assert.deepStrictEqual(rowSpans(source, "kotlin"), ["3 | 4"]);
});
