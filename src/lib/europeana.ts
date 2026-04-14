const SEARCH_URL = "https://api.europeana.eu/record/v2/search.json";
const MAX_ROWS = 100;
const PAGES_PER_STRATEGY = 2;

export type EuropeanaSearchOptions = {
  rowsPerPage?: number;
  pagesPerStrategy?: number;
};

function firstString(val: unknown): string | null {
  if (typeof val === "string" && val.trim()) return val.trim();
  if (Array.isArray(val)) {
    for (const x of val) {
      if (typeof x === "string" && x.trim()) return x.trim();
    }
  }
  return null;
}

function stringList(val: unknown): string[] {
  if (typeof val === "string" && val.trim()) return [val.trim()];
  if (!Array.isArray(val)) return [];
  return val
    .filter((x): x is string => typeof x === "string" && x.trim() !== "")
    .map((s) => s.trim());
}

function firstPreviewUrl(val: unknown): string | null {
  const s = firstString(val);
  return s && /^https?:\/\//i.test(s) ? s : null;
}

function itemType(val: unknown): string | null {
  return firstString(val);
}

export type ParsedEuropeanaItem = {
  europeanaId: string;
  title: string;
  thumbnailUrl: string | null;
  type: string | null;
  europeanaUrl: string;
  /** Shown in UI / unmatched samples */
  providerLabel: string;
  /** Broad text for venue matching (multiple metadata fields). */
  matchText: string;
};

function buildMatchText(raw: Record<string, unknown>, providerLabel: string): string {
  const parts: string[] = [];

  const add = (vals: string[]) => {
    for (const v of vals) {
      if (v && !parts.includes(v)) parts.push(v);
    }
  };

  add(stringList(raw.dataProvider));
  add(stringList(raw.edmDataProvider));
  add(stringList(raw.provider));
  add(stringList(raw.dcContributor));
  add(stringList(raw.edmIsShownAt));
  add(stringList(raw.country));
  add(stringList(raw.dataProviderAggregation));
  add(stringList(raw.edmDatasetName));

  if (parts.length === 0) return providerLabel;
  return parts.join(" | ");
}

function parseItem(raw: Record<string, unknown>): ParsedEuropeanaItem | null {
  const id = firstString(raw.id);
  if (!id) return null;

  const title =
    firstString(raw.title) ??
    firstString(raw.dcTitle) ??
    "Untitled";

  const thumbnailUrl = firstPreviewUrl(raw.edmPreview);

  const providerLabel =
    firstString(raw.dataProvider) ??
    firstString(raw.edmDataProvider) ??
    firstString(raw.provider) ??
    "Unknown provider";

  const type = itemType(raw.type) ?? itemType(raw.edmType);

  const europeanaUrl = id.startsWith("http")
    ? id
    : `https://www.europeana.eu/en/item${id.startsWith("/") ? id : `/${id}`}`;

  const matchText = buildMatchText(raw, providerLabel);

  return {
    europeanaId: id,
    title,
    thumbnailUrl,
    type,
    europeanaUrl,
    providerLabel,
    matchText,
  };
}

function sanitizeTopic(topic: string): string {
  return topic
    .trim()
    .slice(0, 200)
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildEuropeanaQuery(topic: string): string {
  const t = sanitizeTopic(topic);
  if (!t) return "";
  return `(${t}) AND where:London`;
}

type FetchResult = {
  items: ParsedEuropeanaItem[];
  success: boolean;
};

async function fetchEuropeanaPage(
  apiKey: string,
  query: string,
  start: number,
  rows: number,
): Promise<FetchResult> {
  const url = new URL(SEARCH_URL);
  url.searchParams.set("wskey", apiKey);
  url.searchParams.set("query", query);
  url.searchParams.set("rows", String(rows));
  url.searchParams.set("start", String(start));

  try {
    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { items: [], success: false };
    }

    const data = (await res.json()) as {
      success?: boolean;
      items?: Record<string, unknown>[];
      error?: string;
    };

    if (data.success === false) {
      return { items: [], success: false };
    }

    const rawItems = Array.isArray(data.items) ? data.items : [];
    const items: ParsedEuropeanaItem[] = [];
    for (const row of rawItems) {
      const parsed = parseItem(row);
      if (parsed) items.push(parsed);
    }
    return { items, success: true };
  } catch {
    return { items: [], success: false };
  }
}

async function fetchQueryPaginated(
  apiKey: string,
  query: string,
  rows: number,
  maxPages: number,
): Promise<ParsedEuropeanaItem[]> {
  const out: ParsedEuropeanaItem[] = [];
  const seen = new Set<string>();

  for (let page = 0; page < maxPages; page++) {
    /** Europeana uses 1-based `start` (first hit is 1, next page e.g. 101 for rows=100). */
    const start = page * rows + 1;
    const { items, success } = await fetchEuropeanaPage(
      apiKey,
      query,
      start,
      rows,
    );
    if (!success) break;

    for (const it of items) {
      if (seen.has(it.europeanaId)) continue;
      seen.add(it.europeanaId);
      out.push(it);
    }

    if (items.length < rows) break;
  }

  return out;
}

function mergePreserveOrder(batches: ParsedEuropeanaItem[][]): ParsedEuropeanaItem[] {
  const seen = new Set<string>();
  const merged: ParsedEuropeanaItem[] = [];
  for (const batch of batches) {
    for (const it of batch) {
      if (seen.has(it.europeanaId)) continue;
      seen.add(it.europeanaId);
      merged.push(it);
    }
  }
  return merged;
}

/**
 * Merge several Europeana strategies: London geo, UK-wide, and free-text "London",
 * each up to `pagesPerStrategy` pages of `rowsPerPage` (max 100/page).
 */
export async function searchEuropeanaMerged(
  apiKey: string,
  topic: string,
  options: EuropeanaSearchOptions = {},
): Promise<{
  europeanaQuery: string;
  europeanaQueriesUsed: string[];
  items: ParsedEuropeanaItem[];
}> {
  const t = sanitizeTopic(topic);
  if (!t) {
    return { europeanaQuery: "", europeanaQueriesUsed: [], items: [] };
  }

  const rows = Math.min(
    Math.max(options.rowsPerPage ?? MAX_ROWS, 1),
    MAX_ROWS,
  );
  const pages = Math.max(1, options.pagesPerStrategy ?? PAGES_PER_STRATEGY);

  const qLondonGeo = `(${t}) AND where:London`;
  const qUk = `(${t}) AND country:United Kingdom`;
  const qLondonText = `${t} London`;

  const [batchGeo, batchUk, batchText] = await Promise.all([
    fetchQueryPaginated(apiKey, qLondonGeo, rows, pages),
    fetchQueryPaginated(apiKey, qUk, rows, pages),
    fetchQueryPaginated(apiKey, qLondonText, rows, pages),
  ]);

  const used: string[] = [];
  if (batchGeo.length > 0) used.push(qLondonGeo);
  if (batchUk.length > 0) used.push(qUk);
  if (batchText.length > 0) used.push(qLondonText);

  const items = mergePreserveOrder([batchGeo, batchUk, batchText]);

  const europeanaQuery =
    used.length > 0 ? used[0] : qLondonGeo;

  return {
    europeanaQuery,
    europeanaQueriesUsed: used.length > 0 ? used : [qLondonGeo, qUk, qLondonText],
    items,
  };
}
