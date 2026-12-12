'use client';

import React, { useState, useRef, useId } from 'react';
import { ApplyAiLogo } from '@/components/ApplyAiLogo';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Upload, FileText, X, Check, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { motion, AnimatePresence, useAnimate, useReducedMotion } from 'framer-motion';
import { streamJobAgentPipeline, getErrorMessage } from '@/lib/api';
import { JobAgentResponse, TraceEvent } from '@/types';
import { AgentTimeline } from '@/components/AgentTimeline';
import { AnalyzePreview, ScoreCountUp, EASE, formatFileSize, jobHost } from '@/components/AnalyzePreview';
import { JobAnalysisDashboard } from '@/components/JobAnalysisDashboard';
import { saveApplicationResult } from '@/lib/application-result';

// URL validation helper function
export function isValidJobUrl(urlString: string): boolean {
  if (!urlString || urlString.trim() === '') return false;
  try {
    const url = new URL(urlString);
    const validProtocols = ['http:', 'https:'];
    if (!validProtocols.includes(url.protocol)) return false;
    // localhost: the sample job pages are served by this site, also in local dev.
    return url.hostname === 'localhost' || (url.hostname.includes('.') && url.hostname.length > 3);
  } catch {
    return false;
  }
}

// Sample job postings (fictional companies) served from public/sample-jobs/.
// The backend opens the URL itself, so it is built from this site's origin: the
// public site origin when deployed; on localhost the backend needs ALLOW_PRIVATE_JOB_URLS=true.
const SAMPLE_JOBS = [
  {
    company: 'Lanternfish Health',
    title: 'AI Engineer',
    path: '/sample-jobs/ai-engineer.html',
  },
  {
    company: 'Copperleaf Freight',
    title: 'Backend Engineer (Python)',
    path: '/sample-jobs/backend-engineer.html',
  },
];

const SAMPLE_RESUME_PATH = '/samples/alex-morgan-resume.pdf';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

const enter = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE } },
};

const swap = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.25, ease: EASE },
};

