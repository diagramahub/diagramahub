import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useDialogA11y } from '../hooks/useDialogA11y';
import DiagramTypeBadge from './DiagramTypeBadge';
import { DIAGRAM_TYPE_BADGES, DIAGRAM_TYPE_ORDER, type DiagramTypeId } from '../utils/diagramTypes';
import { templatesFor } from '../utils/diagramTemplates';

export interface NewDiagramModalProps {
  /** First diagram of the project: a welcome layout that can't be dismissed. */
  isFirst: boolean;
  name: string;
  onNameChange: (name: string) => void;
  type: DiagramTypeId;
  onTypeChange: (type: DiagramTypeId) => void;
  /** Starter template id for the selected type (utils/diagramTemplates). */
  template: string;
  onTemplateChange: (template: string) => void;
  folderId: string | null;
  onFolderChange: (folderId: string | null) => void;
  folders: { id: string; name: string }[];
  creating: boolean;
  onCreate: () => void;
  onCancel: () => void;
  onBackToDashboard: () => void;
}

/** i18n key of each type's one-line description. */
const DESCRIPTION_KEY: Record<DiagramTypeId, string> = {
  mermaid: 'editor.mermaidDesc',
  plantuml: 'editor.plantumlDesc',
  d2: 'diagram.type.d2Description',
  dbml: 'diagram.type.dbmlDescription',
  freehand: 'diagram.type.freehandDescription',
};

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}

/**
 * "New diagram" dialog: name, type and folder. The types carry the same tags
 * as the file explorer (MMD, PUML, D2, DBML, DRAW), so what you pick here is
 * what you then see in the tree.
 */
