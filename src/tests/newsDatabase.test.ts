import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readPage, runNews, type Rpc } from "../../server/news/engine";
import { providers } from "../../server/news/providers";

it("runs the migration on PostgreSQL, fences concurrent ticks, pages deltas and preserves cached publication dates", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role;",
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/20261225000000_news_engine.sql",
        "utf8",
      ),
    );
    await db.exec(`
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as
        $$select current_setting('request.jwt.claim.sub')::uuid$$;
      grant usage on schema auth to authenticated;
    `);
    for (const name of [
      "20261227000000_news_access",
      "20261227000100_news_reader",
      "20261227000200_news_guard",
      "20261227000300_news_photos",
    ]) {
      const migration = readFileSync(
        "supabase/migrations/" + name + ".sql",
        "utf8",
      );
      if (name.endsWith("_guard")) {
        const writes =
          migration.match(/update news_private\.control[^;]+/gi) || [];
        expect(writes).toHaveLength(2);
        for (const write of writes) expect(write).toMatch(/where singleton/i);
      }
      await db.exec(migration);
    }
    await db.exec(`
      insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
      set role authenticated;
      set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
      insert into public.news_readers(user_id,preferences) values(auth.uid(),'{"languages":["ta"]}');
    `);
    expect(
      (await db.query("select preferences from public.news_readers")).rows,
    ).toEqual([{ preferences: { languages: ["ta"] } }]);
    await db.exec(
      "set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'",
    );
    expect(
      (await db.query("select preferences from public.news_readers")).rows,
    ).toHaveLength(0);
    expect(
      (
        await db.query(
          "update public.news_readers set preferences='{}' where true returning user_id",
        )
      ).rows,
    ).toHaveLength(0);
    await db.exec("reset role");
    const token = (
      await db.query<{ credential: string }>(
        "select credential from news_private.control",
      )
    ).rows[0].credential;
    const rpc: Rpc = async (name, params) => {
      const fields = Object.keys(params).map(
        (key, i) => key + " => $" + (i + 1),
      );
      const values = Object.values(params).map((v) =>
        typeof v === "object" ? JSON.stringify(v) : v,
      );
      return (
        await db.query<{ result: unknown }>(
          "select public." + name + "(" + fields.join(",") + ") result",
          values,
        )
      ).rows[0].result;
    };
    expect(await rpc("news_claim", { token: "invalid" })).toBeNull();
    if (process.env.NEWS_LIVE_TEST === "1") {
      const live = await runNews(rpc, token, providers({}));
      console.log(
        "No-browser sync",
        live.changed,
        live.health?.map((h) => [h.provider, h.http, h.status, h.count]),
      );
      expect(live.changed).toBeGreaterThan(0);
      const page = await readPage(rpc, "0", "");
      expect(page.articles.length).toBeGreaterThan(0);
      expect(page.fetchedAt).toBeTruthy();
      await db.exec(
        "truncate news_private.articles; update news_private.control set next_run=null",
      );
    }
    const [lease, second] = (await Promise.all([
      rpc("news_claim", { token }),
      rpc("news_claim", { token }),
    ])) as [{ job: number }, { busy: boolean }];
    expect(second.busy).toBe(true);
    const rows = Array.from({ length: 84 }, (_, i) => ({
      id: String(i).padStart(64, "0"),
      published_at: "2024-01-01T00:00:00Z",
    }));
    const commit = (job: number, records: unknown[], status = "ok") =>
      rpc("news_commit", { job, records, states: {}, results: [{ status }] });
    expect(await commit(lease.job, rows)).toBe(84);
    await expect(commit(lease.job, [])).rejects.toThrow("stale news lease");
    const first = await readPage(rpc, "0", "");
    expect(first.articles).toHaveLength(80);
    expect((await readPage(rpc, "0", first.next!)).articles).toHaveLength(4);
    const tick = async () => {
      await db.exec("update news_private.control set next_run=null");
      return ((await rpc("news_claim", { token })) as { job: number }).job;
    };
    expect(await commit(await tick(), rows)).toBe(0);
    expect(
      await commit(await tick(), [
        { ...rows[0], title: "revision", published_at: null },
      ]),
    ).toBe(1);
    const delta = await readPage(rpc, String(first.revision), "");
    expect(delta.articles).toHaveLength(1);
    expect(delta.articles[0].published_at).toBe(rows[0].published_at);
    await commit(await tick(), [], "error");
    expect(await readPage(rpc, String(first.revision), "")).toEqual(delta);
    await db.exec(
      "update news_private.control set next_run=null where singleton; set role anon",
    );
    const dispatch = async (secret: string, batch: unknown) =>
      (
        await db.query<{ result: unknown }>(
          "select public.news_dispatch($1,$2) result",
          [secret, batch ? JSON.stringify(batch) : null],
        )
      ).rows[0].result;
    expect(await dispatch("invalid", null)).toBeNull();
    const claim = (await dispatch(token, null)) as { job: number };
    expect(
      await dispatch(token, {
        job: claim.job,
        records: [],
        photos: [{ id: rows[1].id, image: "https://www.gov.uk/test.jpg" }],
        states: {},
        results: [{ status: "unchanged" }],
      }),
    ).toBe(1);
    expect(await dispatch(token, null)).toEqual({ busy: true });
  } finally {
    await db.close();
  }
}, 60000);
