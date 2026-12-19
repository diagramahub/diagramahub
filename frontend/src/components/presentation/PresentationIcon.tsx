const PATHS = {
  notes: 'M4 6h16M4 12h16M4 18h7',
  fullscreen: 'M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4',
  close: 'M6 18L18 6M6 6l12 12',
  previous: 'M15 19l-7-7 7-7',
  next: 'M9 5l7 7-7 7',
  chevronDown: 'M19 9l-7 7-7-7',
  check: 'M5 13l4 4L19 7',
  grid: 'M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z',
  clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  help: 'M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  zoomIn: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7',
  zoomOut: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7',
  fit: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4',
  folder: 'M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z',
  cursor: 'M5 3l14 9-6.5 1.5L9.5 20z',
  pen: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
  highlighter: 'M9 11l-4.5 4.5V19h3.5L12.5 14.5M9 11l6.5-6.5 4 4L13 15M9 11l4 4M14 21h7',
  laser: 'M10 12a2 2 0 104 0 2 2 0 10-4 0zM12 3v3m0 12v3M3 12h3m12 0h3',
  eraser: 'M8 21h12M4.6 13.4l6.6-6.6a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L11 19H7.6l-3-3a1.9 1.9 0 010-2.6zM8.5 9.5l6 6',
  undo: 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6',
  trash: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  description: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  panelSide: 'M4 5h16v14H4zM15 5v14',
  panelBottom: 'M4 5h16v14H4zM4 15h16',
  project: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
} as const;

export type PresentationIconName = keyof typeof PATHS;

/** Inline stroke icon (Heroicons outline paths) for the presentation chrome. */
export default function PresentationIcon({ name, className = 'w-5 h-5' }: { name: PresentationIconName; className?: string }) {
  return (
    <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={PATHS[name]} />
    </svg>
  );
}
