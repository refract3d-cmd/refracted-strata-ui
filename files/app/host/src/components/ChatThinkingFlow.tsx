import { useEffect, useId, useRef, useState } from 'react';
import { tr } from '../lib/i18n';
import type { ChatMessage } from '../lib/types';
import { atBottom } from '../lib/reasoning';
import { chatThinkingFigures, isThinkingNow } from '../lib/chat-thinking';
import { useElapsed } from '../lib/use-elapsed';
import { Icon } from './ui';

/**
 * The model's thinking as a band of its own, kept under the state strip and
 * above the conversation.
 *
 * A model here can think for minutes at a time, and until now that text was
 * only reachable by opening the collapsed line above its answer — so while it
 * thought you had no way to see what it was working through. This band shows
 * the newest lines where they arrive: it sticks to the bottom as the text grows
 * and lets you scroll up to read what it said earlier without losing the place
 * (the same stick-to-bottom rule `ReasoningBlock` uses).
 *
 * The text runs at the reader's own chat size (`--st-content-fs`) and across the
 * full width of the window rather than the narrow prose measure, because a
 * chain of thought is followed, not read like a paragraph: wrapping it to 56
 * characters makes a five-minute think look like a hundred-line column.
 *
 * After the answer starts the band keeps the turn's thinking in place with
 * "Thought for 38s" in its header, so the reasoning of the reply you are
 * reading stays next to it instead of disappearing.
 *
 * The reader can also close it. The band takes vertical room from the
 * transcript by design, so when the thinking is not what you are looking at,
 * hiding the body leaves the header row — which still says Thinking… and keeps
 * counting — and gives the whole band back to the conversation. The choice is
 * this band's, for as long as it is mounted: like `ReasoningBlock`'s open
 * state it is not saved, because a hidden think is a preference about this
 * window, not a setting for every chat.
 */
export function ChatThinkingFlow({ message, streaming }: { message: ChatMessage | null; streaming: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const [stick, setStick] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const live = streaming && isThinkingNow(message);
  const startedAt = message?.reasoningStartedAt ? new Date(message.reasoningStartedAt).toISOString() : undefined;
  const elapsed = useElapsed(startedAt, live);
  const figures = chatThinkingFigures(message, elapsed, streaming);
  // Whether the body is drawn: nothing to show, or the reader closed it. Either
  // way the band takes only its header row, so the two cases share their CSS.
  const showBody = figures.showBody && !collapsed;

  // The newest line stays in view while the text grows, until you scroll up.
  // Deliberately not gated on "thinking": a turn that calls tools keeps thinking
  // after its answer has started, and an API model interleaves thinking with the
  // tool calls it proposes, so gating here is exactly what left the band parked
  // at the top showing new lines where they arrived. `ReasoningBlock` follows the
  // text itself for the same reason.
  useEffect(() => {
    if (stick && body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [figures.text, stick, showBody]);
  // A new turn starts at its beginning and follows again — and so does the body
  // when it reappears after the band collapsed to just its header, whether that
  // was because there was nothing to show or because you closed it. In both
  // cases the body is a fresh element parked at scrollTop 0.
  useEffect(() => {
    setStick(true);
    requestAnimationFrame(() => {
      if (body.current) body.current.scrollTop = body.current.scrollHeight;
    });
  }, [message?.id, showBody]);

  return (
    <section
      className="chat-thinking"
      data-live={figures.live || undefined}
      data-empty={showBody ? undefined : 'true'}
      data-collapsed={collapsed && figures.text ? 'true' : undefined}
      aria-label={tr("Model thinking")}
    >
      <div className="chat-thinking__head">
        <Icon name="thinking" size={14}/>
        <span className="chat-thinking__label" role="status">{tr(figures.label)}</span>
        {figures.meta ? <span className="chat-thinking__meta xs muted">{tr(figures.meta)}</span> : null}
        <span className="spacer"/>
        {/* Only for a think that has text: an empty band is already one row, so
            there would be nothing to expand. aria-expanded carries the state as
            well as the word, and the header still reports what the model is
            doing while the body is closed, which is why closing it is safe. */}
        {figures.text ? (
          <button
            type="button"
            className="chat-thinking__toggle"
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            onClick={() => setCollapsed((was) => !was)}
          >
            <Icon name="chevron" size={11}/>{tr(collapsed ? "Expand" : "Collapse")}
          </button>
        ) : null}
        {/* The way back, for as long as there is text to come back to — not only
            while the model is thinking. Scrolling up in a finished think to read
            its beginning left no button at all before, because by then the turn
            had an answer and `live` was already false. */}
        {showBody && figures.text && !stick ? (
          <button type="button" className="chat-thinking__jump" onClick={() => setStick(true)}>
            <Icon name="chevron" size={11}/>{tr("Jump to latest")}
          </button>
        ) : null}
      </div>
      <div
        className="chat-thinking__body"
        id={bodyId}
        ref={body}
        tabIndex={0}
        aria-label={tr("Model reasoning")}
        aria-live="off"
        onScroll={(e) => setStick(atBottom(e.currentTarget))}
      >
        {showBody && figures.text
          ? figures.text
          : showBody && figures.waiting
            ? <span className="typing" aria-label={tr("Thinking")}><i/><i/><i/></span>
            : null}
      </div>
    </section>
  );
}
