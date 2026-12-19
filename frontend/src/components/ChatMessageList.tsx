import { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ChatMessage, ChatPresetAction } from '../types/chat';
import type { StreamProgress } from '../types/streaming';
import { isAutoFixRequest } from '../utils/mermaidCheck';
import { isCodeReply, statusKey } from '../utils/streamProgress';
import { dateLocale } from '../utils/locale';
import { ProposalCard, ProposalSkeleton } from './chat/ProposalCard';
import { StreamingStatus } from './chat/StreamingStatus';
import { ChatEmptyState } from './chat/ChatEmptyState';
import { AutoFixNotice } from './chat/AutoFixNotice';
import { ArrowDownIcon, ArrowPathIcon, CheckIcon, CopyIcon, TrashIcon } from './chat/ChatIcons';

/** A reply being streamed right now. */
export interface ChatStreamView {
  text: string;
  progress: StreamProgress;
  startedAt: number | null;
}

interface ChatMessageListProps {
  messages: ChatMessage[];
  isLoading?: boolean;
  diagramType: string;
  /** Diagram code in the editor now; proposals summarize their changes against it. */
  currentCode: string;
  onAccept?: (messageId: string, code: string) => void;
  onReject?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  onRestore?: (code: string) => void;
  onExpandPreview?: (code: string, diagramType: string) => void;
  /** Sends a preset from the empty state; omit for read-only sessions. */
  onPreset?: (action: ChatPresetAction) => void;
  /** The reply in progress, if any. */
  stream?: ChatStreamView | null;
  /** Stops the reply in progress. */
  onStop?: () => void;
  /** Streaming error message. */
  streamingError?: string | null;
  /** Callback to retry after a streaming error. */
  onStreamRetry?: (() => void) | undefined;
}

/** Distance from the bottom (px) under which the list keeps following new content. */
const STICK_THRESHOLD = 80;

function parseServerDate(dateStr: string): Date {
  // The API returns naive UTC timestamps
  const normalized = dateStr.endsWith('Z') || dateStr.includes('+') ? dateStr : dateStr + 'Z';
  return new Date(normalized);
}

function formatRelativeDate(date: Date, t: TFunction): string {
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMin < 1) return t('chat.time.now');
  if (diffMin < 60) return t('chat.time.minutes', { count: diffMin });
  if (diffHours < 24) return t('chat.time.hours', { count: diffHours });
  if (diffDays < 30) return t('chat.time.days', { count: diffDays });
  return date.toLocaleDateString();
}

/** Re-renders every minute so relative times ("5 min") stay current. */
function useMinuteTick(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
}

/** Per-message actions: visible on hover and keyboard focus, always on touch screens. */
const ACTIONS_VISIBILITY =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity';

function CopyMessageButton({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard not available */
    }
  };

  const label = copied ? t('chat.copied') : t('chat.copyContent');
  return (
    <button type="button" onClick={handleCopy} aria-label={label} title={label} className="btn btn-ghost btn-sm h-6! px-1!">
      {copied ? <CheckIcon className="w-3.5 h-3.5 text-green-600 dark:text-green-400" /> : <CopyIcon className="w-3.5 h-3.5" />}
    </button>
  );
}

