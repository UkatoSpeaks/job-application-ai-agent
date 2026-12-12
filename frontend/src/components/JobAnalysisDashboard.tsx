'use client';

import { useEffect, useRef } from 'react';
import { ApplyAiLogo } from '@/components/ApplyAiLogo';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Mail,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';

import { animate, motion, useReducedMotion } from 'framer-motion';
import { JobAgentResponse } from '@/types';
import { EvidenceMap } from '@/components/EvidenceMap';
import { AgentTimeline } from '@/components/AgentTimeline';
import { EASE } from '@/components/AnalyzePreview';
import { fitLabel, summarizeEvidence } from '@/lib/fit-verdict';

interface JobAnalysisDashboardProps {
  data?: JobAgentResponse | null;
  onReset?: () => void;
  onTailorResume?: () => void;
  onGenerateCoverLetter?: () => void;
}

const percentage = (value: number | undefined, fallback: number) =>
  value === undefined || value === null
    ? fallback
    : Math.max(0, Math.min(100, Math.round(value <= 1 ? value * 100 : value)));

export const JobAnalysisDashboard: React.FC<JobAnalysisDashboardProps> = ({
  data,
  onReset,
  onTailorResume,
  onGenerateCoverLetter,
}) => {
  // Fresh Empty Dashboard state for new users with no prior activity
  if (!data || !data.job) {
    return (
      <div className="min-h-screen bg-canvas text-ink font-sans selection:bg-purple-500 selection:text-white pb-20">
        <header className="sticky top-0 z-40 bg-surface border-b border-line-soft shadow-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <div className="flex items-center space-x-3">
            <ApplyAiLogo size="sm" withText textClassName="text-ink text-base" />

            </div>

            <div className="flex items-center space-x-3">
              {onReset && (
                <button
                  onClick={onReset}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line-soft bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-canvas transition cursor-pointer shadow-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-muted" />
                  <span>New Analysis</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="relative z-10 mx-auto max-w-4xl px-5 pb-16 pt-12 space-y-8">
          <div className="text-center space-y-4 max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center mx-auto text-purple-600 shadow-brutal-xs">
              </div>
            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
                Welcome to your Dashboard
              </h1>
              <p className="text-xs sm:text-sm text-muted font-normal leading-relaxed">
                You don&apos;t have any saved job analyses yet. Run your first AI match report by pasting a job URL and uploading your master PDF resume.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={onReset}
                className="inline-flex items-center gap-2 rounded-xl bg-ink hover:bg-emerald-700 text-canvas px-6 py-3 text-xs font-semibold shadow-brutal-sm transition cursor-pointer"
              >
                <span>Start Your First Job Analysis</span>
                <ArrowRight className="h-4 w-4 ml-1" />
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 pt-6 border-t border-line-soft">
            <div className="p-5 rounded-2xl border border-line-soft bg-surface shadow-xs space-y-2 text-center">
              <div className="text-2xl font-medium text-ink font-heading">0</div>
              <p className="text-xs font-semibold text-ink">Analyses Saved</p>
              <p className="text-[11px] text-muted-2">All your analyses will be saved automatically</p>
            </div>

            <div className="p-5 rounded-2xl border border-line-soft bg-surface shadow-xs space-y-2 text-center">
              <div className="text-2xl font-medium text-ink font-heading">0%</div>
              <p className="text-xs font-semibold text-ink">Average Match</p>
              <p className="text-[11px] text-muted-2">Calculated across your target jobs</p>
            </div>

            <div className="p-5 rounded-2xl border border-line-soft bg-surface shadow-xs space-y-2 text-center">
              <div className="text-2xl font-medium text-purple-600 font-heading">Ready</div>
              <p className="text-xs font-semibold text-ink">AI Tailoring</p>
              <p className="text-[11px] text-muted-2">Instant resume & cover letter generation</p>
            </div>
          </div>
        </main>
      </div>
    );
  }


  const job = data.job;
  const match = data.match;
  const evidence = data.evidence_map;
  // With an evidence map the backend sets match.score to the evidence score; older analyses keep the keyword score.
  const score = evidence ? evidence.score : percentage(match?.score, 0);
  const matchedSkills = match?.matched_skills || [];
  const missingSkills = match?.missing_skills || [];
  const recommendations = match?.recommendations || [];
  const totalSkills = matchedSkills.length + missingSkills.length;
  const keywordCoverage = totalSkills ? Math.round((matchedSkills.length / totalSkills) * 100) : null;
  const semanticFit = match?.similarity === undefined || match?.similarity === null ? null : percentage(match.similarity, 0);
  const summary = evidence ? summarizeEvidence(evidence) : null;
  const where = [job?.company, job?.location].filter(Boolean).join(' · ');

  const steps: { label: string; state: 'done' | 'current' | 'next'; onClick?: () => void }[] = [
    { label: 'Analyze', state: 'done' },
    { label: 'Review fit', state: 'current' },
    { label: 'Tailor resume', state: 'next', onClick: onTailorResume },
    { label: 'Cover letter', state: 'next', onClick: onGenerateCoverLetter },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink font-sans selection:bg-purple-500 selection:text-white pb-28 lg:pb-16">
      <header className="sticky top-0 z-40 bg-surface border-b border-line-soft shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <ApplyAiLogo size="sm" withText textClassName="text-ink text-base" />
          {onReset && (
            <button
              onClick={onReset}
              className={`inline-flex items-center gap-1.5 rounded-xl border border-line-soft bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-canvas transition cursor-pointer shadow-xs ${FOCUS_RING}`}
            >
              <RefreshCw className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <span>New Analysis</span>
            </button>
          )}
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-4 sm:px-5 pt-5 lg:px-8">
        <FadeIn index={0} className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="font-heading text-2xl sm:text-[28px] leading-tight text-ink">{job?.title || 'Untitled role'}</h1>
            {where && <p className="mt-0.5 text-[13px] text-muted">{where}</p>}
          </div>

          <nav aria-label="Application steps" className="-mx-1 overflow-x-auto">
            <ol className="flex items-center gap-1 px-1 py-1 text-[13px] whitespace-nowrap">
              {steps.map((step, i) => (
                <li key={step.label} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-2" aria-hidden="true" />}
                  {step.onClick ? (
                    <button
                      type="button"
                      onClick={step.onClick}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-muted hover:bg-surface hover:text-ink transition-colors cursor-pointer ${FOCUS_RING}`}
                    >
                      <StepDot n={i + 1} />
                      <span className="sr-only sm:not-sr-only">{step.label}</span>
                    </button>
                  ) : (
                    <span
                      aria-current={step.state === 'current' ? 'step' : undefined}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                        step.state === 'current' ? 'bg-surface border border-line text-ink font-medium' : 'text-muted'
                      }`}
                    >
                      {step.state === 'done' ? (
                        <span className="grid h-4 w-4 place-items-center rounded-full bg-emerald-600 text-white">
                          <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                        </span>
                      ) : (
                        <StepDot n={i + 1} current />
                      )}
                      <span className={step.state === 'current' ? '' : 'sr-only sm:not-sr-only'}>{step.label}</span>
                      {step.state === 'done' && <span className="sr-only">(done)</span>}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        </FadeIn>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="space-y-5 min-w-0">
            <FadeIn index={1}>
              <section
                aria-labelledby="verdict-heading"
                className="rounded-2xl border border-line-soft bg-surface p-5 sm:p-6 shadow-brutal-xs sm:flex sm:gap-8"
              >
                <div className="shrink-0 sm:w-40">
                  <p className="text-[13px] text-muted">{evidence ? 'Evidence score' : 'Match score'}</p>
                  <p className="mt-1 font-heading text-6xl leading-none text-ink">
                    <span className="sr-only">{score} out of 100</span>
                    <CountUp value={score} />
                    <span className="ml-1 font-sans text-sm text-muted" aria-hidden="true">/100</span>
                  </p>
                  <h2
                    id="verdict-heading"
                    className={`mt-2 font-heading text-xl ${score >= 50 ? 'text-emerald-700' : 'text-purple-700'}`}
                  >
                    {fitLabel(score)}
                  </h2>
                  {!evidence && <p className="mt-1 text-[12px] text-muted">Based on keyword matching</p>}
                </div>

                <div className="mt-4 min-w-0 flex-1 space-y-3 border-t border-line-soft pt-4 sm:mt-0 sm:border-t-0 sm:border-l sm:pl-8 sm:pt-0">
                  {summary ? (
                    <>
                      <p className="text-[15px] leading-6 text-ink">{summary.sentence}</p>
                      {summary.gaps.length > 0 && <VerdictList title="Biggest gaps" items={summary.gaps} good={false} />}
                      {summary.strengths.length > 0 && (
                        <VerdictList title="Strongest evidence" items={summary.strengths} good />
                      )}
                    </>
                  ) : (
                    <div className="space-y-4">
                      <SkillGroup title="Already demonstrated" skills={matchedSkills} good />
                      <SkillGroup title="Opportunities to address" skills={missingSkills} />
                    </div>
                  )}
                </div>
              </section>
            </FadeIn>

            {evidence && (
              <FadeIn index={2}>
                <section
                  aria-labelledby="evidence-heading"
                  className="rounded-2xl border border-line-soft bg-surface p-5 sm:p-6 shadow-brutal-xs"
                >
                  <h2 id="evidence-heading" className="sr-only">Requirements vs. your resume</h2>
                  <EvidenceMap data={evidence} />
                </section>
              </FadeIn>
            )}
          </div>

          <FadeIn index={2} className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto space-y-3 rounded-2xl">
            <section
              aria-labelledby="next-step-heading"
              className="rounded-2xl border border-line bg-surface-2 p-5 shadow-brutal-xs"
            >
              <p className="text-[13px] text-muted">Next step</p>
              <h2 id="next-step-heading" className="mt-1 font-heading text-xl leading-snug text-ink">
                Tailor your resume for this role
              </h2>
              <p className="mt-1.5 text-[13px] leading-5 text-muted">
                Rewrites your bullets for this role using only what&apos;s in your resume.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <PrimaryButton onClick={onTailorResume} />
                <button
                  type="button"
                  onClick={onGenerateCoverLetter}
                  className={`inline-flex items-center justify-center gap-2 rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-canvas transition-colors cursor-pointer ${FOCUS_RING}`}
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Write cover letter
                </button>
              </div>
            </section>

            <Disclosure title="Job overview">
              <p className="text-[13px] leading-5 text-ink">
                {job?.summary || 'No summary was found in this posting.'}
              </p>
              {(job?.responsibilities || []).length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-line-soft pt-3">
                  {job.responsibilities.map((item) => (
                    <li key={item} className="flex gap-2 text-[13px] leading-5 text-ink">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 stroke-[3]" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </Disclosure>

            <Disclosure title="Score details">
              <div className="space-y-4">
                <ScoreDetail
                  label="Semantic fit"
                  value={semanticFit}
                  note="How close your resume's overall wording is to the posting. A supporting signal, not the main score."
                />
                <ScoreDetail
                  label="Keyword coverage"
                  value={keywordCoverage}
                  note={`${matchedSkills.length} of ${totalSkills} listed skills appear in your resume. A supporting signal, not the main score.`}
                />
              </div>
            </Disclosure>

            {recommendations.length > 0 && (
              <Disclosure title="How to improve">
                <ol className="space-y-2">
                  {recommendations.slice(0, 3).map((item, index) => (
                    <li key={item} className="flex gap-2.5 text-[13px] leading-5 text-ink">
                      <span className="text-muted">{index + 1}.</span>
                      {item}
                    </li>
                  ))}
                </ol>
              </Disclosure>
            )}

            {/* Older saved analyses have no trace. */}
            {data.trace && data.trace.length > 0 && (
              <Disclosure title="How the agent worked">
                <AgentTimeline events={data.trace} />
              </Disclosure>
            )}
          </FadeIn>
        </div>
      </main>

      {/* Mobile: keep the next step in reach. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        <PrimaryButton onClick={onTailorResume} />
      </div>
    </div>
  );
};

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

/** Fades a block in, staggered by index (all done within ~350ms). */
function FadeIn({ index, className, children }: { index: number; className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: index * 0.05, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return;
    const controls = animate(0, value, {
      duration: 0.8,
      ease: EASE,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = String(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [value, reduce]);

  return <span ref={ref} aria-hidden="true">{reduce ? value : 0}</span>;
}

function PrimaryButton({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-canvas hover:bg-emerald-700 transition-colors cursor-pointer ${FOCUS_RING}`}
    >
      Tailor my resume
      <ArrowRight className="h-4 w-4 motion-safe:group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
    </button>
  );
}

function StepDot({ n, current = false }: { n: number; current?: boolean }) {
  return (
    <span
      className={`grid h-4 w-4 place-items-center rounded-full border text-[10px] leading-none ${
        current ? 'border-ink text-ink' : 'border-line text-muted'
      }`}
      aria-hidden="true"
    >
      {n}
    </span>
  );
}

function VerdictList({ title, items, good }: { title: string; items: string[]; good: boolean }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink">{title}:</p>
      <ul className="mt-1 space-y-1">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-[13px] leading-5 text-muted">
            {good ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-600" aria-hidden="true" />
            )}
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line-soft bg-surface shadow-brutal-xs">
      <summary
        className={`flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden ${FOCUS_RING}`}
      >
        {title}
        <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}

function ScoreDetail({ label, value, note }: { label: string; value: number | null; note: string }) {
  return (
    <div>
      <div className="flex justify-between text-[13px] font-medium text-ink">
        <span>{label}</span>
        <span>{value === null ? '—' : `${value}%`}</span>
      </div>
      {value !== null && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-blue-500" style={{ width: `${value}%` }} />
        </div>
      )}
      <p className="mt-1.5 text-[12px] leading-5 text-muted">{note}</p>
    </div>
  );
}

function SkillGroup({ title, skills, good = false }: { title: string; skills: string[]; good?: boolean }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-ink">
        {good ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <TriangleAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />}
        {title}
      </div>
      <div className="flex flex-wrap gap-2">
        {skills.length === 0 && <span className="text-[13px] text-muted">None found</span>}
        {skills.map((skill) => (
          <span
            key={skill}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
              good ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {skill}
          </span>
        ))}
      </div>
    </div>
  );
}
