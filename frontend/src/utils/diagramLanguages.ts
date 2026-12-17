import type { Monaco } from '@monaco-editor/react';

const MERMAID_KEYWORDS = [
  'graph', 'flowchart', 'subgraph', 'end', 'direction', 'sequenceDiagram', 'participant', 'actor',
  'activate', 'deactivate', 'loop', 'alt', 'else', 'opt', 'par', 'and', 'critical', 'break', 'rect',
  'note', 'over', 'left', 'right', 'of', 'autonumber', 'classDiagram', 'class', 'namespace',
  'stateDiagram', 'stateDiagram-v2', 'state', 'erDiagram', 'gantt', 'title', 'dateFormat', 'section',
  'excludes', 'axisFormat', 'pie', 'showData', 'journey', 'gitGraph', 'commit', 'branch', 'checkout',
  'merge', 'mindmap', 'timeline', 'quadrantChart', 'requirementDiagram', 'C4Context', 'C4Container',
  'C4Component', 'kanban', 'style', 'classDef', 'linkStyle', 'click', 'accTitle', 'accDescr',
];

/**
 * Mermaid and DBML tokenizers. They used to fall back to the Markdown grammar,
 * which highlighted almost nothing (and odd things such as "# " headings).
 */
export function registerDiagramLanguages(monaco: Monaco) {
  const registered = new Set(monaco.languages.getLanguages().map((l: { id: string }) => l.id));

  if (!registered.has('mermaid')) {
    monaco.languages.register({ id: 'mermaid' });
    monaco.languages.setLanguageConfiguration('mermaid', {
      comments: { lineComment: '%%' },
      brackets: [['[', ']'], ['(', ')'], ['{', '}']],
      autoClosingPairs: [
        { open: '[', close: ']' }, { open: '(', close: ')' }, { open: '{', close: '}' }, { open: '"', close: '"' },
      ],
    });
    monaco.languages.setMonarchTokensProvider('mermaid', {
      keywords: MERMAID_KEYWORDS,
      tokenizer: {
        root: [
          [/%%\{.*\}%%/, 'annotation'],
          [/%%.*$/, 'comment'],
          [/^\s*---\s*$/, 'annotation'],
          [/"[^"]*"/, 'string'],
          [/\|[^|]*\|/, 'string'],
          [/<<[^>]*>>/, 'type'],
          [/[<>]?[-.=ox]*[-=.]{2,}[>ox)]?|<?-->>?|-[x)]|==>|~~~/, 'operator'],
          [/\b(TB|TD|BT|RL|LR)\b/, 'keyword'],
          [/\b\d+(\.\d+)?\b/, 'number'],
          [/[a-zA-Z_][\w-]*-(beta|v2)\b/, 'keyword'],
          [/[a-zA-Z_][\w]*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
          [/:::?\w+/, 'type'],
          [/[[\](){}]/, 'delimiter.bracket'],
        ],
      },
    });
  }

  if (!registered.has('dbml')) {
    monaco.languages.register({ id: 'dbml' });
    monaco.languages.setLanguageConfiguration('dbml', {
      comments: { lineComment: '//', blockComment: ['/*', '*/'] },
      brackets: [['{', '}'], ['[', ']'], ['(', ')']],
      autoClosingPairs: [
        { open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
        { open: "'", close: "'" }, { open: '"', close: '"' },
      ],
    });
    monaco.languages.setMonarchTokensProvider('dbml', {
      keywords: ['Table', 'Ref', 'Enum', 'Project', 'TableGroup', 'Note', 'indexes', 'as', 'TablePartial'],
      settings: ['pk', 'primary', 'key', 'increment', 'not', 'null', 'unique', 'default', 'ref', 'note', 'headercolor', 'delete', 'update', 'cascade', 'restrict', 'set', 'no', 'action', 'type', 'name'],
      ignoreCase: true,
      tokenizer: {
        root: [
          [/\/\/.*$/, 'comment'],
          [/\/\*/, 'comment', '@comment'],
          [/'''/, 'string', '@multiline'],
          [/'[^']*'/, 'string'],
          [/"[^"]*"/, 'string'],
          [/`[^`]*`/, 'string'],
          [/#[0-9a-fA-F]{3,8}\b/, 'number'],
          [/\b\d+(\.\d+)?\b/, 'number'],
          [/<>|[<>-](?=\s)/, 'operator'],
          [/\b(int|integer|bigint|smallint|serial|varchar|char|text|bool|boolean|date|datetime|timestamp|timestamptz|time|float|double|decimal|numeric|uuid|json|jsonb|blob)\b/i, 'type'],
          [/[a-zA-Z_]\w*/, { cases: { '@keywords': 'keyword', '@settings': 'variable', '@default': 'identifier' } }],
          [/[{}[\]()]/, 'delimiter.bracket'],
        ],
        comment: [[/\*\//, 'comment', '@pop'], [/./, 'comment']],
        multiline: [[/'''/, 'string', '@pop'], [/./, 'string']],
      },
    });
  }
}
