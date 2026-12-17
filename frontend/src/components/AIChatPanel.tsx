import { autoFixRequest, isAutoFixRequest, mermaidSyntaxError } from '../utils/mermaidCheck';
import { useState, useEffect, useCallback, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import apiService from '../services/api';
import { ChatSession, ChatMessage, ChatPresetAction } from '../types/chat';
import { UserAISettings, AIProviderType, AI_PROVIDER_NAMES } from '../types/ai';
import { StreamingState, SSEDoneEvent, SSEPhaseEvent } from '../types/streaming';
import { createStreamConsumer } from '../services/streamConsumer';
import { isDiagramInProgress } from '../utils/diagramCodeAccumulator';
import { initialProgress, progressReducer } from '../utils/streamProgress';
import { presetFromContent, presetPrompt } from '../utils/chatPresets';
import ChatSessionSelector from './ChatSessionSelector';
import ChatMessageList from './ChatMessageList';
import ChatInput from './ChatInput';
import ConfirmModal from './ConfirmModal';
import { ImageToDiagramModal } from './ImageToDiagramModal';
import { PreviewModal } from './chat/PreviewModal';
import { SparklesIcon, XMarkIcon } from './chat/ChatIcons';

interface AIChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  /** The diagram code in the editor now (sent as context; proposals diff against it). */
  diagramCode: string;
  diagramType: string;
  diagramId: string;
  onAcceptImprovement: (code: string) => void;
  aiSettings?: UserAISettings | null;
  preferredProvider?: string | null;
  preferredModel?: string | null;
  onPreferredModelChange?: (provider: string, model: string) => void;
  panelWidth?: number;
}

/** Retries of the same failed request the user can trigger in a row. */
const MAX_STREAM_RETRIES = 3;

const idleStreaming = (): StreamingState => ({
  isStreaming: false,
  accumulatedText: '',
  error: null,
  retryCount: 0,
  progress: initialProgress,
  startedAt: null,
});

interface SendOptions {
  /** The client's automatic fix request (never fixed again automatically). */
  isAutoFix?: boolean;
  /** Retry number of the same request (0 for a new request). */
  retryCount?: number;
}

type PendingDelete = { kind: 'session' | 'message'; id: string } | null;

