import { findKnownIssueMarkers } from "./knownIssueMarkers";
import { extractAnnotationTables } from "./parser";
import type { ExtractedTableStringArrayRow } from "./parser";
import { linesWithOffsets } from "./tableHeaderTokens";
import type { AbsoluteSpan, SupportedLanguage } from "./tableHeaderTokens";

type TableLine = {
  text: string;
  sourceOffset: (index: number) => number;
};

/** The source spans of the rows that a known-issue marker marks. */
export function collectKnownIssueRowSpans(text: string, languageId: SupportedLanguage): AbsoluteSpan[] {
  return tablesIn(text, languageId).flatMap(markedRowSpans);
}

function markedRowSpans(lines: TableLine[]): AbsoluteSpan[] {
  return findKnownIssueMarkers(lines.map((line) => line.text)).flatMap(({ rowLine }) => {
    const row = rowLine === null ? undefined : lines[rowLine];
    if (!row) {
      return [];
    }
    const start = row.text.length - row.text.trimStart().length;
    return [{ start: row.sourceOffset(start), end: row.sourceOffset(row.text.trimEnd().length) }];
  });
}

function tablesIn(text: string, languageId: SupportedLanguage): TableLine[][] {
  if (languageId === "tabletest") {
    return [textLines(text, 0)];
  }
  return extractAnnotationTables(text, languageId).map((table) =>
    table.kind === "textBlock" ? textLines(table.content, table.start) : table.rows.map(stringArrayLine)
  );
}

function textLines(text: string, baseOffset: number): TableLine[] {
  return linesWithOffsets(text).map((line) => ({
    text: line.text,
    sourceOffset: (index) => baseOffset + line.startOffset + index
  }));
}

function stringArrayLine(row: ExtractedTableStringArrayRow): TableLine {
  return {
    text: row.decodedContent,
    sourceOffset: (index) => row.decodedContentSourceOffsets[index] ?? row.end
  };
}
