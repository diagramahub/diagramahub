/**
 * The line a renderer's error points at, from the message formats we get:
 * Mermaid "Parse error on line 4", PlantUML "(line: 3)", DBML "at line 3:2",
 * D2 "-:2:12: unknown shape". Returns undefined when the message names no line
 * or the line is outside the code.
 */
export function errorLineFromMessage(message: string | null | undefined, lineCount?: number): number | undefined {
  if (!message) return undefined;
  const patterns = [
    /\bline[:\s]+(\d+)/i, // Mermaid, PlantUML, DBML
    /\blínea[:\s]+(\d+)/i,
    /(?:^|\s)-?:(\d+):\d+:/, // D2: "-:2:12:"
  ];
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match) {
      const line = Number(match[1]);
      if (line >= 1 && (lineCount === undefined || line <= lineCount)) return line;
    }
  }
  return undefined;
}

/** One readable line of an error message (no stack, no caret art), for status bars. */
export function errorSummary(message: string | null | undefined, max = 160): string {
  if (!message) return "";
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^[-^.~\s]+$/.test(line));
  // Mermaid: "Parse error on line N:" / code excerpt / "Expecting 'X', got 'Y'" —
  // the line number is shown apart, and the "Expecting" line is what explains it.
  const expecting = lines.find((line) => /^Expecting\b/.test(line));
  const first =
    expecting ??
    lines.map((line) => line.replace(/^Parse error on line \d+:\s*/i, "")).find(Boolean) ??
    "";
  const clean = first.replace(/\s*\(exit code \d+\)\s*$/, "");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}
