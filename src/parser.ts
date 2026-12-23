import { findKnownIssueMarkers } from "./knownIssueMarkers";
import { isBlankLine, isCommentLine, isRowLine, readRow, trimWhitespace } from "./rowSyntax";
import type { RowCell, ValueFault } from "./rowSyntax";

export function formatTableString(tableText: string, baseIndent: string = "", tabSize: number = 4): string {
  const lines = tableText.split("\n");
  if (!lines.some(isRowLine) || findTableIssues(tableText).length > 0) return tableText;

  const rows = lines.filter(isRowLine).map((line) => readRow(line).map((cell) => cell.formatted));
  const formattedRows = alignCells(rows, tabSize, displayWidth(baseIndent, tabSize));

  // Blank lines get no indentation, so that repeated formatting does not accumulate whitespace.
  // The last one does: it holds the closing triple quote, which aligns with the table.
  let rowIndex = 0;
  return lines
    .map((line, index) => {
      const isLast = index === lines.length - 1;
      const ending = !isLast && line.endsWith("\r") ? "\r" : "";
      if (isBlankLine(line)) return (isLast ? baseIndent : "") + ending;
      if (isCommentLine(line)) return baseIndent + trimWhitespace(line) + ending;
      return baseIndent + (formattedRows[rowIndex++] ?? "") + ending;
    })
    .join("\n");
}

function alignCells(rows: string[][], tabSize: number, lineStartColumn: number): string[] {
  const { widths, starts } = calculateColumnLayout(rows, tabSize, lineStartColumn);
  return rows.map((row) => {
    const cells = row.map((cell, column) => {
      const width = displayWidth(cell, tabSize, starts[column] ?? lineStartColumn);
      return cell + " ".repeat(Math.max((widths[column] ?? 0) - width, 0));
    });
    return cells.slice(0, -1).concat(row[row.length - 1] ?? "").join(" | ").replace(/ +$/, "");
  });
}

export type CellSpan = {
  text: string;
  start: number;
  end: number;
};

export type TableIssue = {
  kind: TableIssueKind;
  start: number;
  end: number;
  message: string;
};

type TableIssueKind = ValueFault | "blankHeader" | "wrongCellCount" | "misplacedKnownIssue";

const issueMessages: Record<TableIssueKind, string> = {
  invalidCollectionSyntax: "Invalid collection syntax in table cell; formatting skipped.",
  textAfterQuotedValue: "Text after the closing quote in table cell; formatting skipped.",
  duplicateMapKey: "A map in this table cell has the same key twice; formatting skipped.",
  blankHeader: "Each column needs a header; formatting skipped.",
  wrongCellCount: "This row and the header row have a different number of cells; formatting skipped.",
  misplacedKnownIssue:
    "A @known-issue marker must be on the line directly above a data row; formatting skipped."
};

export function splitRowWithSpans(line: string): CellSpan[] {
  return readRow(line).map(({ start, end }) => ({ text: line.slice(start, end), start, end }));
}

export function findTableIssues(tableText: string): TableIssue[] {
  const lines = tableText.split("\n");
  const lineOffsets = offsetsOf(lines);
  const issueAt = (kind: TableIssueKind, line: number, start: number, end: number): TableIssue => ({
    kind,
    start: (lineOffsets[line] ?? 0) + start,
    end: (lineOffsets[line] ?? 0) + end,
    message: issueMessages[kind]
  });

  const misplacedMarkers = findKnownIssueMarkers(lines)
    .filter((marker) => marker.rowLine === null)
    .map((marker) => issueAt("misplacedKnownIssue", marker.line, marker.wordStart, marker.wordEnd));

  const [header, ...dataRows] = lines
    .map((text, line): TableRow => ({ line, text, cells: isRowLine(text) ? readRow(text) : [] }))
    .filter((row) => row.cells.length > 0);
  if (header === undefined) return misplacedMarkers;

  const rowIssues = [
    ...faultyCells(header),
    ...blankHeaders(header),
    ...dataRows.flatMap((row) => [...faultyCells(row), ...wrongCellCount(row, header)])
  ].map(({ kind, line, start, end }) => issueAt(kind, line, start, end));

  return [...misplacedMarkers, ...rowIssues];
}

type TableRow = { line: number; text: string; cells: RowCell[] };

