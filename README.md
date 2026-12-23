# TableTest for VS Code

Highlights, checks and formats [TableTest](https://tabletest.org) tables in Java, Kotlin and `.table` files.

TableTest is a JUnit extension for tests that you write as a table. Each column is an input or an expected value, and each row is a test case.

![A Java test with a table, as typed and after formatting](https://raw.githubusercontent.com/nchaugen/tabletest-vscode/main/images/format.png)

## Format

| File | How to format |
| --- | --- |
| Java, Kotlin | Run **TableTest: Format All Tables in Document** from the Command Palette |
| `.table` | Use **Format Document** or **Format Selection** |

The formatter aligns the columns and the spaces inside lists, sets and maps. It never changes a table that has an error. Your usual Java or Kotlin formatter stays in charge of the rest of the file.

## Check

You get a warning while you type, where a table would not run:

![A warning on a row with a missing cell](https://raw.githubusercontent.com/nchaugen/tabletest-vscode/main/images/problems.png)

The checks follow the table format, for example a row with a missing cell, a blank header, a map with the same key twice, or a bracket that is not closed. They do not check that a value fits the type of its parameter.

## Highlight

- Headers, and expected values (`Fare?`) in a colour of their own
- Lists `[a, b]`, sets `{a, b}` and maps `[key: value]`, also inside each other
- Comments, and known issues with a line under the row that is marked

Mark a row that fails for a known reason with a comment on the line above it. It needs `tabletest-junit` 1.3.0 or later:

```text
// @known-issue: the night discount is not taken off
```

## Get started

1. Add [`org.tabletest:tabletest-junit`](https://central.sonatype.com/artifact/org.tabletest/tabletest-junit) to the test dependencies of your project, beside JUnit 5.11 or later.
2. Write a test with `@TableTest`, as in the picture above. The [TableTest documentation](https://tabletest.org) explains the table format.

## Settings

| Setting | What it does |
| --- | --- |
| `tabletest.format.extraIndentLevel` | How many levels to indent a table inside its annotation. Without it, Kotlin tables align with the opening quotes, and Java tables follow the continuation indent of your formatter profile (`java.format.settings.url`), or 2 levels |
| `tabletest.knownIssueRow`, in `workbench.colorCustomizations` | The colour of the line under a known issue |

The width of a level follows your editor settings and EditorConfig.

## Good to know

- The table must be written directly in the annotation: as a triple-quoted string, or in Java also as an array of strings. The extension does not follow a constant, and it does not read a Kotlin array of strings.
- The extension also runs in the browser, for example on `vscode.dev`. It cannot read a Java formatter profile there, so Java tables get 2 levels unless you set `tabletest.format.extraIndentLevel`.

## More

- [Changelog](https://github.com/nchaugen/tabletest-vscode/blob/main/CHANGELOG.md)
- [Report a problem](https://github.com/nchaugen/tabletest-vscode/issues)
- [Contribute](https://github.com/nchaugen/tabletest-vscode/blob/main/CONTRIBUTING.md)
- [TableTest for IntelliJ](https://plugins.jetbrains.com/plugin/27334-tabletest)
