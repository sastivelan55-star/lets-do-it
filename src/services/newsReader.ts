import type { NewsArticleItem as Article } from "../pages/PulseFlowPage";

export type Place = {
  label: string;
  city: string;
  district: string;
  state: string;
  country: string;
};
export const place: Place = {
  label: "Home",
  city: "",
  district: "",
  state: "",
  country: "",
};
export const languages: Record<string, string> = {
  en: "English",
  ta: "Tamil",
  hi: "Hindi",
  te: "Telugu",
  ml: "Malayalam",
  kn: "Kannada",
  es: "Spanish",
  fr: "French",
  de: "German",
  ar: "Arabic",
  ja: "Japanese",
  zh: "Chinese",
  pt: "Portuguese",
  bn: "Bengali",
};
export const interests =
  "Technology|Artificial Intelligence|Education|Jobs and Careers|Internships|Scholarships|Competitive Exams|Government Schemes|Business|Finance|Stock Market|Startups|Agriculture|Politics|Sports|Cricket|Entertainment|Cinema|Gaming|Automobiles|Science|Space|Environment|Health|Travel|Weather|Cybersecurity|Local News|National News|International Affairs".split(
    "|",
  );
export const roles: Record<string, string> = {
  "School Student": "education school scholarship exam",
  "College Student":
    "college education university internship campus placements scholarship hackathon jobs",
  "Working Professional": "employment economy jobs",
  Entrepreneur: "startup funding investment business",
  "Business Owner": "business trade tax",
  "Government Employee": "government policy pension",
  Farmer: "farm agriculture crop market weather scheme",
  Freelancer: "work tax technology",
  Researcher: "research science university",
  Homemaker: "food family health",
  Others: "",
  "Prefer not to say": "",
};
export const defaults = {
  interest: 25,
  location: 20,
  freshness: 20,
  behaviour: 15,
  reliability: 10,
  importance: 5,
  discovery: 5,
};
export const filters = {
  language: "",
  publisher: "",
  category: "",
  location: "",
  period: "",
  start: "",
  end: "",
  distance: "",
  collection: "",
  sort: "",
};
export type Filters = typeof filters;
export type Reader = {
  done: boolean;
  places: Place[];
  role: string;
  interests: string[];
  languages: string[];
  alerts: string[];
  follows: string[];
  publishers: string[];
  stories: string[];
  hidden: string[];
  dislikes: string[];
  likes: string[];
  tracking: boolean;
  history: string[];
  signals: Record<string, number>;
  recent: string[];
  saved: string[];
  clips: Article[];
  collections: Record<string, string>;
  presets: { query: string; filters: Filters; name: string }[];
};
export const initial: Reader = {
  done: false,
  places: [place],
  role: "",
  interests: [],
  languages: [],
  alerts: [],
  follows: [],
  publishers: [],
  stories: [],
  hidden: [],
  likes: [],
  dislikes: [],
  tracking: false,
  history: [],
  signals: {},
  recent: [],
  saved: [],
  clips: [],
  collections: {},
  presets: [],
};
export const toggle = (xs: string[], x: string) =>
  xs.includes(x) ? xs.filter((v) => v !== x) : [x, ...xs];
