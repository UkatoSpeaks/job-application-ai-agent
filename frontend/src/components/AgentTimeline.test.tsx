import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AgentTimeline, expectedSteps, buildRows, formatDuration } from './AgentTimeline';
import { TraceEvent } from '@/types';

const ev = (node: string, status: TraceEvent['status'], message: string, extra: Partial<TraceEvent> = {}): TraceEvent => ({
  node,
  status,
  message,
  duration_ms: 0,
  data: null,
  ...extra,
});

describe('AgentTimeline', () => {
  it('updates a started row in place when its node finishes', () => {
    const started = [ev('parse_resume', 'started', 'Reading your resume…')];
    const { rerender } = render(<AgentTimeline events={started} live />);

    const list = screen.getByRole('list');
    expect(list).toHaveAttribute('aria-live', 'polite');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Reading your resume…')).toBeInTheDocument();
    expect(screen.getByText('Running')).toBeInTheDocument();

    rerender(
      <AgentTimeline
        events={[...started, ev('parse_resume', 'done', 'Parsed resume: 2 jobs', { duration_ms: 1530 })]}
        live
      />
    );

    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Reading your resume…')).not.toBeInTheDocument();
    expect(screen.getByText('Parsed resume: 2 jobs')).toBeInTheDocument();
    expect(screen.getByText('1.5 s')).toBeInTheDocument();
    expect(screen.getByText('1 of 6 steps')).toBeInTheDocument();
  });

  it('keeps a retry as its own row, followed by the next attempt', () => {
    render(
      <AgentTimeline
        live
        events={[
          ev('tailor_resume', 'started', 'Tailoring your resume…'),
          ev('tailor_resume', 'retry', 'found 2 skills not in your resume, trying again', { duration_ms: 840 }),
          ev('tailor_resume', 'started', 'Tailoring your resume…'),
        ]}
      />
    );

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Retry')).toBeInTheDocument();
    expect(within(rows[0]).getByText('found 2 skills not in your resume, trying again')).toBeInTheDocument();
    expect(within(rows[0]).getByText('840 ms')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Running')).toBeInTheDocument();
  });

  it('shows a saved trace statically, without progress', () => {
    render(<AgentTimeline events={[ev('parse_resume', 'done', 'Parsed', { duration_ms: 2000 })]} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('Total agent time: 2.0 s')).toBeInTheDocument();
  });
});

describe('expectedSteps', () => {
  const matched = (score: number) => ev('match_resume', 'done', 'm', { data: { match_score: score } });

  it('is 6 until the score is known, 5 when tailoring is skipped, plus one per retry', () => {
    expect(expectedSteps([])).toBe(6);
    expect(expectedSteps([matched(55)])).toBe(6);
    expect(expectedSteps([matched(85)])).toBe(5);
    expect(expectedSteps(buildRows([matched(55), ev('tailor_resume', 'retry', 'r')]))).toBe(7);
  });
});

describe('formatDuration', () => {
  it('uses ms under a second, else seconds with one decimal', () => {
    expect(formatDuration(999)).toBe('999 ms');
    expect(formatDuration(1000)).toBe('1.0 s');
  });
});
