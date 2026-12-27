import { useState } from "react";
import {
  initial,
  place,
  interests,
  languages,
  roles,
  toggle,
  filters,
  type Filters,
  type Point,
  type Reader,
} from "../../services/newsReader";
import type { NewsArticleItem as Article } from "../../pages/PulseFlowPage";
import "./reader.css";

type Base = { reader: Reader; update: (patch: Partial<Reader>) => void };
type Props = Base & {
  status: string;
  gps?: Point;
  locate: (point?: Point) => void;
  rows: Article[];
  query: string;
  search: (q: string) => void;
  filter: Filters;
  change: (f: Filters) => void;
};
const questions = [
  "Where are you from?",
  "Tell us about yourself",
  "What interests you?",
  "Preferred languages",
  "News alerts",
];
const alertOptions = [
  "Breaking news",
  "Local alerts",
  "Personalized updates",
  "Morning briefing",
  "Evening briefing",
  "Important updates only",
];
export function ReaderPanel({
  reader: p,
  update,
  status,
  gps,
  locate,
  rows,
  query,
  search,
  filter: f,
  change,
}: Props) {
  const [editing, edit] = useState(false);
  const [step, go] = useState(0);
  const [draft, setDraft] = useState<Reader>();
  const d = draft || p;
  const patch = (v: Partial<Reader>) => setDraft({ ...d, ...v });
  const [notice, tell] = useState("");
  const [name, setName] = useState("");
  const start = () => {
    edit(true);
    go(0);
    setDraft(undefined);
  };
  const close = () => {
    edit(false);
    go(0);
    setDraft(undefined);
  };
  const detect = () => {
    if (!navigator.geolocation) {
      tell("Location unavailable. Enter a city manually.");
      return;
    }
    tell("Checking location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locate({ latitude: coords.latitude, longitude: coords.longitude });
        tell("Using location for this visit only.");
      },
      () => tell("Location unavailable. Enter a city manually."),
      { timeout: 9000, maximumAge: 60000 },
    );
  };
  const chips = (
    key: "languages" | "interests" | "alerts",
    choices: string[],
  ) =>
    choices.map((x) => (
      <button
        key={x}
        aria-pressed={d[key].includes(x)}
        onClick={() => patch({ [key]: toggle(d[key], x) })}
      >
        {key === "languages" ? languages[x] || x : x}
      </button>
    ));
  const options = {
    language: [
      ...new Set([
        ...Object.keys(languages),
        ...rows.map((a) => a.language || "").filter(Boolean),
      ]),
    ],
    category: [...new Set(rows.map((a) => a.category))].sort(),
    publisher: [...new Set(rows.map((a) => a.source))].sort(),
    period: ["15", "60", "360", "today", "yesterday", "last week"],
    distance: ["5", "10", "25", "50", "100"],
    sort: ["Latest", "For you", "Trending"],
    collection: [...new Set(Object.values(p.collections).filter(Boolean))],
  };
  const save = () => {
    const label =
      name.trim() ||
      query.trim() ||
      Object.values(f).filter(Boolean).join(" · ");
    if (!label) return;
    update({
      presets: [
        { name: label, query, filters: f },
        ...p.presets.filter((t) => t.name !== label),
      ].slice(0, 30),
    });
    setName("");
  };
  return (
    <section className="reader-panel" aria-label="Your news preferences">
      {(!p.done || editing) && (
        <div className="reader-setup">
          <div className="reader-line">
            <strong>
              {step + 1} / 5 · {questions[step]}
            </strong>
            <button
              onClick={() => {
                if (!p.done) update({ done: true });
                close();
              }}
            >
              {editing ? "Cancel" : "Skip setup"}
            </button>
          </div>
          <div className="reader-line">
            {step === 0 && (
              <div>
                {d.places.map((l, i) => (
                  <div key={i} className="reader-line">
                    {(
                      ["label", "country", "state", "district", "city"] as const
                    ).map((k) => (
                      <label key={k}>
                        {k === "city" ? "City, town or village" : k}
                        <input
                          maxLength={60}
                          placeholder={k === "label" ? "Home or Current" : k}
                          value={l[k]}
                          onChange={(e) =>
                            patch({
                              places: d.places.map((v, j) =>
                                j === i ? { ...v, [k]: e.target.value } : v,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                    {i > 0 && (
                      <button
                        onClick={() =>
                          patch({ places: d.places.filter((_, j) => j !== i) })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                <div className="reader-line">
                  {d.places.length < 8 && (
                    <button
                      onClick={() =>
                        patch({
                          places: [
                            ...d.places,
                            {
                              ...place,
                              label: d.places.length === 1 ? "Current" : "",
                            },
                          ],
                        })
                      }
                    >
                      + Add location
                    </button>
                  )}
                  <button onClick={detect}>Use GPS once</button>
                  <small>
                    Optional · GPS stays in this tab. Only mapped events support
                    distance.
                  </small>
                </div>
              </div>
            )}
            {step === 1 &&
              Object.keys(roles).map((r) => (
                <button
                  key={r}
                  aria-pressed={d.role === r}
                  onClick={() => patch({ role: d.role === r ? "" : r })}
                >
                  {r}
                </button>
              ))}
            {step === 2 && chips("interests", interests)}
            {step === 3 && chips("languages", options.language)}
            {step === 4 && (
              <>
                {chips("alerts", alertOptions)}
                <button
                  aria-pressed={!d.alerts.length}
                  onClick={() => patch({ alerts: [] })}
                >
                  Disable notifications
                </button>
                <small>Quiet alerts inside News only. No system pop-ups.</small>
                <label>
                  <input
                    type="checkbox"
                    checked={d.tracking}
                    onChange={(e) => patch({ tracking: e.target.checked })}
                  />{" "}
                  Use reading activity and searches for recommendations
                </label>
              </>
            )}
          </div>
          <div className="reader-line">
            {step > 0 && <button onClick={() => go(step - 1)}>Back</button>}
            <button
              className="reader-primary"
              onClick={() => {
                if (step < 4) {
                  go(step + 1);
                  return;
                }
                update({
                  role: d.role,
                  places: d.places,
                  interests: d.interests,
                  languages: d.languages,
                  alerts: d.alerts,
                  tracking: d.tracking,
                  done: true,
                  ...(!d.tracking
                    ? { signals: {}, recent: [], history: [] }
                    : {}),
                });
                close();
              }}
            >
              {step === 4 ? "Save preferences" : "Next"}
            </button>
            <small>All questions optional</small>
          </div>
        </div>
      )}
      <div className="reader-line">
        <button onClick={start}>Personalize</button>
        <details>
          <summary>Privacy & follows</summary>
          <div className="reader-line">
            <button
              aria-pressed={!p.tracking}
              onClick={() =>
                update({
                  tracking: !p.tracking,
                  history: [],
                  signals: {},
                  recent: [],
                })
              }
            >
              {p.tracking
                ? "Stop tracking & clear history"
                : "Privacy on · enable reading history"}
            </button>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Reset preferences and history? Your saved stories and searches will stay.",
                  )
                ) {
                  update({
                    ...initial,
                    saved: p.saved,
                    clips: p.clips,
                    collections: p.collections,
                    presets: p.presets,
                  });
                  locate();
                  close();
                }
              }}
            >
              Reset personalization
            </button>
            {(["hidden", "publishers", "follows"] as const).map((k) =>
              p[k].map((v) => (
                <button
                  key={k + v}
                  onClick={() => update({ [k]: toggle(p[k], v) })}
                >
                  {k === "hidden" ? "Unhide" : "Unfollow"} {v} ×
                </button>
              )),
            )}
            {!!p.dislikes.length && (
              <button onClick={() => update({ dislikes: [] })}>
                Restore dismissed articles
              </button>
            )}
          </div>
        </details>
        <small role="status">
          {status} · {p.tracking ? "History on" : "Private reading"}
        </small>
      </div>
      <details>
        <summary>Filters & saved searches</summary>
        <div className="reader-line">
          {Object.entries(options).map(([k, choices]) => (
            <label key={k}>
              {k}
              <select
                value={f[k as keyof Filters]}
                onChange={(e) => change({ ...f, [k]: e.target.value })}
              >
                <option value="">Any</option>
                {choices.map((x) => (
                  <option key={x} value={x}>
                    {k === "language"
                      ? languages[x] || x
                      : k === "distance"
                        ? x + " km"
                        : k === "period" && Number(x)
                          ? x + " min"
                          : x}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {(["location", "start", "end"] as const).map((k) => (
            <label key={k}>
              {k}
              <input
                type={k === "location" ? "text" : "date"}
                placeholder="City, district, state, country"
                value={f[k]}
                onChange={(e) => change({ ...f, [k]: e.target.value })}
              />
            </label>
          ))}
          <button onClick={gps ? () => locate() : detect}>
            {gps ? "Forget GPS" : "Use GPS once"}
          </button>
          <input
            placeholder="Preset name"
            value={name}
            maxLength={50}
            onChange={(e) => setName(e.target.value)}
          />
          <button onClick={save}>Save search</button>
          {p.presets.map((t) => (
            <span key={t.name}>
              <button
                onClick={() => {
                  change(t.filters);
                  search(t.query);
                  setName(t.name);
                }}
              >
                {t.name}
              </button>
              <button
                aria-label={"Remove " + t.name}
                onClick={() =>
                  update({ presets: p.presets.filter((v) => v !== t) })
                }
              >
                ×
              </button>
            </span>
          ))}
          {p.recent.map((q) => (
            <button key={q} onClick={() => search(q)}>
              Recent · {q}
            </button>
          ))}
        </div>
      </details>
      <div className="reader-line">
        {Object.entries(f)
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <button key={k} onClick={() => change({ ...f, [k]: "" })}>
              {k} · {v} ×
            </button>
          ))}
        {(query || Object.values(f).some(Boolean)) && (
          <button
            onClick={() => {
              search("");
              change(filters);
            }}
          >
            Clear all
          </button>
        )}
        {!gps && (f.distance || /\d+\s*km/i.test(query)) && (
          <button onClick={detect}>Distance requires GPS · enable once</button>
        )}
        <small role="status">
          {gps || !notice.startsWith("Using") ? notice : ""}
        </small>
      </div>
    </section>
  );
}

export function ReaderActions({
  a,
  reader: p,
  update,
  why,
}: Base & { a: Article; why: string }) {
  return (
    <div className="reader-panel">
      <details>
        <summary>Why am I seeing this?</summary>
        {why}
      </details>
      <div className="reader-line">
        {(
          [
            ["publishers", a.source, "Follow " + a.source],
            ["follows", a.category, "Follow " + a.category],
            ["stories", a.cluster_id, "Follow story"],
            ["likes", a.id, "More like this"],
            ["dislikes", a.id, "Not interested"],
            ["hidden", a.source, "Hide publisher"],
          ] as const
        ).map(
          ([k, v, label]) =>
            v && (
              <button
                key={k}
                aria-pressed={p[k].includes(v)}
                onClick={() => update({ [k]: toggle(p[k], v) })}
              >
                {p[k].includes(v) ? "✓ " : ""}
                {label}
              </button>
            ),
        )}
        {p.saved.includes(a.id) && (
          <input
            key={a.id}
            placeholder="Collection name"
            maxLength={50}
            defaultValue={p.collections[a.id] || ""}
            onBlur={(e) =>
              update({
                collections: {
                  ...p.collections,
                  [a.id]: e.target.value.trim(),
                },
              })
            }
          />
        )}
      </div>
    </div>
  );
}