/** Step rail marker: a numbered ring that fills in with a check once the step is complete. */
function StepMarker({ n, done, active }: { n: number; done: boolean; active: boolean }) {
  return (
    <span
      className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[12px] transition-colors duration-300 ${
        done
          ? 'border-emerald-600 bg-emerald-600 text-canvas'
          : active
          ? 'border-ink bg-surface text-ink'
          : 'border-line bg-canvas text-muted'
      }`}
      aria-hidden="true"
    >
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <motion.span key="done" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
            <Check className="h-4 w-4" strokeWidth={2.5} />
          </motion.span>
        ) : (
          <motion.span key="n" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            0{n}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

function Step({
  n,
  done,
  active,
  last = false,
  children,
}: {
  n: number;
  done: boolean;
  active: boolean;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <motion.li variants={enter} className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 sm:gap-x-5">
      {!last && (
        <span aria-hidden="true" className="absolute left-4 top-8 bottom-0 w-px -translate-x-1/2 bg-line overflow-hidden">
          <motion.span
            className="block h-full w-full bg-emerald-600 origin-top"
            initial={false}
            animate={{ scaleY: done ? 1 : 0 }}
            transition={{ duration: 0.45, ease: EASE }}
          />
        </span>
      )}
      <StepMarker n={n} done={done} active={active} />
      <div className={last ? '' : 'pb-10'}>{children}</div>
    </motion.li>
  );
}

export default function AnalyzeJobPage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const ids = useId();

  // Input states
  const [jobUrl, setJobUrl] = useState('');
  const [urlTouched, setUrlTouched] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Analysis / Loading states
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<JobAgentResponse | null>(null);
  const [traceEvents, setTraceEvents] = useState<TraceEvent[]>([]);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [finalScore, setFinalScore] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlFieldScope, animateUrlField] = useAnimate();

  // Real-time URL validation
  const urlValid = isValidJobUrl(jobUrl);
  const showUrlError = urlTouched && jobUrl.trim().length > 0 && !urlValid;
  const showUrlSuccess = jobUrl.trim().length > 0 && urlValid;
  const activeSample = urlValid ? SAMPLE_JOBS.find((s) => jobUrl.endsWith(s.path)) ?? null : null;

  const handleUrlBlur = () => {
    setUrlTouched(true);
    if (jobUrl.trim() && !urlValid && !reduceMotion) {
      animateUrlField(urlFieldScope.current, { x: [0, -6, 6, -4, 4, 0] }, { duration: 0.35 });
    }
  };

  // Quick fill preset sample job
  const handleSelectSampleJob = (sample: typeof SAMPLE_JOBS[0]) => {
    setJobUrl(`${window.location.origin}${sample.path}`);
    setUrlTouched(true);
  };

  // Quick fill sample resume (a real PDF, see backend/scripts/make_sample_resume.py)
  const handleUseSampleResume = async () => {
    setFileError(null);
    try {
      const response = await fetch(SAMPLE_RESUME_PATH);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      setSelectedFile(new File([blob], 'Alex_Morgan_Resume.pdf', { type: 'application/pdf' }));
    } catch {
      setFileError('Could not load the sample resume. Please upload your own PDF.');
    }
  };

  // Handle File Selection
  const handleFileChange = (file: File | undefined) => {
    setFileError(null);
    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFileError('Only PDF files are supported. Please upload a PDF resume.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setFileError('File size exceeds 10 MB limit. Please select a smaller PDF.');
      return;
    }

    setSelectedFile(file);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    // Lets the same file be chosen again.
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Drag & Drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  // Handle Submit Analysis
  const handleStartAnalysis = async () => {
    if (!urlValid || !selectedFile) return;

    setIsAnalyzing(true);
    setShowDashboard(false);
    setAnalysisError(null);
    setTraceEvents([]);
    setFinalScore(null);
    // Below lg the timeline takes over the screen.
    if (window.matchMedia?.('(max-width: 1023px)').matches) window.scrollTo({ top: 0 });

    let score: unknown = null;
    try {
      const response = await streamJobAgentPipeline(selectedFile, jobUrl, (event) => {
        if (event.node === 'match_resume' && event.status === 'done') score = event.data?.match_score;
        setTraceEvents((events) => [...events, event]);
      });
      setAnalysisResult(response);
      saveApplicationResult(response);
      // Show the final score briefly before the dashboard replaces the page.
      if (typeof score === 'number') {
        setFinalScore(Math.round(score));
        await new Promise((resolve) => setTimeout(resolve, reduceMotion ? 900 : 1600));
      }
      setShowDashboard(true);
    } catch (err) {
      setIsAnalyzing(false);
      setTraceEvents([]);
      setAnalysisError(
        getErrorMessage(err, 'We could not analyze this job posting. Please check the URL and try again.')
      );
    }
  };

  const resetForm = () => {
    setIsAnalyzing(false);
    setShowDashboard(false);
    setAnalysisResult(null);
    setAnalysisError(null);
    setTraceEvents([]);
    setFinalScore(null);
  };

  const canAnalyze = urlValid && selectedFile !== null && !isAnalyzing;

  // Render Dashboard View if completed
  if (showDashboard) {
    return (
      <JobAnalysisDashboard
        data={analysisResult}
        onReset={resetForm}
        onTailorResume={() => router.push('/tailored-resume')}
        onGenerateCoverLetter={() => router.push('/cover-letter')}
      />
    );
  }

  const urlInputId = `${ids}-url`;
  const urlHelpId = `${ids}-url-help`;
  const urlStatusId = `${ids}-url-status`;
  const ctaHelpId = `${ids}-cta-help`;

  return (
    <div className="min-h-screen bg-canvas text-ink font-sans selection:bg-purple-500 selection:text-white pb-24">
      <header className="sticky top-0 z-40 bg-canvas/85 backdrop-blur-md border-b border-line">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 lg:px-8 h-16 flex items-center gap-4">
          <Link
            href="/"
            className={`flex items-center gap-1.5 rounded-md text-[14px] text-muted hover:text-ink transition-colors ${FOCUS_RING}`}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Home</span>
          </Link>
          <span className="h-5 w-px bg-line" aria-hidden="true" />
          <ApplyAiLogo size="sm" withText textClassName="text-ink text-base" />
        </div>
      </header>

      <motion.main
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.05 } } }}
        className="max-w-6xl mx-auto px-5 sm:px-6 lg:px-8 pt-10 lg:pt-16 grid lg:grid-cols-[1.15fr_1fr] gap-10 lg:gap-16 items-start"
      >
        {/* ───────── Left: heading + steps ───────── */}
        <div className="min-w-0">
          <motion.div variants={enter}>
            <p className="text-[13px] text-muted">New application</p>
            <h1 className="mt-3 font-heading font-normal text-[38px] sm:text-5xl lg:text-[56px] leading-[1.05] tracking-[-0.03em]">
              See how you <em className="text-emerald-500">fit</em>
              <br />
              the job.
            </h1>
            <p className="mt-5 text-[16px] sm:text-[17px] text-muted leading-relaxed max-w-lg">
              Add a job link and your resume. The agent checks each requirement against what you&apos;ve actually done,
              then tailors your resume and drafts the cover letter from it.
            </p>
          </motion.div>

          <AnimatePresence mode="wait" initial={false}>
            {!isAnalyzing ? (
              <motion.ol
                key="form"
                initial="hidden"
                animate="show"
                exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}
                variants={{ hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.05 } } }}
                className="mt-12"
              >
                {/* Step 1: job link */}
                <Step n={1} done={urlValid} active={!urlValid}>
                  <label htmlFor={urlInputId} className="block font-heading text-2xl leading-8">
                    Job link
                  </label>
                  <p id={urlHelpId} className="mt-1.5 text-[14px] text-muted leading-relaxed max-w-md">
                    A public posting from a company careers page or a job board like Greenhouse, Lever, Ashby or
                    Workable. Pages behind a login, such as most LinkedIn and Indeed listings, can&apos;t be read.
                  </p>

                  <div ref={urlFieldScope} className="relative mt-4">
                    <input
                      id={urlInputId}
                      type="url"
                      inputMode="url"
                      autoComplete="url"
                      value={jobUrl}
                      onChange={(e) => {
                        setJobUrl(e.target.value);
                        if (!urlTouched) setUrlTouched(true);
                      }}
                      onBlur={handleUrlBlur}
                      placeholder="https://boards.greenhouse.io/company/jobs/123"
                      aria-invalid={showUrlError}
                      aria-describedby={`${urlHelpId} ${urlStatusId}`}
                      className={`w-full bg-surface border rounded-xl pl-4 pr-11 py-3.5 text-[14px] text-ink placeholder:text-muted-2 font-mono transition-colors focus:outline-none focus:ring-2 ${
                        showUrlError
                          ? 'border-red-500 focus:ring-red-500/25'
                          : showUrlSuccess
                          ? 'border-emerald-500 focus:ring-emerald-600/25'
                          : 'border-line hover:border-muted-2 focus:border-emerald-600 focus:ring-emerald-600/25'
                      }`}
                    />
                    <AnimatePresence>
                      {showUrlSuccess && (
                        <motion.svg
                          key="check"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                          className="absolute right-3.5 top-1/2 -mt-2.5 h-5 w-5 text-emerald-600"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          <motion.path
                            d="M5 12.5l4.5 4.5L19 7.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 0.35, ease: EASE }}
                          />
                        </motion.svg>
                      )}
                    </AnimatePresence>
                  </div>

                  <div id={urlStatusId} aria-live="polite" className="min-h-0">
                    <AnimatePresence initial={false}>
                      {showUrlError && (
                        <motion.p
                          key="url-error"
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="mt-2 text-[13px] text-red-700 flex items-center gap-1.5"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Please enter a valid public job posting web address (http/https).</span>
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-[13px] text-muted mr-1">Or try a sample posting:</span>
                    {SAMPLE_JOBS.map((sample) => {
                      const selected = activeSample === sample;
                      return (
                        <button
                          key={sample.company}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => handleSelectSampleJob(sample)}
                          className={`rounded-full border px-3 py-1.5 text-[13px] transition-colors cursor-pointer ${FOCUS_RING} ${
                            selected
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                              : 'border-line bg-surface text-ink hover:border-muted-2'
                          }`}
                        >
                          {sample.company} · {sample.title}
                        </button>
                      );
                    })}
                  </div>
                </Step>

                {/* Step 2: resume */}
                <Step n={2} done={selectedFile !== null} active={urlValid && !selectedFile}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="font-heading font-normal text-2xl leading-8">Resume</h2>
                    <button
                      type="button"
                      onClick={handleUseSampleResume}
                      className={`rounded-md text-[13px] text-ink underline underline-offset-4 decoration-line hover:decoration-ink transition-colors cursor-pointer ${FOCUS_RING}`}
                    >
                      Use the sample resume (Alex Morgan)
                    </button>
                  </div>
                  <p className="mt-1.5 text-[14px] text-muted">Your master resume as a PDF, up to 10 MB.</p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="hidden"
                    aria-label="Resume PDF"
                    data-testid="resume-input"
                  />

                  <div className="mt-4">
                    <AnimatePresence mode="wait" initial={false}>
                      {!selectedFile ? (
                        <motion.button
                          key="dropzone"
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          onDragOver={handleDragOver}
                          onDragLeave={handleDragLeave}
                          onDrop={handleDrop}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1, y: isDragging ? -3 : 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2, ease: EASE }}
                          className={`group w-full rounded-2xl border border-dashed px-6 py-8 text-center transition-[border-color,background-color,box-shadow] duration-200 cursor-pointer ${FOCUS_RING} ${
                            isDragging
                              ? 'border-emerald-600 bg-emerald-50 shadow-brutal-md'
                              : 'border-muted-2 bg-surface/60 hover:border-ink hover:bg-surface'
                          }`}
                        >
                          <span
                            className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
                              isDragging ? 'border-emerald-600 bg-emerald-600 text-canvas' : 'border-line bg-canvas text-ink'
                            }`}
                            aria-hidden="true"
                          >
                            <Upload className="h-5 w-5" />
                          </span>
                          <span className="mt-3 block text-[14px] text-ink">
                            {isDragging ? 'Drop to add your resume' : (
                              <>
                                Drop your PDF here or <span className="underline underline-offset-4 decoration-line group-hover:decoration-ink">browse</span>
                              </>
                            )}
                          </span>
                        </motion.button>
                      ) : (
                        <motion.div
                          key="file"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: -16 }}
                          transition={{ duration: 0.3, ease: EASE }}
                          className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 pl-4 shadow-brutal-xs"
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700" aria-hidden="true">
                            <FileText className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] text-ink">{selectedFile.name}</p>
                            <p className="font-mono text-[12px] text-muted mt-0.5">PDF · {formatFileSize(selectedFile.size)}</p>
                          </div>
                          <motion.button
                            type="button"
                            onClick={handleRemoveFile}
                            aria-label={`Remove ${selectedFile.name}`}
                            whileHover={{ rotate: 90 }}
                            whileTap={{ scale: 0.88 }}
                            transition={{ duration: 0.2, ease: EASE }}
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer ${FOCUS_RING}`}
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </motion.button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <div aria-live="polite">
                    {fileError && (
                      <p className="mt-2 text-[13px] text-red-700 flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{fileError}</span>
                      </p>
                    )}
                  </div>
                </Step>

                {/* Step 3: analyze */}
                <Step n={3} done={false} active={canAnalyze} last>
                  <h2 className="font-heading font-normal text-2xl leading-8">Analyze</h2>

                  <AnimatePresence initial={false}>
                    {analysisError && (
                      <motion.div
                        key="error"
                        role="alert"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="mt-3 rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3"
                      >
                        <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="text-[14px] font-medium text-red-800">Analysis failed</p>
                          <p className="text-[13px] text-red-700 mt-0.5 [overflow-wrap:anywhere]">{analysisError}</p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <motion.button
                    type="button"
                    disabled={!canAnalyze}
                    onClick={handleStartAnalysis}
                    aria-describedby={canAnalyze ? undefined : ctaHelpId}
                    whileTap={canAnalyze ? { scale: 0.98 } : undefined}
                    className={`group mt-4 inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full px-7 py-3.5 text-[15px] font-medium transition-colors duration-300 ${FOCUS_RING} ${
                      canAnalyze
                        ? 'bg-ink text-canvas hover:bg-emerald-700 cursor-pointer'
                        : 'bg-surface-2 text-muted border border-line cursor-not-allowed'
                    }`}
                  >
                    Analyze this job
                    <ArrowRight
                      className={`w-4 h-4 transition-transform duration-300 ${canAnalyze ? 'motion-safe:group-hover:translate-x-1' : ''}`}
                      aria-hidden="true"
                    />
                  </motion.button>
                  {!canAnalyze && (
                    <p id={ctaHelpId} className="mt-2.5 text-[13px] text-muted">
                      {urlValid ? 'Add your resume to continue.' : selectedFile ? 'Add a job link to continue.' : 'Add a job link and your resume to continue.'}
                    </p>
                  )}
                </Step>
              </motion.ol>
            ) : (
              /* Compact summary while the agent runs */
              <motion.div key="summary" {...swap} className="mt-10 rounded-2xl border border-line bg-surface-2/60 p-5" aria-disabled="true">
                <div className="flex items-center gap-2 text-[13px] text-muted">
                  {finalScore === null ? (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none text-purple-700" aria-hidden="true" />
                  ) : (
                    <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  )}
                  <span>{finalScore === null ? 'Analyzing this application' : 'Analysis complete'}</span>
                </div>
                <dl className="mt-4 grid gap-3 text-[14px]">
                  <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3">
                    <dt className="text-muted">Job</dt>
                    <dd className="text-ink [overflow-wrap:anywhere]">
                      {activeSample ? `${activeSample.company} · ${activeSample.title}` : urlValid ? jobHost(jobUrl) : jobUrl}
                    </dd>
                  </div>
                  <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3">
                    <dt className="text-muted">Resume</dt>
                    <dd className="text-ink truncate">{selectedFile?.name}</dd>
                  </div>
                </dl>
                {finalScore === null && (
                  <p className="mt-4 pt-4 border-t border-line text-[13px] text-muted">
                    Keep this tab open while the agent works.
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ───────── Right: preview, then the live timeline ───────── */}
        <motion.aside
          variants={enter}
          aria-label={isAnalyzing ? 'Agent progress' : 'Application preview'}
          className="lg:sticky lg:top-24 min-w-0"
        >
          <div className="bg-surface border border-line rounded-2xl shadow-brutal-lg p-6 sm:p-7">
            <AnimatePresence mode="wait" initial={false}>
              {!isAnalyzing ? (
                <motion.div key="preview" {...swap}>
                  <AnalyzePreview
                    jobUrl={urlValid ? jobUrl : null}
                    sample={activeSample}
                    file={selectedFile}
                  />
                </motion.div>
              ) : (
                <motion.div key="timeline" {...swap}>
                  <AnimatePresence initial={false}>
                    {finalScore !== null && (
                      <motion.div
                        key="score"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, ease: EASE }}
                        className="mb-5 pb-5 border-b border-line-soft"
                      >
                        <ScoreCountUp score={finalScore} />
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <AgentTimeline events={traceEvents} live />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.aside>
      </motion.main>
    </div>
  );
}
