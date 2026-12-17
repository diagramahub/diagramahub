/**
 * Stream consumer for AI chat SSE responses.
 *
 * Connects to the streaming endpoint using the Fetch API with ReadableStream,
 * parses SSE events, and routes them to the provided callbacks.
 */
import type { SSEEvent, StreamCallbacks, SendMessageStreamRequest } from '../types/streaming';
import { API_URL } from '../utils/runtimeConfig';
import i18n from '../i18n/config';

/** Parse one SSE line (`data: {...}`); null for other lines or malformed JSON. */
export function parseSSELine(line: string): SSEEvent | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data: ')) return null;
  const jsonStr = trimmed.slice(6);
  if (!jsonStr) return null;
  try {
    return JSON.parse(jsonStr) as SSEEvent;
  } catch {
    return null;
  }
}

/** Route a parsed SSE event to its callback. */
export function dispatchSSEEvent(event: SSEEvent, callbacks: StreamCallbacks): void {
  switch (event.type) {
    case 'token':
      callbacks.onToken(event.content);
      break;
    case 'mode':
      callbacks.onMode(event.mode);
      break;
    case 'phase':
      callbacks.onPhase(event);
      break;
    case 'done':
      callbacks.onDone(event);
      break;
    case 'error':
      callbacks.onError(event.message);
      break;
  }
}

/**
 * Create a stream consumer that connects to the SSE endpoint and processes events.
 *
 * @param sessionId - The chat session ID
 * @param body - The message request body
 * @param callbacks - Event handlers for token, phase, done, and error events
 * @returns An AbortController: `abort()` stops the stream (the "Stop" button).
 *   After an abort no callback fires; the caller resets its own state.
 */
export function createStreamConsumer(
  sessionId: string,
  body: SendMessageStreamRequest,
  callbacks: StreamCallbacks,
): AbortController {
  const controller = new AbortController();
  const token = localStorage.getItem('token');

  const url = `${API_URL}/api/v1/chat-sessions/${sessionId}/messages/stream`;

  fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    signal: controller.signal,
  })
    .then(async (response) => {
      if (controller.signal.aborted) return;
      if (!response.ok) {
        let errorText: string;
        try {
          const errorJson = await response.json();
          errorText = errorJson.detail || errorJson.message || response.statusText;
        } catch {
          errorText = await response.text() || response.statusText;
        }
        callbacks.onError(errorText);
        return;
      }

      if (!response.body) {
        callbacks.onError(i18n.t('chat.errors.noStreamBody'));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (controller.signal.aborted) return;

        buffer += decoder.decode(value, { stream: true });

        // SSE events are line based: keep the last incomplete line in the buffer
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const event = parseSSELine(line);
          if (event) dispatchSSEEvent(event, callbacks);
        }
      }

      // Process any remaining buffer content
      const last = parseSSELine(buffer);
      if (last && !controller.signal.aborted) dispatchSSEEvent(last, callbacks);
    })
    .catch((err: Error) => {
      // AbortError is expected when the user cancels — don't report it
      if (err.name === 'AbortError' || controller.signal.aborted) return;
      callbacks.onError(i18n.t('chat.errors.network'));
    });

  return controller;
}
