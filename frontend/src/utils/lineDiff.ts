/**
 * Line-based diff (Myers' O(ND) algorithm) between two texts.
 *
 * Pure and dependency-free so it can be shared by the chat proposal card and
 * the code diff view. Line endings are normalized (CRLF -> LF) and a single
 * trailing newline is ignored, so "a\n" and "a" compare as equal.
 */

export type DiffOpType = 'equal' | 'add' | 'remove';

export interface DiffOp {
  type: DiffOpType;
  /** The line content (without the line break). */
  line: string;
  /** 1-based line number in the old text (`equal` and `remove`). */
  oldNumber?: number;
  /** 1-based line number in the new text (`equal` and `add`). */
  newNumber?: number;
}

export interface LineDiffResult {
  ops: DiffOp[];
  /** Number of added lines. */
  added: number;
  /** Number of removed lines. */
  removed: number;
  /** True when both texts have the same lines. */
  identical: boolean;
}

export interface DiffHunk {
  /** 1-based first old line covered by the hunk (0 when the hunk has no old lines). */
  oldStart: number;
  oldLines: number;
  /** 1-based first new line covered by the hunk (0 when the hunk has no new lines). */
  newStart: number;
  newLines: number;
  ops: DiffOp[];
}

/** Split a text into lines, normalizing CRLF and ignoring one trailing newline. */
export function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Shortest edit script between two line arrays (Myers), as raw ops without numbers. */
function myers(a: string[], b: string[]): Array<{ type: DiffOpType; line: string }> {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  if (max === 0) return [];

  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  // trace[d] keeps the V row (indices -(d+1)..d+1) as it was before step d
  const trace: Int32Array[] = [];

  let found = false;
  for (let d = 0; d <= max && !found; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1]; // move down (insertion)
      } else {
        x = v[offset + k - 1] + 1; // move right (deletion)
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = true;
        break;
      }
    }
  }

  const ops: Array<{ type: DiffOpType; line: string }> = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const row = trace[d];
    const at = (k: number) => row[k + d + 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : at(prevK);
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ type: 'equal', line: a[x - 1] });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === prevX) {
        ops.push({ type: 'add', line: b[y - 1] });
        y--;
      } else {
        ops.push({ type: 'remove', line: a[x - 1] });
        x--;
      }
    }
  }
  return ops.reverse();
}

/**
 * Diff two texts line by line.
 *
 * @param oldText - The original text (e.g. the current diagram code).
 * @param newText - The new text (e.g. the AI proposal).
 */
export function lineDiff(oldText: string, newText: string): LineDiffResult {
  const a = splitLines(oldText);
  const b = splitLines(newText);

  // Trim the common prefix and suffix: cheap and keeps Myers' D small.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const raw = [
    ...a.slice(0, start).map((line) => ({ type: 'equal' as const, line })),
    ...myers(a.slice(start, endA), b.slice(start, endB)),
    ...a.slice(endA).map((line) => ({ type: 'equal' as const, line })),
  ];

  let oldNumber = 0;
  let newNumber = 0;
  let added = 0;
  let removed = 0;
  const ops: DiffOp[] = raw.map((op) => {
    if (op.type === 'equal') {
      oldNumber++;
      newNumber++;
      return { ...op, oldNumber, newNumber };
    }
    if (op.type === 'add') {
      newNumber++;
      added++;
      return { ...op, newNumber };
    }
    oldNumber++;
    removed++;
    return { ...op, oldNumber };
  });

  return { ops, added, removed, identical: added === 0 && removed === 0 };
}

/**
 * Group the changed ops into hunks with `context` unchanged lines around them
 * (like a unified diff). Hunks whose context would overlap are merged.
 */
export function diffHunks(ops: DiffOp[], context = 2): DiffHunk[] {
  const ranges: Array<[number, number]> = [];
  ops.forEach((op, i) => {
    if (op.type === 'equal') return;
    const from = Math.max(0, i - context);
    const to = Math.min(ops.length - 1, i + context);
    const last = ranges[ranges.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
  });

  return ranges.map(([from, to]) => {
    const slice = ops.slice(from, to + 1);
    const oldOps = slice.filter((op) => op.oldNumber !== undefined);
    const newOps = slice.filter((op) => op.newNumber !== undefined);
    return {
      oldStart: oldOps[0]?.oldNumber ?? 0,
      oldLines: oldOps.length,
      newStart: newOps[0]?.newNumber ?? 0,
      newLines: newOps.length,
      ops: slice,
    };
  });
}
