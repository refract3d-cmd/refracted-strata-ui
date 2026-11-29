import type { ChatMessage, Session } from './types';
import { thoughtDuration } from './reasoning';

/**
 * What the always-visible thinking band shows, and what its header says.
 *
 * Split out of the component the same way `chat-state-strip.ts` is split from
 * its strip: the derivation stays readable next to the store's own rules, and
 * any other host of the same readout (the focus bar later, a subagent view)
 * gets identical wording.
 *
 * Everything here reads what the store already keeps on the streaming
 * assistant message — `reasoning`, `reasoningStartedAt`, `reasoningMs`,
 * `streaming`, `content` — so the band adds no network calls and no new state.
 */
export interface ChatThinkingFigures {
  /** The chain-of-thought text of the turn being shown; '' when it has none. */
  text: string;
  /** Still reasoning: no answer text yet and no duration recorded. Same test `ReasoningBlock` uses, and only for a turn this page is actually watching. */
  live: boolean;
  /** A thinking pass has started but its first line has not arrived yet. */
  waiting: boolean;
  /** Whether the body has anything to draw (real text, or the waiting indicator). False collapses the band to its header. */
  showBody: boolean;
  /** Header copy, already in English so `tr()` can translate it by pattern. */
  label: string;
  /** The quiet note beside the header: how long so far while thinking, or why the band is empty. */
  meta: string;
}

/** The same test as `ReasoningBlock`: this turn is thinking now, not writing its answer. */
export function isThinkingNow(message: ChatMessage | null | undefined): boolean {
  return !!message && !!message.streaming && message.reasoningMs === undefined && !message.content;
}

/** "42s", "1m 04s" for a counter that ticks from zero — `thoughtDuration` hides anything under a second. Above an hour it says nothing: a chat saved mid-turn keeps its reply marked as streaming, and a counter reading "96h" would be the band's loudest word for something that stopped days ago. */
export function thinkingElapsed(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '';
  const total = Math.floor(ms / 1000);
  if (total >= 3600) return '';
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}

/**
 * The turn the band shows: the reply being written now, else the newest reply
 * that thought. An answer that came with no thinking pass leaves the band idle
 * rather than showing an older turn's reasoning as if it belonged to this one.
 */
export function thinkingTurn(session: Session | null | undefined): ChatMessage | null {
  const messages = session?.messages ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== 'assistant') continue;
    return message.streaming || message.reasoning ? message : null;
  }
  return null;
}

/**
 * The one place that turns a message into band figures.
 *
 * `streaming` is the store's own "a turn of this chat is in flight in this page"
 * flag, not the message's: a chat saved mid-turn keeps `streaming: true` on the
 * reply it never finished, and without that check the band would report a
 * four-day-old turn as thinking now and count its seconds up forever.
 */
export function chatThinkingFigures(message: ChatMessage | null, elapsedMs: number | null, streaming: boolean): ChatThinkingFigures {
  const text = message?.reasoning ?? '';
  if (!message) {
    return { text, live: false, waiting: false, showBody: false, label: 'Idle', meta: 'The model’s thinking appears here while it works through a reply' };
  }
  const live = streaming && isThinkingNow(message);
  if (live) {
    const waited = thinkingElapsed(elapsedMs);
    return {
      text,
      live: true,
      waiting: !text,
      showBody: true,
      label: 'Thinking…',
      // While there is no text yet the reason is worth saying; once lines are
      // arriving, only the counter is.
      meta: text ? waited : (waited || 'Waiting for the first line'),
    };
  }
  const took = thoughtDuration(message.reasoningMs);
  if (text) {
    return { text, live: false, waiting: false, showBody: true, label: took ? `Thought for ${took}` : 'Reasoning', meta: '' };
  }
  return { text, live: false, waiting: false, showBody: false, label: 'Idle', meta: 'This reply came without a thinking pass' };
}
