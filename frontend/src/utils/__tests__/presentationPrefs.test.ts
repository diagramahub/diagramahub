import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESENTATION_PREFS, parsePresentationPrefs } from '../presentationPrefs';

describe('parsePresentationPrefs', () => {
  it('returns the defaults without saved prefs', () => {
    expect(parsePresentationPrefs(null)).toEqual(DEFAULT_PRESENTATION_PREFS);
    expect(parsePresentationPrefs('{oops')).toEqual(DEFAULT_PRESENTATION_PREFS);
  });

  it('keeps valid saved values', () => {
    const saved = {
      showDescription: true,
      descriptionPosition: 'bottom',
      descriptionSize: 3,
      penColor: '#3b82f6',
      highlighterColor: '#22c55e',
      penSize: 'thick',
      hintSeen: true,
    };
    expect(parsePresentationPrefs(JSON.stringify(saved))).toEqual(saved);
  });

  it('replaces invalid values with the defaults', () => {
    const prefs = parsePresentationPrefs(
      JSON.stringify({ descriptionPosition: 'top', descriptionSize: 9, penColor: 'pink', penSize: 'huge', showDescription: 'yes' }),
    );
    expect(prefs).toEqual(DEFAULT_PRESENTATION_PREFS);
  });
});
