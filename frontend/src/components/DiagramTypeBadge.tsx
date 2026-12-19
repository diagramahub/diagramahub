import { diagramTypeBadge } from '../utils/diagramTypes';

const SIZES = {
  /** File explorer rows, lists. */
  sm: 'w-9 rounded-sm text-[9px] leading-4',
  /** Larger choices, e.g. the new diagram dialog. */
  md: 'w-12 rounded-md text-[11px] leading-6',
} as const;

export interface DiagramTypeBadgeProps {
  type: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
  /** Show the format name as a tooltip. */
  withTitle?: boolean;
}

/**
 * The diagram type tag of the file explorer (MMD, PUML, D2, DBML, DRAW), so
 * every list and picker names the types the same way. Decorative: say the
 * type in text next to it when it matters to assistive tech.
 */
export default function DiagramTypeBadge({ type, size = 'sm', className = '', withTitle = false }: DiagramTypeBadgeProps) {
  const badge = diagramTypeBadge(type);
  return (
    <span
      aria-hidden="true"
      title={withTitle && badge.name ? badge.name : undefined}
      className={`shrink-0 inline-block text-center font-bold ${SIZES[size]} ${badge.className} ${className}`}
    >
      {badge.label}
    </span>
  );
}
