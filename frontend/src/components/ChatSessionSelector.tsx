import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChatSession } from '../types/chat';
import { ChevronDownIcon, PencilIcon, PlusIcon, TrashIcon } from './chat/ChatIcons';

interface ChatSessionSelectorProps {
  sessions: ChatSession[];
  activeSessionId?: string;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: () => void;
  /** Asks to delete a session (the panel confirms first). */
  onDeleteSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, newTitle: string) => void;
}

/** Title the backend gives a new session (see ChatSessionService.create_session). */
const DEFAULT_SESSION_TITLE = 'Nueva sesión';

/** Row actions: visible on hover and keyboard focus, always on touch screens. */
const ROW_ACTIONS =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity';

export default function ChatSessionSelector({
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  onRenameSession,
}: ChatSessionSelectorProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  // The server names new sessions in Spanish until the first message retitles them
  const sessionTitle = (session: ChatSession) =>
    !session.title || session.title === DEFAULT_SESSION_TITLE ? t('chat.sessions.new') : session.title;

  // Close on outside click or Escape (an open rename handles its own Escape)
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setEditingId(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editingId) return;
      setIsOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, editingId]);

  const handleStartRename = (session: ChatSession) => {
    setEditingId(session.id);
    setEditTitle(sessionTitle(session));
  };

  const handleConfirmRename = () => {
    if (editingId && editTitle.trim()) {
      onRenameSession(editingId, editTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <div className="relative" ref={containerRef}>
      {/* Trigger */}
      <div className="flex items-center gap-1">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          className="flex-1 flex items-center gap-2 h-8 px-2.5 text-xs text-left bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors min-w-0 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50"
        >
          <span className="truncate flex-1 text-gray-700 dark:text-gray-300 font-medium">
            {activeSession ? sessionTitle(activeSession) : t('chat.sessions.select')}
          </span>
          {activeSession?.status === 'finalized' && (
            <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 rounded-md shrink-0">
              {t('chat.sessions.finalized')}
            </span>
          )}
          <ChevronDownIcon
            className={`w-3.5 h-3.5 text-gray-400 dark:text-gray-500 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          type="button"
          onClick={onCreateSession}
          aria-label={t('chat.sessions.new')}
          title={t('chat.sessions.new')}
          className="btn btn-ghost btn-sm px-2! shrink-0"
        >
          <PlusIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto py-1">
          {sessions.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-400 dark:text-gray-500 text-center">{t('chat.sessions.none')}</p>
          ) : (
            <ul id={listId} aria-label={t('chat.sessions.label')}>
              {sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <li
                    key={session.id}
                    className={`group flex items-center gap-1 px-2 py-1.5 ${
                      isActive ? 'bg-purple-50 dark:bg-purple-500/10' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                    }`}
                  >
                    {editingId === session.id ? (
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onBlur={handleConfirmRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleConfirmRename();
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        aria-label={t('chat.sessions.rename')}
                        autoFocus
                        className="input h-7 text-xs px-2 flex-1"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSession(session.id);
                            setIsOpen(false);
                          }}
                          aria-current={isActive ? 'true' : undefined}
                          className="flex-1 text-left min-w-0 rounded-sm px-1 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-500/50"
                        >
                          <p
                            className={`text-xs truncate ${
                              isActive ? 'text-purple-700 dark:text-purple-300 font-medium' : 'text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            {sessionTitle(session)}
                          </p>
                          <span className="text-[10px] text-gray-400 dark:text-gray-500">
                            {t('chat.sessions.messages', { count: session.message_count })}
                            {session.status === 'finalized' && ` · ${t('chat.sessions.finalized')}`}
                          </span>
                        </button>
                        <div className={`flex items-center ${ROW_ACTIONS}`}>
                          {session.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleStartRename(session)}
                              aria-label={t('chat.sessions.rename')}
                              title={t('chat.sessions.rename')}
                              className="btn btn-ghost btn-sm h-6! px-1!"
                            >
                              <PencilIcon className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsOpen(false);
                              onDeleteSession(session.id);
                            }}
                            aria-label={t('common.delete')}
                            title={t('common.delete')}
                            className="btn btn-ghost btn-sm h-6! px-1! hover:text-red-600! dark:hover:text-red-400!"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
