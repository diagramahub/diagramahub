/**
 * Pure reducer that turns the SSE events of a chat reply into a step
 * progression (Thinking -> Generating -> Done) for the UI.
 *
 * The server's "validating" phase is not a step of its own: for Mermaid it is
 * a structural check of a few milliseconds, so it only flashed by. It counts
 * as part of Generating; only a corrective retry ("fixing"), which does take
 * time, shows on that step.
 *
 * Newer servers send a stable `step` id with each phase; older ones only send
 * a localized label, which is mapped with `stepFromLabel` as a fallback.
 */
import type { StreamProgress, StreamStep } from '../types/streaming';

/** Corrective attempts the server makes at most (MAX_RETRIES in the backend). */
export const MAX_FIX_ATTEMPTS = 2;

export type ProgressEvent =
  | { type: 'mode'; mode: 'text' | 'code' }
  | { type: 'phase'; phase?: string; step?: string; attempt?: number }
  | { type: 'token'; diagramInProgress: boolean }
  | { type: 'done' };

/** A visible step of the stepper (code replies). */
export type StepperStepId = 'thinking' | 'generating' | 'done';

export interface StepperStep {
  id: StepperStepId;
  status: 'complete' | 'active' | 'pending';
  /** Generating while the server corrects a syntax error. */
  fixing?: boolean;
}

/** What the one-line status says right now (i18n key suffix under `chat.steps`). */
export type StatusKey = 'thinking' | 'analyzing' | 'writing' | 'generating' | 'fixing' | 'done';

const KNOWN_STEPS: readonly StreamStep[] = ['thinking', 'analyzing', 'generating', 'validating', 'fixing'];

const RANK: Record<StreamStep | 'done', number> = {
  thinking: 0,
  analyzing: 1,
  generating: 2,
  validating: 3,
  fixing: 3,
  done: 4,
};

export const initialProgress: StreamProgress = {
  mode: null,
  step: 'thinking',
  attempt: 0,
  diagramDetected: false,
  hasText: false,
};

/** Map a localized server label (es/en) to a step id, for servers without `step`. */
export function stepFromLabel(label: string | undefined | null): StreamStep | null {
  if (!label) return null;
  const text = label.toLowerCase();
  if (/corrig|fix/.test(text)) return 'fixing';
  if (/valid/.test(text)) return 'validating';
  if (/gener/.test(text)) return 'generating';
  if (/anali|analy/.test(text)) return 'analyzing';
  if (/pens|think/.test(text)) return 'thinking';
  return null;
}

function advance(state: StreamProgress, step: StreamStep | 'done'): StreamProgress {
  // Steps only move forward; validating and fixing share a rank and alternate
  if (RANK[step] < RANK[state.step]) return state;
  return { ...state, step };
}

export function progressReducer(state: StreamProgress, event: ProgressEvent): StreamProgress {
  switch (event.type) {
    case 'mode':
      return state.mode === event.mode ? state : { ...state, mode: event.mode };
    case 'phase': {
      const known = KNOWN_STEPS.find((s) => s === event.step);
      const step = known ?? stepFromLabel(event.phase);
      if (!step) return state;
      const next = advance(state, step);
      if (step === 'fixing' && next !== state) {
        return { ...next, attempt: event.attempt ?? state.attempt + 1 };
      }
      return next;
    }
    case 'token': {
      const withText = state.hasText ? state : { ...state, hasText: true };
      if (!event.diagramInProgress) return withText;
      const detected = withText.diagramDetected ? withText : { ...withText, diagramDetected: true };
      return advance(detected, 'generating');
    }
    case 'done':
      return advance(state, 'done');
  }
}

/** True when the reply is (or turned out to be) a diagram proposal. */
export function isCodeReply(state: StreamProgress): boolean {
  return state.mode === 'code' || state.diagramDetected;
}

/**
 * The stepper for code replies: Thinking (analyzing included) -> Generating
 * (validating and fixing included) -> Done.
 */
export function stepperSteps(state: StreamProgress): StepperStep[] {
  const ids: StepperStepId[] = ['thinking', 'generating', 'done'];
  const current = RANK[state.step];
  const position: Record<StepperStepId, number> = { thinking: 1, generating: 2, done: 3 };
  const active = current <= 1 ? 1 : current < RANK.done ? 2 : 3;
  return ids.map((id) => ({
    id,
    // "done" is never shown as in progress: once reached, it is complete
    status: position[id] < active || active === 3 ? 'complete' : position[id] === active ? 'active' : 'pending',
    ...(id === 'generating' && state.step === 'fixing' ? { fixing: true } : {}),
  }));
}

/** The status line for the current moment. */
export function statusKey(state: StreamProgress): StatusKey {
  if (state.step === 'done') return 'done';
  if (state.step === 'fixing') return 'fixing';
  // The quick render check reads as part of generating the diagram
  if (state.step === 'validating' || state.step === 'generating') return 'generating';
  if (state.hasText && !isCodeReply(state)) return 'writing';
  if (state.step === 'analyzing') return 'analyzing';
  return 'thinking';
}
