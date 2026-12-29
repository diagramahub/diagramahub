/** Pan and zoom math for read-only diagram viewers (no DOM, testable in Node). */

export interface DiagramView {
  scale: number;
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const VIEW_MIN_SCALE = 0.1;
export const VIEW_MAX_SCALE = 8;

export const clampScale = (scale: number, min = VIEW_MIN_SCALE, max = VIEW_MAX_SCALE) =>
  Math.min(max, Math.max(min, scale));

/**
 * Center `content` in `stage` at the largest scale that fits inside the padding.
 * `maxScale` keeps a small diagram from being blown up to fill a large screen.
 */
export function fitView(stage: Size, content: Size, padding = 24, maxScale = 2): DiagramView {
  if (content.width <= 0 || content.height <= 0) return { scale: 1, x: 0, y: 0 };
  const width = Math.max(1, stage.width - padding * 2);
  const height = Math.max(1, stage.height - padding * 2);
  const scale = clampScale(Math.min(width / content.width, height / content.height, maxScale));
  return {
    scale,
    x: (stage.width - content.width * scale) / 2,
    y: (stage.height - content.height * scale) / 2,
  };
}

/** Zoom by `factor` keeping the stage point (px, py) still under the cursor or fingers. */
export function zoomView(view: DiagramView, factor: number, px: number, py: number): DiagramView {
  const scale = clampScale(view.scale * factor);
  const ratio = scale / view.scale;
  return { scale, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio };
}

/** Wheel delta to zoom factor: trackpad pinches arrive as small Ctrl+wheel deltas, so they get more weight. */
export function wheelZoomFactor(deltaY: number, pinch: boolean): number {
  return Math.exp(-deltaY * (pinch ? 0.01 : 0.0015));
}
