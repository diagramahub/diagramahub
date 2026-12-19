import { describe, expect, it } from 'vitest';
import { errorLineFromMessage, errorSummary } from '../editorErrors';

describe('errorLineFromMessage', () => {
  it.each([
    ['Parse error on line 4:\n...A-->\n-----^', 4],
    ['Syntax Error? (Assumed diagram type: sequence) (line: 3)', 3],
    ['Could not parse input at line 3:2. Expected ","', 3],
    ['err: failed to compile -: -:2:12: unknown shape "blah"', 2],
    ['Error en la línea 7', 7],
  ])('%s -> %i', (message, line) => {
    expect(errorLineFromMessage(message)).toBe(line);
  });

  it('ignores messages without a line and lines outside the code', () => {
    expect(errorLineFromMessage('unknown shape')).toBeUndefined();
    expect(errorLineFromMessage('Parse error on line 40', 10)).toBeUndefined();
    expect(errorLineFromMessage(undefined)).toBeUndefined();
  });
});

describe('errorSummary', () => {
  it('keeps the first meaningful line without the exit code', () => {
    expect(errorSummary('err: unknown shape "x" (exit code 1)')).toBe('err: unknown shape "x"');
    expect(errorSummary("Parse error on line 2:\n...A ->>\n-----^\nExpecting 'TXT', got 'NEWLINE'")).toBe(
      "Expecting 'TXT', got 'NEWLINE'",
    );
    expect(errorSummary('Parse error on line 2: bad token')).toBe('bad token');
  });

  it('truncates long messages', () => {
    expect(errorSummary('x'.repeat(300), 10)).toHaveLength(10);
  });
});
