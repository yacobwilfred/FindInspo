import type { LondonVenue } from "@/data/venues";

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Stronger normalization for matching institution strings. */
function normalizeForMatch(s: string): string {
  let x = normalize(s);
  x = x.replace(/^the\s+/i, "");
  x = x.replace(/\b(ltd|limited|inc|plc)\b\.?/gi, "");
  x = x.replace(/[\u2013\u2014\-_/.,;:|]+/g, " ");
  x = x.replace(/\s+/g, " ").trim();
  return x;
}

function levenshtein(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (!a.length) return Math.min(b.length, max + 1);
  if (!b.length) return Math.min(a.length, max + 1);

  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > max) return max + 1;

  const prev = new Array<number>(bl + 1);
  const curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= bl; j++) prev[j] = curr[j];
  }
  return prev[bl];
}

function bestSubstringScore(
  haystackNorm: string,
  needleNorm: string,
): { score: number; matched: boolean } {
  if (!needleNorm) return { score: 0, matched: false };
  if (haystackNorm.includes(needleNorm) || needleNorm.includes(haystackNorm)) {
    return { score: needleNorm.length, matched: true };
  }
  return { score: 0, matched: false };
}

function bestFuzzyScore(haystackNorm: string, needleNorm: string): number {
  const n = needleNorm.length;
  if (n < 10) return 0;
  const h = haystackNorm;
  if (h.length < n) {
    const maxDist = n >= 16 ? 3 : 2;
    return levenshtein(h, needleNorm, maxDist) <= maxDist ? n - maxDist : 0;
  }

  const maxDist = n >= 20 ? 3 : n >= 14 ? 2 : 1;
  let best = 0;
  const limit = Math.min(h.length - n + 1, 48);
  for (let i = 0; i < limit; i++) {
    const slice = h.slice(i, i + n);
    const d = levenshtein(slice, needleNorm, maxDist);
    if (d <= maxDist) {
      const score = n - d;
      if (score > best) best = score;
    }
  }
  return best;
}

function scoreHaystackAgainstVenue(
  haystackNorm: string,
  venue: LondonVenue,
): number {
  const needles = [venue.name, ...venue.aliases]
    .map(normalizeForMatch)
    .filter(Boolean);

  let best = 0;
  for (const needle of needles) {
    const sub = bestSubstringScore(haystackNorm, needle);
    if (sub.matched && sub.score > best) best = sub.score;
  }
  if (best > 0) return best;

  for (const needle of needles) {
    const fz = bestFuzzyScore(haystackNorm, needle);
    if (fz > best) best = fz;
  }
  return best;
}

/**
 * Map Europeana institution hints (`matchText` may contain several fields, separated by `|`).
 * Prefers the longest / strongest match to reduce false positives.
 */
export function matchVenue(
  matchText: string,
  venues: LondonVenue[],
): LondonVenue | null {
  const raw = matchText.trim();
  if (!raw) return null;

  const segments = raw
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

  const haystacks = segments.map(normalizeForMatch).filter(Boolean);
  if (haystacks.length === 0) return null;

  let bestVenue: LondonVenue | null = null;
  let bestScore = 0;

  for (const venue of venues) {
    let venueBest = 0;
    for (const h of haystacks) {
      const sc = scoreHaystackAgainstVenue(h, venue);
      if (sc > venueBest) venueBest = sc;
    }
    if (venueBest > bestScore) {
      bestScore = venueBest;
      bestVenue = venue;
    }
  }

  return bestVenue;
}
