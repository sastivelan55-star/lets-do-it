import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CACHE, changes, mergeRows, readFeed, snapshot, type Snapshot } from '../services/newsFeed';
import type { NewsArticleItem } from '../pages/PulseFlowPage';

export function useNewsFeed() {
  const [latest, setLatest] = useState(snapshot);
  const [visible, setVisible] = useState(latest.rows);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const current = useRef(latest);
  const running = useRef(false);
  const accept = useCallback((next: Snapshot) => {
    if (next.checked <= current.current.checked || next.revision < current.current.revision) return;
    current.current = next;
    setLatest(next);
    setOffline(false);
    setVisible((old) => (old.length ? old : next.rows));
  }, []);
  const refresh = useCallback(
    async (manual = false, older = false) => {
      if (running.current) return;
      running.current = true;
      if (manual) setBusy(true);
      const work = async () => {
        const cached = snapshot();
        if (!manual && Date.now() - cached.checked < 45000) return accept(cached);
        const base = !older && cached.revision > current.current.revision ? cached : current.current;
        const next = await readFeed(base, older);
        if (older) {
          const seen = new Set(base.rows.map((a) => a.id));
          setVisible((old) =>
            mergeRows(
              old,
              next.rows.filter((a) => !seen.has(a.id)),
            ),
          );
        }
        accept(next);
      };
      try {
        if (navigator.locks) await navigator.locks.request(CACHE, work);
        else await work();
      } catch {
        setOffline(true);
      } finally {
        running.current = false;
        if (manual) setBusy(false);
      }
    },
    [accept],
  );
  useEffect(() => {
    const receive = (event: StorageEvent) => {
      if (event.key === CACHE) accept(snapshot());
    };
    const check = () => {
      if (!document.hidden) void refresh();
    };
    check();
    const timer = setInterval(check, 60000);
    window.addEventListener('storage', receive);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', receive);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [accept, refresh]);
  useEffect(() => {
    if (!visible.length) return;
    try {
      localStorage.setItem('newspro_articles_cache_v2', JSON.stringify(visible.slice(0, 30)));
      window.dispatchEvent(new CustomEvent('lifeos:news-updated'));
    } catch {
      /* storage disabled */
    }
  }, [visible]);
  const pending = useMemo(() => changes(visible, latest.rows), [visible, latest.rows]);
  return {
    allArticles: visible,
    pending,
    apply: (rows: NewsArticleItem[]) => setVisible((old) => mergeRows(old, rows)),
    loadAllNews: () => refresh(true),
    loadMore: latest.next ? () => refresh(true, true) : null,
    isLiveFetching: busy,
    lastUpdated: latest.fetchedAt ? new Date(latest.fetchedAt).toLocaleString() : null,
    backendStatus: {
      isOnline: !offline && !!latest.fetchedAt,
      scheduled: latest.scheduled,
      totalArticles: latest.rows.length,
    },
  };
}
