'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ApplyAiLogo } from '@/components/ApplyAiLogo';
import { Navbar } from '@/components/Navbar';
import { JobAgentTab } from '@/components/tabs/JobAgentTab';
import { ResumeAnalyzerTab } from '@/components/tabs/ResumeAnalyzerTab';
import { JobMatcherTab } from '@/components/tabs/JobMatcherTab';
import { ResumeTailorTab } from '@/components/tabs/ResumeTailorTab';
import { CoverLetterTab } from '@/components/tabs/CoverLetterTab';
import { ActiveTab } from '@/types';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { motion, AnimatePresence, animate, useInView, useScroll, useTransform, MotionValue } from 'framer-motion';

const reveal = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-80px' },
  transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const },
};

const para = {
  hidden: { opacity: 0, y: 10, filter: 'blur(4px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const } },
};

const SKILLS = [
  { skill: 'React / Next.js', score: 95 },
  { skill: 'TypeScript', score: 88 },
  { skill: 'System design', score: 45 },
  { skill: 'GraphQL', score: 30 },
  { skill: 'CI/CD', score: 20 },
];

const barColor = (s: number) => (s >= 75 ? 'bg-emerald-500' : s >= 40 ? 'bg-amber-500' : 'bg-red-500');

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] text-muted">{children}</p>;
}

const EASE = [0.22, 1, 0.36, 1] as const;

/** Highlighter sweep: the mark's background grows left to right when scrolled into view. */
function Mark({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.mark
      className="text-ink rounded-[3px] px-0.5 bg-no-repeat bg-[linear-gradient(var(--color-lime-300),var(--color-lime-300))] bg-transparent"
      initial={{ backgroundSize: '0% 100%' }}
      whileInView={{ backgroundSize: '100% 100%' }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.7, delay: 0.3 + delay, ease: EASE }}
    >
      {children}
    </motion.mark>
  );
}

/** One headline line that slides up from behind a mask. */
function Line({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
      <motion.span
        className="block"
        initial={{ y: '105%' }}
        animate={{ y: 0 }}
        transition={{ duration: 0.9, delay, ease: EASE }}
      >
        {children}
      </motion.span>
    </span>
  );
}

function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, to, {
      duration: 1.4,
      delay,
      ease: EASE,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = String(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [inView, to, delay]);
  return <span ref={ref}>0</span>;
}

/** Statement whose words brighten one by one as it scrolls through the viewport. */
function ScrollWord({ children, progress, range }: { children: React.ReactNode; progress: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(progress, range, [0.18, 1]);
  return <motion.span style={{ opacity }}>{children}</motion.span>;
}

function ScrollStatement() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.45'] });
  const words: { w: string; em?: boolean }[] = [
    ...'We don\u2019t invent experience. We find the best way to say what you'.split(' ').map((w) => ({ w })),
    { w: 'already', em: true },
    { w: 'know.', em: true },
  ];
  return (
    <p ref={ref} className="mt-6 font-heading font-normal text-3xl sm:text-4xl lg:text-[52px] leading-[1.12] tracking-[-0.025em] max-w-4xl">
      {words.map(({ w, em }, i) => (
        <React.Fragment key={i}>
          <ScrollWord progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]}>
            {em ? <em className="text-emerald-500">{w}</em> : w}
          </ScrollWord>{' '}
        </React.Fragment>
      ))}
    </p>
  );
}

