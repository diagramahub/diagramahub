import { INK_COLORS, PEN_SIZES } from './presentationInk';

export type DescriptionPosition = 'side' | 'bottom';
export type PenSize = (typeof PEN_SIZES)[number]['id'];

/** Presenter choices remembered between presentations (localStorage). */
export interface PresentationPrefs {
  showDescription: boolean;
  descriptionPosition: DescriptionPosition;
  /** Index into DESCRIPTION_FONT_SIZES. */
  descriptionSize: number;
  penColor: string;
  highlighterColor: string;
  penSize: PenSize;
  /** The first-time hint was dismissed. */
  hintSeen: boolean;
}

export const PRESENTATION_PREFS_KEY = 'presentation.prefs';
export const DESCRIPTION_FONT_SIZES = [14, 16, 20, 24] as const;

export const DEFAULT_PRESENTATION_PREFS: PresentationPrefs = {
  showDescription: false,
  descriptionPosition: 'side',
  descriptionSize: 1,
  penColor: '#ef4444',
  highlighterColor: '#facc15',
  penSize: 'medium',
  hintSeen: false,
};

const COLORS: readonly string[] = INK_COLORS.map((c) => c.value);
const SIZES: readonly string[] = PEN_SIZES.map((s) => s.id);

/** Saved prefs over the defaults; unknown or invalid values fall back to the default. */
export function parsePresentationPrefs(raw: string | null): PresentationPrefs {
  const prefs = { ...DEFAULT_PRESENTATION_PREFS };
  if (!raw) return prefs;
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return prefs;
    data = parsed as Record<string, unknown>;
  } catch {
    return prefs;
  }
  if (typeof data.showDescription === 'boolean') prefs.showDescription = data.showDescription;
  if (data.descriptionPosition === 'side' || data.descriptionPosition === 'bottom') {
    prefs.descriptionPosition = data.descriptionPosition;
  }
  if (
    typeof data.descriptionSize === 'number' &&
    Number.isInteger(data.descriptionSize) &&
    data.descriptionSize >= 0 &&
    data.descriptionSize < DESCRIPTION_FONT_SIZES.length
  ) {
    prefs.descriptionSize = data.descriptionSize;
  }
  if (typeof data.penColor === 'string' && COLORS.includes(data.penColor)) prefs.penColor = data.penColor;
  if (typeof data.highlighterColor === 'string' && COLORS.includes(data.highlighterColor)) {
    prefs.highlighterColor = data.highlighterColor;
  }
  if (typeof data.penSize === 'string' && SIZES.includes(data.penSize)) prefs.penSize = data.penSize as PenSize;
  if (typeof data.hintSeen === 'boolean') prefs.hintSeen = data.hintSeen;
  return prefs;
}

export function loadPresentationPrefs(): PresentationPrefs {
  try {
    return parsePresentationPrefs(localStorage.getItem(PRESENTATION_PREFS_KEY));
  } catch {
    return { ...DEFAULT_PRESENTATION_PREFS };
  }
}

export function savePresentationPrefs(prefs: PresentationPrefs): void {
  try {
    localStorage.setItem(PRESENTATION_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or full storage: the choice lasts until the page closes.
  }
}
