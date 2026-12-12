import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JobAnalysisDashboard } from './JobAnalysisDashboard';
import { JobAgentResponse } from '@/types';

const base: JobAgentResponse = {
  success: true,
  job: {
    title: 'Backend Engineer',
    company: '',
    location: 'Remote',
    summary: 'Build APIs.',
    responsibilities: [],
    required_skills: [],
  },
  match: {
    score: 62,
    similarity: 0.55,
    matched_skills: ['Python', 'SQL', 'Git'],
    missing_skills: ['Rust'],
    matched_keywords: [],
    missing_keywords: [],
    recommendations: [],
  },
};

describe('JobAnalysisDashboard', () => {
  it('falls back to the keyword score and skill chips for analyses without an evidence map', () => {
    render(<JobAnalysisDashboard data={base} />);

    expect(screen.getByText('62 out of 100')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Good fit with gaps' })).toBeInTheDocument();
    expect(screen.getByText('Based on keyword matching')).toBeInTheDocument();
    expect(screen.getByText('Rust')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Gaps' })).not.toBeInTheDocument();
    expect(screen.queryByText('How the agent worked')).not.toBeInTheDocument();
    // Real keyword coverage (3 of 4 skills), not a scaled copy of the score.
    expect(screen.getByText('75%')).toBeInTheDocument();
    // No placeholder company when the posting has none.
    expect(screen.getByText('Remote')).toBeInTheDocument();
  });

  it('uses the evidence score and summary when there is an evidence map', () => {
    render(
      <JobAnalysisDashboard
        data={{
          ...base,
          evidence_map: {
            score: 28,
            counts: { met: 1, partial: 0, missing: 1 },
            source: 'llm',
            items: [
              { requirement: 'Python', priority: 'required', verdict: 'met', evidence: [], reason: '', verified: true },
              { requirement: 'Rust', priority: 'required', verdict: 'missing', evidence: [], reason: '', verified: true },
            ],
          },
        }}
      />
    );

    expect(screen.getByText('28 out of 100')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Long shot' })).toBeInTheDocument();
    expect(screen.getByText('You fully meet 1 of 2 requirements.')).toBeInTheDocument();
    expect(screen.queryByText('Based on keyword matching')).not.toBeInTheDocument();
  });

  it('sends the stepper and next-step buttons to the tailor and cover letter views', async () => {
    const onTailorResume = vi.fn();
    const onGenerateCoverLetter = vi.fn();
    render(<JobAnalysisDashboard data={base} onTailorResume={onTailorResume} onGenerateCoverLetter={onGenerateCoverLetter} />);

    await userEvent.click(screen.getByRole('button', { name: /Tailor resume/ }));
    await userEvent.click(screen.getAllByRole('button', { name: /Tailor my resume/ })[0]);
    await userEvent.click(screen.getByRole('button', { name: /Write cover letter/ }));
    await userEvent.click(screen.getByRole('button', { name: /Cover letter/ }));
    expect(onTailorResume).toHaveBeenCalledTimes(2);
    expect(onGenerateCoverLetter).toHaveBeenCalledTimes(2);
  });
});