export type Point = { latitude: number; longitude: number };
export function km(a: Point, b: Article) {
  if (b.latitude == null || b.longitude == null) return Infinity;
  const r = Math.PI / 180;
  const h =
    Math.sin(((a.latitude - b.latitude) * r) / 2) ** 2 +
    Math.cos(a.latitude * r) *
      Math.cos(b.latitude * r) *
      Math.sin(((a.longitude - b.longitude) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function normalize(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/சேலம்|சேலத்தில்/gu, " salem ")
    .replace(/சென்னை/gu, " chennai ")
    .replace(/தமிழ்நாடு|தமிழக/gu, " tamil nadu ")
    .replace(/இந்தியா/gu, " india ")
    .replace(/மழை|\bmazhai\b/gu, " rain ")
    .replace(/நேற்று|\bnethu\b/gu, " yesterday ")
    .replace(/இன்று|\b(inniku|innaiku|indru)\b/gu, " today ")
    .replace(/செயற்கை நுண்ணறிவு|artificial intelligence/gu, " ai ")
    .replace(
      /வேலைவாய்ப்புகள்|வேலைவாய்ப்பு|\b(employment|jobs?|vacancies|recruitment|careers?)\b/gu,
      " job ",
    )
    .replace(/கல்வி/gu, " education ")
    .replace(/தொழில்நுட்பம்|\btech\b/gu, " technology ")
    .replace(/அரசு|\bgovt\b/gu, " government ")
    .replace(/[^\p{L}\p{M}\d]+/gu, " ")
    .trim();
}
const text = (a: Article) =>
  normalize(
    [
      a.title,
      a.description,
      a.category,
      a.source,
      a.location,
      a.subcategory,
    ].join(" "),
  );
const has = (hay: string, q: string) =>
  !!q && (" " + hay + " ").includes(" " + q + " ");
export function localScore(a: Article, p: Reader, key?: keyof Place) {
  const location = normalize([a.title, a.location].join(" "));
  return p.places.reduce(
    (best, l) =>
      Math.max(
        best,
        ...(key
          ? [key]
          : (["city", "district", "state", "country"] as const)
        ).map((k) =>
          has(location, normalize(l[k]))
            ? { city: 1, district: 0.85, state: 0.65, country: 0.35, label: 0 }[
                k
              ]
            : 0,
        ),
      ),
    0,
  );
}
const important = (a: Article) =>
  a.source_status === "Official source" &&
  /Emergency|Weather|Government|Public/i.test(a.category);
export function rank(
  a: Article,
  p: Reader,
  now: number,
  weights = defaults,
  gps?: Point,
) {
  const words = text(a);
  const follow =
    p.publishers.includes(a.source) ||
    p.stories.includes(a.cluster_id || "") ||
    p.follows.some((t) => has(words, normalize(t)));
  const role = (roles[p.role] || "")
    .split(" ")
    .some((w) => has(words, normalize(w)));
  const match = p.interests.find((t) =>
    normalize(t)
      .split(" ")
      .some(
        (w) =>
          !["and", "news", "international"].includes(w) &&
          (has(words, w) ||
            has(
              words,
              w.replace(
                /^(internship|scholarship|startup|exam|scheme)s$/,
                "$1",
              ),
            )),
      ),
  );
  const language = p.languages.includes(a.language || "");
  const location = Math.max(localScore(a, p), gps && km(gps, a) <= 50 ? 1 : 0);
  const freshness = a.timestamp
    ? Math.exp(-Math.max(0, now - a.timestamp) / 86400000)
    : 0;
  const behaviour = p.tracking
    ? Math.min(
        1,
        ((p.signals[a.category] || 0) + (p.signals[a.source] || 0)) / 12 +
          (p.recent.some((q) => has(words, normalize(q))) ? 0.3 : 0),
      )
    : 0;
  const interest = Math.min(
    1,
    (follow || p.likes.includes(a.id) || p.saved.includes(a.id)
      ? 1
      : match
        ? 0.8
        : role
          ? 0.65
          : 0) + (language ? 0.35 : 0),
  );
  const official = a.source_status === "Official source";
  const score =
    weights.interest * interest +
    weights.location * location +
    weights.freshness * freshness +
    weights.behaviour * behaviour +
    weights.reliability * (official ? 1 : 0.5) +
    weights.importance * Number(important(a)) +
    weights.discovery * (1 - interest);
  const reasons = [
    follow && "Following",
    match,
    role && p.role,
    language && languages[a.language!],
    location && "Near a chosen location",
    behaviour && "Reading activity",
    official && "Official source",
    freshness > 0.36 && "Published within 24 hours",
    p.likes.includes(a.id) && "Liked",
    p.saved.includes(a.id) && "Saved",
  ].filter(Boolean);
  return {
    score,
    follow,
    why: reasons.join(" · ") || "Explore a different topic",
  };
}
function fuzzy(word: string, term: string) {
  if (term.length < 5 || Math.abs(word.length - term.length) > 1) return false;
  let i = 0,
    j = 0,
    edits = 0;
  while (i < word.length && j < term.length) {
    if (word[i] === term[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (word.length >= term.length) i++;
    if (term.length >= word.length) j++;
  }
  return edits + word.length - i + term.length - j <= 1;
}
export function feed(
  rows: Article[],
  p: Reader,
  tab: string,
  query: string,
  f: Filters,
  gps?: Point,
  now = Date.now(),
) {
  const q = normalize(query);
  const radius = Number(f.distance || q.match(/\b(\d+)\s*km\b/)?.[1]);
  const period =
    f.period || q.match(/\b(today|yesterday|last week)\b/)?.[0] || "";
  const terms = q
    .replace(
      /\b(\d+\s*km|of my location|within|today|yesterday|last week|worldwide|latest|news|updates|la|enna|nadanthuchu|for|in|the|during)\b/g,
      " ",
    )
    .split(/\s+/)
    .filter(Boolean);
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const yesterday = new Date(day);
  yesterday.setDate(day.getDate() - 1);
  const start = f.start ? +new Date(f.start + "T00:00") : 0;
  const end = f.end ? +new Date(f.end + "T23:59:59.999") : Infinity;
  const cutoff =
    period === "today"
      ? +day
      : period === "yesterday"
        ? +yesterday
        : period
          ? now - (Number(period) || 10080) * 60000
          : 0;
  const ranked = rows.flatMap((a) => {
    if (
      (a.expires && Date.parse(a.expires) < now && tab !== "Saved") ||
      a.timestamp < Math.max(start, cutoff) ||
      a.timestamp > end ||
      (period === "yesterday" && a.timestamp >= +day) ||
      ((period || f.start || f.end) && !a.timestamp)
    )
      return [];
    if (
      (f.publisher && f.publisher !== a.source) ||
      (f.language && f.language !== a.language) ||
      (f.category && a.category !== f.category) ||
      (f.location &&
        !has(normalize(a.location + " " + a.title), normalize(f.location))) ||
      (f.collection && p.collections[a.id] !== f.collection)
    )
      return [];
    if (radius && (!gps || km(gps, a) > radius)) return [];
    const words = text(a);
    if (
      !terms.every(
        (t) => has(words, t) || words.split(" ").some((w) => fuzzy(w, t)),
      )
    )
      return [];
    const r = rank(a, p, now, defaults, gps);
    const saved = p.saved.includes(a.id);
    if (
      !["Saved", "History", "Emergency"].includes(tab) &&
      !important(a) &&
      (p.hidden.includes(a.source) || p.dislikes.includes(a.id))
    )
      return [];
    switch (tab) {
      case "Saved":
        if (!saved) return [];
        break;
      case "History":
        if (!p.history.includes(a.id)) return [];
        break;
      case "Following":
        if (!r.follow && !saved) return [];
        break;
      case "Near You":
        if (!localScore(a, p, "city") && !(gps && km(gps, a) <= (radius || 50)))
          return [];
        break;
      case "District":
        if (!localScore(a, p, "district")) return [];
        break;
      case "State":
        if (!localScore(a, p, "state")) return [];
        break;
      case "National":
        if (!localScore(a, p, "country")) return [];
        break;
      case "Local":
        if (localScore(a, p) < 0.6 && !/local|regional/i.test(a.category))
          return [];
        break;
      case "India":
        if (!has(words, "india")) return [];
        break;
      case "Opportunities":
        if (
          !/\b(job|internships?|scholarships?|exams?|admissions?|placements?|hackathons?)\b/.test(
            words,
          )
        )
          return [];
        break;
      case "Home":
      case "Latest":
      case "News Showcase":
      case "For you":
      case "Explore":
      case "World":
      case "Trending":
        break;
      default:
        if (!a.category.toLowerCase().includes(tab.toLowerCase())) return [];
    }
    return [{ a, ...r }];
  });
  const sort = f.sort || tab;
  if (sort === "History")
    ranked.sort(
      (x, y) => p.history.indexOf(x.a.id) - p.history.indexOf(y.a.id),
    );
  else if (sort === "Trending") {
    const counts = new Map<string, number>();
    for (const { a } of ranked)
      for (const k of a.keywords || []) counts.set(k, (counts.get(k) || 0) + 1);
    const heat = (a: Article) =>
      (a.keywords || []).reduce((sum, k) => sum + (counts.get(k) || 0), 0) *
      Math.exp(-Math.max(0, now - a.timestamp) / 86400000);
    ranked.sort((x, y) => heat(y.a) - heat(x.a));
  } else if (sort === "For you") {
    ranked.sort((x, y) => y.score - x.score || y.a.timestamp - x.a.timestamp);
    const urgent = ranked.findIndex(
      (x) => important(x.a) && now - x.a.timestamp < 86400000,
    );
    if (urgent > 0) ranked.unshift(...ranked.splice(urgent, 1));
    for (let i = 2; i < Math.min(40, ranked.length); i++) {
      const recent = ranked.slice(i - 2, i);
      const alt = ranked.findIndex(
        ({ a }, j) =>
          j >= i &&
          j < i + 8 &&
          recent.every(
            (x) =>
              x.a.source !== a.source &&
              x.a.category !== a.category &&
              (!a.location || x.a.location !== a.location),
          ),
      );
      if (alt > i) ranked.splice(i, 0, ...ranked.splice(alt, 1));
    }
  } else ranked.sort((x, y) => y.a.timestamp - x.a.timestamp);

  // Keep the lead alert, but avoid filling the entire viewport with one agency.
  // Discovery stories can have images even when the publication date is unknown.
  if (["For you", "Explore", "World", "Home"].includes(sort)) {
    const used = new Set<string>();
    for (let i = 1; i < Math.min(40, ranked.length); i++) {
      const prev = ranked[i-1].a;
      used.add(prev.source);
      const wantPhoto = !prev.imageUrl;
      const next = ranked.findIndex(({a},j) => j >= i && !used.has(a.source) &&
        (!wantPhoto || a.imageUrl));
      if (next > i) ranked.splice(i,0,...ranked.splice(next,1));
    }
  }
  return ranked.map((x) => x.a);
}
