import type { MonitorState, ServeRequest } from './types';
import { hasReading } from './monitor-hardware';

/**
 * The figures a compact “what is the model doing right now” strip needs.
 *
 * Split out of the strip component so the chat page and any other host of the
 * same readout derive identical numbers, and so this stays readable next to the
 * Monitor's own derivations rather than buried in JSX. The rules here are the
 * Monitor's rules for the Model state card and the Speed card — same source of
 * truth, narrower presentation.
 */
export interface ChatStateFigures {
  /** What the badge says and what it is coloured for: reading / generating / queued / loading / error / idle. */
  phase: 'reading' | 'generating' | 'queued' | 'loading' | 'error' | 'idle';
  /** One line describing the phase, straight from the engine's own label where there is one. */
  reading: string;
  /** The secondary detail: prompt tokens read and percentage, or output tokens at tok/s, or the last request. */
  detail: string;
  /** Model progress as a percentage; null when nothing measurable is in flight. */
  progress: number | null;
  /** Generating while the total is unknown, so the bar runs without a figure. */
  indeterminate: boolean;
  /** Decode (answer) speed right now, or of the last request; null when throughput is not reported. */
  decode: number | null;
  /** Prefill (prompt reading) speed right now, or of the last request. */
  prefill: number | null;
  /** How those two figures got here: Measured / Estimated / Illustrative / Unavailable. */
  source: string;
  decodeSub: string;
  prefillSub: string;
  /** Last 60 seconds of speed samples for the sparkline, and when each was taken. */
  historyDecode: (number | null)[];
  historyPrefill: (number | null)[];
  timestamps: number[];
}

/** Same wording the Monitor uses for where a reading comes from. */
export const throughputSourceLabel = (source: string | undefined) =>
  source === 'demo' ? 'Illustrative'
    : source === 'sensor' || source === 'engine' || source === 'reported' ? 'Measured'
      : source === 'estimated' ? 'Estimated'
        : 'Unavailable';

/** "1.2k", "640": the compact token count used in the strip's detail line. */
const tokens = (n: number | null | undefined) => hasReading(n)
  ? (n as number) >= 1000 ? `${((n as number) / 1000).toFixed(1)}k` : String(Math.round(n as number))
  : '—';

/** The one place that turns monitor telemetry into strip figures. */
export function chatStateFigures(
  data: MonitorState,
  requests: ServeRequest[] = data.requests ?? [],
): ChatStateFigures {
  const source = throughputSourceLabel(data.telemetry?.throughput);
  const throughputKnown = source !== 'Unavailable';
  const last = requests.find(r => r.state === 'done') ?? null;
  const writing = ['generating', 'thinking'].includes(data.phase);
  const decode = throughputKnown ? (writing ? data.outputTps : last?.tps ?? null) : null;
  const prefill = throughputKnown ? (data.phase === 'reading' || writing ? data.promptTps : last?.promptTps ?? null) : null;
  const phase: ChatStateFigures['phase'] = writing
    ? 'generating'
    : data.queue.waiting > 0 && data.phase === 'idle' ? 'queued'
      : data.phase === 'thinking' ? 'generating'
        : data.phase;
  const progress = data.phase === 'reading'
    ? data.prompt.pct
    : writing && hasReading(data.generation?.done) && hasReading(data.generation?.total) && data.generation!.total! > 0
      ? Math.max(0, Math.min(100, data.generation!.done! / data.generation!.total! * 100))
      : null;
  const detail = data.phase === 'reading' && data.prompt.total > 0
    ? `${tokens(data.prompt.done)} / ${tokens(data.prompt.total)} tokens · ${Math.round(data.prompt.pct)}%`
    : writing && hasReading(data.generation?.done)
      ? `${tokens(data.generation!.done)} tokens${hasReading(data.outputTps) ? ` · ${data.outputTps.toFixed(1)} tok/s` : ''}`
      : last && hasReading(last.tokensOut)
        ? `Last: ${tokens(last.tokensOut)} tokens${hasReading(last.tps) ? ` at ${last.tps!.toFixed(1)} tok/s` : ''}`
        : '';
  const history = data.history ?? [];
  return {
    phase,
    reading: phase === 'idle'
      ? 'Waiting for a request'
      : phase === 'queued'
        ? `${data.queue.running} active · ${data.queue.waiting} queued`
        : data.phaseLabel,
    detail,
    progress,
    indeterminate: writing && progress === null,
    decode: hasReading(decode) ? decode as number : null,
    prefill: hasReading(prefill) ? prefill as number : null,
    source,
    decodeSub: writing ? 'Decode now' : last ? 'Decode last request' : 'Decode',
    prefillSub: data.phase === 'reading' ? 'Prefill now' : writing ? 'Prefill this request' : last ? 'Prefill last request' : 'Prefill',
    historyDecode: history.map(s => throughputKnown ? s.outputTps : null),
    historyPrefill: history.map(s => throughputKnown ? s.promptTps : null),
    timestamps: history.map(s => s.t),
  };
}
