'use client';

import { useEffect, useRef } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import { Check, FileText } from 'lucide-react';

export const EASE = [0.22, 1, 0.36, 1] as const;

// Job boards whose public postings the extractor reads well.
const KNOWN_BOARDS: Record<string, string> = {
  'greenhouse.io': 'Greenhouse',
  'lever.co': 'Lever',
  'ashbyhq.com': 'Ashby',
  'workable.com': 'Workable',
};

export function jobHost(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

export function knownBoard(host: string): string | null {
  const domain = Object.keys(KNOWN_BOARDS).find((d) => host === d || host.endsWith(`.${d}`));
  return domain ? KNOWN_BOARDS[domain] : null;
}

export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const AGENT_STEPS = [
  { title: 'Read the posting', desc: 'Pulls out the title, requirements and must-have skills.' },
  { title: 'Check each requirement', desc: 'Against your resume, quoting the line that proves it.' },
  { title: 'Tailor with what’s there', desc: 'A grounding check blocks any skill your resume doesn’t show.' },
  { title: 'Write the cover letter', desc: 'From the posting and your real achievements.' },
];

const slide = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.25, ease: EASE },
};

interface AnalyzePreviewProps {
  /** A valid job URL, or null while there isn't one. */
  jobUrl: string | null;
  sample: { company: string; title: string } | null;
  file: File | null;
}

/** The pre-run preview: what this application is made of, and what the agent will do with it. */
export function AnalyzePreview({ jobUrl, sample, file }: AnalyzePreviewProps) {
  const host = jobUrl ? jobHost(jobUrl) : null;
  const board = host ? knownBoard(host) : null;

  return (
    <div aria-live="polite">
      <p className="text-[13px] text-muted">This application</p>

      <dl className="mt-4 divide-y divide-line-soft border-y border-line-soft">
        <div className="py-4 min-h-[4.75rem]">
          <dt className="text-[11px] tracking-[0.12em] uppercase text-muted-2">Job</dt>
          <dd className="mt-1.5">
            <AnimatePresence mode="wait" initial={false}>
              {!host ? (
                <motion.p key="none" {...slide} className="text-[14px] text-muted">
                  Waiting for a job link
                </motion.p>
              ) : sample ? (
                <motion.div key={`sample-${sample.company}`} {...slide}>
                  <p className="font-heading text-xl leading-tight">{sample.title}</p>
                  <p className="text-[13px] text-muted mt-0.5">{sample.company} · sample posting</p>
                </motion.div>
              ) : (
                <motion.div key={host} {...slide} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <p className="font-heading text-xl leading-tight break-all">{host}</p>
                  {board && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[12px] text-emerald-700">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      {board} board
                    </span>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </dd>
        </div>

        <div className="py-4 min-h-[4.75rem]">
          <dt className="text-[11px] tracking-[0.12em] uppercase text-muted-2">Resume</dt>
          <dd className="mt-1.5">
            <AnimatePresence mode="wait" initial={false}>
              {!file ? (
                <motion.p key="none" {...slide} className="text-[14px] text-muted">
                  Not added yet
                </motion.p>
              ) : (
                <motion.div
                  key={`${file.name}-${file.size}`}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.3, ease: EASE }}
                  className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5"
                >
                  <FileText className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span className="text-[14px] text-ink truncate">{file.name}</span>
                  <span className="ml-auto font-mono text-[12px] text-muted shrink-0">{formatFileSize(file.size)}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </dd>
        </div>
      </dl>

      <p className="mt-7 text-[13px] text-muted">What the agent will do</p>
      <ol className="mt-4 space-y-4">
        {AGENT_STEPS.map((step, i) => (
          <li key={step.title} className="grid grid-cols-[1.75rem_1fr] gap-x-2">
            <span className="font-mono text-[12px] text-muted-2 pt-0.5">0{i + 1}</span>
            <div>
              <p className="text-[14px] text-ink font-medium">{step.title}</p>
              <p className="text-[13px] text-muted leading-relaxed">{step.desc}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 pt-4 border-t border-line-soft text-[13px] text-muted">
        You&apos;ll watch each step live as it runs.
      </p>
    </div>
  );
}

/** Final match score, counted up from 0 (shown at once with reduced motion). */
export function ScoreCountUp({ score }: { score: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return;
    const controls = animate(0, score, {
      duration: 1,
      ease: EASE,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = String(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [score, reduce]);

  return (
    <div role="status" className="flex items-end justify-between gap-4">
      <div>
        <p className="text-[13px] text-muted">Match score</p>
        <p className="text-[13px] text-muted mt-1">Opening your report…</p>
      </div>
      <p className={`font-heading text-5xl leading-none ${score >= 70 ? 'text-emerald-600' : 'text-purple-700'}`}>
        <span className="sr-only">Match score {score}%</span>
        <span ref={ref} aria-hidden="true">{reduce ? score : 0}</span>
        <span className="text-2xl" aria-hidden="true">%</span>
      </p>
    </div>
  );
}
