import { describe, expect, it } from 'vitest';
import type { Diagram, ProjectWithDiagrams } from '../../types/project';
import {
  buildDeck,
  formatElapsed,
  presentableFolders,
  presentationSlides,
  resolveSlideIndex,
  slideNotes,
} from '../presentation';

const diagram = (id: string, folder_id: string | null = null, description?: string): Diagram =>
  ({ id, title: id, content: 'graph TD\n A-->B', diagram_type: 'mermaid', folder_id, description }) as Diagram;

const project = {
  id: 'p1',
  name: 'Project',
  emoji: '🚀',
  description: 'Project notes',
  diagrams: [diagram('root-1'), diagram('root-2')],
  folders: [
    { id: 'f1', name: 'Architecture', color: '#7c3aed', diagrams: [diagram('a-1', 'f1', 'Some notes'), diagram('a-2', 'f1')] },
    { id: 'f2', name: 'Empty', color: '#16a34a', diagrams: [] },
    { id: 'f3', name: 'Flows', color: '#2563eb', diagrams: [diagram('b-1', 'f3')] },
  ],
} as unknown as ProjectWithDiagrams;

const keys = (p: ProjectWithDiagrams, folderId: string | null) => buildDeck(p, folderId).slides.map((s) => s.key);

describe('presentationSlides', () => {
  it('presents one folder with its name', () => {
    const deck = presentationSlides(project, 'f1');
    expect(deck.title).toBe('Architecture');
    expect(deck.slides.map((d) => d.id)).toEqual(['a-1', 'a-2']);
  });

  it('presents the whole project in the explorer order: folders first, then root', () => {
    const deck = presentationSlides(project, null);
    expect(deck.title).toBe('');
    expect(deck.slides.map((d) => d.id)).toEqual(['a-1', 'a-2', 'b-1', 'root-1', 'root-2']);
  });

  it('yields an empty deck for an empty or unknown folder', () => {
    expect(presentationSlides(project, 'f2').slides).toEqual([]);
    expect(presentationSlides(project, 'missing')).toEqual({ slides: [], title: '' });
  });
});

describe('buildDeck', () => {
  it('opens a project deck with a title slide and a section per non-empty folder', () => {
    expect(keys(project, null)).toEqual([
      'intro',
      'section:f1', 'a-1', 'a-2',
      'section:f3', 'b-1',
      'section:root', 'root-1', 'root-2',
    ]);
    const [opening, section] = buildDeck(project, null).slides;
    expect(opening).toMatchObject({ kind: 'title', variant: 'project', name: 'Project', emoji: '🚀', diagramCount: 5, folderCount: 2 });
    expect(section).toMatchObject({ kind: 'title', variant: 'section', name: 'Architecture', diagramCount: 2, folder: { id: 'f1', color: '#7c3aed' } });
  });

  it('tags each diagram slide with its folder', () => {
    const slides = buildDeck(project, null).slides;
    expect(slides.find((s) => s.key === 'b-1')).toMatchObject({ kind: 'diagram', folder: { id: 'f3', name: 'Flows' } });
    expect(slides.find((s) => s.key === 'root-1')).toMatchObject({ kind: 'diagram', folder: null });
  });

  it('skips the root section when the project has no folders with diagrams', () => {
    const flat = { ...project, folders: [project.folders[1]] } as ProjectWithDiagrams;
    expect(keys(flat, null)).toEqual(['intro', 'root-1', 'root-2']);
  });

  it('opens a folder deck with the folder name and no section slides', () => {
    const deck = buildDeck(project, 'f1');
    expect(deck.title).toBe('Architecture');
    expect(deck.slides.map((s) => s.key)).toEqual(['intro', 'a-1', 'a-2']);
    expect(deck.slides[0]).toMatchObject({ variant: 'folder', name: 'Architecture', diagramCount: 2 });
  });

  it('is empty without diagrams', () => {
    expect(buildDeck(project, 'f2').slides).toEqual([]);
    expect(buildDeck(project, 'missing').slides).toEqual([]);
    const empty = { ...project, diagrams: [], folders: [project.folders[1]] } as ProjectWithDiagrams;
    expect(buildDeck(empty, null).slides).toEqual([]);
  });
});

describe('presentableFolders', () => {
  it('lists the folders with diagrams and their counts', () => {
    expect(presentableFolders(project)).toEqual([
      { id: 'f1', name: 'Architecture', color: '#7c3aed', count: 2 },
      { id: 'f3', name: 'Flows', color: '#2563eb', count: 1 },
    ]);
  });
});

describe('resolveSlideIndex', () => {
  const slides = buildDeck(project, null).slides;

  it('prefers the ?slide= key, then the ?start= diagram, then the first slide', () => {
    expect(resolveSlideIndex(slides, 'section:f3', 'a-1')).toBe(4);
    expect(resolveSlideIndex(slides, 'a-2', null)).toBe(3);
    expect(resolveSlideIndex(slides, null, 'root-1')).toBe(7);
    expect(resolveSlideIndex(slides, 'gone', 'b-1')).toBe(5);
    expect(resolveSlideIndex(slides, null, null)).toBe(0);
    expect(resolveSlideIndex(slides, 'gone', 'gone')).toBe(0);
  });
});

describe('slideNotes', () => {
  it('reads the diagram description, or the project description on the opening slide', () => {
    const slides = buildDeck(project, null).slides;
    expect(slideNotes(slides[0])).toBe('Project notes');
    expect(slideNotes(slides[1])).toBe('');
    expect(slideNotes(slides[2])).toBe('Some notes');
    expect(slideNotes(slides[3])).toBe('');
  });
});

describe('formatElapsed', () => {
  it('formats mm:ss and h:mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(65_400)).toBe('01:05');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
    expect(formatElapsed(-10)).toBe('00:00');
  });
});
