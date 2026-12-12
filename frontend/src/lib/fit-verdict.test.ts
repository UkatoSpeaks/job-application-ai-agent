import { describe, it, expect } from 'vitest';
import { fitLabel, shorten, summarizeEvidence } from './fit-verdict';
import { EvidenceItem, EvidenceMapData } from '@/types';

const item = (requirement: string, verdict: EvidenceItem['verdict'], priority: EvidenceItem['priority'] = 'required'): EvidenceItem => ({
  requirement,
  priority,
  verdict,
  evidence: [],
  reason: '',
  verified: true,
});

const map = (items: EvidenceItem[]): EvidenceMapData => ({
  items,
  score: 40,
  counts: { met: 0, partial: 0, missing: 0 },
  source: 'llm',
});

describe('fitLabel', () => {
  it.each([
    [100, 'Strong fit'],
    [75, 'Strong fit'],
    [74, 'Good fit with gaps'],
    [50, 'Good fit with gaps'],
    [49, 'Stretch role'],
    [30, 'Stretch role'],
    [29, 'Long shot'],
    [0, 'Long shot'],
  ])('%i → %s', (score, label) => {
    expect(fitLabel(score)).toBe(label);
  });
});

describe('summarizeEvidence', () => {
  it('counts only fully met items and adds the partial clause when there are some', () => {
    const s = summarizeEvidence(map([item('A', 'met'), item('B', 'partial'), item('C', 'missing'), item('D', 'partial')]));
    expect(s.sentence).toBe('You fully meet 1 of 4 requirements, and partly meet 2 more.');
  });

  it('leaves out the partial clause when nothing is partial', () => {
    expect(summarizeEvidence(map([item('A', 'met'), item('B', 'missing')])).sentence).toBe(
      'You fully meet 1 of 2 requirements.'
    );
  });

  it('picks up to 3 missing required gaps in job order, skipping preferred ones and near-duplicates', () => {
    const s = summarizeEvidence(
      map([
        item('Telephony with Twilio', 'missing', 'preferred'),
        item('Hands-on exposure to voice or conversational AI (voice bot, speech-to-text)', 'missing'),
        item('Python', 'met'),
        item('Hands-on voice or conversational AI experience', 'missing'),
        item('Experience with automated testing', 'missing'),
        item('Regular use of AI coding tools', 'missing'),
        item('Kubernetes', 'missing'),
      ])
    );
    expect(s.gaps).toEqual([
      'Hands-on exposure to voice or conversational AI (voice bot…',
      'Experience with automated testing',
      'Regular use of AI coding tools',
    ]);
  });

  it('picks 2 met strengths, required before preferred, and never partial ones', () => {
    const s = summarizeEvidence(
      map([item('Docker', 'met', 'preferred'), item('SQL', 'partial'), item('Python', 'met'), item('Git', 'met')])
    );
    expect(s.strengths).toEqual(['Python', 'Git']);
  });
});

describe('shorten', () => {
  it('keeps short text and cuts long text at a word boundary', () => {
    expect(shorten('Python')).toBe('Python');
    const long = shorten('Experience with observability tools such as OpenTelemetry, Grafana, Datadog and others');
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long).toBe('Experience with observability tools such as OpenTelemetry…');
  });
});
