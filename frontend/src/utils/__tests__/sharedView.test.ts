import { describe, expect, it } from 'vitest';
import {
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  clampPanelWidth,
  codeDownloadName,
  readingMinutes,
  stepFontSize,
} from '../sharedView';
import { codeFileExtension } from '../diagramTypes';

describe('readingMinutes', () => {
  it('is 0 for an empty description and at least 1 otherwise', () => {
    expect(readingMinutes(null)).toBe(0);
    expect(readingMinutes('  \n ')).toBe(0);
    expect(readingMinutes('## Context\nShort text.')).toBe(1);
  });

  it('counts about 200 words a minute, rounding up, and skips code blocks and link targets', () => {
    const words = Array.from({ length: 450 }, (_, i) => `word${i}`).join(' ');
    expect(readingMinutes(words)).toBe(3);
    const code = '```mermaid\n' + Array.from({ length: 1000 }, () => 'A --> B').join('\n') + '\n```';
    expect(readingMinutes(`Intro text\n${code}`)).toBe(1);
    expect(readingMinutes('[docs](https://example.com/a/very/long/path)')).toBe(1);
  });
});

describe('codeDownloadName', () => {
  it('makes the title filesystem-safe and adds the extension', () => {
    expect(codeDownloadName('Flujo de pagos: v2/final', '.mmd')).toBe('Flujo_de_pagos_v2final.mmd');
    expect(codeDownloadName('', '.dbml')).toBe('diagram.dbml');
    expect(codeDownloadName(null, '.puml')).toBe('diagram.puml');
  });
});

describe('codeFileExtension', () => {
  it('maps each type to its source extension, DBML included', () => {
    expect(codeFileExtension('mermaid')).toBe('.mmd');
    expect(codeFileExtension('plantuml')).toBe('.puml');
    expect(codeFileExtension('d2')).toBe('.d2');
    expect(codeFileExtension('dbml')).toBe('.dbml');
    expect(codeFileExtension('freehand')).toBe('.freehand.json');
    expect(codeFileExtension('unknown')).toBe('.mmd');
  });
});

describe('stepFontSize', () => {
  it('moves along the scale and stops at both ends', () => {
    expect(stepFontSize(13, 1)).toBe(14);
    expect(stepFontSize(13, -1)).toBe(12);
    expect(stepFontSize(11, -1)).toBe(11);
    expect(stepFontSize(18, 1)).toBe(18);
    expect(stepFontSize(15, 1)).toBe(14);
  });
});

describe('clampPanelWidth', () => {
  it('keeps the panel between its minimum and the smaller of its maximum and 60% of the window', () => {
    expect(clampPanelWidth(100, 1440)).toBe(PANEL_MIN_WIDTH);
    expect(clampPanelWidth(2000, 1920)).toBe(PANEL_MAX_WIDTH);
    expect(clampPanelWidth(700, 1000)).toBe(600);
    expect(clampPanelWidth(500, 400)).toBe(PANEL_MIN_WIDTH);
  });
});