type RowIssue = { kind: TableIssueKind; line: number; start: number; end: number };

function faultyCells({ line, text, cells }: TableRow): RowIssue[] {
  return cells.flatMap(({ start, end, fault }) =>
    fault === null ? [] : [{ kind: fault, line, ...withoutOuterWhitespace(text, start, end) }]
  );
}

/** A blank header has no text to mark, so the issue is on the pipe beside it too. */
function blankHeaders({ line, text, cells }: TableRow): RowIssue[] {
  return cells
    .filter((cell) => cell.formatted === "")
    .map(({ start, end }) => ({
      kind: "blankHeader",
      line,
      start: Math.max(start - 1, 0),
      end: Math.min(end + 1, text.length)
    }));
}

/** A row with a faulty cell may divide in the wrong places, so its cells do not count. */
function wrongCellCount({ line, text, cells }: TableRow, header: TableRow): RowIssue[] {
  const hasFault = [...cells, ...header.cells].some((cell) => cell.fault !== null);
  return hasFault || cells.length === header.cells.length
    ? []
    : [{ kind: "wrongCellCount", line, ...withoutOuterWhitespace(text, 0, text.length) }];
}

function withoutOuterWhitespace(line: string, start: number, end: number): { start: number; end: number } {
  const text = line.slice(start, end);
  const value = trimWhitespace(text);
  const valueStart = start + text.indexOf(value);
  return { start: valueStart, end: valueStart + value.length };
}

function offsetsOf(lines: string[]): number[] {
  let offset = 0;
  return lines.map((line) => {
    const start = offset;
    offset += line.length + 1;
    return start;
  });
}

type ColumnLayout = {
  widths: number[];
  starts: number[];
};

function calculateColumnLayout(rows: string[][], tabSize: number, lineStartColumn: number): ColumnLayout {
  const colCount = Math.max(...rows.map((row) => row.length));
  const widths: number[] = new Array(colCount).fill(0);
  const starts: number[] = new Array(colCount).fill(lineStartColumn);

  let currentColumnStart = lineStartColumn;
  for (let columnIndex = 0; columnIndex < colCount; columnIndex += 1) {
    starts[columnIndex] = currentColumnStart;

    let maxWidth = 0;
    for (const row of rows) {
      const cell = row[columnIndex];
      if (cell === undefined) continue;
      maxWidth = Math.max(maxWidth, displayWidth(cell, tabSize, currentColumnStart));
    }

    widths[columnIndex] = maxWidth;
    currentColumnStart += maxWidth + 3;
  }

  return { widths, starts };
}

export function displayWidth(value: string, tabSize: number = 4, startColumn: number = 0): number {
  const resolvedTabSize = Number.isFinite(tabSize) ? Math.max(1, Math.floor(tabSize)) : 4;
  const resolvedStartColumn = Number.isFinite(startColumn) ? Math.max(0, Math.floor(startColumn)) : 0;
  const graphemes = splitGraphemes(value);
  let column = resolvedStartColumn;
  for (const grapheme of graphemes) {
    if (grapheme === "\t") {
      column += tabAdvance(column, resolvedTabSize);
      continue;
    }
    column += displayWidthForGrapheme(grapheme);
  }
  return column - resolvedStartColumn;
}

type GraphemeSegment = {
  segment: string;
};

type GraphemeSegmenter = {
  segment(value: string): Iterable<GraphemeSegment>;
};

const segmenterConstructor = (Intl as unknown as {
  Segmenter?: new (
    locales?: string | string[],
    options?: { granularity?: "grapheme" | "word" | "sentence" }
  ) => GraphemeSegmenter;
}).Segmenter;

const graphemeSegmenter: GraphemeSegmenter | null = segmenterConstructor
  ? new segmenterConstructor(undefined, { granularity: "grapheme" })
  : null;

function splitGraphemes(value: string): string[] {
  if (!graphemeSegmenter) {
    return Array.from(value);
  }

  const segments = graphemeSegmenter.segment(value);
  const graphemes: string[] = [];
  for (const segment of segments) {
    graphemes.push(segment.segment);
  }
  return graphemes;
}