export default function AIChatPanel({
  isOpen,
  onClose,
  diagramCode,
  diagramType,
  diagramId,
  onAcceptImprovement,
  aiSettings,
  preferredProvider: preferredProviderProp,
  preferredModel: preferredModelProp,
  onPreferredModelChange,
  panelWidth,
}: AIChatPanelProps) {
  const { t, i18n } = useTranslation();
  const [showImageModal, setShowImageModal] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);

  // Large preview of a proposed diagram
  const [expandedPreview, setExpandedPreview] = useState<{ code: string; diagramType: string } | null>(null);

  // Active provider/model
  const [activeProvider, setActiveProvider] = useState<AIProviderType | null>(
    (preferredProviderProp as AIProviderType) || aiSettings?.default_provider || null
  );
  const [activeModel, setActiveModel] = useState<string | null>(preferredModelProp || null);

  // Streaming state
  const [streaming, setStreaming] = useState<StreamingState>(idleStreaming);
  const streamControllerRef = useRef<AbortController | null>(null);
  const lastSendParamsRef = useRef<{ content: string; presetAction?: ChatPresetAction; isAutoFix?: boolean } | null>(null);
  // The automatic fix runs at most once per user request (never on its own result)
  const autoFixPendingRef = useRef(false);
  // Generation counter: bumped on every send, stop, panel close, diagram change and unmount.
  // Late callbacks (automatic-fix check, message reload) only act if nothing newer happened.
  const requestSeqRef = useRef(0);

  // Mobile keyboard handling — follow the visual viewport while the virtual keyboard is open
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const handleResize = () => {
      const isMobile = window.matchMedia('(max-width: 639px)').matches;
      setViewportHeight(isMobile ? window.visualViewport!.height : null);
    };
    window.visualViewport.addEventListener('resize', handleResize);
    return () => window.visualViewport?.removeEventListener('resize', handleResize);
  }, []);

  // Sync the provider when aiSettings arrive
  useEffect(() => {
    if (aiSettings?.default_provider && !activeProvider) {
      setActiveProvider(aiSettings.default_provider);
      const defaultConfig = aiSettings.providers?.find(
        (p) => p.provider === aiSettings.default_provider && p.is_active
      );
      if (defaultConfig && !activeModel) {
        setActiveModel(defaultConfig.model);
      }
    }
  }, [aiSettings, activeProvider, activeModel]);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const isFinalized = activeSession?.status === 'finalized';

  const loadSessions = useCallback(async () => {
    if (!diagramId) return;
    try {
      const data = await apiService.getChatSessions(diagramId);
      setSessions(data);
      return data;
    } catch {
      setError(t('chat.errors.loadSessions'));
      return [];
    }
  }, [diagramId, t]);

  const loadMessages = useCallback(async (sessionId: string) => {
    try {
      const data = await apiService.getChatSessionWithMessages(sessionId);
      setMessages(data.messages);
    } catch {
      setError(t('chat.errors.loadMessages'));
    }
  }, [t]);

  // Initialize: load the sessions and pick the most recent one, or create one
  useEffect(() => {
    if (!isOpen || !diagramId) return;
    const init = async () => {
      const data = await loadSessions();
      if (!data || data.length === 0) {
        await handleCreateSession();
      } else {
        const mostRecent = data[0]; // already sorted by updated_at desc
        setActiveSessionId(mostRecent.id);
        await loadMessages(mostRecent.id);
        // Priority: diagram preference > session > aiSettings
        if (preferredProviderProp && preferredModelProp) {
          setActiveProvider(preferredProviderProp as AIProviderType);
          setActiveModel(preferredModelProp);
        } else if (mostRecent.last_provider && mostRecent.last_model) {
          setActiveProvider(mostRecent.last_provider as AIProviderType);
          setActiveModel(mostRecent.last_model);
          // Propagate the session's provider to the diagram preferences
          onPreferredModelChange?.(mostRecent.last_provider, mostRecent.last_model);
        }
      }
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialize once per open/diagram; re-running on model or handler changes would reload the sessions
  }, [isOpen, diagramId]);

  const handleCreateSession = async () => {
    if (!diagramId) return;
    try {
      const session = await apiService.createChatSession({ diagram_id: diagramId });
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
      setMessages([]);
    } catch {
      setError(t('chat.errors.createSession'));
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    setActiveSessionId(sessionId);
    setMessages([]);
    setError('');
    await loadMessages(sessionId);

    // Restore the session's provider/model
    const session = sessions.find((s) => s.id === sessionId);
    if (session?.last_provider && session?.last_model) {
      setActiveProvider(session.last_provider as AIProviderType);
      setActiveModel(session.last_model);
      onPreferredModelChange?.(session.last_provider, session.last_model);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await apiService.deleteChatSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        const remaining = sessions.filter((s) => s.id !== sessionId);
        if (remaining.length > 0) {
          await handleSelectSession(remaining[0].id);
        } else {
          await handleCreateSession();
        }
      }
    } catch {
      setError(t('chat.errors.deleteSession'));
    }
  };

  const handleRenameSession = async (sessionId: string, newTitle: string) => {
    try {
      const updated = await apiService.updateChatSessionTitle(sessionId, { title: newTitle });
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: updated.title } : s)));
    } catch {
      setError(t('chat.errors.renameSession'));
    }
  };

  // Change the active model and persist it in the session
  const handleModelChange = async (provider: AIProviderType, model: string) => {
    setActiveProvider(provider);
    setActiveModel(model);
    onPreferredModelChange?.(provider, model);
    if (activeSessionId) {
      try {
        await apiService.updateChatSessionModel(activeSessionId, { provider, model });
        setSessions((prev) => prev.map((s) => s.id === activeSessionId ? { ...s, last_provider: provider, last_model: model } : s));
      } catch {
        // Don't block the UI if saving fails
      }
    }
  };

  // Send a message (streaming)
  const handleSendMessage = async (content: string, presetAction?: ChatPresetAction, options?: SendOptions) => {
    if (!activeSessionId || isFinalized) return;
    const sessionId = activeSessionId;
    autoFixPendingRef.current = !!options?.isAutoFix;
    const requestSeq = ++requestSeqRef.current;

    // Saved for "retry"
    lastSendParamsRef.current = { content, presetAction, isAutoFix: options?.isAutoFix };

    // Optimistic user message
    const optimisticMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      session_id: sessionId,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    setIsLoading(true);
    setError('');
    setStreaming({
      ...idleStreaming(),
      isStreaming: true,
      retryCount: options?.retryCount ?? 0,
      startedAt: Date.now(),
    });

    // Abort any existing stream
    streamControllerRef.current?.abort();

    const isCurrent = () => requestSeqRef.current === requestSeq;

    const controller = createStreamConsumer(
      sessionId,
      {
        content,
        diagram_code: diagramCode,
        diagram_type: diagramType,
        provider: activeProvider || aiSettings?.default_provider || undefined,
        model: activeModel || undefined,
        language: i18n.language?.startsWith('en') ? 'en' : 'es',
        preset_action: presetAction,
      },
      {
        onToken: (tokenContent: string) => {
          if (!isCurrent()) return;
          setStreaming((prev) => {
            const newText = prev.accumulatedText + tokenContent;
            return {
              ...prev,
              accumulatedText: newText,
              progress: progressReducer(prev.progress, { type: 'token', diagramInProgress: isDiagramInProgress(newText) }),
            };
          });
        },
        onMode: (mode: 'text' | 'code') => {
          if (!isCurrent()) return;
          setStreaming((prev) => ({ ...prev, progress: progressReducer(prev.progress, { type: 'mode', mode }) }));
        },
        onPhase: (event: SSEPhaseEvent) => {
          if (!isCurrent()) return;
          setStreaming((prev) => ({
            ...prev,
            progress: progressReducer(prev.progress, {
              type: 'phase',
              phase: event.phase,
              step: event.step,
              attempt: event.attempt,
            }),
          }));
        },
        onDone: (event: SSEDoneEvent) => {
          if (!isCurrent()) return;
          streamControllerRef.current = null;
          // Show "Done" until the persisted reply replaces the live one; success resets retries
          setStreaming((prev) => ({
            ...prev,
            isStreaming: false,
            retryCount: 0,
            progress: progressReducer(prev.progress, { type: 'done' }),
          }));
          setIsLoading(false);
          // Always show what the server saved: it decides whether the reply
          // carried a diagram (proposal card) or is text, even in "text" mode.
          void loadMessages(sessionId).finally(() => {
            if (isCurrent()) setStreaming(idleStreaming());
          });
          loadSessions();

          // Mermaid code that doesn't render: ask the model to fix it, once
          // (the server can only check Mermaid's structure; this is the real parser).
          const generated = event.improved_code;
          const wasAutoFix = autoFixPendingRef.current;
          autoFixPendingRef.current = false;
          if (generated && diagramType === 'mermaid' && !wasAutoFix && aiSettings?.auto_fix_generated !== false) {
            void mermaidSyntaxError(generated).then((syntaxError) => {
              // Stale: the user sent something else, stopped, closed the panel or changed diagram meanwhile
              if (!syntaxError || !isCurrent()) return;
              const language = i18n.language?.startsWith('en') ? 'en' : 'es';
              handleSendMessage(autoFixRequest(generated, syntaxError, language), 'fix', { isAutoFix: true });
            });
          }
        },
        onError: (message: string) => {
          if (!isCurrent()) return;
          streamControllerRef.current = null;
          setStreaming((prev) => ({
            ...idleStreaming(),
            error: message,
            retryCount: prev.retryCount,
          }));
          setIsLoading(false);
          // Reload messages to get any error message saved by the backend
          loadMessages(sessionId);
        },
      },
    );

    streamControllerRef.current = controller;
  };

  // Stop the reply in progress (the server keeps what it already saved)
  const handleStop = () => {
    requestSeqRef.current++; // also discards a pending automatic-fix check
    autoFixPendingRef.current = false;
    streamControllerRef.current?.abort();
    streamControllerRef.current = null;
    setStreaming(idleStreaming());
    setIsLoading(false);
    if (activeSessionId) loadMessages(activeSessionId);
    loadSessions();
  };

  // Retry the last request after a streaming error
  const handleStreamRetry = () => {
    const last = lastSendParamsRef.current;
    if (!last || streaming.retryCount >= MAX_STREAM_RETRIES) return;
    handleSendMessage(last.content, last.presetAction, {
      isAutoFix: last.isAutoFix,
      retryCount: streaming.retryCount + 1,
    });
  };

  // Closing the panel discards pending late callbacks
  useEffect(() => {
    if (!isOpen) requestSeqRef.current++;
  }, [isOpen]);

  // Cancel the active stream on unmount (the panel is keyed by diagram)
  useEffect(() => {
    const requestSeq = requestSeqRef; // the counter object itself (not a DOM node)
    return () => {
      requestSeq.current++;
      if (streamControllerRef.current) {
        streamControllerRef.current.abort();
        streamControllerRef.current = null;
      }
    };
  }, []);

  // Cancel the stream when the diagram changes
  useEffect(() => {
    if (streamControllerRef.current && streaming.isStreaming) {
      requestSeqRef.current++;
      streamControllerRef.current.abort();
      streamControllerRef.current = null;
      setStreaming(idleStreaming());
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on diagram change; depending on isStreaming would abort every stream as it starts
  }, [diagramId]);

  const handleAcceptImprovement = async (messageId: string, code: string) => {
    if (!activeSessionId) return;
    try {
      await apiService.updateMessageStatus(activeSessionId, messageId, { status: 'accepted' });
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, improvement_status: 'accepted' } : m))
      );
      onAcceptImprovement(code);
    } catch {
      setError(t('chat.errors.accept'));
    }
  };

  const handleRejectImprovement = async (messageId: string) => {
    if (!activeSessionId) return;
    try {
      await apiService.updateMessageStatus(activeSessionId, messageId, { status: 'rejected' });
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, improvement_status: 'rejected' } : m))
      );
    } catch {
      setError(t('chat.errors.reject'));
    }
  };

  // Retry a persisted error message: resend the user request before it, with its preset
  const handleRetry = async (messageId: string) => {
    if (streaming.error && lastSendParamsRef.current) {
      handleStreamRetry();
      return;
    }
    const idx = messages.findIndex((m) => m.id === messageId);
    for (let i = idx - 1; i >= 0; i--) {
      const request = messages[i];
      if (request.role !== 'user') continue;
      const last = lastSendParamsRef.current;
      const isAutoFix = isAutoFixRequest(request.content);
      const presetAction =
        last && last.content === request.content
          ? last.presetAction
          : isAutoFix
            ? 'fix'
            : presetFromContent(t, request.content);
      await handleSendMessage(request.content, presetAction, { isAutoFix });
      return;
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!activeSessionId) return;
    try {
      await apiService.deleteChatMessage(activeSessionId, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch {
      setError(t('chat.errors.deleteMessage'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'session') await handleDeleteSession(pendingDelete.id);
    else await handleDeleteMessage(pendingDelete.id);
  };

  const handlePreset = (action: ChatPresetAction) => {
    handleSendMessage(presetPrompt(t, action), action);
  };

  if (!isOpen) return null;

  const busy = isLoading || streaming.isStreaming;
  // The live reply stays visible (as "Done") until the saved one replaces it
  const stream =
    streaming.isStreaming || streaming.progress.step === 'done'
      ? { text: streaming.accumulatedText, progress: streaming.progress, startedAt: streaming.startedAt }
      : null;
  const modelLabel = activeModel || (activeProvider ? AI_PROVIDER_NAMES[activeProvider] : null);

  return (
    <div
      className="fixed inset-0 z-40 pb-14 sm:pb-0 sm:relative sm:inset-auto sm:z-auto flex flex-col h-full w-full sm:w-[var(--chat-w)] sm:min-w-[var(--chat-w)] sm:max-w-[var(--chat-w)] bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 animate-slide-in-right overflow-hidden shrink-0"
      style={{
        '--chat-w': `${panelWidth ?? 400}px`,
        // Mobile keyboard: follow the visual viewport height
        ...(viewportHeight ? { height: viewportHeight } : {}),
      } as CSSProperties}
    >
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2.5 shrink-0">
        <span
          aria-hidden="true"
          className="inline-flex w-7 h-7 shrink-0 items-center justify-center rounded-md bg-purple-600 text-white"
        >
          <SparklesIcon className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold tracking-tight text-gray-900 dark:text-gray-100 leading-5">
            {t('chat.panelTitle')}
          </h3>
          {modelLabel && (
            <p className="flex items-center gap-1 text-[11px] leading-4 text-gray-500 dark:text-gray-400 truncate">
              {activeProvider && (
                <img src={`/images/ai-providers/${activeProvider}.svg`} alt="" className="w-3 h-3 object-contain opacity-70" />
              )}
              <span className="truncate">{modelLabel}</span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          title={t('common.close')}
          className="btn btn-ghost btn-sm px-2! shrink-0"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Session selector */}
      <div className="px-3 py-2 border-b border-gray-200 dark:border-gray-800 shrink-0">
        <ChatSessionSelector
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectSession={handleSelectSession}
          onCreateSession={handleCreateSession}
          onDeleteSession={(id) => setPendingDelete({ kind: 'session', id })}
          onRenameSession={handleRenameSession}
        />
      </div>

      {/* Error */}
      {error && (
        <div role="alert" className="px-3 py-2 bg-red-50 dark:bg-red-500/10 border-b border-red-100 dark:border-red-500/20 shrink-0 flex items-center gap-2">
          <p className="text-xs text-red-700 dark:text-red-300 flex-1">{error}</p>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label={t('common.close')}
            className="btn btn-ghost btn-sm h-6! px-1! text-red-700! dark:text-red-300!"
          >
            <XMarkIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Messages */}
      <ChatMessageList
        messages={messages}
        isLoading={isLoading && !streaming.isStreaming}
        diagramType={diagramType}
        currentCode={diagramCode}
        onAccept={handleAcceptImprovement}
        onReject={handleRejectImprovement}
        onRetry={handleRetry}
        onDeleteMessage={(id) => setPendingDelete({ kind: 'message', id })}
        onRestore={(code) => onAcceptImprovement(code)}
        onExpandPreview={(code, dt) => setExpandedPreview({ code, diagramType: dt })}
        onPreset={isFinalized || !activeSessionId ? undefined : handlePreset}
        stream={stream}
        onStop={streaming.isStreaming ? handleStop : undefined}
        streamingError={streaming.error}
        onStreamRetry={streaming.error && streaming.retryCount < MAX_STREAM_RETRIES ? handleStreamRetry : undefined}
      />

      {/* Input */}
      {isFinalized ? (
        <div className="px-3 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 text-center shrink-0">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('chat.finalizedReadOnly')}</p>
        </div>
      ) : (
        <ChatInput
          onSend={handleSendMessage}
          disabled={busy}
          aiSettings={aiSettings}
          activeProvider={activeProvider}
          activeModel={activeModel}
          onModelChange={handleModelChange}
          onImageToDiagram={diagramType === 'freehand' ? undefined : () => setShowImageModal(true)}
          showPresets={messages.length > 0}
          isStreaming={streaming.isStreaming}
          onStop={handleStop}
        />
      )}

      <ImageToDiagramModal
        isOpen={showImageModal}
        onClose={() => setShowImageModal(false)}
        diagramType={diagramType}
        provider={activeProvider}
        model={activeModel}
        replacesCode={diagramCode.trim().length > 0}
        onApply={onAcceptImprovement}
      />

      {expandedPreview &&
        createPortal(
          <PreviewModal
            code={expandedPreview.code}
            diagramType={expandedPreview.diagramType}
            onClose={() => setExpandedPreview(null)}
          />,
          document.body,
        )}

      {createPortal(
        <ConfirmModal
          isOpen={pendingDelete !== null}
          onClose={() => setPendingDelete(null)}
          onConfirm={handleConfirmDelete}
          title={pendingDelete?.kind === 'session' ? t('chat.confirm.deleteSessionTitle') : t('chat.confirm.deleteMessageTitle')}
          message={pendingDelete?.kind === 'session' ? t('chat.confirm.deleteSessionMessage') : t('chat.confirm.deleteMessageMessage')}
          confirmText={t('common.delete')}
          isDangerous
        />,
        document.body,
      )}
    </div>
  );
}
