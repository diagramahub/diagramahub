import type { Diagram, FolderWithDiagrams, ProjectWithDiagrams } from '../types/project';

export interface PresentationDeck {
  /** Diagrams in presentation order. */
  slides: Diagram[];
  /** Name of the folder being presented, or '' for the whole project. */
  title: string;
}

/**
 * Diagrams to present or export for a folder (`folderId`) or, with no folder,
 * the whole project — in the explorer's order: each folder's diagrams (folders
 * as the backend returns them, alphabetically), then the root diagrams.
 * An unknown folder yields an empty deck.
 */
export function presentationSlides(
  project: ProjectWithDiagrams,
  folderId: string | null,
): PresentationDeck {
  if (folderId) {
    const folder = project.folders.find((f) => f.id === folderId);
    return { slides: folder ? folder.diagrams : [], title: folder ? folder.name : '' };
  }
  return {
    slides: [...project.folders.flatMap((f) => f.diagrams), ...project.diagrams],
    title: '',
  };
}

/** The folder a slide belongs to (null = project root). */
export type SlideFolder = { id: string; name: string; color: string };

/**
 * A slide without a diagram:
 * - `project`: opening slide of a project deck;
 * - `folder`: opening slide of a single-folder deck;
 * - `section`: separator before a folder's diagrams in a project deck;
 * - `root`: separator before the root diagrams in a project deck with folders.
 */
export type TitleSlide = {
  kind: 'title';
  key: string;
  variant: 'project' | 'folder' | 'section' | 'root';
  /** Project or folder name ('' for the root section, labelled by the UI). */
  name: string;
  emoji?: string;
  folder: SlideFolder | null;
  /** Diagrams the slide introduces: the whole deck for an opening slide, its section otherwise. */
  diagramCount: number;
  /** Folders with diagrams (project opening slide only). */
  folderCount: number;
  /** Speaker notes (the project description on the project opening slide). */
  notes?: string;
};

export type DiagramSlide = {
  kind: 'diagram';
  /** The diagram id, so `?slide=<diagramId>` deep links read naturally. */
  key: string;
  diagram: Diagram;
  folder: SlideFolder | null;
};

export type Slide = TitleSlide | DiagramSlide;

export interface Deck {
  slides: Slide[];
  /** Name of the folder being presented, or '' for the whole project. */
  title: string;
}

export const OPENING_SLIDE_KEY = 'intro';
export const ROOT_SECTION_KEY = 'section:root';
export const sectionSlideKey = (folderId: string) => `section:${folderId}`;

const toSlideFolder = (f: FolderWithDiagrams): SlideFolder => ({ id: f.id, name: f.name, color: f.color });

const diagramSlides = (diagrams: Diagram[], folder: SlideFolder | null): DiagramSlide[] =>
  diagrams.map((diagram) => ({ kind: 'diagram', key: diagram.id, diagram, folder }));

/**
 * The slides of a presentation, in the explorer's order (see presentationSlides):
 * - project deck: an opening slide, then a section slide before each folder's
 *   diagrams, then the root diagrams (with their own section slide when the
 *   project also has folders);
 * - folder deck: an opening slide with the folder name, then its diagrams.
 * A deck with no diagrams (empty project, empty or unknown folder) is empty.
 */
export function buildDeck(project: ProjectWithDiagrams, folderId: string | null): Deck {
  if (folderId) {
    const folder = project.folders.find((f) => f.id === folderId);
    if (!folder || folder.diagrams.length === 0) return { slides: [], title: folder?.name ?? '' };
    const info = toSlideFolder(folder);
    return {
      title: folder.name,
      slides: [
        {
          kind: 'title',
          key: OPENING_SLIDE_KEY,
          variant: 'folder',
          name: folder.name,
          folder: info,
          diagramCount: folder.diagrams.length,
          folderCount: 0,
        },
        ...diagramSlides(folder.diagrams, info),
      ],
    };
  }

  const folders = project.folders.filter((f) => f.diagrams.length > 0);
  const total = project.diagrams.length + folders.reduce((sum, f) => sum + f.diagrams.length, 0);
  if (total === 0) return { slides: [], title: '' };

  const slides: Slide[] = [
    {
      kind: 'title',
      key: OPENING_SLIDE_KEY,
      variant: 'project',
      name: project.name,
      emoji: project.emoji,
      folder: null,
      diagramCount: total,
      folderCount: folders.length,
      notes: project.description || undefined,
    },
  ];
  for (const folder of folders) {
    const info = toSlideFolder(folder);
    slides.push(
      {
        kind: 'title',
        key: sectionSlideKey(folder.id),
        variant: 'section',
        name: folder.name,
        folder: info,
        diagramCount: folder.diagrams.length,
        folderCount: 0,
      },
      ...diagramSlides(folder.diagrams, info),
    );
  }
  if (project.diagrams.length > 0 && folders.length > 0) {
    slides.push({
      kind: 'title',
      key: ROOT_SECTION_KEY,
      variant: 'root',
      name: '',
      folder: null,
      diagramCount: project.diagrams.length,
      folderCount: 0,
    });
  }
  slides.push(...diagramSlides(project.diagrams, null));
  return { slides, title: '' };
}

/** Folders that can be presented on their own (those with diagrams), in explorer order. */
export function presentableFolders(project: ProjectWithDiagrams): (SlideFolder & { count: number })[] {
  return project.folders
    .filter((f) => f.diagrams.length > 0)
    .map((f) => ({ ...toSlideFolder(f), count: f.diagrams.length }));
}

/**
 * Index of the slide to open: the slide whose key is `slideKey` (the deep link,
 * `?slide=`), else the diagram `startDiagramId` (`?start=`), else the first slide.
 */
export function resolveSlideIndex(
  slides: Slide[],
  slideKey: string | null,
  startDiagramId: string | null,
): number {
  if (slideKey) {
    const found = slides.findIndex((s) => s.key === slideKey);
    if (found >= 0) return found;
  }
  if (startDiagramId) {
    const found = slides.findIndex((s) => s.kind === 'diagram' && s.diagram.id === startDiagramId);
    if (found >= 0) return found;
  }
  return 0;
}

/** Speaker notes of a slide, or '' when it has none. */
export function slideNotes(slide: Slide): string {
  const notes = slide.kind === 'diagram' ? slide.diagram.description : slide.notes;
  return notes?.trim() ? notes : '';
}

/** Elapsed time as mm:ss (h:mm:ss after an hour). */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}