export default function NewDiagramModal({
  isFirst,
  name,
  onNameChange,
  type,
  onTypeChange,
  template,
  onTemplateChange,
  folderId,
  onFolderChange,
  folders,
  creating,
  onCreate,
  onCancel,
  onBackToDashboard,
}: NewDiagramModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const nameId = useId();
  const typeLabelId = useId();
  const templateLabelId = useId();
  const templateHintId = useId();
  const folderSelectId = useId();
  // Focus starts on the name (first field). The first diagram has no Cancel,
  // so Escape does nothing there either.
  const panelRef = useDialogA11y<HTMLFormElement>(true, onCancel, !isFirst && !creating);
  const canCreate = !creating && name.trim().length > 0;

  const typeName = (id: DiagramTypeId) => (id === 'freehand' ? t('diagram.type.freehand') : DIAGRAM_TYPE_BADGES[id].name);

  const templates = templatesFor(type);

  // Arrow keys move between the starter templates, like native radio buttons
  const handleTemplateKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = templates[(index + step + templates.length) % templates.length].id;
    onTemplateChange(next);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-template="${next}"]`)?.focus();
  };

  // Arrow keys move between the type options, like native radio buttons
  const handleTypeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = DIAGRAM_TYPE_ORDER[(index + step + DIAGRAM_TYPE_ORDER.length) % DIAGRAM_TYPE_ORDER.length];
    onTypeChange(next);
    const group = event.currentTarget.parentElement;
    group?.querySelector<HTMLButtonElement>(`[data-type="${next}"]`)?.focus();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <form
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          if (canCreate) onCreate();
        }}
        className={`bg-white dark:bg-gray-900 rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 w-full max-h-[calc(100vh-2rem)] flex flex-col ${
          isFirst ? 'max-w-xl' : 'max-w-lg'
        }`}
      >
        {/* Header */}
        {isFirst ? (
          <div className="px-6 pt-6 pb-4 text-center border-b border-gray-200 dark:border-gray-800">
            <div className="inline-flex items-center justify-center w-12 h-12 bg-purple-100 dark:bg-purple-900/30 rounded-full mb-3">
              <svg className="w-6 h-6 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
            </div>
            <h3 id={titleId} className="text-xl font-semibold text-gray-900 dark:text-gray-100">
              {t('editor.newDiagramModal.firstTitle')}
            </h3>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('editor.startVisualizing')}</p>
          </div>
        ) : (
          <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800">
            <h3 id={titleId} className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              {t('editor.newDiagram')}
            </h3>
          </div>
        )}

        {/* Body */}
        <div className="px-6 py-4 space-y-5 overflow-y-auto">
          <div>
            <label htmlFor={nameId} className="block text-sm font-medium text-gray-900 dark:text-gray-100 mb-1.5">
              {t('editor.diagramName')} <span className="text-red-500" aria-hidden="true">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder={t('editor.diagramNamePlaceholder')}
              required
              className="input h-10"
            />
            {isFirst && <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t('editor.diagramNameHint')}</p>}
          </div>

          <div>
            <p id={typeLabelId} className="block text-sm font-medium text-gray-900 dark:text-gray-100 mb-1.5">
              {t('editor.diagramType')}
            </p>
            <div role="radiogroup" aria-labelledby={typeLabelId} className="flex flex-col gap-1.5">
              {DIAGRAM_TYPE_ORDER.map((id, index) => {
                const selected = type === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    data-type={id}
                    onClick={() => onTypeChange(id)}
                    onKeyDown={(event) => handleTypeKeyDown(event, index)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500 ${
                      selected
                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-500/10'
                        : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50'
                    }`}
                  >
                    <DiagramTypeBadge type={id} size="md" />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm font-medium ${
                          selected ? 'text-purple-700 dark:text-purple-300' : 'text-gray-900 dark:text-gray-100'
                        }`}
                      >
                        {typeName(id)}
                      </span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">{t(DESCRIPTION_KEY[id])}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`shrink-0 w-4 h-4 rounded-full border flex items-center justify-center ${
                        selected ? 'border-purple-600 bg-purple-600' : 'border-gray-300 dark:border-gray-600'
                      }`}
                    >
                      {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {templates.length > 1 && (
            <div>
              <p id={templateLabelId} className="block text-sm font-medium text-gray-900 dark:text-gray-100 mb-1.5">
                {t('editor.newDiagramModal.template')}
              </p>
              <div role="radiogroup" aria-labelledby={templateLabelId} aria-describedby={templateHintId} className="flex flex-wrap gap-1.5">
                {templates.map((option, index) => {
                  const selected = template === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      data-template={option.id}
                      onClick={() => onTemplateChange(option.id)}
                      onKeyDown={(event) => handleTemplateKeyDown(event, index)}
                      className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500 ${
                        selected
                          ? 'border-purple-500 bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-300'
                          : 'border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-gray-800/50'
                      }`}
                    >
                      {t(`editor.templates.${option.id}`)}
                    </button>
                  );
                })}
              </div>
              <p id={templateHintId} className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                {t('editor.newDiagramModal.templateHint')}
              </p>
            </div>
          )}

          {!isFirst && folders.length > 0 && (
            <div>
              <label htmlFor={folderSelectId} className="block text-sm font-medium text-gray-900 dark:text-gray-100 mb-1.5">
                {t('editor.newDiagramModal.folderOptional')}
              </label>
              <select
                id={folderSelectId}
                value={folderId || ''}
                onChange={(e) => onFolderChange(e.target.value || null)}
                className="input"
              >
                <option value="">{t('editor.newDiagramModal.noFolder')}</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isFirst && (
            <p className="flex items-start gap-2.5 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-900/20 p-3 text-sm text-purple-800 dark:text-purple-300">
              <svg className="w-5 h-5 shrink-0 text-purple-500 dark:text-purple-400" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                  clipRule="evenodd"
                />
              </svg>
              <span>
                <strong>{t('project.whatNext')}</strong> {t('editor.newDiagramModal.whatNextBody')}
              </span>
            </p>
          )}
        </div>

        {/* Footer */}
        {isFirst ? (
          <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 flex flex-col gap-2">
            <button type="submit" disabled={!canCreate} className="btn btn-primary w-full">
              {creating && <Spinner />}
              {creating ? t('editor.newDiagramModal.creating') : t('editor.newDiagramModal.createAndStart')}
            </button>
            <button type="button" onClick={onBackToDashboard} disabled={creating} className="btn btn-ghost w-full">
              {t('editor.newDiagramModal.backToDashboard')}
            </button>
          </div>
        ) : (
          <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 rounded-b-xl flex justify-end gap-3">
            <button type="button" onClick={onCancel} disabled={creating} className="btn btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={!canCreate} className="btn btn-primary">
              {creating && <Spinner />}
              {creating ? t('editor.newDiagramModal.creating') : t('editor.newDiagramModal.create')}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