function displayWidthForGrapheme(grapheme: string): number {
  const codePoints = Array.from(grapheme)
    .map((char) => char.codePointAt(0))
    .filter((codePoint): codePoint is number => codePoint !== undefined);

  if (isEmojiGrapheme(grapheme, codePoints) || codePoints.some(isFullWidthCodePoint)) return 2;
  return codePoints.every(isInvisibleCodePoint) ? 0 : 1;
}

function tabAdvance(column: number, tabSize: number): number {
  const remainder = column % tabSize;
  return remainder === 0 ? tabSize : tabSize - remainder;
}

function isEmojiGrapheme(grapheme: string, codePoints: number[]): boolean {
  if (isKeycapSequence(codePoints)) {
    return true;
  }
  if (codePoints.some((codePoint) => isRegionalIndicator(codePoint))) {
    return true;
  }
  if (grapheme.includes("\u200d") && containsEmojiCodePoint(grapheme)) {
    return true;
  }
  if (codePoints.some((codePoint) => isEmojiModifier(codePoint))) {
    return true;
  }
  if (containsEmojiPresentationCodePoint(grapheme)) {
    return true;
  }
  if (hasEmojiVariationSelector(codePoints) && containsExtendedPictographicCodePoint(grapheme)) {
    return true;
  }
  return false;
}

function containsEmojiCodePoint(value: string): boolean {
  return containsExtendedPictographicCodePoint(value) || containsEmojiPresentationCodePoint(value);
}

function containsExtendedPictographicCodePoint(value: string): boolean {
  return extendedPictographic.test(value);
}

function containsEmojiPresentationCodePoint(value: string): boolean {
  return emojiPresentation.test(value);
}

function hasEmojiVariationSelector(codePoints: number[]): boolean {
  return codePoints.includes(0xfe0f);
}

const invisible = /^[\p{Control}\p{Format}\p{Nonspacing_Mark}\p{Enclosing_Mark}]$/u;

function isInvisibleCodePoint(codePoint: number): boolean {
  return invisible.test(String.fromCodePoint(codePoint)) || isJoiningHangulLetter(codePoint);
}

/** A vowel or a final consonant that joins the syllable before it. */
function isJoiningHangulLetter(codePoint: number): boolean {
  return (codePoint >= 0x1160 && codePoint <= 0x11ff) || (codePoint >= 0xd7b0 && codePoint <= 0xd7fb);
}

function isEmojiModifier(codePoint: number): boolean {
  return codePoint >= 0x1f3fb && codePoint <= 0x1f3ff;
}

function isRegionalIndicator(codePoint: number): boolean {
  return codePoint >= 0x1f1e6 && codePoint <= 0x1f1ff;
}

function isKeycapSequence(codePoints: number[]): boolean {
  if (!codePoints.includes(0x20e3)) {
    return false;
  }

  const first = codePoints[0] ?? -1;
  return (first >= 0x30 && first <= 0x39) || first === 0x23 || first === 0x2a;
}

