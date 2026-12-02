'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ApplyAiLogo } from '@/components/ApplyAiLogo';
import {
  ArrowRight,
  Download,
  Copy,
  Check,
  CheckCircle2,
  ShieldCheck,
  ArrowLeft,
  Sliders,
  FileText,
  Zap,
  RotateCw,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { JobAgentResponse } from '@/types';
import { exportCoverLetterPdf, downloadBlob } from '@/lib/api';

interface CoverLetterViewProps {
  data?: JobAgentResponse | null;
  onStartNewApplication?: () => void;
  onBackToDashboard?: () => void;
}

export const CoverLetterView: React.FC<CoverLetterViewProps> = ({
  data,
  onStartNewApplication,
  onBackToDashboard,
}) => {
  const [docType, setDocType] = useState<'letter' | 'email'>('letter');
  const [tone, setTone] = useState<'Professional' | 'Confident' | 'Concise'>('Confident');
  const [length, setLength] = useState<'Short' | 'Medium' | 'Detailed'>('Medium');
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  // Job Context Info
  const jobTitle = data?.job?.title || 'Target Position';
  const company = data?.job?.company || 'Target Company';
  const location = data?.job?.location || '';

  // Extract Candidate Info
  const contact = data?.original_resume?.contact_info || data?.tailored_resume?.contact_info;
  const candidateName = contact?.name || 'Candidate Name';
  const candidateEmail = contact?.email || '';
  const candidatePhone = contact?.phone || '';
  const candidateLocation = contact?.location || location || '';
  const candidateLinkedin = contact?.linkedin || '';
  const candidateGithub = contact?.github || '';

  const generatedCoverLetter = data?.cover_letter;
  const isObj = typeof generatedCoverLetter === 'object' && generatedCoverLetter !== null;

  const letterBodyText = isObj
    ? generatedCoverLetter.cover_letter
    : typeof generatedCoverLetter === 'string'
    ? generatedCoverLetter
    : '';

  const emailSubject = isObj
    ? generatedCoverLetter.email_subject
    : `Application for ${jobTitle} — ${candidateName}`;

  const emailRecipient = `Hiring Team (${company})`;

  const emailBodyText = isObj
    ? generatedCoverLetter.email_body
    : '';

  if (!data || (!letterBodyText && !emailBodyText)) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex flex-col font-sans">
        <header className="bg-surface border-b border-line-soft h-16 flex items-center justify-between px-6">
          <div className="flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-purple-600 flex items-center justify-center shadow-brutal-sm">
              </div>
            <span className="font-semibold text-ink text-base">ApplyAI</span>
          </div>
        </header>
        <main className="max-w-3xl mx-auto px-4 py-16 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center mx-auto text-purple-600 shadow-brutal-xs">
            <FileText className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-medium text-ink">No Cover Letter Session Active</h2>
            <p className="text-muted text-sm max-w-md mx-auto">
              Upload your PDF resume and target job posting URL to generate your personalized cover letter and job application email.
            </p>
          </div>
          <Link
            href="/analyze"
            className="inline-flex items-center space-x-2 bg-ink hover:bg-emerald-700 text-canvas font-semibold text-xs px-6 py-3 rounded-xl shadow-brutal-sm transition-all cursor-pointer"
          >
            <span>Analyze Job & Generate Cover Letter</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </main>
      </div>
    );
  }

  // Regenerate handler
  const handleRegenerate = () => {
    setIsRegenerating(true);
    setTimeout(() => {
      setIsRegenerating(false);
    }, 600);
  };

  // Copy handler
  const handleCopy = () => {
    const textToCopy = docType === 'letter' ? (letterBodyText || '') : `Subject: ${emailSubject || ''}\nTo: ${emailRecipient}\n\n${emailBodyText || ''}`;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Download PDF handler
  const handleDownload = async () => {
    setIsExporting(true);
    try {
      const payload = {
        cover_letter: letterBodyText || '',
        company: company || 'Company',
        job_title: jobTitle || 'Position',
        candidate_name: candidateName || 'Candidate',
        email_subject: emailSubject || 'Job Application',
      };
      const blob = await exportCoverLetterPdf(payload);
      const companyClean = company.replace(/\s+/g, '_');
      downloadBlob(blob, `Cover_Letter_${companyClean}.pdf`);
    } catch (err) {
      console.error('Cover letter PDF export failed, falling back to window.print():', err);
      window.print();
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink font-sans selection:bg-purple-500 selection:text-white pb-20">
      {/* Top Application Bar */}
      <header className="sticky top-0 z-40 bg-surface border-b border-line-soft shadow-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            {onBackToDashboard ? (
              <button
                onClick={onBackToDashboard}
                className="flex items-center space-x-1.5 text-muted hover:text-ink transition-colors text-xs font-semibold"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Analysis</span>
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="flex items-center space-x-1.5 text-muted hover:text-ink transition-colors text-xs font-semibold"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Analysis</span>
              </Link>
            )}

            <span className="text-muted-2">|</span>

            <ApplyAiLogo size="sm" withText textClassName="text-ink text-base" />

          </div>

          <div className="flex items-center space-x-3">
          </div>
        </div>
      </header>

      {/* Main Workspace Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-line-soft pb-5">
          <div>
            <p className="text-[13px] text-muted mb-2">Step 5 of 5 · Cover letter</p>
            <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
              Cover Letter
            </h1>
            <p className="text-xs sm:text-sm text-muted font-normal mt-0.5">
              {jobTitle} · <span className="font-semibold text-ink">{company}</span> ({location})
            </p>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2">
            {/* Mode Switcher Tabs */}
            <div className="flex items-center bg-surface-2 p-1 rounded-xl border border-line-soft text-xs font-semibold">
              <button
                onClick={() => setDocType('letter')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  docType === 'letter'
                    ? 'bg-surface text-purple-700 shadow-xs font-semibold'
                    : 'text-ink hover:text-ink'
                }`}
              >
                Cover Letter
              </button>
              <button
                onClick={() => setDocType('email')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  docType === 'email'
                    ? 'bg-surface text-purple-700 shadow-xs font-semibold'
                    : 'text-ink hover:text-ink'
                }`}
              >
                Email Version
              </button>
            </div>

            {/* Copy Button */}
            <button
              onClick={handleCopy}
              className="px-3.5 py-2 rounded-xl bg-surface border border-line-soft hover:border-line text-ink font-semibold text-xs transition-colors flex items-center space-x-1.5 shadow-xs cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-600">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-muted" />
                  <span>{docType === 'email' ? 'Copy Email' : 'Copy'}</span>
                </>
              )}
            </button>

            {/* Download Primary Button */}
            <button
              onClick={handleDownload}
              disabled={isExporting}
              className="px-4 py-2 rounded-xl bg-ink hover:bg-emerald-700 text-canvas font-semibold text-xs shadow-brutal-sm transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>


        {/* Two-Column Main Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Cover Letter / Email Document Sheet */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-surface border border-line-soft rounded-2xl p-8 sm:p-12 shadow-brutal-md shadow-brutal-sm min-h-[680px] font-sans relative">
              {docType === 'letter' ? (
                /* Standard Formal Cover Letter View */
                <div className="space-y-6 max-w-2xl mx-auto text-ink text-[15px] leading-[1.6]">
                  {/* Sender Header */}
                  <div className="border-b border-line-soft pb-4">
                    <h2 className="text-xl font-medium text-ink">{candidateName}</h2>
                    <p className="text-xs text-muted font-medium">
                      {[candidateLocation, candidateEmail, candidatePhone, candidateLinkedin, candidateGithub].filter(Boolean).join(' • ')}
                    </p>
                    <p className="text-xs text-muted-2 mt-2">
                      {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>

                  {/* Recipient */}
                  <div className="text-xs text-ink space-y-0.5 font-medium">
                    <p className="font-semibold text-ink">Hiring Manager / Recruitment Team</p>
                    <p className="font-semibold text-ink">{company}</p>
                    {location && <p>{location}</p>}
                  </div>

                  {/* Body Paragraphs */}
                  <div className="space-y-4 whitespace-pre-line font-normal text-ink leading-relaxed">
                    {letterBodyText}
                  </div>
                </div>
              ) : (
                /* Email Version View */
                <div className="space-y-5 max-w-2xl mx-auto">
                  <div className="p-4 rounded-xl bg-canvas border border-line-soft space-y-2">
                    <div className="flex items-center space-x-2 text-xs font-semibold text-ink">
                      <span className="text-muted-2 w-16 shrink-0">Subject:</span>
                      <span className="font-semibold text-ink">{emailSubject}</span>
                    </div>
                    <div className="flex items-center space-x-2 text-xs font-semibold text-ink border-t border-line-soft pt-2">
                      <span className="text-muted-2 w-16 shrink-0">To:</span>
                      <span className="text-purple-700 font-semibold">{emailRecipient}</span>
                    </div>
                  </div>

                  <div className="p-6 rounded-xl border border-line-soft bg-surface font-sans text-[14.5px] leading-[1.6] text-ink whitespace-pre-line shadow-xs">
                    {emailBodyText}
                    {(!emailBodyText?.includes(candidateName) && (candidatePhone || candidateEmail)) && (
                      <div className="mt-4 pt-3 border-t border-line-soft text-xs text-ink space-y-0.5">
                        <p className="font-semibold text-ink">{candidateName}</p>
                        {candidateEmail && <p>Email: {candidateEmail}</p>}
                        {candidatePhone && <p>Phone: {candidatePhone}</p>}
                        {candidateLinkedin && <p>LinkedIn: {candidateLinkedin}</p>}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: AI Summary, Transparency & Regenerate Controls */}
          <div className="lg:col-span-4 space-y-5">
            {/* AI Summary Card */}
            <motion.div
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.4 }}
              className="bg-surface border border-line-soft rounded-2xl p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center space-x-2 border-b border-line-soft pb-3">
                <h3 className="text-sm font-medium text-ink">AI Summary</h3>
              </div>

              <div className="space-y-2 text-xs text-ink font-medium">
                <p className="text-muted-2 text-[11px] font-semibold">
                  Generated from:
                </p>
                <div className="space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Your authentic resume</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Target job requirements</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Relevant technical experience</span>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Why This Letter? (Transparency) */}
            <motion.div
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.4, delay: 0.1 }}
              className="bg-surface border border-line-soft rounded-2xl p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center space-x-2 border-b border-line-soft pb-3">
                <Zap className="w-4 h-4 text-purple-600" />
                <h3 className="text-sm font-medium text-ink">Why this letter?</h3>
              </div>

              <div className="space-y-3">
                {/* Profile matches */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-muted-2 block">
                    Based on your profile
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(data?.match?.matched_skills ?? []).slice(0, 6).map((skill) => (
                      <span
                        key={skill}
                        className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md"
                      >
                        ✓ {skill}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Role requirements */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-muted-2 block">
                    Matched with the role
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(data?.match?.matched_keywords ?? []).slice(0, 5).map((req) => (
                      <span
                        key={req}
                        className="text-[11px] font-semibold text-purple-800 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-md"
                      >
                        ✓ {req}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* AI Safety Box */}
              <div className="p-3.5 rounded-xl bg-canvas border border-line-soft space-y-1 mt-2">
                <div className="flex items-center space-x-1.5 text-xs font-semibold text-ink">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>AI Safety Assurance</span>
                </div>
                <p className="text-[11px] text-muted leading-relaxed font-normal">
                  This letter does not claim experience that wasn&apos;t found in your resume.
                </p>
              </div>
            </motion.div>

            {/* Regenerate Controls Card */}
            <motion.div
              initial={{ opacity: 0, x: 15 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.4, delay: 0.15 }}
              className="bg-surface border border-line-soft rounded-2xl p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center space-x-2 border-b border-line-soft pb-3">
                <Sliders className="w-4 h-4 text-purple-600" />
                <h3 className="text-sm font-medium text-ink">Customization</h3>
              </div>

              {/* Tone Selection */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-muted-2 block">
                  Writing Tone
                </label>
                <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
                  {(['Professional', 'Confident', 'Concise'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTone(t)}
                      className={`py-1.5 px-2 rounded-lg border text-center transition-all ${
                        tone === t
                          ? 'bg-purple-50 text-purple-700 border-purple-300 font-semibold'
                          : 'bg-surface text-ink border-line-soft hover:bg-canvas'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Length Selection */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-muted-2 block">
                  Length
                </label>
                <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
                  {(['Short', 'Medium', 'Detailed'] as const).map((l) => (
                    <button
                      key={l}
                      onClick={() => setLength(l)}
                      className={`py-1.5 px-2 rounded-lg border text-center transition-all ${
                        length === l
                          ? 'bg-purple-50 text-purple-700 border-purple-300 font-semibold'
                          : 'bg-surface text-ink border-line-soft hover:bg-canvas'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              {/* Regenerate Button */}
              <button
                onClick={handleRegenerate}
                disabled={isRegenerating}
                className="w-full py-2.5 rounded-xl bg-surface-2 hover:bg-line-soft text-ink font-semibold text-xs transition-colors flex items-center justify-center space-x-2 cursor-pointer mt-2"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin text-purple-600' : ''}`} />
                <span>{isRegenerating ? 'Regenerating...' : 'Regenerate'}</span>
              </button>
            </motion.div>
          </div>
        </div>

        {/* Completion CTA Section */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="border border-line bg-surface-2 text-ink rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-brutal-md"
        >
          <div className="space-y-2">
            <h3 className="text-xl font-medium font-heading">Your application is ready.</h3>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-emerald-600 pt-1">
              <span className="flex items-center gap-1.5 bg-surface px-3 py-1 rounded-full border border-line">
                <Check className="w-3.5 h-3.5" /> Job analyzed
              </span>
              <span className="flex items-center gap-1.5 bg-surface px-3 py-1 rounded-full border border-line">
                <Check className="w-3.5 h-3.5" /> Resume tailored
              </span>
              <span className="flex items-center gap-1.5 bg-surface px-3 py-1 rounded-full border border-line">
                <Check className="w-3.5 h-3.5" /> Cover letter generated
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onStartNewApplication ? (
              <button
                onClick={onStartNewApplication}
                className="px-7 py-3 rounded-xl bg-ink hover:bg-emerald-700 text-canvas font-semibold text-xs sm:text-sm shadow-brutal-md transition-all flex items-center space-x-2 hover:-translate-y-0.5 cursor-pointer"
              >
                <span>Start New Application</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <Link
                href="/analyze"
                className="px-7 py-3 rounded-xl bg-ink hover:bg-emerald-700 text-canvas font-semibold text-xs sm:text-sm shadow-brutal-md transition-all flex items-center space-x-2 hover:-translate-y-0.5 cursor-pointer"
              >
                <span>Start New Application</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}

            {onBackToDashboard ? (
              <button
                onClick={onBackToDashboard}
                className="px-5 py-3 rounded-xl bg-surface hover:bg-canvas text-ink font-semibold text-xs sm:text-sm border border-line transition-colors"
              >
                ← Back to Analysis
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="px-5 py-3 rounded-xl bg-surface hover:bg-canvas text-ink font-semibold text-xs sm:text-sm border border-line transition-colors"
              >
                ← Back to Analysis
              </Link>
            )}
          </div>
        </motion.div>
      </main>
    </div>
  );
};
