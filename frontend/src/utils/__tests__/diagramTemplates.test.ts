import { describe, expect, it } from 'vitest';
import { DIAGRAM_TEMPLATES, templateCode, templatesFor } from '../diagramTemplates';
import es from '../../i18n/locales/es.json';
import en from '../../i18n/locales/en.json';

const types = Object.keys(DIAGRAM_TEMPLATES) as (keyof typeof DIAGRAM_TEMPLATES)[];

describe('diagram templates', () => {
  it('start every type with the basic example and keep ids unique', () => {
    for (const type of types) {
      const ids = DIAGRAM_TEMPLATES[type].map((template) => template.id);
      expect(ids[0]).toBe('basic');
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(templatesFor('freehand')).toEqual([]);
  });

  it('fall back to the basic template for a missing or unknown id', () => {
    expect(templateCode('mermaid', null)).toBe(DIAGRAM_TEMPLATES.mermaid[0].code);
    expect(templateCode('d2', 'nope')).toBe(DIAGRAM_TEMPLATES.d2[0].code);
    expect(templateCode('plantuml', 'activity')).toContain('start');
  });

  it('have a name in both languages', () => {
    const names = (locale: typeof es) => (locale.editor as unknown as { templates: Record<string, string> }).templates;
    for (const template of types.flatMap((type) => DIAGRAM_TEMPLATES[type])) {
      expect(names(es)[template.id], template.id).toBeTruthy();
      expect(names(en)[template.id], template.id).toBeTruthy();
    }
  });
});
