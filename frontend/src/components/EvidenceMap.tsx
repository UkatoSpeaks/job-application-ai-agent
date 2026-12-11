'use client';

import { useState } from 'react';
import { EvidenceMapData, EvidenceVerdict } from '@/types';

type Filter = 'all' | EvidenceVerdict;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'met', label: 'Met' },
  { value: 'partial', label: 'Partial' },
  { value: 'missing', label: 'Missing' },
];

const VERDICT_STYLE: Record<EvidenceVerdict, { label: string; className: string }> = {
  met: { label: 'Met', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  partial: { label: 'Partial', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  missing: { label: 'Missing', className: 'border-red-200 bg-red-50 text-red-700' },
};

/** Requirement-by-requirement verdicts, each backed by quotes from the user's resume. */
export function EvidenceMap({ data }: { data: EvidenceMapData }) {
  const [filter, setFilter] = useState<Filter>('all');

  const isGap = (item: EvidenceMapData['items'][number]) =>
    item.verdict === 'missing' && item.priority === 'required';

  // Missing required items first; otherwise keep the job's order (sort is stable).
  const items = data.items
    .filter((item) => filter === 'all' || item.verdict === filter)
    .sort((a, b) => Number(isGap(b)) - Number(isGap(a)));

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft pb-4">
        <div>
          <p className="text-xs font-semibold text-muted">Evidence map</p>
          <h2 className="mt-1 text-lg font-medium text-ink">
            Requirements vs. your resume
          </h2>
          <p className="mt-1 text-xs text-muted">
            {data.counts.met} met · {data.counts.partial} partial · {data.counts.missing} missing
          </p>
        </div>
        <div className="text-right">
          <span className="font-heading text-3xl font-medium tracking-tight text-ink">{data.score}</span>
          <span className="ml-1 text-xs font-semibold text-muted-2">/ 100</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter requirements">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            aria-pressed={filter === value}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === value
                ? 'border-ink bg-ink text-canvas'
                : 'border-line-soft bg-surface text-ink hover:bg-canvas'
            }`}
          >
            {label}
            {value !== 'all' && <span className="ml-1 opacity-70">{data.counts[value]}</span>}
          </button>
        ))}
      </div>

      <ul className="mt-4 space-y-3">
        {items.length === 0 && (
          <li className="text-xs text-muted">No requirements in this group.</li>
        )}
        {items.map((item) => (
          <li
            key={item.requirement}
            className="rounded-xl border border-line-soft bg-canvas p-4 space-y-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 flex-1 text-sm font-semibold text-ink break-words">
                {item.requirement}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded-md border border-line-soft bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted">
                  {item.priority === 'required' ? 'Required' : 'Preferred'}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${VERDICT_STYLE[item.verdict].className}`}
                >
                  {VERDICT_STYLE[item.verdict].label}
                </span>
              </div>
            </div>

            {item.reason && <p className="text-xs leading-5 text-muted">{item.reason}</p>}

            {item.evidence.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-muted-2">From your resume</p>
                {item.evidence.map((line) => (
                  <blockquote
                    key={line.line}
                    className="border-l-2 border-line pl-3 text-xs leading-5 text-ink break-words"
                  >
                    {line.text}
                  </blockquote>
                ))}
              </div>
            ) : (
              item.verdict === 'missing' && (
                <p className="text-xs italic text-muted-2">No evidence in your resume.</p>
              )
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
