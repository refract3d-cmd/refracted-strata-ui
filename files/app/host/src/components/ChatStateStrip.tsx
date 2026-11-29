import { tr } from '../lib/i18n';
import { chatStateFigures, type ChatStateFigures } from '../lib/chat-state-strip';
import { Bar, Icon, IconBtn } from './ui';
import { ReferenceSpark } from './charts';
import { useStore } from '../lib/store';
import { useNative } from '../lib/native';
import { nativeMonitorData, withHostSensors } from '../lib/native-monitor';
import { hasReading } from '../lib/monitor-hardware';
import { go } from '../lib/store';

/**
 * The Monitor's Model state and Speed cards, kept in a chat as one narrow strip.
 *
 * The point is that you never have to leave the conversation to find out whether
 * the model is reading your prompt, thinking, or writing the answer, and how fast
 * it is doing it — a chat that reasons for minutes at a time otherwise asks you
 * to scroll back through the transcript to work that out.
 *
 * Both halves are the Monitor's own figures from the same telemetry:
 *   left  — phase badge, one-line reading, detail, progress bar;
 *   right — the Speed card re-laid-out sideways (figures on the left half of the
 *           box, the last-60-second chart on the right half) so the strip stays
 *           narrow instead of doubling as a dashboard.
 *
 * Nothing here calls the network: the host already pushes monitor frames each
 * second, and this reads the copy the store keeps.
 */
export function ChatStateStrip() {
  const native = useNative();
  const inventory = useStore(s => s.hardware);
  const storedLive = useStore(s => s.monitor);
  const serving = useStore(s => s.serving);

  // One engine: its own figures. Several: the one actually working, so the strip
  // says what is busy rather than reporting an idle second engine.
  const instances = native?.instances ?? [];
  const chosen = instances.find(i => ['reading', 'thinking', 'generating'].includes(i.phase))
    ?? instances.find(i => i.status === 'ready')
    ?? instances[0]
    ?? null;
  const multipleModels = instances.length > 1;
  const live = native ? withHostSensors(nativeMonitorData(native, inventory, chosen?.id ?? 'all'), storedLive) : storedLive;
  if (!live)
    return null;

  const figures = chatStateFigures(live, native ? undefined : serving?.requests ?? []);
  const modelLabel = chosen && chosen.status === 'ready'
    ? chosen.label
    : multipleModels ? `${instances.length} loaded models` : null;

  return (
    <div className="chat-statebar" role="status" aria-label={tr("Model state and speed")} data-phase={figures.phase}>
      <div className="chat-statebar__col chat-statebar__state">
        <div className="chat-statebar__head">
          <span className="st-badge" data-phase={figures.phase} data-active="true">
            {tr(figures.phase === 'reading' ? 'Reading'
              : figures.phase === 'generating' ? 'Generating'
                : figures.phase === 'queued' ? 'Queued'
                  : figures.phase === 'error' ? 'Error'
                    : figures.phase === 'loading' ? 'Loading' : 'Idle')}
            {tr(figures.phase === 'queued' && live.queue.waiting > 0 ? ` (${live.queue.waiting})` : '')}
          </span>
          {modelLabel ? <span className="chat-statebar__model xs muted">{modelLabel}</span> : null}
          <span className="spacer"/>
          <span className="chat-statebar__detail xs muted num">{tr(figures.detail)}</span>
          <IconBtn name="activity" size={15} title={tr("Open the full Monitor")} onClick={() => go('monitor')}/>
        </div>
        <div className="chat-statebar__reading xs">
          <span>{tr(figures.reading)}</span>
        </div>
        {figures.progress !== null || figures.indeterminate ? (
          <Bar
            label={tr("Model progress")}
            value={figures.progress ?? 0}
            indeterminate={figures.indeterminate}
            tone={live.phase === 'reading' ? 'info' : 'accent'}
            size="sm"
          />
        ) : null}
      </div>

      <div className="chat-statebar__col chat-statebar__speed">
        <div className="chat-statebar__speed-copy">
          <div className="st-metric__label">
            <Icon name="gauge" size={14}/>
            {tr("Speed")}
            <span className="monitor-metric__source xs">{tr(figures.source)}</span>
          </div>
          <div className="chat-statebar__speed-values">
            <div>
              <div className="st-metric__value">
                {figures.decode === null ? '—' : figures.decode.toFixed(1)}
                {hasReading(figures.decode) ? <span className="st-metric__unit">{tr("tok/s")}</span> : null}
              </div>
              <div className="chat-statebar__sub xs muted">{tr(figures.decodeSub)}</div>
            </div>
            <div>
              <div className="st-metric__value">
                {figures.prefill === null ? '—' : Math.round(figures.prefill)}
                {hasReading(figures.prefill) ? <span className="st-metric__unit">{tr("tok/s")}</span> : null}
              </div>
              <div className="chat-statebar__sub xs muted">{tr(figures.prefillSub)}</div>
            </div>
          </div>
        </div>
        <div className="chat-statebar__speed-chart">
          <ReferenceSpark
            label={tr("Speed")}
            data={figures.historyDecode}
            secondary={{ data: figures.historyPrefill, label: 'Prefill', tone: 'var(--st-chart-prefill)' }}
            tone="var(--st-chart-decode)"
            unit="tok/s"
            timestamps={figures.timestamps}
          />
        </div>
      </div>
    </div>
  );
}

export type { ChatStateFigures };