function isFullWidthCodePoint(codePoint: number): boolean {
  if (codePoint >= 0x2500 && codePoint <= 0x259f) {
    return false;
  }
  return (
    codePoint >= 0x1100 &&
    (codePoint <= 0x115f ||
      codePoint === 0x2329 ||
      codePoint === 0x232a ||
      (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
      (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
      (codePoint >= 0xff00 && codePoint <= 0xff60) ||
      (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
      (codePoint >= 0x16fe0 && codePoint <= 0x18dff) || // Tangut, Khitan and Nushu
      (codePoint >= 0x1aff0 && codePoint <= 0x1b2ff) || // the supplements of kana
      (codePoint >= 0x20000 && codePoint <= 0x3fffd))
  );
}

const extendedPictographic = /\p{Extended_Pictographic}/u;
const emojiPresentation = /\p{Emoji_Presentation}/u;

type ExtractedTripleQuotedTable = {
  start: number;
  end: number;
  content: string;
  indent: string;
  openingQuoteOnOwnLine: boolean;
};

export type ExtractedTableTextBlock = {
  kind: "textBlock";
  start: number;
  end: number;
  content: string;
  indent: string;
  openingQuoteOnOwnLine: boolean;
};

export type ExtractedTableStringArrayRow = {
  content: string;
  start: number;
  end: number;
  decodedContent: string;
  decodedContentSourceOffsets: number[];
};

export type ExtractedTableStringArray = {
  kind: "stringArray";
  start: number;
  end: number;
  indent: string;
  rows: ExtractedTableStringArrayRow[];
  containsComments: boolean;
};

export type ExtractedAnnotationTable = ExtractedTableTextBlock | ExtractedTableStringArray;

type Range = {
  start: number;
  end: number;
};

type QuoteChar = "'" | "\"";

const tripleQuote = "\"\"\"";
export type AnnotationHostLanguage = "java" | "kotlin";

export function extractAnnotationTables(
  text: string,
  language: AnnotationHostLanguage = "java"
): ExtractedAnnotationTable[] {
  const results: ExtractedAnnotationTable[] = [];
  let searchIndex = 0;

  while (searchIndex < text.length) {
    const annotation = findNextTableTestAnnotation(text, searchIndex, language);
    if (!annotation) break;

    const annotationNameEnd = annotation.end;

    const openParenIndex = skipWhitespaceAndComments(text, annotationNameEnd, text.length);
    if ((text[openParenIndex] ?? "") !== "(") {
      searchIndex = annotationNameEnd;
      continue;
    }

    const closeParenIndex = findMatchingParenthesis(text, openParenIndex, language);
    if (closeParenIndex < 0) {
      searchIndex = annotationNameEnd;
      continue;
    }

    const argumentStart = openParenIndex + 1;
    const argumentEnd = closeParenIndex;
    const table = extractTableFromArguments(text, argumentStart, argumentEnd, language);
    if (table) {
      results.push(table);
    }

    searchIndex = closeParenIndex + 1;
  }

  return results;
}

function findNextTableTestAnnotation(
  text: string,
  searchIndex: number,
  language: AnnotationHostLanguage
): { start: number; end: number } | null {
  let index = searchIndex;
  while (index < text.length) {
    if (text.startsWith("//", index)) {
      index = skipLineComment(text, index + 2, text.length);
      continue;
    }
    if (text.startsWith("/*", index)) {
      index = skipBlockComment(text, index + 2, text.length);
      continue;
    }
    if (text.startsWith(tripleQuote, index)) {
      index = skipTripleQuotedString(text, index, text.length, language);
      continue;
    }

    const char = text[index] ?? "";
    if (char === "\"" || char === "'") {
      index = skipQuotedString(text, index, char, text.length);
      continue;
    }
    if (char === "@") {
      const annotationEnd = matchTableTestAnnotationAt(text, index, language);
      if (annotationEnd >= 0) {
        return { start: index, end: annotationEnd };
      }
    }

    index += 1;
  }

  return null;
}

function matchTableTestAnnotationAt(text: string, start: number, language: AnnotationHostLanguage): number {
  const pattern =
    language === "java"
      ? /@(?:[\w$]+\.)*TableTest(?![\w$])/y
      : /@TableTest(?![\w$])/y;

  pattern.lastIndex = start;
  const match = pattern.exec(text);
  return match ? start + match[0].length : -1;
}

export function extractTripleQuotedTables(
  text: string,
  language: AnnotationHostLanguage = "java"
): ExtractedTripleQuotedTable[] {
  return extractAnnotationTables(text, language).flatMap((table) => {
    if (table.kind !== "textBlock") {
      return [];
    }
    return [{
      start: table.start,
      end: table.end,
      content: table.content,
      indent: table.indent,
      openingQuoteOnOwnLine: table.openingQuoteOnOwnLine
    }];
  });
}

function extractTableFromArguments(
  text: string,
  start: number,
  end: number,
  language: AnnotationHostLanguage
): ExtractedAnnotationTable | null {
  const argumentsRanges = splitTopLevelArguments(text, start, end, language);
  let implicitValue: ExtractedAnnotationTable | null = null;
  let namedArgumentSeen = false;
  let positionalArgumentCount = 0;

  for (const range of argumentsRanges) {
    const expressionStart = skipWhitespaceAndComments(text, range.start, range.end);
    if (expressionStart >= range.end) {
      continue;
    }

    const equalsIndex = findTopLevelEquals(text, expressionStart, range.end, language);
    if (equalsIndex >= 0) {
      namedArgumentSeen = true;
      const leftHandSide = text.slice(expressionStart, equalsIndex).trim();
      if (leftHandSide === "value") {
        const valueStart = skipWhitespaceAndComments(text, equalsIndex + 1, range.end);
        const namedValue = parseDirectTableValue(text, valueStart, range.end, language);
        if (namedValue) {
          return namedValue;
        }
      }
      continue;
    }

    positionalArgumentCount += 1;
    if (!implicitValue) {
      const positionalValue = parseDirectTableValue(text, expressionStart, range.end, language);
      if (positionalValue && positionalValue.kind === "stringArray") {
        implicitValue = withCanonicalArgumentRange(text, positionalValue, range);
      } else {
        implicitValue = positionalValue;
      }
    }
  }

  // The implicit value must be the sole positional argument. Java additionally
  // forbids mixing it with named arguments; Kotlin allows named arguments after
  // a positional value.
  if (positionalArgumentCount !== 1) {
    return null;
  }
  if (namedArgumentSeen && language !== "kotlin") {
    return null;
  }

  return implicitValue;
}

/**
 * Widens an implicit string-array value to span the whole argument, so
 * formatting glues the brace to the parenthesis — but only across pure
 * whitespace, never across comments, which must survive formatting.
 * When gluing, the indent follows the line the brace lands on, so the
 * first formatting pass already produces the canonical layout.
 */
function withCanonicalArgumentRange(
  text: string,
  table: ExtractedTableStringArray,
  range: Range
): ExtractedTableStringArray {
  const canGlueToParenthesis = text.slice(range.start, table.start).trim() === "";
  const canAbsorbTrailingWhitespace = text.slice(table.end, range.end).trim() === "";
  if (!canGlueToParenthesis) {
    return canAbsorbTrailingWhitespace ? { ...table, end: range.end } : table;
  }
  return {
    ...table,
    start: range.start,
    end: canAbsorbTrailingWhitespace ? range.end : table.end,
    // range.start sits just past the opening parenthesis (possibly on a line
    // break); the brace lands on the parenthesis line, so indent follows it.
    indent: lineLeadingIndentAt(text, range.start - 1)
  };
}

function parseDirectTableValue(
  text: string,
  valueStart: number,
  limit: number,
  language: AnnotationHostLanguage
): ExtractedAnnotationTable | null {
  const textBlock = parseTripleQuotedValue(text, valueStart, limit, language);
  if (textBlock) {
    return textBlock;
  }
  return parseStaticStringArrayValue(text, valueStart, limit, language);
}

function parseTripleQuotedValue(
  text: string,
  quoteStart: number,
  limit: number,
  language: AnnotationHostLanguage
): ExtractedTableTextBlock | null {
  if (!text.startsWith(tripleQuote, quoteStart)) return null;
  const quoteEnd = findClosingTripleQuote(text, quoteStart, limit, language);
  if (quoteEnd < 0 || quoteEnd > limit) return null;
  const trailingStart = quoteEnd + tripleQuote.length;
  if (skipWhitespaceAndComments(text, trailingStart, limit) !== limit) return null;

  const contentStart = quoteStart + tripleQuote.length;
  const content = text.slice(contentStart, quoteEnd);
  const lineStart = text.lastIndexOf("\n", quoteStart) + 1;
  const textBeforeQuote = text.slice(lineStart, quoteStart);
  const indent = textBeforeQuote.match(/^\s*/)?.[0] ?? "";
  const openingQuoteOnOwnLine = textBeforeQuote.trim() === "";
  return { kind: "textBlock", start: contentStart, end: quoteEnd, content, indent, openingQuoteOnOwnLine };
}

function parseStaticStringArrayValue(
  text: string,
  arrayStart: number,
  limit: number,
  language: AnnotationHostLanguage
): ExtractedTableStringArray | null {
  if (language !== "java") {
    return null;
  }
  if ((text[arrayStart] ?? "") !== "{") {
    return null;
  }

  const closeBraceIndex = findMatchingBrace(text, arrayStart, limit, language);
  if (closeBraceIndex < 0 || closeBraceIndex >= limit) {
    return null;
  }
  if (skipWhitespaceAndComments(text, closeBraceIndex + 1, limit) !== limit) {
    return null;
  }

  const rows: ExtractedTableStringArrayRow[] = [];
  let index = arrayStart + 1;
  while (index < closeBraceIndex) {
    index = skipWhitespaceAndComments(text, index, closeBraceIndex);
    if (index >= closeBraceIndex) {
      break;
    }

    if ((text[index] ?? "") !== "\"") {
      return null;
    }

    const literalEnd = skipQuotedString(text, index, "\"", closeBraceIndex + 1);
    if (literalEnd > closeBraceIndex + 1) {
      return null;
    }
    const closingQuoteIndex = literalEnd - 1;
    if (closingQuoteIndex <= index || (text[closingQuoteIndex] ?? "") !== "\"") {
      return null;
    }

    rows.push({
      content: text.slice(index + 1, closingQuoteIndex),
      start: index + 1,
      end: closingQuoteIndex,
      ...decodeJavaStringLiteralContent(text.slice(index + 1, closingQuoteIndex), index + 1)
    });

    index = skipWhitespaceAndComments(text, literalEnd, closeBraceIndex);
    if (index >= closeBraceIndex) {
      break;
    }
    if ((text[index] ?? "") !== ",") {
      return null;
    }
    index += 1;
  }

  if (rows.length === 0) {
    return null;
  }

  return {
    kind: "stringArray",
    start: arrayStart,
    end: closeBraceIndex + 1,
    indent: lineLeadingIndentAt(text, arrayStart),
    rows,
    containsComments: rangeContainsComment(text, arrayStart + 1, closeBraceIndex)
  };
}

function decodeJavaStringLiteralContent(
  rawContent: string,
  sourceStartOffset: number
): {
  decodedContent: string;
  decodedContentSourceOffsets: number[];
} {
  let decodedContent = "";
  const decodedContentSourceOffsets: number[] = [sourceStartOffset];
  let index = 0;

  while (index < rawContent.length) {
    const char = rawContent[index] ?? "";
    if (char !== "\\") {
      decodedContent += char;
      index += 1;
      decodedContentSourceOffsets.push(sourceStartOffset + index);
      continue;
    }

    const escaped = decodeEscapedJavaCharacter(rawContent, index);
    if (!escaped) {
      decodedContent += "\\";
      index += 1;
      decodedContentSourceOffsets.push(sourceStartOffset + index);
      continue;
    }

    decodedContent += escaped.value;
    index = escaped.nextIndex;
    decodedContentSourceOffsets.push(sourceStartOffset + index);
  }

  return { decodedContent, decodedContentSourceOffsets };
}

type DecodedJavaEscape = {
  value: string;
  nextIndex: number;
};

function decodeEscapedJavaCharacter(rawContent: string, backslashIndex: number): DecodedJavaEscape | null {
  const nextChar = rawContent[backslashIndex + 1] ?? "";
  if (nextChar === "") {
    return null;
  }

  switch (nextChar) {
    case "b":
      return { value: "\b", nextIndex: backslashIndex + 2 };
    case "f":
      return { value: "\f", nextIndex: backslashIndex + 2 };
    case "n":
      return { value: "\n", nextIndex: backslashIndex + 2 };
    case "r":
      return { value: "\r", nextIndex: backslashIndex + 2 };
    case "t":
      return { value: "\t", nextIndex: backslashIndex + 2 };
    case "\"":
      return { value: "\"", nextIndex: backslashIndex + 2 };
    case "'":
      return { value: "'", nextIndex: backslashIndex + 2 };
    case "\\":
      return { value: "\\", nextIndex: backslashIndex + 2 };
    default:
      break;
  }

  if (nextChar === "u") {
    const decodedUnicode = decodeUnicodeJavaEscape(rawContent, backslashIndex);
    if (decodedUnicode) {
      return decodedUnicode;
    }
  }

  if (isOctalDigit(nextChar)) {
    const decodedOctal = decodeOctalJavaEscape(rawContent, backslashIndex);
    if (decodedOctal) {
      return decodedOctal;
    }
  }

  return null;
}

function decodeUnicodeJavaEscape(rawContent: string, backslashIndex: number): DecodedJavaEscape | null {
  let cursor = backslashIndex + 1;
  while ((rawContent[cursor] ?? "") === "u") {
    cursor += 1;
  }

  const hexDigits = rawContent.slice(cursor, cursor + 4);
  if (!/^[0-9a-fA-F]{4}$/.test(hexDigits)) {
    return null;
  }

  const codeUnit = Number.parseInt(hexDigits, 16);
  return {
    value: String.fromCharCode(codeUnit),
    nextIndex: cursor + 4
  };
}

function decodeOctalJavaEscape(rawContent: string, backslashIndex: number): DecodedJavaEscape | null {
  const firstDigit = rawContent[backslashIndex + 1] ?? "";
  if (!isOctalDigit(firstDigit)) {
    return null;
  }

  let cursor = backslashIndex + 2;
  const maxDigits = firstDigit <= "3" ? 3 : 2;
  while (cursor < rawContent.length) {
    const currentChar = rawContent[cursor] ?? "";
    const digitsConsumed = cursor - (backslashIndex + 1);
    if (digitsConsumed >= maxDigits || !isOctalDigit(currentChar)) {
      break;
    }
    cursor += 1;
  }

  const octalDigits = rawContent.slice(backslashIndex + 1, cursor);
  const codeUnit = Number.parseInt(octalDigits, 8);
  if (!Number.isFinite(codeUnit)) {
    return null;
  }

  return {
    value: String.fromCharCode(codeUnit),
    nextIndex: cursor
  };
}

function isOctalDigit(char: string): boolean {
  return char >= "0" && char <= "7";
}

function lineLeadingIndentAt(text: string, offset: number): string {
  const lineStart = text.lastIndexOf("\n", offset) + 1;
  return text.slice(lineStart, offset).match(/^\s*/)?.[0] ?? "";
}

function findMatchingBrace(
  text: string,
  openBraceIndex: number,
  limit: number,
  language: AnnotationHostLanguage
): number {
  let depth = 1;
  let index = openBraceIndex + 1;

  while (index < limit) {
    if (text.startsWith(tripleQuote, index)) {
      index = skipTripleQuotedString(text, index, limit, language);
      continue;
    }
    if (text.startsWith("//", index)) {
      index = skipLineComment(text, index + 2, limit);
      continue;
    }
    if (text.startsWith("/*", index)) {
      index = skipBlockComment(text, index + 2, limit);
      continue;
    }

    const char = text[index] ?? "";
    if (char === "\"" || char === "'") {
      index = skipQuotedString(text, index, char as QuoteChar, limit);
      continue;
    }
    if (char === "{") {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
      index += 1;
      continue;
    }

    index += 1;
  }

  return -1;
}

function splitTopLevelArguments(text: string, start: number, end: number, language: AnnotationHostLanguage): Range[] {
  const ranges: Range[] = [];
  let argumentStart = start;

  const stack: string[] = [];
  let index = start;
  while (index < end) {
    if (text.startsWith(tripleQuote, index)) {
      index = skipTripleQuotedString(text, index, end, language);
      continue;
    }
    if (text.startsWith("//", index)) {
      index = skipLineComment(text, index + 2, end);
      continue;
    }
    if (text.startsWith("/*", index)) {
      index = skipBlockComment(text, index + 2, end);
      continue;
    }

    const char = text[index] ?? "";
    if (char === "\"" || char === "'") {
      index = skipQuotedString(text, index, char as QuoteChar, end);
      continue;
    }
    if (char === "(" || char === "[" || char === "{") {
      stack.push(char);
      index += 1;
      continue;
    }
    if (char === ")" || char === "]" || char === "}") {
      if (stack.length > 0) {
        stack.pop();
      }
      index += 1;
      continue;
    }
    if (char === "," && stack.length === 0) {
      ranges.push({ start: argumentStart, end: index });
      argumentStart = index + 1;
      index += 1;
      continue;
    }
    index += 1;
  }

  if (argumentStart < end) {
    ranges.push({ start: argumentStart, end });
  }

  return ranges;
}

function findTopLevelEquals(text: string, start: number, end: number, language: AnnotationHostLanguage): number {
  const stack: string[] = [];
  let index = start;

  while (index < end) {
    if (text.startsWith(tripleQuote, index)) {
      index = skipTripleQuotedString(text, index, end, language);
      continue;
    }
    if (text.startsWith("//", index)) {
      index = skipLineComment(text, index + 2, end);
      continue;
    }
    if (text.startsWith("/*", index)) {
      index = skipBlockComment(text, index + 2, end);
      continue;
    }

    const char = text[index] ?? "";
    if (char === "\"" || char === "'") {
      index = skipQuotedString(text, index, char as QuoteChar, end);
      continue;
    }
    if (char === "(" || char === "[" || char === "{") {
      stack.push(char);
      index += 1;
      continue;
    }
    if (char === ")" || char === "]" || char === "}") {
      if (stack.length > 0) {
        stack.pop();
      }
      index += 1;
      continue;
    }
    if (char === "=" && stack.length === 0) {
      return index;
    }
    index += 1;
  }

  return -1;
}

function findMatchingParenthesis(text: string, openParenIndex: number, language: AnnotationHostLanguage): number {
  let depth = 1;
  let index = openParenIndex + 1;

  while (index < text.length) {
    if (text.startsWith(tripleQuote, index)) {
      index = skipTripleQuotedString(text, index, text.length, language);
      continue;
    }
    if (text.startsWith("//", index)) {
      index = skipLineComment(text, index + 2, text.length);
      continue;
    }
    if (text.startsWith("/*", index)) {
      index = skipBlockComment(text, index + 2, text.length);
      continue;
    }

    const char = text[index] ?? "";
    if (char === "\"" || char === "'") {
      index = skipQuotedString(text, index, char as QuoteChar, text.length);
      continue;
    }
    if (char === "(") {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
      index += 1;
      continue;
    }
    index += 1;
  }

  return -1;
}

function skipWhitespaceAndComments(text: string, start: number, end: number): number {
  let index = start;
  while (index < end) {
    const char = text[index] ?? "";
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      index += 1;
      continue;
    }
    if (text.startsWith("//", index)) {
      index = skipLineComment(text, index + 2, end);
      continue;
    }
    if (text.startsWith("/*", index)) {
      index = skipBlockComment(text, index + 2, end);
      continue;
    }
    break;
  }
  return index;
}

function rangeContainsComment(text: string, start: number, end: number): boolean {
  let index = start;
  while (index < end) {
    const char = text[index] ?? "";
    if (char === "\"" || char === "'") {
      index = skipQuotedString(text, index, char as QuoteChar, end);
      continue;
    }
    if (text.startsWith("//", index) || text.startsWith("/*", index)) {
      return true;
    }
    index += 1;
  }
  return false;
}

function skipLineComment(text: string, start: number, end: number): number {
  let index = start;
  while (index < end && (text[index] ?? "") !== "\n") {
    index += 1;
  }
  return index;
}

function skipBlockComment(text: string, start: number, end: number): number {
  const closeIndex = text.indexOf("*/", start);
  if (closeIndex < 0 || closeIndex + 2 > end) return end;
  return closeIndex + 2;
}

function skipQuotedString(text: string, start: number, quote: QuoteChar, end: number): number {
  let index = start + 1;
  while (index < end) {
    const char = text[index] ?? "";
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === quote) {
      return index + 1;
    }
    index += 1;
  }
  return end;
}

function skipTripleQuotedString(text: string, start: number, end: number, language: AnnotationHostLanguage): number {
  const closeIndex = findClosingTripleQuote(text, start, end, language);
  if (closeIndex < 0 || closeIndex + tripleQuote.length > end) return end;
  return closeIndex + tripleQuote.length;
}

function findClosingTripleQuote(
  text: string,
  quoteStart: number,
  limit: number,
  language: AnnotationHostLanguage
): number {
  let searchIndex = quoteStart + tripleQuote.length;
  while (searchIndex < limit) {
    const closeIndex = text.indexOf(tripleQuote, searchIndex);
    if (closeIndex < 0 || closeIndex + tripleQuote.length > limit) {
      return -1;
    }
    if (isTripleQuoteTerminator(text, closeIndex, language)) {
      return closeIndex;
    }
    searchIndex = closeIndex + 1;
  }
  return -1;
}

function isTripleQuoteTerminator(text: string, quoteStart: number, language: AnnotationHostLanguage): boolean {
  if (language === "kotlin") {
    return true;
  }
  return !hasOddTrailingBackslashCount(text, quoteStart);
}

function hasOddTrailingBackslashCount(text: string, index: number): boolean {
  let backslashCount = 0;
  let cursor = index - 1;
  while (cursor >= 0 && (text[cursor] ?? "") === "\\") {
    backslashCount += 1;
    cursor -= 1;
  }
  return backslashCount % 2 === 1;
}

