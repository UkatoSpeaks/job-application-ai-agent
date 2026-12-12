import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AnalyzeJobPage from './page';
import { knownBoard, jobHost } from '@/components/AnalyzePreview';
import { streamJobAgentPipeline } from '@/lib/api';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/application-result', () => ({ saveApplicationResult: vi.fn() }));
vi.mock('@/components/JobAnalysisDashboard', () => ({ JobAnalysisDashboard: () => <p>Dashboard</p> }));
vi.mock('@/lib/api', () => ({
  streamJobAgentPipeline: vi.fn(),
  getErrorMessage: (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback),
}));

const pdf = () => new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' });
const cta = () => screen.getByRole('button', { name: /analyze this job/i });
const preview = () => screen.getByRole('complementary', { name: 'Application preview' });

async function fill(url = 'https://boards.greenhouse.io/acme/jobs/1') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Job link'), url);
  fireEvent.change(screen.getByTestId('resume-input'), { target: { files: [pdf()] } });
  return user;
}

describe('AnalyzeJobPage', () => {
  beforeEach(() => {
    vi.mocked(streamJobAgentPipeline).mockReset();
  });

  it('enables the CTA only when both the job link and the resume are valid', async () => {
    const user = userEvent.setup();
    render(<AnalyzeJobPage />);
    expect(cta()).toBeDisabled();

    await user.type(screen.getByLabelText('Job link'), 'not a url');
    fireEvent.change(screen.getByTestId('resume-input'), { target: { files: [pdf()] } });
    expect(cta()).toBeDisabled();

    await user.clear(screen.getByLabelText('Job link'));
    await user.type(screen.getByLabelText('Job link'), 'https://jobs.lever.co/acme/1');
    expect(cta()).toBeEnabled();
  });

  it('rejects a non-PDF resume and keeps the CTA disabled', async () => {
    const user = userEvent.setup();
    render(<AnalyzeJobPage />);
    await user.type(screen.getByLabelText('Job link'), 'https://jobs.lever.co/acme/1');
    fireEvent.change(screen.getByTestId('resume-input'), {
      target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] },
    });
    expect(screen.getByText(/Only PDF files are supported/)).toBeInTheDocument();
    expect(cta()).toBeDisabled();
  });

  it('updates the preview as the job link and resume are added', async () => {
    render(<AnalyzeJobPage />);
    expect(within(preview()).getByText('Waiting for a job link')).toBeInTheDocument();
    expect(within(preview()).getByText('Not added yet')).toBeInTheDocument();

    await fill();
    expect(await within(preview()).findByText('boards.greenhouse.io')).toBeInTheDocument();
    expect(within(preview()).getByText('Greenhouse board')).toBeInTheDocument();
    expect(await within(preview()).findByText('resume.pdf')).toBeInTheDocument();
  });

  it('shows the sample company and title for a sample preset', async () => {
    const user = userEvent.setup();
    render(<AnalyzeJobPage />);
    await user.click(screen.getByRole('button', { name: /Lanternfish Health/ }));
    expect(screen.getByLabelText('Job link')).toHaveValue(`${window.location.origin}/sample-jobs/ai-engineer.html`);
    expect(await within(preview()).findByText('AI Engineer')).toBeInTheDocument();
    expect(within(preview()).getByText('Lanternfish Health · sample posting')).toBeInTheDocument();
  });

  it('swaps the preview for the live timeline during a run, then shows the score', async () => {
    let finish!: () => void;
    vi.mocked(streamJobAgentPipeline).mockImplementation(async (_file, _url, onEvent) => {
      onEvent({ node: 'parse_resume', status: 'started', message: 'Reading your resume…', duration_ms: 0, data: null });
      await new Promise<void>((resolve) => (finish = resolve));
      onEvent({ node: 'match_resume', status: 'done', message: 'Matched', duration_ms: 10, data: { match_score: 72 } });
      return {} as never;
    });
    render(<AnalyzeJobPage />);
    const user = await fill();
    await user.click(cta());

    expect(await screen.findByText('Reading your resume…')).toBeInTheDocument();
    expect(screen.getByText('Analyzing this application')).toBeInTheDocument();
    expect(screen.queryByLabelText('Job link')).not.toBeInTheDocument();

    finish();
    expect(await screen.findByText('Match score 72%')).toBeInTheDocument();
    expect(await screen.findByText('Dashboard', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('returns to the form with the error when the run fails', async () => {
    vi.mocked(streamJobAgentPipeline).mockRejectedValue(new Error('This page needs a login.'));
    render(<AnalyzeJobPage />);
    const user = await fill();
    await user.click(cta());
    expect(await screen.findByRole('alert')).toHaveTextContent('This page needs a login.');
    expect(screen.getByLabelText('Job link')).toHaveValue('https://boards.greenhouse.io/acme/jobs/1');
  });
});

describe('knownBoard', () => {
  it('recognises the supported boards by domain, not by substring', () => {
    expect(knownBoard(jobHost('https://job-boards.greenhouse.io/x'))).toBe('Greenhouse');
    expect(knownBoard('jobs.lever.co')).toBe('Lever');
    expect(knownBoard('jobs.ashbyhq.com')).toBe('Ashby');
    expect(knownBoard('apply.workable.com')).toBe('Workable');
    expect(knownBoard('notgreenhouse.io')).toBeNull();
    expect(knownBoard('careers.acme.com')).toBeNull();
  });
});
