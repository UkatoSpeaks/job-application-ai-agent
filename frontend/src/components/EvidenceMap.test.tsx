import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EvidenceMap } from './EvidenceMap';
import { EvidenceMapData } from '@/types';

const data: EvidenceMapData = {
  score: 60,
  counts: { met: 1, partial: 0, missing: 2 },
  source: 'llm',
  items: [
    { requirement: 'Python', priority: 'required', verdict: 'met', evidence: [{ line: 2, text: 'Built a FastAPI service in Python.' }], reason: 'Uses Python.', verified: true },
    { requirement: 'Docker', priority: 'preferred', verdict: 'missing', evidence: [], reason: '', verified: true },
    { requirement: 'Rust', priority: 'required', verdict: 'missing', evidence: [], reason: '', verified: true },
  ],
};

const rowTitles = () =>
  screen.getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent);

describe('EvidenceMap', () => {
  it('shows missing required items first and quotes resume lines', () => {
    render(<EvidenceMap data={data} />);

    expect(rowTitles()).toEqual(['Rust', 'Python', 'Docker']);
    expect(screen.getByText('1 met · 0 partial · 2 missing')).toBeInTheDocument();

    const python = screen.getAllByRole('listitem')[1];
    expect(within(python).getByText('From your resume')).toBeInTheDocument();
    expect(within(python).getByText('Built a FastAPI service in Python.')).toBeInTheDocument();
    expect(screen.getAllByText('No evidence in your resume.')).toHaveLength(2);
  });

  it('filters by verdict', async () => {
    render(<EvidenceMap data={data} />);

    await userEvent.click(screen.getByRole('button', { name: /^Met/ }));
    expect(rowTitles()).toEqual(['Python']);

    await userEvent.click(screen.getByRole('button', { name: /^Partial/ }));
    expect(screen.getByText('No requirements in this group.')).toBeInTheDocument();
  });
});
