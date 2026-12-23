/** Reads the cells of one row by the rules of the TableTest format, and says how each cell prints. */

export type ValueFault = "invalidCollectionSyntax" | "textAfterQuotedValue" | "duplicateMapKey";

export type RowCell = {
  /** The range between the pipes around the cell. */
  start: number;
  end: number;
  /** The value with the whitespace of the formatter, or as written when the cell has a fault. */
  formatted: string;
  fault: ValueFault | null;
};

type Value = { formatted: string; end: number };
type Failure = { fault: ValueFault; at: number };
type Reading = Value | Failure;

export function isWhitespace(char: string | undefined): boolean {
  return char !== undefined && char <= " ";
}

export function trimWhitespace(text: string): string {
  return text.slice(skipWhitespace(text, 0), endWithoutWhitespace(text));
}

export function isBlankLine(line: string): boolean {
  return trimWhitespace(line) === "";
}

export function isCommentLine(line: string): boolean {
  return trimWhitespace(line).startsWith("//");
}

export function isRowLine(line: string): boolean {
  return !isBlankLine(line) && !isCommentLine(line);
}

export function readRow(line: string): RowCell[] {
  const cells = [readCell(line, 0)];
  for (let end = cells[0]?.end ?? line.length; end < line.length; end = cells[cells.length - 1]?.end ?? line.length) {
    cells.push(readCell(line, end + 1));
  }
  return cells;
}

function readCell(line: string, start: number): RowCell {
  const valueStart = skipWhitespace(line, start);
  const reading = readCellValue(line, valueStart);
  if ("fault" in reading) {
    return faultyCell(line, start, reading);
  }

  const end = skipWhitespace(line, reading.end);
  return end === line.length || line[end] === "|"
    ? { start, end, formatted: reading.formatted, fault: null }
    : faultyCell(line, start, { fault: faultOfTextAfter(line, valueStart), at: end });
}

function faultyCell(line: string, start: number, { fault, at }: Failure): RowCell {
  const end = nextPipe(line, at);
  return { start, end, formatted: trimWhitespace(line.slice(start, end)), fault };
}

function faultOfTextAfter(line: string, valueStart: number): ValueFault {
  return isQuote(line[valueStart]) ? "textAfterQuotedValue" : "invalidCollectionSyntax";
}

function readCellValue(line: string, start: number): Reading {
  const first = line[start];
  if (first === "[" || first === "{") return readCollection(line, start);

  const quoted = isQuote(first) ? readQuoted(line, start) : null;
  return quoted ?? readUntil(line, start, "|");
}

function readCollection(line: string, start: number): Reading {
  return line[start] === "{" ? readSet(line, start) : readListOrMap(line, start);
}

function readSet(line: string, start: number): Reading {
  return line[start + 1] === "}"
    ? { formatted: "{}", end: start + 2 }
    : readItems(line, start, "}", readElement);
}

function readListOrMap(line: string, start: number): Reading {
  if (line[start + 1] === "]") return { formatted: "[]", end: start + 2 };

  const firstItem = skipWhitespace(line, start + 1);
  if (line[firstItem] === ":") {
    const close = skipWhitespace(line, firstItem + 1);
    return line[close] === "]" ? { formatted: "[:]", end: close + 1 } : invalidAt(close);
  }

  return readKey(line, firstItem) === null
    ? readItems(line, start, "]", readElement)
    : readItems(line, start, "]", pairReader());
}

function readItems(
  line: string,
  start: number,
  close: "]" | "}",
  readItem: (line: string, start: number) => Reading
): Reading {
  const items: string[] = [];
  let position = start;
  do {
    const item = readItem(line, skipWhitespace(line, position + 1));
    if ("fault" in item) return item;
    items.push(item.formatted);
    position = skipWhitespace(line, item.end);
  } while (line[position] === ",");

  return line[position] === close
    ? { formatted: `${line[start]}${items.join(", ")}${close}`, end: position + 1 }
    : invalidAt(position);
}

function readElement(line: string, start: number): Reading {
  const first = line[start];
  if (first === "[" || first === "{") return readCollection(line, start);
  if (isQuote(first)) return readQuoted(line, start) ?? invalidAt(start);

  const text = readUntil(line, start, ",:|]}");
  return text.formatted === "" ? invalidAt(start) : text;
}

/** Reads the pairs of one map, and fails on a key that the map has already. */
function pairReader(): (line: string, start: number) => Reading {
  const keys = new Set<string>();

  return (line, start) => {
    const key = readKey(line, start);
    if (key === null) return invalidAt(start);

    const value = readElement(line, skipWhitespace(line, key.colon + 1));
    if ("fault" in value) return value;

    if (keys.has(key.name)) return { fault: "duplicateMapKey", at: value.end };
    keys.add(key.name);
    return { formatted: `${key.formatted}: ${value.formatted}`, end: value.end };
  };
}

function readKey(line: string, start: number): { name: string; formatted: string; colon: number } | null {
  const first = line[start];
  const key = isQuote(first)
    ? readQuoted(line, start)
    : first === "{" || first === "}" ? null : readUntil(line, start, ",:|[]");
  if (key === null || key.formatted === "") return null;

  const colon = skipWhitespace(line, key.end);
  const name = isQuote(first) ? key.formatted.slice(1, -1) : key.formatted;
  return line[colon] === ":" ? { name, formatted: key.formatted, colon } : null;
}

/** The text between two quotes, with the quotes, or null when no quote closes it. */
function readQuoted(line: string, start: number): Value | null {
  const close = line.indexOf(line[start] ?? "", start + 1);
  return close === -1 ? null : { formatted: line.slice(start, close + 1), end: close + 1 };
}

function readUntil(line: string, start: number, stops: string): Value {
  let end = start;
  while (end < line.length && !stops.includes(line[end] ?? "")) end += 1;
  return { formatted: trimWhitespace(line.slice(start, end)), end };
}

function invalidAt(at: number): Failure {
  return { fault: "invalidCollectionSyntax", at };
}

function isQuote(char: string | undefined): boolean {
  return char === "'" || char === "\"";
}

function nextPipe(line: string, from: number): number {
  const pipe = line.indexOf("|", from);
  return pipe === -1 ? line.length : pipe;
}

function skipWhitespace(text: string, from: number): number {
  let index = from;
  while (index < text.length && isWhitespace(text[index])) index += 1;
  return index;
}

function endWithoutWhitespace(text: string): number {
  let end = text.length;
  while (end > 0 && isWhitespace(text[end - 1])) end -= 1;
  return end;
}
