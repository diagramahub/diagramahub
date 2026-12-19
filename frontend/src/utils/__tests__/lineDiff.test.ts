import { describe, expect, it } from "vitest";
import { diffHunks, lineDiff, splitLines, type DiffOp } from "../lineDiff";

/** Rebuild both sides from the ops: the diff must be lossless. */
function sides(ops: DiffOp[]) {
  return {
    old: ops.filter((op) => op.type !== "add").map((op) => op.line),
    new: ops.filter((op) => op.type !== "remove").map((op) => op.line),
  };
}

describe("splitLines", () => {
  it("normalizes CRLF and ignores one trailing newline", () => {
    expect(splitLines("a\r\nb\n")).toEqual(["a", "b"]);
    expect(splitLines("")).toEqual([]);
    expect(splitLines("a\n\n")).toEqual(["a", ""]);
  });
});

describe("lineDiff", () => {
  it("reports identical texts", () => {
    const result = lineDiff("graph TD\n  A-->B\n", "graph TD\r\n  A-->B");
    expect(result.identical).toBe(true);
    expect(result.added).toBe(0);
    expect(result.removed).toBe(0);
    expect(result.ops.every((op) => op.type === "equal")).toBe(true);
  });

  it("counts a changed line as one removal and one addition", () => {
    const result = lineDiff("graph TD\n  A-->B\n  B-->C", "graph TD\n  A-->X\n  B-->C");
    expect(result.added).toBe(1);
    expect(result.removed).toBe(1);
    expect(result.ops.map((op) => op.type)).toEqual(["equal", "remove", "add", "equal"]);
    expect(result.ops[1]).toMatchObject({ line: "  A-->B", oldNumber: 2 });
    expect(result.ops[2]).toMatchObject({ line: "  A-->X", newNumber: 2 });
  });

  it("handles empty sides", () => {
    expect(lineDiff("", "a\nb")).toMatchObject({ added: 2, removed: 0, identical: false });
    expect(lineDiff("a\nb", "")).toMatchObject({ added: 0, removed: 2, identical: false });
    expect(lineDiff("", "")).toMatchObject({ added: 0, removed: 0, identical: true, ops: [] });
  });

  it("finds a minimal edit script and stays lossless", () => {
    const a = "a\nb\nc\na\nb\nb\na";
    const b = "c\nb\na\nb\na\nc";
    const result = lineDiff(a, b);
    // Classic Myers example: shortest edit script has 5 edits
    expect(result.added + result.removed).toBe(5);
    expect(sides(result.ops)).toEqual({ old: splitLines(a), new: splitLines(b) });
  });

  it("numbers lines on both sides", () => {
    const { ops } = lineDiff("x\ny\nz", "x\nnew\ny\nz");
    expect(ops).toEqual([
      { type: "equal", line: "x", oldNumber: 1, newNumber: 1 },
      { type: "add", line: "new", newNumber: 2 },
      { type: "equal", line: "y", oldNumber: 2, newNumber: 3 },
      { type: "equal", line: "z", oldNumber: 3, newNumber: 4 },
    ]);
  });

  it("stays lossless on random inputs", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 50; i++) {
      const gen = () => Array.from({ length: Math.floor(rand() * 12) }, () => "abcd"[Math.floor(rand() * 4)]).join("\n");
      const a = gen();
      const b = gen();
      const result = lineDiff(a, b);
      expect(sides(result.ops)).toEqual({ old: splitLines(a), new: splitLines(b) });
      expect(result.added).toBe(result.ops.filter((op) => op.type === "add").length);
    }
  });
});

describe("diffHunks", () => {
  const old = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n");

  it("keeps only changed regions with two lines of context", () => {
    const changed = old.replace("line 10", "line ten");
    const hunks = diffHunks(lineDiff(old, changed).ops);
    expect(hunks).toHaveLength(1);
    expect(hunks[0]).toMatchObject({ oldStart: 8, oldLines: 5, newStart: 8, newLines: 5 });
    expect(hunks[0].ops.map((op) => op.line)).toEqual(["line 8", "line 9", "line 10", "line ten", "line 11", "line 12"]);
  });

  it("splits distant changes and merges close ones", () => {
    const distant = old.replace("line 2\n", "line 2b\n").replace("line 18", "line 18b");
    expect(diffHunks(lineDiff(old, distant).ops)).toHaveLength(2);
    const close = old.replace("line 5\n", "line 5b\n").replace("line 9\n", "line 9b\n");
    expect(diffHunks(lineDiff(old, close).ops)).toHaveLength(1);
  });

  it("returns no hunks for identical texts", () => {
    expect(diffHunks(lineDiff(old, old).ops)).toEqual([]);
  });

  it("honors a custom context size", () => {
    const changed = old.replace("line 10", "line ten");
    const [hunk] = diffHunks(lineDiff(old, changed).ops, 0);
    expect(hunk.ops.map((op) => op.type)).toEqual(["remove", "add"]);
  });
});
