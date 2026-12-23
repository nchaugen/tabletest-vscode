export type KnownIssueMarker = {
  line: number;
  wordStart: number;
  wordEnd: number;
  /** The line of the row that the marker marks, or null when the marker is misplaced. */
  rowLine: number | null;
};

const markerPattern = /^(\s*\/\/\s*)(@known-issue)(?=[:\s]|$)/;

/** Finds the known-issue markers of a table, and the row that each one marks. */
export function findKnownIssueMarkers(lines: string[]): KnownIssueMarker[] {
  const headerLine = lines.findIndex(isRow);

  return lines.flatMap((text, line) => {
    const match = markerPattern.exec(text);
    if (!match) {
      return [];
    }
    const wordStart = (match[1] ?? "").length;
    const marksDataRow = headerLine !== -1 && line > headerLine && isRow(lines[line + 1] ?? "");
    return [{
      line,
      wordStart,
      wordEnd: wordStart + (match[2] ?? "").length,
      rowLine: marksDataRow ? line + 1 : null
    }];
  });
}

function isRow(line: string): boolean {
  const text = line.trim();
  return text !== "" && !text.startsWith("//");
}