function Arrow() {
  return <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />;
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('job-agent');
  const [showToolSection, setShowToolSection] = useState(false);

  const handleOpenTool = (tabName: ActiveTab = 'job-agent') => {
    setActiveTab(tabName);
    setShowToolSection(true);
    setTimeout(() => {
      document.getElementById('ai-agent-tools')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  };

  const { scrollY } = useScroll();
  const cardY = useTransform(scrollY, [0, 700], [0, -60]);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col font-sans">
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} onOpenApp={() => setShowToolSection(true)} />

      {/* ───────── Hero ───────── */}
      <section className="max-w-6xl w-full mx-auto px-6 lg:px-8 pt-20 pb-24 lg:pt-28 grid lg:grid-cols-[1.1fr_1fr] gap-16 items-center">
        <div>
          <h1 className="font-heading font-normal text-[44px] sm:text-6xl lg:text-[64px] leading-[1.04] tracking-[-0.035em]">
            <Line>Every application,</Line>
            <Line delay={0.12}>
              <em className="text-emerald-500">fitted</em> to the job.
            </Line>
          </h1>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.45, ease: EASE }}>
          <p className="mt-7 text-lg text-muted leading-relaxed max-w-md">
            Paste a job link and upload your resume. ApplyAI shows how well you match, rewrites your resume
            around the role, and drafts the cover letter, using only what you&apos;ve actually done.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-6">
            <a
              href="/analyze"
              className="group inline-flex items-center gap-2 rounded-full bg-ink text-canvas px-6 py-3.5 text-[15px] font-medium hover:bg-emerald-700 transition-colors"
            >
              Analyze a job <Arrow />
            </a>
            <a href="#how-it-works" className="text-[15px] text-ink underline underline-offset-4 decoration-line hover:decoration-ink transition-colors">
              See how it works
            </a>
          </div>
          </motion.div>
        </div>

        {/* Match report preview */}
        <motion.div style={{ y: cardY }}>
        <motion.div
          initial={{ opacity: 0, y: 32, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1, delay: 0.25, ease: EASE }}
          whileHover={{ y: -4 }}
          className="bg-surface border border-line rounded-2xl shadow-brutal-lg hover:shadow-[0_4px_8px_rgb(60_45_30/0.05),0_36px_64px_-16px_rgb(60_45_30/0.22)] transition-shadow duration-500 p-7"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[13px] text-muted">Nimbus Cloud · Mountain View</p>
              <p className="font-heading text-xl mt-0.5">Senior Frontend Engineer</p>
            </div>
            <div className="text-right">
              <p className="font-heading text-4xl leading-none text-amber-600"><CountUp to={58} delay={0.6} /><span className="text-xl">%</span></p>
              <p className="text-[12px] text-muted mt-1">match</p>
            </div>
          </div>

          <div className="mt-7 space-y-3.5">
            {SKILLS.map(({ skill, score }, i) => (
              <div key={skill} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 text-[13px]">
                <span className="text-ink">{skill}</span>
                <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                  <motion.div
                    className={`h-full rounded-full ${barColor(score)}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${score}%` }}
                    transition={{ duration: 1.1, delay: 0.7 + i * 0.09, ease: EASE }}
                  />
                </div>
                <span className="text-muted font-mono text-[12px] text-right">{score}</span>
              </div>
            ))}
          </div>

          <div className="mt-7 pt-5 border-t border-line-soft">
            <p className="text-[12px] text-muted mb-2.5">Missing from your resume</p>
            <div className="flex flex-wrap gap-1.5">
              {['GraphQL', 'CI/CD', 'System design', 'Kubernetes', 'gRPC'].map((t, i) => (
                <motion.span
                  key={t}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 1.3 + i * 0.06, ease: EASE }}
                  className="text-[12px] text-red-700 bg-red-50 border border-red-100 px-2 py-0.5 rounded-md"
                >
                  {t}
                </motion.span>
              ))}
            </div>
          </div>
        </motion.div>
        </motion.div>
      </section>

      {/* ───────── How it works ───────── */}
      <section id="how-it-works" className="border-t border-line">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-24">
          <motion.div {...reveal} className="max-w-2xl">
            <SectionLabel>How it works</SectionLabel>
            <h2 className="mt-4 font-heading font-normal text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.1]">
              Three steps, about two minutes.
            </h2>
          </motion.div>

          <div className="relative mt-16 grid md:grid-cols-3">
            <motion.div
              aria-hidden
              className="absolute inset-x-0 top-0 h-px bg-line origin-left"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 1.2, ease: EASE }}
            />
            {[
              { title: 'Upload your resume', desc: 'A PDF is enough. We read your experience, skills and projects as written.', tab: 'resume-analyzer' as ActiveTab },
              { title: 'Paste the job link', desc: 'Any public posting. We pull out the title, requirements and must-have skills.', tab: 'job-agent' as ActiveTab },
              { title: 'Review and send', desc: 'Get a match report, a tailored resume and a cover letter you can edit before exporting.', tab: 'job-agent' as ActiveTab },
            ].map((s, i) => (
              <motion.button
                key={s.title}
                {...reveal}
                transition={{ ...reveal.transition, delay: 0.3 + i * 0.12 }}
                onClick={() => handleOpenTool(s.tab)}
                className="group flex flex-col items-start text-left pt-8 pb-4 md:pr-10 md:[&:nth-child(n+3)]:pl-10 md:[&:nth-child(n+3)]:border-l border-line"
              >
                <span className="font-mono text-[13px] text-muted-2">0{i + 1}</span>
                <h3 className="mt-6 font-heading text-2xl">{s.title}</h3>
                <p className="mt-3 text-[15px] text-muted leading-relaxed">{s.desc}</p>
                <span className="mt-6 inline-flex items-center gap-1 text-[14px] text-ink opacity-60 group-hover:opacity-100 transition-opacity">
                  Open <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Tailored resume ───────── */}
      <section id="features" className="bg-surface border-y border-line">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-24 grid lg:grid-cols-2 gap-16 items-center">
          <motion.div {...reveal}>
            <SectionLabel>Tailored resume</SectionLabel>
            <h2 className="mt-4 font-heading font-normal text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.1]">
              Your resume, reordered for <em>this</em> role.
            </h2>
            <p className="mt-6 text-[17px] text-muted leading-relaxed max-w-md">
              Relevant experience moves up, the job&apos;s own vocabulary gets used where it&apos;s true, and nothing
              is invented. Every change is highlighted so you can check it.
            </p>
            <button onClick={() => handleOpenTool('resume-tailor')} className="group mt-8 inline-flex items-center gap-2 text-[15px] underline underline-offset-4 decoration-line hover:decoration-ink">
              Tailor your resume <Arrow />
            </button>
          </motion.div>

          <motion.div {...reveal} transition={{ ...reveal.transition, delay: 0.1 }} className="bg-canvas border border-line rounded-2xl p-8 shadow-brutal-md">
            <div className="flex items-baseline justify-between border-b border-line pb-4">
              <div>
                <p className="font-heading text-2xl">Alex Johnson</p>
                <p className="text-[13px] text-muted mt-0.5">Senior Frontend Engineer · San Francisco</p>
              </div>
              <span className="text-[12px] text-emerald-600">12 changes</span>
            </div>
            <div className="mt-5 space-y-5 text-[13px] leading-relaxed text-muted">
              <div>
                <p className="text-[11px] tracking-[0.12em] uppercase text-muted-2 mb-1.5">Summary</p>
                <p>
                  Frontend engineer with <Mark>6+ years</Mark> building web applications in{' '}
                  <Mark delay={0.15}>React, Next.js and TypeScript</Mark>. Led performance work and cross-team component libraries.
                </p>
              </div>
              <div>
                <p className="text-[11px] tracking-[0.12em] uppercase text-muted-2 mb-1.5">Skills</p>
                <p className="text-ink">
                  React · Next.js · TypeScript · Node.js · <Mark delay={0.3}>GraphQL</Mark> · Tailwind CSS · <Mark delay={0.4}>CI/CD</Mark>
                </p>
              </div>
              <div>
                <p className="text-[11px] tracking-[0.12em] uppercase text-muted-2 mb-1.5">Experience</p>
                <p>
                  Led the migration to <Mark delay={0.55}>Next.js 14</Mark>, cutting page load time by 40% and improving Core Web Vitals.
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ───────── Cover letter ───────── */}
      <section>
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-24 grid lg:grid-cols-2 gap-16 items-center">
          <motion.div {...reveal} className="order-2 lg:order-1 bg-surface border border-line rounded-2xl p-8 lg:p-10 shadow-brutal-md">
            <motion.div
              className="font-heading text-[15px] leading-[1.75] text-ink/85 space-y-4 [&>p]:will-change-transform"
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              variants={{ show: { transition: { staggerChildren: 0.18, delayChildren: 0.2 } } }}
            >
              <motion.p variants={para}>Dear Hiring Manager,</motion.p>
              <motion.p variants={para}>
                I&apos;m applying for the Senior Frontend Engineer role at Nimbus Cloud. For six years I&apos;ve built
                production React and TypeScript applications, most recently leading our move to Next.js, which cut
                page load time by 40%.
              </motion.p>
              <motion.p variants={para}>
                Your focus on fast, accessible interfaces at scale is the work I most enjoy, and I&apos;d welcome the
                chance to talk about how I can help your team.
              </motion.p>
              <motion.p variants={para}>
                Best regards,
                <br />
                Alex Johnson
              </motion.p>
            </motion.div>
          </motion.div>

          <motion.div {...reveal} transition={{ ...reveal.transition, delay: 0.1 }} className="order-1 lg:order-2">
            <SectionLabel>Cover letter</SectionLabel>
            <h2 className="mt-4 font-heading font-normal text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.1]">
              A first draft that already sounds like you.
            </h2>
            <p className="mt-6 text-[17px] text-muted leading-relaxed max-w-md">
              Written from the posting and your real achievements, short enough to be read, and easy to edit before
              you export it as a PDF.
            </p>
            <button onClick={() => handleOpenTool('cover-letter')} className="group mt-8 inline-flex items-center gap-2 text-[15px] underline underline-offset-4 decoration-line hover:decoration-ink">
              Write a cover letter <Arrow />
            </button>
          </motion.div>
        </div>
      </section>

      {/* ───────── Principles ───────── */}
      <section className="border-t border-line">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-24">
          <motion.div {...reveal}>
            <SectionLabel>Our rule</SectionLabel>
            <ScrollStatement />
          </motion.div>
          <div className="mt-16 grid sm:grid-cols-3 gap-10 border-t border-line pt-10">
            {[
              { title: 'Grounded', desc: 'Every line in a tailored resume traces back to your original document.' },
              { title: 'Private', desc: 'Your resume isn’t shared and isn’t used to train models.' },
              { title: 'Visible', desc: 'Each change and added keyword is marked, so nothing slips past you.' },
            ].map((p, i) => (
              <motion.div key={p.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.1 }}>
                <h3 className="font-heading text-xl">{p.title}</h3>
                <p className="mt-2 text-[15px] text-muted leading-relaxed">{p.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Closing ───────── */}
      <section className="bg-surface-2 border-t border-line">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-20 flex flex-col md:flex-row md:items-end justify-between gap-8">
          <motion.h2 {...reveal} className="font-heading font-normal text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.1] max-w-xl">
            Start with the job you want most.
          </motion.h2>
          <div className="flex flex-wrap items-center gap-6">
            <a
              href="/analyze"
              className="group inline-flex items-center gap-2 rounded-full bg-ink text-canvas px-6 py-3.5 text-[15px] font-medium hover:bg-emerald-700 transition-colors"
            >
              Analyze a job <Arrow />
            </a>
            <button onClick={() => handleOpenTool('resume-analyzer')} className="text-[15px] underline underline-offset-4 decoration-line hover:decoration-ink">
              Or review your resume first
            </button>
          </div>
        </div>
      </section>

      {/* ───────── Workspace (opened from the sections above) ───────── */}
      {showToolSection && (
        <section id="ai-agent-tools" className="border-t border-line">
          <div className="max-w-6xl mx-auto px-6 lg:px-8 py-16 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <h2 className="font-heading font-normal text-3xl tracking-[-0.02em]">Workspace</h2>
              <div className="flex items-center gap-6 border-b border-line overflow-x-auto">
                {[
                  { id: 'job-agent' as ActiveTab, label: 'Full analysis' },
                  { id: 'resume-analyzer' as ActiveTab, label: 'Resume' },
                  { id: 'job-matcher' as ActiveTab, label: 'Match' },
                  { id: 'resume-tailor' as ActiveTab, label: 'Tailor' },
                  { id: 'cover-letter' as ActiveTab, label: 'Cover letter' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative pb-3 text-[14px] whitespace-nowrap transition-colors ${
                      activeTab === tab.id ? 'text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                    {activeTab === tab.id && (
                      <motion.span layoutId="workspace-tab" className="absolute inset-x-0 -bottom-px h-0.5 bg-ink" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              >
                {activeTab === 'job-agent' && <JobAgentTab />}
                {activeTab === 'resume-analyzer' && <ResumeAnalyzerTab />}
                {activeTab === 'job-matcher' && <JobMatcherTab />}
                {activeTab === 'resume-tailor' && <ResumeTailorTab />}
                {activeTab === 'cover-letter' && <CoverLetterTab />}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      )}

      <footer className="border-t border-line">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-10 flex flex-col md:flex-row items-center justify-between gap-6 text-[13px] text-muted">
          <ApplyAiLogo size="xs" withText textClassName="font-heading text-base text-ink" />
          <nav className="flex items-center gap-6">
            <a href="#how-it-works" className="hover:text-ink">How it works</a>
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="/analyze" className="hover:text-ink">Analyze a job</a>
          </nav>
          <p className="text-muted-2">© 2026 ApplyAI</p>
        </div>
      </footer>
    </div>
  );
}