export default function ChatMessageList({
  messages,
  isLoading,
  diagramType,
  currentCode,
  onAccept,
  onReject,
  onRetry,
  onDeleteMessage,
  onRestore,
  onExpandPreview,
  onPreset,
  stream,
  onStop,
  streamingError,
  onStreamRetry,
}: ChatMessageListProps) {
  const { t, i18n } = useTranslation();
  useMinuteTick();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const lastMessageIdRef = useRef<string | undefined>(undefined);
  const [showJump, setShowJump] = useState(false);
  const showEmptyState = messages.length === 0 && !isLoading && !stream && !streamingError;

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD;
    stickRef.current = near;
    setShowJump(!near);
  };

  // A new own message (or another session's messages) jumps to the bottom
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last?.id !== lastMessageIdRef.current) {
      const wasEmpty = lastMessageIdRef.current === undefined;
      lastMessageIdRef.current = last?.id;
      if (wasEmpty || last?.role === 'user') {
        stickRef.current = true;
        setShowJump(false);
      }
    }
    if (stickRef.current) scrollToBottom();
  }, [messages, scrollToBottom]);

  // Follow growing content (tokens, rendered previews) only while near the bottom
  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (stickRef.current) scrollToBottom();
      else setShowJump(true);
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [scrollToBottom, showEmptyState]);

  if (showEmptyState) {
    return <ChatEmptyState onPreset={onPreset} />;
  }

  const codeReply = stream ? isCodeReply(stream.progress) : false;

  return (
    <div className="relative flex-1 min-h-0">
      <div ref={scrollRef} onScroll={handleScroll} className="h-full overflow-y-auto">
        <div ref={contentRef} className="p-3 space-y-4">
          {messages.map((msg) => {
            if (msg.role === 'user' && isAutoFixRequest(msg.content)) {
              return <AutoFixNotice key={msg.id} content={msg.content} />;
            }

            const date = parseServerDate(msg.created_at);
            const isUser = msg.role === 'user';
            const canDelete = onDeleteMessage && !msg.id.startsWith('temp-');
            const hasText = msg.content.trim().length > 0;

            return (
              <div key={msg.id} className={`group flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                {/* Model that answered */}
                {msg.role === 'assistant' && msg.model_used && (
                  <span className="text-[10px] text-gray-400 dark:text-gray-500 mb-1 px-1 flex items-center gap-1">
                    {msg.provider_used && (
                      <img
                        src={`/images/ai-providers/${msg.provider_used}.svg`}
                        alt=""
                        className="w-3 h-3 object-contain opacity-60"
                      />
                    )}
                    {msg.model_used}
                    {msg.generation_time != null && <span>· {msg.generation_time.toFixed(1)}s</span>}
                  </span>
                )}

                {(hasText || msg.role !== 'assistant') && (
                  <div
                    className={`max-w-[88%] rounded-xl px-3 py-2 text-sm ${
                      isUser
                        ? 'bg-purple-600 text-white rounded-br-md'
                        : msg.role === 'error'
                          ? 'bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-md'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <div className="chat-markdown wrap-break-word">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap wrap-break-word">{msg.content}</p>
                    )}

                    {msg.role === 'error' && onRetry && (
                      <button type="button" onClick={() => onRetry(msg.id)} className="btn btn-secondary btn-sm mt-2">
                        <ArrowPathIcon className="w-3.5 h-3.5" />
                        {t('chat.retry')}
                      </button>
                    )}
                  </div>
                )}

                {/* Proposed diagram */}
                {msg.role === 'assistant' && msg.improved_code && (
                  <div className={`w-full ${hasText ? 'mt-2' : ''}`}>
                    <ProposalCard
                      code={msg.improved_code}
                      currentCode={currentCode}
                      diagramType={diagramType}
                      status={msg.improvement_status}
                      onApply={() => onAccept?.(msg.id, msg.improved_code!)}
                      onDiscard={() => onReject?.(msg.id)}
                      onReapply={onRestore ? () => onRestore(msg.improved_code!) : undefined}
                      onExpand={onExpandPreview ? () => onExpandPreview(msg.improved_code!, diagramType) : undefined}
                    />
                  </div>
                )}

                {/* Time + actions */}
                <div className={`mt-0.5 flex items-center gap-0.5 px-1 ${isUser ? 'flex-row-reverse' : ''}`}>
                  <time
                    dateTime={date.toISOString()}
                    title={date.toLocaleString(dateLocale(i18n.language))}
                    className="text-[10px] text-gray-400 dark:text-gray-500 px-0.5"
                  >
                    {formatRelativeDate(date, t)}
                  </time>
                  <div className={`flex items-center ${ACTIONS_VISIBILITY}`}>
                    {hasText && msg.role !== 'error' && <CopyMessageButton text={msg.content} />}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteMessage(msg.id)}
                        aria-label={t('chat.deleteMessage')}
                        title={t('chat.deleteMessage')}
                        className="btn btn-ghost btn-sm h-6! px-1! hover:text-red-600! dark:hover:text-red-400!"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Loading (no stream yet) */}
          {isLoading && !stream && (
            <div className="flex items-start" role="status" aria-label={t('common.loading')}>
              <div className="bg-gray-100 dark:bg-gray-800 rounded-xl px-4 py-3 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce [animation-delay:0ms]" />
                <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          )}

          {/* Reply in progress */}
          {stream && (
            <div className="flex flex-col items-start gap-2">
              <div
                className={`w-full ${
                  codeReply ? 'rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 p-3' : 'px-1'
                }`}
              >
                <StreamingStatus progress={stream.progress} startedAt={stream.startedAt} onStop={onStop} />
              </div>
              {codeReply ? (
                <ProposalSkeleton label={t('chat.proposal.generating')} />
              ) : (
                stream.text && (
                  <div className="max-w-[88%] rounded-xl rounded-bl-md bg-gray-100 dark:bg-gray-800 px-3 py-2 text-sm text-gray-800 dark:text-gray-200">
                    <div className="chat-markdown wrap-break-word">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{stream.text}</ReactMarkdown>
                    </div>
                    {statusKey(stream.progress) !== 'done' && (
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-4 bg-purple-500 animate-pulse align-text-bottom"
                      />
                    )}
                  </div>
                )
              )}
            </div>
          )}

          {/* Streaming error */}
          {streamingError && (
            <div className="flex items-start" role="alert">
              <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2 max-w-[88%]">
                <p className="text-sm text-red-700 dark:text-red-300">{streamingError}</p>
                {onStreamRetry && (
                  <button type="button" onClick={onStreamRetry} className="btn btn-secondary btn-sm mt-2">
                    <ArrowPathIcon className="w-3.5 h-3.5" />
                    {t('chat.retry')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {showJump && (
        <button
          type="button"
          onClick={() => {
            stickRef.current = true;
            setShowJump(false);
            scrollToBottom(true);
          }}
          className="btn btn-secondary btn-sm h-7! rounded-full! shadow-lg absolute bottom-3 left-1/2 -translate-x-1/2"
        >
          <ArrowDownIcon className="w-3.5 h-3.5" />
          {t('chat.scrollToBottom')}
        </button>
      )}
    </div>
  );
}
