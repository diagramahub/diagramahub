/**
 * How each diagram type is labelled across the app: the short format tag and
 * color the file explorer shows (MMD, PUML, D2, DBML, DRAW). Tags and names
 * are format identifiers, not copy, so they are not translated.
 */
export type DiagramTypeId = 'mermaid' | 'plantuml' | 'd2' | 'dbml' | 'freehand';

export interface DiagramTypeBadgeStyle {
  /** Short tag shown in the badge. */
  label: string;
  /** Format name (tooltips, filters). */
  name: string;
  /** Background + text colors, light and dark. */
  className: string;
}

export const DIAGRAM_TYPE_BADGES: Record<DiagramTypeId, DiagramTypeBadgeStyle> = {
  mermaid: { label: 'MMD', name: 'Mermaid', className: 'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300' },
  plantuml: { label: 'PUML', name: 'PlantUML', className: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' },
  d2: { label: 'D2', name: 'D2', className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' },
  dbml: { label: 'DBML', name: 'DBML', className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  freehand: { label: 'DRAW', name: 'Freehand', className: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300' },
};

/** Order the types are offered in (new diagram, filters). */
export const DIAGRAM_TYPE_ORDER: readonly DiagramTypeId[] = ['mermaid', 'plantuml', 'd2', 'dbml', 'freehand'];

export const FALLBACK_TYPE_BADGE: DiagramTypeBadgeStyle = {
  label: 'TXT',
  name: '',
  className: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
};

/** Badge style of a diagram type; unknown (or missing) types get a neutral TXT tag. */
export function diagramTypeBadge(type: string | null | undefined): DiagramTypeBadgeStyle {
  return isDiagramTypeId(type) ? DIAGRAM_TYPE_BADGES[type] : FALLBACK_TYPE_BADGE;
}

/** True for one of the five known diagram types. */
export function isDiagramTypeId(type: string | null | undefined): type is DiagramTypeId {
  return !!type && Object.prototype.hasOwnProperty.call(DIAGRAM_TYPE_BADGES, type);
}
