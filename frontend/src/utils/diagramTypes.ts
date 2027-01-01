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
  /** The same hue for charts: SVG stroke and legend dot, light and dark. */
  chart: { stroke: string; dot: string };
}

export const DIAGRAM_TYPE_BADGES: Record<DiagramTypeId, DiagramTypeBadgeStyle> = {
  mermaid: {
    label: 'MMD',
    name: 'Mermaid',
    className: 'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300',
    chart: { stroke: 'stroke-pink-500 dark:stroke-pink-400', dot: 'bg-pink-500 dark:bg-pink-400' },
  },
  plantuml: {
    label: 'PUML',
    name: 'PlantUML',
    className: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
    chart: { stroke: 'stroke-green-500 dark:stroke-green-400', dot: 'bg-green-500 dark:bg-green-400' },
  },
  d2: {
    label: 'D2',
    name: 'D2',
    className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
    chart: { stroke: 'stroke-blue-500 dark:stroke-blue-400', dot: 'bg-blue-500 dark:bg-blue-400' },
  },
  dbml: {
    label: 'DBML',
    name: 'DBML',
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    chart: { stroke: 'stroke-amber-500 dark:stroke-amber-400', dot: 'bg-amber-500 dark:bg-amber-400' },
  },
  freehand: {
    label: 'DRAW',
    name: 'Freehand',
    className: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
    chart: { stroke: 'stroke-purple-500 dark:stroke-purple-400', dot: 'bg-purple-500 dark:bg-purple-400' },
  },
};

/** Order the types are offered in (new diagram, filters). */
export const DIAGRAM_TYPE_ORDER: readonly DiagramTypeId[] = ['mermaid', 'plantuml', 'd2', 'dbml', 'freehand'];

export const FALLBACK_TYPE_BADGE: DiagramTypeBadgeStyle = {
  label: 'TXT',
  name: '',
  className: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
  chart: { stroke: 'stroke-gray-400 dark:stroke-gray-500', dot: 'bg-gray-400 dark:bg-gray-500' },
};

/** Badge style of a diagram type; unknown (or missing) types get a neutral TXT tag. */
export function diagramTypeBadge(type: string | null | undefined): DiagramTypeBadgeStyle {
  return isDiagramTypeId(type) ? DIAGRAM_TYPE_BADGES[type] : FALLBACK_TYPE_BADGE;
}

/** True for one of the five known diagram types. */
export function isDiagramTypeId(type: string | null | undefined): type is DiagramTypeId {
  return !!type && Object.prototype.hasOwnProperty.call(DIAGRAM_TYPE_BADGES, type);
}

const CODE_EXTENSIONS: Record<DiagramTypeId, string> = {
  mermaid: '.mmd',
  plantuml: '.puml',
  d2: '.d2',
  dbml: '.dbml',
  freehand: '.freehand.json',
};

/** Extension of a diagram's source file (download, code viewers); unknown types are Mermaid, as in the editor. */
export function codeFileExtension(type: string | null | undefined): string {
  return isDiagramTypeId(type) ? CODE_EXTENSIONS[type] : CODE_EXTENSIONS.mermaid;
}
