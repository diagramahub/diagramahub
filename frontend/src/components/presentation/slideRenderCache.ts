import type { Diagram } from '../../types/project';
import { renderDiagram } from '../../utils/diagramRenderer';

export type SlideRender = { svg: string } | { error: string };

type Entry = { promise: Promise<SlideRender>; result?: SlideRender };

/** Rendered diagrams kept in memory while presenting, keyed by version. */
const cache = new Map<string, Entry>();
const MAX_ENTRIES = 40;

const keyOf = (d: Diagram) => `${d.id}:${d.updated_at}:${d.diagram_type || 'mermaid'}`;

/** The render of `diagram` if it is already done, so a cached slide shows without a blank frame. */
export function peekSlideRender(diagram: Diagram): SlideRender | undefined {
  return cache.get(keyOf(diagram))?.result;
}

/**
 * Render a text-based diagram once per version (id + updated_at): navigating
 * back and forth, and prefetching the neighbours, reuse the same SVG. The SVG
 * is raw renderer output; callers sanitize it before inserting it.
 */
export function loadSlideRender(diagram: Diagram): Promise<SlideRender> {
  const key = keyOf(diagram);
  const hit = cache.get(key);
  if (hit) return hit.promise;

  const entry: Entry = {
    promise: renderDiagram(diagram.content, diagram.diagram_type || 'mermaid').then(
      (result) => {
        entry.result = result;
        return result;
      },
      (err: unknown) => {
        cache.delete(key); // retry next time instead of caching a crash
        throw err;
      },
    ),
  };
  cache.set(key, entry);
  // Map keeps insertion order: drop the oldest renders beyond the cap.
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return entry.promise;
}

/** Warm the cache for a diagram the presenter is likely to show next. */
export function prefetchSlideRender(diagram: Diagram): void {
  if (diagram.diagram_type === 'freehand') return;
  loadSlideRender(diagram).catch(() => undefined);
}
