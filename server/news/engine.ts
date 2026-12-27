import { photos } from "./photos.js";
import { latestGkg } from "./gdelt.js";
import {
  parseProvider,
  providers,
  type Provider,
  type Story,
} from "./providers.js";

type State = {
  endpoint?: string;
  lastSuccess?: string;
  etag?: string;
  modified?: string;
  next: number;
  day: string;
  calls: number;
  failures: number;
};
type Health = {
  lastSuccess?: string;
  newestPublication?: string;
  upstreamAgeSeconds?: number;
  provider: string;
  status: "ok" | "unchanged" | "error" | "skipped";
  count: number;
  http?: number;
  reason?: string;
  duration: number;
  attempts: number;
  next: number;
};
export type Rpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

export function database(secret?: string): Rpc | undefined {
  const origin = (
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  )?.trim();
  const key = (
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  )?.trim();
  if (!origin || !key) return;
  return async (name, args) => {
    const read = name === "news_page";
    const response = await fetch(
      new URL("/rest/v1/rpc/" + (read ? name : "news_dispatch"), origin),
      {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify(
          read ? args : { secret, batch: name === "news_claim" ? null : args },
        ),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      },
    );
    if (!response.ok) {
      console.error("news database", name, response.status);
      throw Error("news database " + response.status);
    }
    return response.json();
  };
}

async function limitedText(res: Response) {
  const reader = res.body?.getReader();
  if (!reader) throw Error("empty response");
  const decoder = new TextDecoder();
  let size = 0,
    text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > 4500000) {
      await reader.cancel();
      throw Error("response too large");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function collect(
  sources: Provider[],
  states: Record<string, State>,
) {
  const records = new Map<string, Story>();
  const results: Health[] = [];
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const queue = [...sources];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const endpoint =
        p.format === "gdelt" || p.format === "nws" ? p.url : undefined;
      const prev =
        endpoint && states[p.name]?.endpoint !== endpoint
          ? undefined
          : states[p.name];
      const calls = prev?.day === day ? prev.calls : 0;
      const log: Health = {
        provider: p.name,
        lastSuccess: prev?.lastSuccess,
        status: "skipped",
        count: 0,
        attempts: 0,
        next: prev?.next || 0,
        duration: 0,
      };
      results.push(log);
      if (log.next > now || calls >= (p.daily || Infinity)) continue;
      const start = Date.now();
      // Align minute-based budgets to cron boundaries, not previous HTTP latency.
      const slot = Math.floor(now / 60000) * 60000;
      const next = p.daily
        ? now + p.interval * 1000
        : slot + Math.ceil(p.interval / 60) * 60000;
      const state = (states[p.name] = {
        ...prev,
        endpoint,
        day,
        calls,
        next,
        failures: 0,
      });
      const headers: Record<string, string> = {
        Accept:
          "application/atom+xml, application/rss+xml, application/xml, application/json, */*",
        ...p.headers,
      };
      if (prev?.etag) headers["If-None-Match"] = prev.etag;
      if (prev?.modified) headers["If-Modified-Since"] = prev.modified;
      log.status = "error";
      // Paid APIs retry on a later tick only. Never spend a second credit in this run.
      for (let i = 0; i < (p.daily || p.format === "gdelt" ? 1 : 2); i++) {
        if (Date.now() - now > 27000) break;
        state.calls++;
        log.attempts++;
        try {
          const signal = AbortSignal.timeout(
            p.format === "gdelt" ? 14000 : 5500,
          );
          let res = await fetch(p.url, { headers, signal, redirect: "manual" });
          if ([301, 302, 303, 307, 308].includes(res.status)) {
            const target = new URL(res.headers.get("location") || "", p.url);
            await res.body?.cancel();
            if (
              target.origin !== new URL(p.url).origin ||
              target.href === p.url
            )
              break;
            res = await fetch(target, { headers, signal, redirect: "error" });
          }
          log.http = res.status;
          if (res.status === 304) {
            log.status = "unchanged";
            break;
          }
          if (!res.ok) {
            log.reason = "HTTP " + res.status;
            await res.body?.cancel();
            const wait = res.headers.get("retry-after");
            if (wait || res.status === 429) {
              const retry =
                wait && isNaN(Number(wait))
                  ? Date.parse(wait)
                  : now + Number(wait || 1800) * 1000;
              state.next = Math.max(state.next, retry || 0);
              break;
            }
            if (res.status < 500) break;
            throw Error("transient");
          }
          const body = await limitedText(res);
          const stories = parseProvider(
            p,
            p.format === "gdelt" ? await latestGkg(body, signal) : body,
          );
          for (const item of stories) {
            const existing = records.get(item.id);
            // Prefer the more specific edition regardless of network arrival order.
            if (
              !existing ||
              (!existing.location && item.location) ||
              (existing.location === item.location &&
                existing.provider > item.provider)
            )
              records.set(item.id, item);
          }
          state.etag = res.headers.get("etag") || undefined;
          state.modified = res.headers.get("last-modified") || undefined;
          delete log.reason;
          log.status = "ok";
          log.count = stories.length;
          const newest = Math.max(
            ...stories.map((row) => Date.parse(row.published_at || "") || 0),
          );
          if (newest > 0) {
            log.newestPublication = new Date(newest).toISOString();
            log.upstreamAgeSeconds = Math.floor((now - newest) / 1000);
          }
          break;
        } catch (err) {
          log.reason =
            err instanceof Error && err.name === "TimeoutError"
              ? "timeout"
              : err instanceof TypeError
                ? "network"
                : "invalid response or archive";
          if (!i && !p.daily)
            await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
      if (log.status === "error") {
        state.failures = (prev?.failures || 0) + 1;
        state.next = Math.max(
          state.next,
          now +
            Math.min(21600, 300 * 2 ** state.failures) * 1000 +
            Math.random() * 30000,
        );
      } else log.lastSuccess = state.lastSuccess = new Date().toISOString();
      log.duration = Date.now() - start;
      log.next = state.next;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { records: [...records.values()], states, results };
}

export async function runNews(
  rpc: Rpc,
  token: string,
  sources = providers(process.env),
) {
  const lease = (await rpc("news_claim", { token })) as {
    job: number;
    state: Record<string, State>;
    busy?: boolean;
    photos?: { id: string; url: string }[];
  } | null;
  if (!lease) return { status: 403 };
  if (lease.busy) return { status: 202 };
  const [batch, images] = await Promise.all([
    collect(sources, lease.state),
    photos(lease.photos || []),
  ]);
  const changed = await rpc("news_commit", {
    job: lease.job,
    ...batch,
    ...(lease.photos ? { photos: images } : {}),
  });
  return {
    status: batch.results.every((r) => r.status === "error") ? 503 : 200,
    changed,
    health: batch.results,
  };
}

export async function readPage(rpc: Rpc, since: string, cursor: string) {
  if (
    !/^\d{1,14}$/.test(since) ||
    (cursor && !/^\d{1,14}:[a-f0-9]{64}$/.test(cursor))
  )
    throw RangeError();
  const [before, key] = cursor.split(":");
  const page = (await rpc("news_page", {
    since_id: Number(since),
    before_id: Number(before) || Number.MAX_SAFE_INTEGER,
    before_key: key || "~",
  })) as {
    items: (Story & { revision: number })[];
    revision: number;
    fetchedAt: string | null;
  };
  const articles = page.items.slice(0, 80);
  const last = articles.at(-1);
  return {
    articles,
    revision: page.revision,
    fetchedAt: page.fetchedAt,
    next: page.items.length > 80 && last ? last.revision + ":" + last.id : null,
  };
}
