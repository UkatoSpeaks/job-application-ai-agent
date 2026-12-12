import { EvidenceItem, EvidenceMapData } from '@/types';

/** Verdict bands for the match score, highest first. */
export const FIT_BANDS = [
  { min: 75, label: 'Strong fit' },
  { min: 50, label: 'Good fit with gaps' },
  { min: 30, label: 'Stretch role' },
  { min: 0, label: 'Long shot' },
] as const;

export function fitLabel(score: number): string {
  return FIT_BANDS.find((band) => score >= band.min)!.label;
}

/** Cut text to about `max` characters at a word boundary. */
export function shorten(text: string, max = 60): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:(–-]+$/, '')}…`;
}

const words = (text: string) =>
  new Set(text.toLowerCase().match(/[a-z0-9+#]{3,}/g) ?? []);

// shortcut: word overlap instead of real dedupe, until the backend merges near-duplicate requirements.
function nearDuplicate(a: string, b: string): boolean {
  const wa = words(a);
  const wb = words(b);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / Math.min(wa.size, wb.size) >= 0.6;
}

export interface EvidenceSummary {
  sentence: string;
  gaps: string[];
  strengths: string[];
}

export function summarizeEvidence(data: EvidenceMapData): EvidenceSummary {
  const { items } = data;
  const met = items.filter((i) => i.verdict === 'met').length;
  const partial = items.filter((i) => i.verdict === 'partial').length;
  const sentence =
    `You fully meet ${met} of ${items.length} requirements` +
    (partial > 0 ? `, and partly meet ${partial} more.` : '.');

  const gaps: string[] = [];
  for (const item of items) {
    if (gaps.length === 3) break;
    if (item.verdict !== 'missing' || item.priority !== 'required') continue;
    if (gaps.some((picked) => nearDuplicate(picked, item.requirement))) continue;
    gaps.push(item.requirement);
  }

  const byRequiredFirst = (a: EvidenceItem, b: EvidenceItem) =>
    Number(b.priority === 'required') - Number(a.priority === 'required');
  const strengths = items
    .filter((i) => i.verdict === 'met')
    .sort(byRequiredFirst)
    .slice(0, 2)
    .map((i) => i.requirement);

  return { sentence, gaps: gaps.map((g) => shorten(g)), strengths: strengths.map((s) => shorten(s)) };
}
