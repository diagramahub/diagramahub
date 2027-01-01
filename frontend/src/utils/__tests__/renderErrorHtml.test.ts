import { describe, expect, it } from 'vitest';
import { renderErrorHtml } from '../renderErrorHtml';

describe('renderErrorHtml', () => {
  it('escapes the message and uses an SVG icon, not an emoji', () => {
    const html = renderErrorHtml('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
    expect(html).toContain('<svg');
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(html).toContain('role="alert"');
  });

  it('adds an escaped title and hints when given', () => {
    const html = renderErrorHtml('Check:', { title: 'Syntax <error>', hints: ['a & b', 'c'], boxed: true });
    expect(html).toContain('Syntax &lt;error&gt;');
    expect(html).toContain('<li>a &amp; b</li><li>c</li>');
    expect(html).toContain('bg-amber-50');
  });

  it('uses small text in compact mode', () => {
    expect(renderErrorHtml('x', { compact: true })).toContain('text-xs');
    expect(renderErrorHtml('x')).toContain('text-sm');
  });
});
