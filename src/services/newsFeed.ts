import type { NewsArticleItem } from "../pages/PulseFlowPage";
import {
  fetchBackendNews,
  formatTimeAgo,
  type BackendArticle,
} from "./newsService";

type Article = BackendArticle &
  Partial<
    Pick<
      NewsArticleItem,
      | "latitude"
      | "longitude"
      | "subcategory"
      | "cluster_id"
      | "source_status"
      | "keywords"
      | "expires"
      | "discovered_at"
      | "author"
    >
  > & {
    language?: string;
    location?: string;
    source_updated?: string;
    revision?: number;
  };
export interface Snapshot {
  rows: NewsArticleItem[];
  revision: number;
  fetchedAt: string;
  checked: number;
  scheduled: boolean;
  next: string | null;
}
export const CACHE = "lifeos.news.v3";
export const empty: Snapshot = {
  rows: [],
  revision: 0,
  fetchedAt: "",
  checked: 0,
  scheduled: false,
  next: null,
};
export function snapshot(): Snapshot {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE) || "null");
    if (
      Array.isArray(value?.rows) &&
      value.rows.length &&
      value.rows.every(
        (row: NewsArticleItem) =>
          typeof row?.title === "string" && typeof row?.id === "string",
      )
    ) {
      return {
        ...value,
        rows: value.rows.map((row: NewsArticleItem) =>
          row.timestamp
            ? {
                ...row,
                publishedAt: formatTimeAgo(
                  new Date(row.timestamp).toISOString(),
                ),
              }
            : row,
        ),
      };
    }
  } catch {
    /* memory-only */
  }
  return empty;
}

function mapItem(a: Article): NewsArticleItem {
  const timestamp = Date.parse(a.published_at) || 0;
  return {
    id: a.id,
    title: a.title,
    description: a.description || "",
    source: a.source,
    url: a.url,
    category: a.category,
    imageUrl: a.image_url || "",
    timestamp,
    publishedAt: timestamp
      ? formatTimeAgo(a.published_at)
      : a.source_updated
        ? "Updated " + formatTimeAgo(a.source_updated)
        : "Publication time unavailable",
    content: a.description || "",
    location: a.location,
    language: a.language,
    revision: a.revision,
    author: a.author,
    latitude: a.latitude,
    longitude: a.longitude,
    subcategory: a.subcategory,
    cluster_id: a.cluster_id,
    source_status: a.source_status,
    keywords: a.keywords,
    expires: a.expires,
    discovered_at: a.discovered_at,
    version: JSON.stringify([
      a.title,
      a.description,
      a.source_updated,
      a.published_at,
      a.image_url,
      a.category,
      a.location,
      a.language,
      a.expires,
      a.cluster_id,
      a.latitude,
      a.longitude,
    ]),
  };
}

export function mergeRows(
  rows: NewsArticleItem[],
  incoming: NewsArticleItem[],
) {
  const index = new Map(rows.map((r) => [r.url || r.id, r]));
  for (const row of incoming) {
    const key = row.url || row.id;
    if ((index.get(key)?.revision || 0) <= (row.revision || 0))
      index.set(key, row);
  }
  return [...index.values()].sort((a, b) => b.timestamp - a.timestamp);
}
export function changes(visible: NewsArticleItem[], latest: NewsArticleItem[]) {
  const known = new Map(visible.map((row) => [row.url || row.id, row.version]));
  return latest.filter(
    (row) =>
      !known.has(row.url || row.id) ||
      known.get(row.url || row.id) !== row.version,
  );
}

export function related(a: string, b: string) {
  const tokens = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .normalize("NFKC")
        .match(/[\p{L}\p{M}\d]{3,}/gu),
    );
  const left = tokens(a),
    right = tokens(b);
  const common = [...left].filter((t) => right.has(t)).length;
  return common >= 3 && (2 * common) / (left.size + right.size) >= 0.65;
}

async function page(since: number, cursor: string | null) {
  const query = new URLSearchParams({ stream: "1", since: String(since) });
  if (cursor) query.set("cursor", cursor);
  const response = await fetch("/api/news?" + query, {
    signal: AbortSignal.timeout(16000),
  });
  if (!response.ok) throw Error("Feed unavailable");
  const data = await response.json();
  if (!Array.isArray(data.articles) || !data.fetchedAt)
    throw Error("No successful sync");
  return data as Omit<Snapshot, "rows" | "checked"> & { articles: Article[] };
}
export async function readFeed(
  previous: Snapshot,
  older = false,
): Promise<Snapshot> {
  const since = older ? 0 : previous.revision;
  let first;
  try {
    first = await page(since, older ? previous.next : null);
  } catch (error) {
    if (!import.meta.env.VITE_NEWS_API_URL || older) throw error;
    const local = await fetchBackendNews({ limit: 60 });
    if (!local.articles.length) throw error;
    first = {
      articles: local.articles,
      fetchedAt: local.articles[0].fetched_at,
      scheduled: false,
      revision: 0,
      next: null,
    };
  }
  if (!first.scheduled && previous.scheduled && previous.rows.length)
    throw Error("Using stored feed");
  let cursor = first.next;
  const incoming = first.articles.map(mapItem);
  // Warm the first three pages. Finish a delta before advancing the high-water mark.
  while (cursor && (since || (!older && incoming.length < 240))) {
    const more = await page(since, cursor);
    if (!more.scheduled || more.next === cursor)
      throw Error("Interrupted delta");
    incoming.push(...more.articles.map(mapItem));
    cursor = more.next;
  }
  const rows = mergeRows(previous.rows, incoming);
  const result = {
    rows,
    revision: older ? previous.revision : first.revision,
    fetchedAt: first.fetchedAt,
    scheduled: first.scheduled,
    checked: Date.now(),
    next: since ? previous.next : cursor,
  };
  if (!older) {
    try {
      const retained = [...rows]
        .sort(
          (a, b) =>
            (b.revision || 0) - (a.revision || 0) || b.id.localeCompare(a.id),
        )
        .slice(0, 480);
      const end = retained.at(-1);
      const next =
        end?.revision && retained.length < rows.length
          ? end.revision + ":" + end.id
          : result.next;
      localStorage.setItem(
        CACHE,
        JSON.stringify({ ...result, next, rows: mergeRows([], retained) }),
      );
    } catch {
      /* the in-memory feed remains usable */
    }
  }
  return result;
}
