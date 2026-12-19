import { describe, expect, it } from 'vitest';
import { DIAGRAM_TYPE_ORDER, FALLBACK_TYPE_BADGE, diagramTypeBadge, isDiagramTypeId } from '../diagramTypes';

describe('diagramTypeBadge', () => {
  it('uses the explorer tags for every known type', () => {
    expect(DIAGRAM_TYPE_ORDER.map((type) => diagramTypeBadge(type).label)).toEqual(['MMD', 'PUML', 'D2', 'DBML', 'DRAW']);
  });

  it('falls back to a neutral tag for unknown or missing types', () => {
    expect(diagramTypeBadge('graphviz')).toBe(FALLBACK_TYPE_BADGE);
    expect(diagramTypeBadge(undefined)).toBe(FALLBACK_TYPE_BADGE);
    expect(diagramTypeBadge('toString')).toBe(FALLBACK_TYPE_BADGE);
  });

  it('recognizes only the known types', () => {
    expect(isDiagramTypeId('dbml')).toBe(true);
    expect(isDiagramTypeId('toString')).toBe(false);
    expect(isDiagramTypeId(null)).toBe(false);
  });
});
