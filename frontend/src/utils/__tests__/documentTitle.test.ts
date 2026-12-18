import { describe, expect, it } from 'vitest';
import { APP_NAME, MAX_PAGE_TITLE, formatDocumentTitle } from '../documentTitle';

const FALLBACK = 'DiagramaHub — Diagramación con texto plano';

describe('formatDocumentTitle', () => {
  it('names the page and the app', () => {
    expect(formatDocumentTitle('Flujo de pagos', FALLBACK)).toBe(`Flujo de pagos · ${APP_NAME}`);
  });

  it('falls back to the app title without a page title', () => {
    expect(formatDocumentTitle(null, FALLBACK)).toBe(FALLBACK);
    expect(formatDocumentTitle(undefined, FALLBACK)).toBe(FALLBACK);
    expect(formatDocumentTitle('   ', FALLBACK)).toBe(FALLBACK);
  });

  it('collapses whitespace and line breaks', () => {
    expect(formatDocumentTitle('  Mapa\n de   servicios ', FALLBACK)).toBe(`Mapa de servicios · ${APP_NAME}`);
  });

  it('shortens very long names', () => {
    const title = formatDocumentTitle('x'.repeat(200), FALLBACK);
    const page = title.slice(0, title.indexOf(' · '));
    expect(page).toHaveLength(MAX_PAGE_TITLE);
    expect(page.endsWith('…')).toBe(true);
  });

  it('puts the prefix in front', () => {
    expect(formatDocumentTitle('Diagrama', FALLBACK, '• ')).toBe(`• Diagrama · ${APP_NAME}`);
  });
});
