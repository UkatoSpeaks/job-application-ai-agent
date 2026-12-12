'use client';

import { useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { EvidenceItem, EvidenceMapData, EvidenceVerdict } from '@/types';
import { EASE } from '@/components/AnalyzePreview';

const VISIBLE_ROWS = 5;

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

const VERDICT_STYLE: Record<EvidenceVerdict, { label: string; className: string }> = {
  met: { label: 'Met', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  partial: { label: 'Partial', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  missing: { label: 'Missing', className: 'border-red-200 bg-red-50 text-red-700' },
};

const rank = (order: string[], value: string) => order.indexOf(value);

/** Requirement-by-requirement verdicts in two groups, each row backed by quotes from the user's resume. */
export function EvidenceMap({ data }: { data: EvidenceMapData }) {
  // Array.sort is stable, so ties keep the job's order.
  const matches = data.items
    .filter((item) => item.verdict !== 'missing')
    .sort((a, b) => rank(['met', 'partial'], a.verdict) - rank(['met', 'partial'], b.verdict));
  const gaps = data.items
    .filter((item) => item.verdict === 'missing')
    .sort((a, b) => rank(['required', 'preferred'], a.priority) - rank(['required', 'preferred'], b.priority));

  return (
    <div className="space-y-8">
      <EvidenceSection
        title="Where you match"
        items={matches}
        empty="Nothing in your resume backs these requirements yet."
      />
      <EvidenceSection title="Gaps" items={gaps} empty="No gaps: every requirement has evidence in your resume." />
    </div>
  );
}

function EvidenceSection({ title, items, empty }: { title: string; items: EvidenceItem[]; empty: string }) {
  const [showAll, setShowAll] = useState(false);
  const reduce = useReducedMotion();
  const listId = useId();
  const shown = showAll ? items : items.slice(0, VISIBLE_ROWS);

  return (
    <section aria-label={title}>
      <div className="flex items-baseline justify-between gap-3 border-b border-line-soft pb-2">
        <h3 className="font-heading text-lg text-ink">{title}</h3>
        <span className="text-[13px] text-muted">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">{empty}</p>
      ) : (
        <ul id={listId} className="divide-y divide-line-soft">
          <AnimatePresence initial={false}>
            {shown.map((item) => (
              <motion.li
                key={item.requirement}
                initial={reduce ? false : { height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.25, ease: EASE }}
                className="overflow-hidden"
              >
                <EvidenceRow item={item} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      {items.length > VISIBLE_ROWS && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          aria-expanded={showAll}
          aria-controls={listId}
          className={`mt-2 rounded-md px-1 text-[13px] font-medium text-emerald-700 underline-offset-4 hover:underline cursor-pointer ${FOCUS_RING}`}
        >
          {showAll ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}

function EvidenceRow({ item }: { item: EvidenceItem }) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const panelId = useId();
  const verdict = VERDICT_STYLE[item.verdict];

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className={`flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-canvas transition-colors cursor-pointer ${FOCUS_RING}`}
      >
        <span className="min-w-0 flex-1 text-sm leading-5 text-ink line-clamp-2 break-words">{item.requirement}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="hidden sm:inline rounded-md border border-line-soft bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted">
            {item.priority === 'required' ? 'Required' : 'Preferred'}
          </span>
          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${verdict.className}`}>
            {verdict.label}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.22, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="space-y-2 px-2 pb-3">
              {/* The priority tag is hidden in the row on small screens. */}
              <p className="sm:hidden text-[11px] font-semibold text-muted">
                {item.priority === 'required' ? 'Required' : 'Preferred'}
              </p>
              <p className="text-[13px] leading-5 text-muted">
                {item.reason || (item.verdict === 'missing' ? 'No evidence in your resume.' : '')}
              </p>
              {item.evidence.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-muted">From your resume</p>
                  {item.evidence.map((line) => (
                    <blockquote
                      key={line.line}
                      className="border-l-2 border-line pl-3 text-[13px] leading-5 text-ink break-words"
                    >
                      {line.text}
                    </blockquote>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
