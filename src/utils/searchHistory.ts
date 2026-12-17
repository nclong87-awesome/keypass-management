export interface SearchTermStat {
  term: string;
  normalized: string;
  count: number;
  lastUsedAt: number;
}

const STORAGE_KEY_SEARCH_HISTORY = 'keypass_search_history_v1';
const MAX_STORED_TERMS = 100;
export const MAX_DISPLAYED_TOP_TERMS = 10;

function sortTerms(items: SearchTermStat[]): SearchTermStat[] {
  return [...items].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.lastUsedAt - a.lastUsedAt;
  });
}

export function loadSearchHistory(): SearchTermStat[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SEARCH_HISTORY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: SearchTermStat[] = [];
    for (const entry of parsed) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as SearchTermStat).term === 'string' &&
        typeof (entry as SearchTermStat).count === 'number' &&
        (entry as SearchTermStat).term.trim().length > 0
      ) {
        const term = (entry as SearchTermStat).term.trim();
        valid.push({
          term,
          normalized: term.toLowerCase(),
          count: Math.max(1, Math.floor((entry as SearchTermStat).count)),
          lastUsedAt:
            typeof (entry as SearchTermStat).lastUsedAt === 'number'
              ? (entry as SearchTermStat).lastUsedAt
              : Date.now(),
        });
      }
    }
    return sortTerms(valid);
  } catch {
    return [];
  }
}

function saveSearchHistory(items: SearchTermStat[]): void {
  try {
    const trimmed = sortTerms(items).slice(0, MAX_STORED_TERMS);
    localStorage.setItem(STORAGE_KEY_SEARCH_HISTORY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordSearchTerm(
  current: SearchTermStat[],
  rawQuery: string
): SearchTermStat[] {
  const term = rawQuery.trim();
  if (!term) return current;

  const normalized = term.toLowerCase();
  const now = Date.now();
  const existingIndex = current.findIndex((item) => item.normalized === normalized);

  let next: SearchTermStat[];
  if (existingIndex >= 0) {
    next = current.map((item, idx) =>
      idx === existingIndex
        ? { ...item, term, count: item.count + 1, lastUsedAt: now }
        : item
    );
  } else {
    next = [...current, { term, normalized, count: 1, lastUsedAt: now }];
  }

  const sorted = sortTerms(next).slice(0, MAX_STORED_TERMS);
  saveSearchHistory(sorted);
  return sorted;
}

export function removeSearchTerm(
  current: SearchTermStat[],
  normalized: string
): SearchTermStat[] {
  const next = current.filter((item) => item.normalized !== normalized);
  saveSearchHistory(next);
  return next;
}

export function clearSearchHistory(): SearchTermStat[] {
  try {
    localStorage.removeItem(STORAGE_KEY_SEARCH_HISTORY);
  } catch {
    // Ignore storage errors
  }
  return [];
}

export function getTopSearchTerms(
  items: SearchTermStat[],
  limit: number = MAX_DISPLAYED_TOP_TERMS
): SearchTermStat[] {
  return sortTerms(items).slice(0, limit);
}
