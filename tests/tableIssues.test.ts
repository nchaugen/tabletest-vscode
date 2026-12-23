import * as assert from "node:assert/strict";
import test from "node:test";
import { findTableIssues } from "../src/parser";

test("does not report issues for valid table content", () => {
  const table = [
    "",
    "a | b",
    "[1, 2] | {x, y}",
    "// comment line",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.deepStrictEqual(issues, []);
});

test("does not report issues for quoted empty values and quoted whitespace", () => {
  const table = [
    "",
    "Value|Length?",
    "\"\"|0",
    "''|0",
    "\"  x  \"|5",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.deepStrictEqual(issues, []);
});

test("does not report issues for quoted map keys", () => {
  const table = [
    "",
    "a|b",
    "[\"a:a\": b]|x",
    "['[a]': b]|x",
    "[plain: y, \"quoted\": z, 'single': w]|x",
    "[\"suc|c e|s s\": 3]|x",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.deepStrictEqual(issues, []);
});

test("does not report unquoted scalar values containing commas", () => {
  const table = [
    "",
    "Value|Length?",
    "World, hello|12",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.deepStrictEqual(issues, []);
});

test("does not report unquoted scalar values containing colons", () => {
  const table = [
    "",
    "Map|Size?",
    "key: value|1",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.deepStrictEqual(issues, []);
});

test("reports malformed collection cell range", () => {
  const table = [
    "",
    "a|b",
    "[1,2|x",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.strictEqual(issues.length, 1);

  const issue = issues[0];
  assert.ok(issue);
  assert.strictEqual(table.slice(issue.start, issue.end), "[1,2");
  assert.strictEqual(issue.message, "Invalid collection syntax in table cell; formatting skipped.");
});

test("reports list cell with trailing comma as malformed collection", () => {
  const table = [
    "",
    "a|b",
    "[a, b,]|x",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.strictEqual(issues.length, 1);

  const issue = issues[0];
  assert.ok(issue);
  assert.strictEqual(table.slice(issue.start, issue.end), "[a, b,]");
  assert.strictEqual(issue.message, "Invalid collection syntax in table cell; formatting skipped.");
});

test("reports map key without value as malformed collection", () => {
  const table = [
    "",
    "a|b",
    "[key:]|x",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.strictEqual(issues.length, 1);

  const issue = issues[0];
  assert.ok(issue);
  assert.strictEqual(table.slice(issue.start, issue.end), "[key:]");
  assert.strictEqual(issue.message, "Invalid collection syntax in table cell; formatting skipped.");
});

test("reports map value containing extra top-level colons as malformed collection", () => {
  const table = [
    "",
    "a|b",
    "[a: b:c:d]|x",
    ""
  ].join("\n");

  const issues = findTableIssues(table);
  assert.strictEqual(issues.length, 1);

  const issue = issues[0];
  assert.ok(issue);
  assert.strictEqual(table.slice(issue.start, issue.end), "[a: b:c:d]");
  assert.strictEqual(issue.message, "Invalid collection syntax in table cell; formatting skipped.");
});

const reportedRanges = [
  { name: "a faulty cell of a table with one column", table: "a\n[1,2", kind: "invalidCollectionSyntax", text: "[1,2" },
  { name: "text after a closing quote", table: "a|b\n'x'y|2", kind: "textAfterQuotedValue", text: "'x'y" },
  { name: "a repeated map key", table: "a|b\n[k: 1, 'k': 2]|2", kind: "duplicateMapKey", text: "[k: 1, 'k': 2]" },
  { name: "a blank header between two pipes", table: "a| |c\n1|2|3", kind: "blankHeader", text: "| |" },
  { name: "a blank header at the end", table: "a|\n1|2", kind: "blankHeader", text: "|" },
  { name: "a row with too few cells", table: "a|b\n  1  ", kind: "wrongCellCount", text: "1" },
  { name: "a row with too many cells", table: "a|b\n1|2|3", kind: "wrongCellCount", text: "1|2|3" }
];

for (const { name, table, kind, text } of reportedRanges) {
  test(`reports ${name}`, () => {
    const issues = findTableIssues(table);
    assert.deepStrictEqual(
      issues.map((issue) => ({ kind: issue.kind, text: table.slice(issue.start, issue.end) })),
      [{ kind, text }]
    );
  });
}

test("does not count the cells of a row with a faulty cell", () => {
  const issues = findTableIssues("a|b\n[x|y]|2");
  assert.deepStrictEqual(issues.map((issue) => issue.kind), ["invalidCollectionSyntax"]);
});
