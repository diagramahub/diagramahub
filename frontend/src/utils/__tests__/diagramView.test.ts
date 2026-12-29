import { describe, expect, it } from 'vitest';
import { VIEW_MAX_SCALE, VIEW_MIN_SCALE, fitView, wheelZoomFactor, zoomView } from '../diagramView';

describe('fitView', () => {
  it('shrinks a large diagram into the padded stage and centers it', () => {
    const view = fitView({ width: 1000, height: 600 }, { width: 2000, height: 500 }, 25);
    expect(view.scale).toBeCloseTo(0.475);
    expect(view.x).toBeCloseTo((1000 - 2000 * 0.475) / 2);
    expect(view.y).toBeCloseTo((600 - 500 * 0.475) / 2);
  });

  it('does not blow a small diagram past maxScale', () => {
    expect(fitView({ width: 1600, height: 1000 }, { width: 100, height: 50 }).scale).toBe(2);
    expect(fitView({ width: 1600, height: 1000 }, { width: 100, height: 50 }, 24, 1).scale).toBe(1);
  });

  it('stays usable for an empty diagram or a tiny stage', () => {
    expect(fitView({ width: 800, height: 600 }, { width: 0, height: 0 })).toEqual({ scale: 1, x: 0, y: 0 });
    expect(fitView({ width: 10, height: 10 }, { width: 5000, height: 5000 }).scale).toBe(VIEW_MIN_SCALE);
  });
});

describe('zoomView', () => {
  it('keeps the point under the cursor still', () => {
    const before = { scale: 1, x: 100, y: 50 };
    const after = zoomView(before, 2, 300, 250);
    // The diagram point under (300, 250) is the same before and after.
    expect((300 - before.x) / before.scale).toBeCloseTo((300 - after.x) / after.scale);
    expect((250 - before.y) / before.scale).toBeCloseTo((250 - after.y) / after.scale);
    expect(after.scale).toBe(2);
  });

  it('clamps the scale and does not move when already at a limit', () => {
    const atMax = { scale: VIEW_MAX_SCALE, x: 10, y: 20 };
    expect(zoomView(atMax, 2, 400, 300)).toEqual(atMax);
    expect(zoomView({ scale: 0.2, x: 0, y: 0 }, 0.01, 0, 0).scale).toBe(VIEW_MIN_SCALE);
  });
});

describe('wheelZoomFactor', () => {
  it('zooms in on wheel up and out on wheel down, more per delta for a trackpad pinch', () => {
    expect(wheelZoomFactor(-100, false)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100, false)).toBeLessThan(1);
    expect(wheelZoomFactor(-10, true)).toBeGreaterThan(wheelZoomFactor(-10, false));
  });
});
