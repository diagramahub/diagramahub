import { describe, expect, it } from 'vitest';
import {
  commitInk,
  contentFrame,
  distanceToSegment,
  eraseAt,
  fromInk,
  inkPath,
  parseInk,
  serializeInk,
  toInk,
  undoInk,
  type InkStroke,
} from '../presentationInk';

const stroke = (id: string, points: [number, number][], width = 0.01): InkStroke => ({
  id,
  tool: 'pen',
  color: '#ef4444',
  width,
  points,
});

describe('contentFrame', () => {
  it('centers a wide drawing vertically', () => {
    expect(contentFrame({ left: 0, top: 0, width: 1000, height: 1000 }, 200, 100)).toEqual({ left: 0, top: 250, width: 1000 });
  });

  it('centers a tall drawing horizontally', () => {
    expect(contentFrame({ left: 10, top: 20, width: 800, height: 400 }, 100, 200)).toEqual({ left: 310, top: 20, width: 200 });
  });

  it('falls back to the box without a usable viewBox', () => {
    expect(contentFrame({ left: 5, top: 6, width: 300, height: 200 }, 0, 0)).toEqual({ left: 5, top: 6, width: 300 });
  });
});

describe('toInk / fromInk', () => {
  it('round-trips and follows the diagram when it is resized', () => {
    const small = { left: 100, top: 50, width: 400 };
    const point = toInk(small, 300, 150);
    expect(point).toEqual([0.5, 0.25]);
    expect(fromInk(small, point)).toEqual([300, 150]);
    // Same diagram twice as large (full screen): same spot on it.
    expect(fromInk({ left: 0, top: 0, width: 800 }, point)).toEqual([400, 200]);
  });
});

describe('inkPath', () => {
  it('draws a dot for a single point', () => {
    expect(inkPath([[10, 20]])).toBe('M10 20l0.01 0');
  });

  it('draws a line for two points and curves for more', () => {
    expect(inkPath([[0, 0], [10, 10]])).toBe('M0 0L10 10');
    expect(inkPath([[0, 0], [10, 0], [20, 10]])).toBe('M0 0Q10 0 15 5L20 10');
  });

  it('is empty without points', () => {
    expect(inkPath([])).toBe('');
  });
});

describe('eraseAt', () => {
  const a = stroke('a', [[0, 0], [1, 0]]);
  const b = stroke('b', [[0, 1], [1, 1]]);

  it('removes the strokes the eraser touches', () => {
    expect(eraseAt([a, b], [0.5, 0.02], 0.02).map((s) => s.id)).toEqual(['b']);
  });

  it('returns the same array when nothing was hit', () => {
    const strokes = [a, b];
    expect(eraseAt(strokes, [0.5, 0.5], 0.02)).toBe(strokes);
  });

  it('counts the stroke width and single dots', () => {
    const thick = stroke('thick', [[0, 0], [1, 0]], 0.2);
    expect(eraseAt([thick], [0.5, 0.11], 0.02)).toEqual([]);
    expect(eraseAt([stroke('dot', [[0.3, 0.3]])], [0.31, 0.3], 0.02)).toEqual([]);
  });

  it('measures the distance to a segment', () => {
    expect(distanceToSegment([5, 3], [0, 0], [10, 0])).toBe(3);
    expect(distanceToSegment([13, 4], [0, 0], [10, 0])).toBe(5);
  });
});

describe('commitInk / undoInk', () => {
  it('undoes changes in order, back to empty', () => {
    const a = stroke('a', [[0, 0]]);
    const b = stroke('b', [[1, 1]]);
    let slide = commitInk(undefined, [a]);
    slide = commitInk(slide, [a, b]);
    slide = commitInk(slide, []); // clear
    expect(slide.strokes).toEqual([]);
    slide = undoInk(slide);
    expect(slide.strokes).toEqual([a, b]);
    slide = undoInk(undoInk(slide));
    expect(slide.strokes).toEqual([]);
    expect(undoInk(slide)).toBe(slide);
  });

  it('ignores a commit that changes nothing', () => {
    const slide = commitInk(undefined, [stroke('a', [[0, 0]])]);
    expect(commitInk(slide, slide.strokes)).toBe(slide);
  });
});

describe('parseInk / serializeInk', () => {
  it('round-trips strokes and drops empty slides and history', () => {
    const a = stroke('a', [[0.1, 0.2], [0.3, 0.4]]);
    const raw = serializeInk({ s1: { strokes: [a], past: [[]] }, s2: { strokes: [], past: [] } });
    expect(parseInk(raw)).toEqual({ s1: { strokes: [a], past: [] } });
  });

  it('drops malformed data', () => {
    expect(parseInk(null)).toEqual({});
    expect(parseInk('not json')).toEqual({});
    expect(parseInk('[1,2]')).toEqual({});
    expect(
      parseInk(JSON.stringify({ s1: [{ id: 'x', tool: 'spray', color: '#000', width: 1, points: [[0, 0]] }], s2: 'nope' })),
    ).toEqual({});
  });
});
