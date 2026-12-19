/**
 * TypeScript types for AI chat streaming via Server-Sent Events.
 */

/** SSE event: a text chunk from the AI provider. */
export interface SSETokenEvent {
  type: 'token';
  content: string;
}

/** SSE event: response mode indicator (emitted early). */
export interface SSEModeEvent {
  type: 'mode';
  /** "text" = show content progressively; "code" = hide content, show only phases. */
  mode: 'text' | 'code';
}

/**
 * Stable id of a server generation phase. "validating" checks that the diagram
 * renders; "fixing" is a server-side corrective retry.
 */
export type StreamStep = 'thinking' | 'analyzing' | 'generating' | 'validating' | 'fixing';

/** SSE event: generation phase indicator. */
export interface SSEPhaseEvent {
  type: 'phase';
  /** Localized label from the server (fallback for servers without `step`). */
  phase: string;
  /** Stable id of the phase (newer servers). */
  step?: StreamStep;
  /** For `fixing`: which corrective attempt is running (1-based). */
  attempt?: number;
}

/** SSE event: stream completed successfully with message metadata. */
export interface SSEDoneEvent {
  type: 'done';
  message_id: string;
  improved_code?: string;
  provider_used: string;
  model_used: string;
  generation_time: number;
  /** Chain-of-thought content from reasoning models (e.g., DeepSeek). */
  thinking_content?: string;
}

/** SSE event: an error occurred during streaming. */
export interface SSEErrorEvent {
  type: 'error';
  message: string;
}

/** Union of all possible SSE event types. */
export type SSEEvent = SSETokenEvent | SSEModeEvent | SSEPhaseEvent | SSEDoneEvent | SSEErrorEvent;

/** Callbacks for the stream consumer to notify the UI of events. */
export interface StreamCallbacks {
  onToken: (content: string) => void;
  onMode: (mode: 'text' | 'code') => void;
  onPhase: (event: SSEPhaseEvent) => void;
  onDone: (event: SSEDoneEvent) => void;
  onError: (message: string) => void;
}

/** Progress of a streamed reply, derived from SSE events (see utils/streamProgress). */
export interface StreamProgress {
  /** Response mode announced by the server; null until known. */
  mode: 'text' | 'code' | null;
  /** Furthest phase reached. */
  step: StreamStep | 'done';
  /** Server corrective attempt (0 = none yet). */
  attempt: number;
  /** Diagram markers were seen in the streamed text. */
  diagramDetected: boolean;
  /** Some text has been streamed. */
  hasText: boolean;
}

/** State managed by the AIChatPanel during streaming. */
export interface StreamingState {
  isStreaming: boolean;
  accumulatedText: string;
  error: string | null;
  /** Consecutive retries of the same failed request (reset on success). */
  retryCount: number;
  progress: StreamProgress;
  /** Epoch ms when the request started (for the elapsed counter). */
  startedAt: number | null;
}

/** Request body for the streaming endpoint (mirrors SendMessageRequest). */
export interface SendMessageStreamRequest {
  content: string;
  diagram_code: string;
  diagram_type: string;
  provider?: string;
  model?: string;
  language: string;
  preset_action?: 'explain' | 'improve_ui' | 'improve_process' | 'fix';
}
