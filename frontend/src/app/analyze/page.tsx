'use client';

import React, { useState, useRef } from 'react';
import { ApplyAiLogo } from '@/components/ApplyAiLogo';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Upload,
  FileText,
  Trash2,
  Check,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Search,
  Target,
  FileCode,
  Globe,
  Briefcase,
  Sparkle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { streamJobAgentPipeline, getErrorMessage } from '@/lib/api';
import { JobAgentResponse, TraceEvent } from '@/types';
import { AgentTimeline } from '@/components/AgentTimeline';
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

export default function AnalyzeJobPage() {
  const router = useRouter();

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

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Real-time URL validation
  const urlValid = isValidJobUrl(jobUrl);
  const showUrlError = urlTouched && jobUrl.trim().length > 0 && !urlValid;
  const showUrlSuccess = jobUrl.trim().length > 0 && urlValid;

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

    try {
      const response = await streamJobAgentPipeline(selectedFile, jobUrl, (event) =>
        setTraceEvents((events) => [...events, event])
      );
      setAnalysisResult(response);
      saveApplicationResult(response);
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

  return (
    <div className="min-h-screen bg-canvas text-ink font-sans selection:bg-purple-500 selection:text-white pb-20">
      {/* Top Application Bar */}
      <header className="sticky top-0 z-40 bg-surface border-b border-line-soft shadow-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Link
              href="/"
              className="flex items-center space-x-1.5 text-muted hover:text-ink transition-colors text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Home</span>
            </Link>

            <span className="text-muted-2">|</span>

            <ApplyAiLogo size="sm" withText textClassName="text-ink text-base" />

          </div>

          <div className="flex items-center space-x-3">
          </div>
        </div>
      </header>

      {/* Main Workspace Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        <AnimatePresence mode="wait">
          {!isAnalyzing ? (
            /* FORM INPUT STATE */
            <motion.div
              key="form-view"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
              className="space-y-8"
            >
              {/* Header Title */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-line-soft pb-5">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
                    Analyze Job Posting
                  </h1>
                  <p className="text-xs sm:text-sm text-muted font-normal mt-0.5">
                    Paste a target job posting URL and upload your resume to generate a full match analysis.
                  </p>
                </div>
              </div>

              {/* Form Inputs Container */}
              <div className="space-y-6">
                {/* Job URL Section */}
                <div className="bg-surface border border-line-soft rounded-2xl p-6 shadow-brutal-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-line-soft pb-3">
                    <label className="text-xs font-semibold text-ink flex items-center gap-2">
                      <Globe className="w-4 h-4 text-purple-600" />
                      <span>1. Target Job Posting URL</span>
                    </label>
                    <span className="text-[11px] text-muted-2 font-semibold">LinkedIn, Indeed, Careers Page</span>
                  </div>

                  <div className="relative">
                    <input
                      type="url"
                      value={jobUrl}
                      onChange={(e) => {
                        setJobUrl(e.target.value);
                        if (!urlTouched) setUrlTouched(true);
                      }}
                      onBlur={() => setUrlTouched(true)}
                      placeholder="https://careers.company.com/jobs/senior-developer..."
                      className={`w-full bg-canvas border ${
                        showUrlError
                          ? 'border-red-400 focus:ring-2 focus:ring-red-400/20'
                          : showUrlSuccess
                          ? 'border-emerald-400 focus:ring-2 focus:ring-emerald-400/20'
                          : 'border-line-soft hover:border-line focus:border-purple-600'
                      } rounded-xl px-4 py-3 text-xs text-ink placeholder-muted-2 focus:outline-none transition-all font-mono`}
                    />

                    {showUrlSuccess && (
                      <div className="absolute right-3.5 top-3 w-5 h-5 rounded-full bg-emerald-50 border border-emerald-300 flex items-center justify-center">
                        <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                      </div>
                    )}
                  </div>

                  {showUrlSuccess && (
                    <p className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Valid job posting URL detected</span>
                    </p>
                  )}

                  {showUrlError && (
                    <p className="text-xs text-red-600 font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                      <span>Please enter a valid public job posting web address (http/https).</span>
                    </p>
                  )}

                  {/* Quick-Fill Preset Pills */}
                  <div className="pt-2">
                    <p className="text-[11px] font-semibold text-muted-2 mb-2">
                      Or test with a sample job link:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {SAMPLE_JOBS.map((sample) => (
                        <button
                          key={sample.company}
                          type="button"
                          onClick={() => handleSelectSampleJob(sample)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center space-x-1.5 cursor-pointer ${
                            jobUrl.endsWith(sample.path)
                              ? 'bg-purple-50 border-purple-300 text-purple-700 font-semibold shadow-xs'
                              : 'bg-canvas hover:bg-surface-2 border-line-soft text-ink'
                          }`}
                        >
                          
                          <span>{sample.company} — {sample.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Resume Upload Section */}
                <div className="bg-surface border border-line-soft rounded-2xl p-6 shadow-brutal-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-line-soft pb-3">
                    <label className="text-xs font-semibold text-ink flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-purple-600" />
                      <span>2. Master PDF Resume</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleUseSampleResume}
                      className="text-xs font-semibold text-purple-700 hover:text-purple-800 underline flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkle className="w-3.5 h-3.5 text-purple-600" />
                      <span>Use sample resume (Alex Morgan)</span>
                    </button>
                  </div>

                  {!selectedFile ? (
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-300 ${
                        isDragging
                          ? 'border-purple-500 bg-purple-50 scale-[1.01]'
                          : 'border-line-soft hover:border-purple-400 bg-canvas/50 hover:bg-canvas'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={(e) => handleFileChange(e.target.files?.[0])}
                        className="hidden"
                      />

                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="w-12 h-12 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-600 shadow-xs">
                          <Upload className="w-6 h-6" />
                        </div>

                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-ink">
                            Drop your PDF resume here <span className="text-muted font-normal">or click to browse</span>
                          </p>
                          <p className="text-[11px] text-muted-2 font-normal">
                            Supports standard PDF files up to 10 MB
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* AFTER UPLOAD FILE CARD */
                    <div className="bg-purple-50/50 border border-purple-200 rounded-xl p-4 flex items-center justify-between">
                      <div className="flex items-center space-x-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-purple-600 flex items-center justify-center text-white shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink truncate">
                            {selectedFile.name}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 mt-0.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                            <span>PDF Resume Loaded • {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedFile(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-muted hover:text-red-600 hover:bg-red-50 transition-colors flex items-center space-x-1 shrink-0 ml-3 border border-line-soft cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  )}

                  {fileError && (
                    <p className="text-xs text-red-600 font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                      <span>{fileError}</span>
                    </p>
                  )}
                </div>

                {/* Analysis Error Banner */}
                {analysisError && (
                  <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-red-700">Analysis failed</p>
                      <p className="text-xs text-red-600 mt-0.5">{analysisError}</p>
                    </div>
                  </div>
                )}

                {/* Main Action CTA Button */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={!canAnalyze}
                    onClick={handleStartAnalysis}
                    className={`w-full py-3.5 px-6 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center space-x-2 transition-all duration-300 shadow-brutal-sm ${
                      canAnalyze
                        ? 'bg-ink hover:bg-emerald-700 text-canvas hover:-translate-y-0.5 cursor-pointer'
                        : 'bg-line-soft text-muted-2 border border-line-soft cursor-not-allowed'
                    }`}
                  >
                    <span>Start AI Job Analysis</span>
                    <ArrowRight className="w-4 h-4 ml-1" />
                  </button>
                </div>
              </div>

              {/* Features Grid */}
              <div className="pt-4 border-t border-line-soft space-y-3">
                <p className="text-xs font-semibold text-muted-2">
                  Included in this Analysis
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-surface border border-line-soft space-y-1.5 shadow-xs">
                    <div className="flex items-center space-x-1.5 text-purple-700 font-semibold text-xs">
                      <Target className="w-4 h-4" />
                      <span>ATS Match Score</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed font-normal">
                      Calculates skill overlap, similarity metrics, and missing requirements.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-surface border border-line-soft space-y-1.5 shadow-xs">
                    <div className="flex items-center space-x-1.5 text-purple-700 font-semibold text-xs">
                      <Search className="w-4 h-4" />
                      <span>Keyword Gap Finder</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed font-normal">
                      Identifies missing resume keywords to bypass automated screening filters.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-surface border border-line-soft space-y-1.5 shadow-xs">
                    <div className="flex items-center space-x-1.5 text-purple-700 font-semibold text-xs">
                      <FileCode className="w-4 h-4" />
                      <span>Tailored Package</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed font-normal">
                      Generates a tailored resume bullet set and custom role cover letter.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            /* PROGRESS MONITOR */
            <motion.div
              key="loading-view"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.35 }}
              className="max-w-2xl mx-auto py-6 space-y-6"
            >
              <div className="text-center space-y-1">
                <h2 className="text-xl sm:text-2xl font-medium text-ink tracking-tight">
                  Analyzing your application
                </h2>
                <p className="text-xs text-muted">
                  Live progress from the agent. Each step appears as it runs.
                </p>
              </div>

              <div className="bg-surface border border-line-soft rounded-2xl p-4 sm:p-6 shadow-brutal-md">
                <AgentTimeline events={traceEvents} live />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
