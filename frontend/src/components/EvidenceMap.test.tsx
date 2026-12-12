import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EvidenceMap } from './EvidenceMap';
import { EvidenceItem, EvidenceMapData } from '@/types';

const item = (requirement: string, verdict: EvidenceItem['verdict'], priority: EvidenceItem['priority'] = 'required', reason = ''): EvidenceItem => ({
  requirement,
  priority,
  verdict,
  evidence: verdict === 'missing' ? [] : [{ line: requirement.length, text: `Resume line for ${requirement}.` }],
  reason,
  verified: true,
});

const data: EvidenceMapData = {
  score: 60,
  counts: { met: 1, partial: 1, missing: 2 },
  source: 'llm',
  items: [
    item('SQL', 'partial'),
    item('Docker', 'missing', 'preferred'),
    item('Python', 'met', 'required', 'Uses Python daily.'),
    item('Rust', 'missing', 'required', 'No Rust in resume.'),
  ],
};

const section = (name: string) => screen.getByRole('region', { name });
const rowLabels = (name: string) =>
  within(section(name)).getAllByRole('button', { expanded: false }).map((b) => b.querySelector('span')?.textContent);

describe('EvidenceMap', () => {
  it('groups matches (met first) and gaps (required first)', () => {
    render(<EvidenceMap data={data} />);

    expect(rowLabels('Where you match')).toEqual(['Python', 'SQL']);
    expect(rowLabels('Gaps')).toEqual(['Rust', 'Docker']);
  });

  it('expands a row in place to show the reason and resume quotes', async () => {
    render(<EvidenceMap data={data} />);
    const python = screen.getByRole('button', { name: /Python/ });

    expect(screen.queryByText('Resume line for Python.')).not.toBeInTheDocument();
    await userEvent.click(python);
    expect(python).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Uses Python daily.')).toBeInTheDocument();
    expect(screen.getByText('From your resume')).toBeInTheDocument();
    expect(screen.getByText('Resume line for Python.')).toBeInTheDocument();

    await userEvent.click(python);
    expect(python).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows a missing item reason only once, without the duplicate line', async () => {
    render(<EvidenceMap data={data} />);
    await userEvent.click(screen.getByRole('button', { name: /Rust/ }));

    expect(screen.getByText('No Rust in resume.')).toBeInTheDocument();
    expect(screen.queryByText('No evidence in your resume.')).not.toBeInTheDocument();
    expect(screen.queryByText('From your resume')).not.toBeInTheDocument();
  });

  it('shows the first 5 rows and reveals the rest with "Show all"', async () => {
    const many: EvidenceMapData = {
      ...data,
      items: Array.from({ length: 7 }, (_, i) => item(`Skill ${i + 1}`, 'missing')),
    };
    render(<EvidenceMap data={many} />);

    expect(within(section('Gaps')).getAllByRole('listitem')).toHaveLength(5);
    await userEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(within(section('Gaps')).getAllByRole('listitem')).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(section('Where you match')).getByText(/Nothing in your resume/)).toBeInTheDocument();
  });
});
