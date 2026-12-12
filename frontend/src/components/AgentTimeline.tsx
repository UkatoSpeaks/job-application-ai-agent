'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, RotateCw, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { TraceEvent } from '@/types';

const NODE_LABELS: Record<string, string> = {
  parse_resume: 'Read resume',
  extract_job_page: 'Read job page',
  parse_job: 'Parse job description',
  match_resume: 'Match resume to job',
  tailor_resume: 'Tailor resume',
  generate_cover_letter: 'Write cover letter',
};

// Job URL path: every node runs once. A match score >= 70 skips tailor_resume.
const FULL_PATH_STEPS = 6;
const SKIP_TAILORING_SCORE = 70;

const STATUS_STYLE: Record<TraceEvent['status'], { label: string; className: string }> = {
  started: { label: 'Running', className: 'border-purple-200 bg-purple-50 text-purple-700' },
  done: { label: 'Done', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  retry: { label: 'Retry', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  error: { label: 'Error', className: 'border-red-200 bg-red-50 text-red-700' },
};

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** One row per node run: a "started" row is replaced in place by that run's outcome. */
export function buildRows(events: TraceEvent[]): TraceEvent[] {
  const rows: TraceEvent[] = [];
  for (const event of events) {
    const openIndex = rows.findLastIndex((row) => row.node === event.node && row.status === 'started');
    if (event.status !== 'started' && openIndex !== -1) rows[openIndex] = event;
    else rows.push(event);
  }
  return rows;
}

/** Steps the run will take, known so far: the path changes once match_resume reports its score. */
export function expectedSteps(rows: TraceEvent[]): number {
  const match = rows.find((row) => row.node === 'match_resume' && row.status === 'done');
  const score = match?.data?.match_score;
  const skipsTailoring = typeof score === 'number' && score >= SKIP_TAILORING_SCORE;
  const retries = rows.filter((row) => row.status === 'retry').length;
  return (skipsTailoring ? FULL_PATH_STEPS - 1 : FULL_PATH_STEPS) + retries;
}

interface AgentTimelineProps {
  events: TraceEvent[];
  /** Live run: shows progress and a running clock. Otherwise a static record (e.g. a saved trace). */
  live?: boolean;
}

export function AgentTimeline({ events, live = false }: AgentTimelineProps) {
  const rows = buildRows(events);
  const failed = rows.some((row) => row.status === 'error');
  const finished = rows.filter((row) => row.status !== 'started').length;
  const total = expectedSteps(rows);
  const percent = Math.min(100, Math.round((finished / total) * 100));
  const running = live && !failed && finished < total;

  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);

  const elapsedMs = live ? now - startedAt : rows.reduce((sum, row) => sum + row.duration_ms, 0);

  return (
    <div className="space-y-4">
      {live && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-ink">Agent progress</span>
            <span className="font-mono text-purple-700">
              {finished} of {total} steps
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Agent progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className={`h-full w-full origin-left rounded-full transition-transform duration-500 ease-out ${failed ? 'bg-red-500' : 'bg-purple-600'}`}
              style={{ transform: `scaleX(${percent / 100})` }}
            />
          </div>
        </div>
      )}

      <ol aria-live="polite" className="space-y-2">
        {rows.map((row, index) => {
          const style = STATUS_STYLE[row.status];
          return (
            <motion.li
              key={index}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-start gap-3 rounded-xl border border-line-soft bg-surface p-3"
            >
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${style.className}`}>
                {row.status === 'started' && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {row.status === 'done' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                {row.status === 'retry' && <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
                {row.status === 'error' && <X className="h-3.5 w-3.5" aria-hidden="true" />}
                <span className="sr-only">{style.label}</span>
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-sm font-semibold text-ink">{NODE_LABELS[row.node] ?? row.node}</p>
                  {row.status !== 'started' && (
                    <span className="font-mono text-[11px] text-muted">{formatDuration(row.duration_ms)}</span>
                  )}
                </div>
                <p
                  className={`mt-0.5 break-words text-xs ${
                    row.status === 'retry' ? 'text-amber-800' : row.status === 'error' ? 'text-red-700' : 'text-muted'
                  }`}
                >
                  {row.message}
                </p>
              </div>
            </motion.li>
          );
        })}
      </ol>

      {(live || rows.length > 0) && (
        <p className="text-right font-mono text-[11px] text-muted">
          {live ? `Elapsed: ${Math.floor(elapsedMs / 1000)} s` : `Total agent time: ${formatDuration(elapsedMs)}`}
        </p>
      )}
    </div>
  );
}
