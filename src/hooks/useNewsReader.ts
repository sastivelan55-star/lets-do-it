import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../services/supabaseClient";
import { initial, type Reader } from "../services/newsReader";

type Doc = { preferences: Reader; updated_at: string; dirty?: boolean };
const key = (id: string) => "lifeos.reader.v1." + id;
const memory = new Map<string, Doc>();
function read(id: string): Doc {
  try {
    const doc = JSON.parse(localStorage.getItem(key(id)) || "null");
    if (
      doc?.preferences &&
      doc.updated_at >= (memory.get(id)?.updated_at || "")
    )
      return doc;
    if (id === "guest" && !memory.has(id)) {
      const ids = (name: string) => {
        const v = JSON.parse(localStorage.getItem(name) || "[]");
        return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
      };
      return {
        preferences: {
          ...initial,
          saved: ids("lifeos_google_news_bookmarks"),
          follows: ids("lifeos_followed_topics"),
        },
        updated_at: "",
      };
    }
  } catch {
    /* storage disabled */
  }
  return memory.get(id) || { preferences: initial, updated_at: "" };
}
function write(id: string, doc: Doc) {
  memory.set(id, doc);
  try {
    localStorage.setItem(key(id), JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
}
const flushing = new Map<string, Promise<void>>();
async function sync(id: string) {
  const client = supabase;
  if (!client || id === "guest") return;
  const task = async () => {
    const { data, error } = await client
      .from("news_readers")
      .select("preferences,updated_at")
      .eq("user_id", id)
      .maybeSingle();
    if (error) throw error;
    let local = read(id);
    if (
      data &&
      (!local.dirty ||
        Date.parse(data.updated_at) > Date.parse(local.updated_at))
    ) {
      write(id, {
        preferences: { ...initial, ...data.preferences },
        updated_at: new Date(data.updated_at).toISOString(),
      });
      return;
    }
    while (local.dirty) {
      const result = await client.from("news_readers").upsert({
        user_id: id,
        preferences: local.preferences,
        updated_at: local.updated_at,
      });
      if (result.error) throw result.error;
      const current = read(id);
      if (current.updated_at === local.updated_at) {
        write(id, { ...local, dirty: false });
        return;
      }
      local = current;
    }
  };
  const promise = (flushing.get(id) || Promise.resolve())
    .catch(() => {})
    .then(task);
  flushing.set(id, promise);
  try {
    await promise;
  } finally {
    if (flushing.get(id) === promise) flushing.delete(id);
  }
}
export function useNewsReader() {
  const { user, isGuest } = useAuth();
  const id = (!isGuest && user?.id) || "guest";
  const [state, set] = useState(() => ({ id, doc: read(id) }));
  const [status, setStatus] = useState("");
  const current = useRef(id);
  current.current = id;
  const refresh = useCallback(() => {
    if (id === "guest") return;
    void sync(id)
      .then(() => {
        if (current.current === id) {
          const doc = read(id);
          set((prev) =>
            prev.id === id && prev.doc.updated_at === doc.updated_at
              ? prev
              : { id, doc },
          );
          setStatus("Synced");
        }
      })
      .catch(() => {
        if (current.current === id) setStatus("Offline · sync pending");
      });
  }, [id]);
  useEffect(() => {
    setStatus("");
    set({ id, doc: read(id) });
    refresh();
    const receive = (e: StorageEvent) => {
      if (e.key === key(id)) set({ id, doc: read(id) });
    };
    const retry = () => {
      if (read(id).dirty) refresh();
    };
    const resume = () => {
      if (!document.hidden) refresh();
    };
    const timer = id === "guest" ? undefined : setInterval(retry, 60000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("storage", receive);
    window.addEventListener("online", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("storage", receive);
      window.removeEventListener("online", refresh);
    };
  }, [id, refresh]);
  const update = useCallback(
    (patch: Partial<Reader> | ((p: Reader) => Partial<Reader>)) => {
      if (current.current !== id) return;
      const prev = read(id);
      const preferences = {
        ...prev.preferences,
        ...(typeof patch === "function" ? patch(prev.preferences) : patch),
      };
      const doc = {
        updated_at: new Date(
          Math.max(Date.now(), (Date.parse(prev.updated_at) || 0) + 1),
        ).toISOString(),
        preferences,
        dirty: id !== "guest",
      };
      const stored = write(id, doc);
      set({ id, doc });
      setStatus(
        !stored
          ? "Storage full · memory only"
          : id === "guest"
            ? "On this device"
            : "Saving…",
      );
      refresh();
    },
    [id, refresh],
  );
  return {
    reader: (state.id === id ? state.doc : read(id)).preferences,
    update,
    status: status || (id === "guest" ? "On this device" : "Connecting…"),
    id,
  };
}
