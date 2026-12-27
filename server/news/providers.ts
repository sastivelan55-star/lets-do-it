import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";

export type Provider = {
  name: string;
  url: string;
  category: string;
  interval: number;
  language?: string;
  location?: string;
  format?:
    | "gdelt"
    | "newsdata"
    | "newsapi"
    | "gnews"
    | "usgs"
    | "guardian"
    | "nws";
  headers?: Record<string, string>;
  daily?: number;
};

const government = "https://www.gov.uk/government/organisations/";
export function providers(env: NodeJS.ProcessEnv): Provider[] {
  const feeds: Provider[] = [
    {
      name: "National Weather Service",
      format: "nws",
      category: "Weather",
      url: "https://api.weather.gov/alerts/active?severity=Extreme,Severe",
      interval: 300,
      language: "en",
      location: "United States",
      headers: {
        "User-Agent": "LifeOS News (https://lets-do-it-cr4w.vercel.app)",
        Accept: "application/geo+json",
      },
    },
    {
      name: "USGS",
      url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson",
      format: "usgs",
      interval: 300,
      category: "Emergency",
    },
    {
      name: "Global Voices",
      url: "https://globalvoices.org/feed/",
      category: "World",
      language: "en",
      interval: 900,
    },
    {
      name: "Global Voices India",
      url: "https://globalvoices.org/-/world/south-asia/india/feed/",
      category: "India",
      language: "en",
      location: "India",
      interval: 1800,
    },
    {
      name: "PIB Chennai",
      url: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=11&Regid=6&reg=6",
      category: "Local",
      location: "Chennai, Tamil Nadu, India",
      language: "ta",
      interval: 900,
    },
    {
      name: "PIB Hindi",
      url: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3",
      category: "India",
      location: "India",
      interval: 600,
    },
    {
      name: "GOV.UK",
      url: "https://www.gov.uk/search/news-and-communications.atom",
      category: "World",
      location: "United Kingdom",
      interval: 600,
    },
    {
      name: "Department for Education",
      url: government + "department-for-education.atom",
      category: "Education",
      location: "United Kingdom",
      interval: 900,
    },
    {
      name: "Department for Work and Pensions",
      url: government + "department-for-work-pensions.atom",
      category: "Employment",
      location: "United Kingdom",
      interval: 900,
    },
    {
      name: "NASA",
      url: "https://www.nasa.gov/news-release/feed/",
      category: "Science",
      interval: 1800,
    },
    {
      name: "GDELT",
      url: "https://data.gdeltproject.org/gdeltv2/lastupdate.txt",
      category: "World",
      interval: 900,
      format: "gdelt",
    },
  ];
  // Only operator-configured endpoints. No request parameter can select a fetch URL.
  if (env.NEWS_LICENSED_FEEDS) {
    let extra: Provider[] = [];
    try {
      const entries = JSON.parse(env.NEWS_LICENSED_FEEDS);
      if (Array.isArray(entries)) extra = entries;
    } catch {
      console.warn("Invalid NEWS_LICENSED_FEEDS");
    }
    for (const feed of extra.slice(0, 12)) {
      if (
        !feed ||
        typeof feed.url !== "string" ||
        !URL.canParse(feed.url) ||
        typeof feed.name !== "string" ||
        typeof feed.category !== "string" ||
        feed.name in Object.prototype
      )
        continue;
      const url = new URL(feed.url);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        !feed.name ||
        !feed.category ||
        feeds.some((f) => f.name === feed.name || f.url === url.href)
      )
        continue;
      feeds.push({
        name: feed.name,
        url: url.href,
        category: feed.category,
        language: feed.language,
        location: feed.location,
        interval: Math.max(300, Number(feed.interval) || 1800),
      });
    }
  }
  const country = /^[a-z]{2}$/.test(env.NEWS_COUNTRY || "")
    ? env.NEWS_COUNTRY
    : "in";
  for (const format of ["gnews", "newsdata", "newsapi"] as const) {
    const name = format.toUpperCase();
    const key = env[name + "_API_KEY"];
    const daily = Math.floor(Number(env[name + "_DAILY_REQUESTS"]));
    if (!key || !(daily > 0) || env[name + "_LICENSED"] !== "true") continue;
    const url =
      format === "gnews"
        ? "https://gnews.io/api/v4/top-headlines?country=" +
          country +
          "&apikey=" +
          encodeURIComponent(key)
        : format === "newsdata"
          ? "https://newsdata.io/api/1/latest?country=" +
            country +
            "&apikey=" +
            encodeURIComponent(key)
          : "https://newsapi.org/v2/top-headlines?country=" + country;
    feeds.push({
      name,
      format,
      url,
      category: "World",
      location: country === "in" ? "India" : country,
      daily,
      interval: Math.max(300, Math.ceil(86400 / daily)),
      headers: format === "newsapi" ? { "X-Api-Key": key } : undefined,
    });
  }
  const daily = Math.floor(Number(env.GUARDIAN_DAILY_REQUESTS));
  if (env.GUARDIAN_LICENSED === "true" && env.GUARDIAN_API_KEY && daily > 0)
    feeds.push({
      name: "The Guardian",
      category: "World",
      language: "en",
      format: "guardian",
      daily,
      interval: Math.max(300, Math.ceil(86400 / daily)),
      url:
        "https://content.guardianapis.com/search?order-by=newest&page-size=40&show-fields=byline,lastModified,trailText,thumbnail&api-key=" +
        encodeURIComponent(env.GUARDIAN_API_KEY),
    });
  return feeds;
}

export function normalizeUrl(input: string) {
  try {
    const url = new URL(input);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href.length > 2048
    )
      return "";
    url.hash = "";
    for (const k of [...url.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$|mc_[ce]id$)/i.test(k))
        url.searchParams.delete(k);
    url.searchParams.sort();
    return url.href;
  } catch {
    return "";
  }
}

export function photoUrl(value: unknown, base: string) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.replaceAll("&amp;", "&"), base);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.href.length > 2048 ||
      /\b(?:pixel|spacer|tracker|favicon|logo|default-social)\b/i.test(
        url.pathname,
      )
    )
      return "";
    return url.href;
  } catch {
    return "";
  }
}
function feedImage(row: Record<string, any>) {
  for (const el of [
    row.thumbnail,
    row.group?.thumbnail,
    row.group?.content,
    row.content,
    row.enclosure,
    row.image,
  ].flat()) {
    const url = el?.["@_url"] || el?.url;
    if (
      url &&
      (!el["@_type"] || el["@_type"].startsWith("image/")) &&
      el["@_medium"] !== "video"
    )
      return url;
  }
  for (const raw of [row.encoded, row.description, row.summary, row.content]) {
    const html = raw?.["#text"] || raw;
    if (typeof html === "string") {
      const src = html.match(
        /<img\b[^>]*?\s(?:data-)?src=["']([^"']+)["']/i,
      )?.[1];
      if (src) return src;
    }
  }
}
const clean = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
function date(raw: unknown) {
  if (!raw || (typeof raw !== "number" && typeof raw !== "string")) return null;
  const t = new Date(raw);
  return Number.isFinite(t.valueOf()) ? t.toISOString() : null;
}
const categories: [RegExp, string][] = [
  [/\b(cyclone|tsunami|flood warning|evacuation)\b/i, "Emergency"],
  [/\b(jobs?|hiring|recruitment|vacancies)\b/i, "Employment"],
  [/\b(schools?|education|exams?|universities|students?)\b/i, "Education"],
  [/\b(tech|software|ai|technology|semiconductor)\b/i, "Technology"],
  [/\b(markets?|economy|bank|business|stocks?)\b/i, "Business"],
  [/\b(cricket|football|tennis|sports)\b/i, "Sports"],
  [/\b(film|cinema|music|movie)\b/i, "Entertainment"],
  [/\b(health|hospital|disease|vaccine)\b/i, "Health"],
];
function language(title: string, hint?: string) {
  if (/\p{Script=Tamil}/u.test(title)) return "ta";
  if (/\p{Script=Devanagari}/u.test(title)) return hint || "hi";
  if (/\p{Script=Telugu}/u.test(title)) return "te";
  if (/\p{Script=Malayalam}/u.test(title)) return "ml";
  if (/\p{Script=Kannada}/u.test(title)) return "kn";
  return hint || "und";
}
function article(
  p: Provider,
  title: string,
  link: string,
  published: unknown,
  publisher: string,
  info: {
    language?: string;
    location?: string;
    updated?: unknown;
    description?: string;
    image?: string;
    author?: string;
    coordinates?: number[];
    expires?: string;
    severity?: string;
  },
) {
  const url = normalizeUrl(link);
  title = clean(title).slice(0, 500);
  if (!url || !title || title === "[Removed]") return;
  const place = title.match(
    /\b(?:Salem|Chennai|Tamil Nadu|Coimbatore|Madurai|Delhi|Mumbai|Bengaluru|Tiruvallur|Chengalpattu|Kanchipuram|Kerala|Karnataka|India|[A-Z][a-z]+ [Dd]istrict)\b|சேலம்|சென்னை|தமிழ்நாடு|மதுரை|கோயம்புத்தூர்/gu,
  );
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const words =
    title
      .toLowerCase()
      .normalize("NFKC")
      .match(/[\p{L}\p{M}\d]{3,}/gu) || [];
  const keys = [...new Set(words)]
    .filter((w) => !["for", "and", "the", "with", "from", "into"].includes(w))
    .slice(0, 14);
  const [longitude, latitude] = info.coordinates || [];
  const event =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;
  const description = clean(info.description).slice(0, 280);
  const official = [
    "USGS",
    "NASA",
    "PIB Chennai",
    "PIB Hindi",
    "GOV.UK",
    "Department for Education",
    "Department for Work and Pensions",
    "National Weather Service",
  ].includes(p.name);
  return {
    id: createHash("sha256").update(url).digest("hex"),
    domain: new URL(url).hostname,
    author: clean(info.author).slice(0, 120),
    ...(event ? { latitude, longitude } : {}),
    expires: date(info.expires),
    severity: info.severity,
    fingerprint: hash(title + " " + description),
    cluster_id: hash([...keys].sort().join(" ") || title),
    keywords: keys,
    entities: [
      ...new Set([...(place || []), ...(title.match(/\b[A-Z]{2,}\b/g) || [])]),
    ],
    source_status: official ? "Official source" : "Publisher report",
    summary_status: "not_requested",
    subcategory: categories.find(([re]) => re.test(title))?.[1],
    country: p.location?.split(", ").at(-1),
    state: place?.find((x) => /Tamil Nadu|Kerala|Karnataka|தமிழ்நாடு/i.test(x)),
    district: place?.find((x) => /district/i.test(x)),
    city: place?.find((x) =>
      /chennai|salem|madurai|delhi|mumbai|coimbatore|bengaluru|சென்னை|சேலம்/i.test(
        x,
      ),
    ),
    url,
    title,
    source: (clean(publisher) || new URL(url).hostname).slice(0, 100),
    provider: p.name,
    category:
      p.category === "World"
        ? categories.find(([re]) => re.test(title))?.[1] || p.category
        : p.category,
    description,
    image_url: photoUrl(info.image, url),
    published_at: date(published),
    source_updated: date(info.updated),
    language: language(
      title,
      info.language || p.language || (official ? "en" : undefined),
    ),
    location: [
      ...new Set([...(place || []), info.location, p.location].filter(Boolean)),
    ]
      .join(", ")
      .slice(0, 160),
  };
}
export type Story = NonNullable<ReturnType<typeof article>>;
const xml = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  removeNSPrefix: true,
});
export function parseProvider(p: Provider, body: string): Story[] {
  const result: Story[] = [];
  const push = (item: Story | undefined) => {
    if (item) result.push(item);
  };
  if (!p.format) {
    if (/<!ENTITY/i.test(body)) throw Error("unsafe XML");
    const doc = xml.parse(body);
    const channel = doc.rss?.channel || doc.feed;
    if (!channel) throw Error("invalid feed");
    const entries = channel.item || channel.entry || [];
    for (const row of [entries].flat().slice(0, 60)) {
      const links = [row.link].flat();
      const link = links.find((l) => l?.["@_rel"] === "alternate") || links[0];
      push(
        article(
          p,
          row.title?.["#text"] || row.title,
          link?.["@_href"] || link?.["#text"] || link,
          row.pubDate || row.published || row.date,
          p.name,
          {
            updated: row.updated,
            author: row.creator || row.author?.name || row.author,
            image: feedImage(row),
            language: channel.language || channel["@_lang"],
            description:
              p.name === "NASA" || p.name.startsWith("Global Voices")
                ? ""
                : row.description?.["#text"] ||
                  row.description ||
                  row.summary?.["#text"] ||
                  row.summary,
          },
        ),
      );
    }
    if ([entries].flat().length && !result.length)
      throw Error("invalid entries");
  } else {
    const data = JSON.parse(body);
    const rows =
      data.features || data.articles || data.results || data.response?.results;
    if (!Array.isArray(rows)) throw Error("invalid data");
    for (const row of rows.slice(0, 60)) {
      if (p.format === "guardian") {
        push(
          article(p, row.webTitle, row.webUrl, row.webPublicationDate, p.name, {
            updated: row.fields?.lastModified,
            description: row.fields?.trailText,
            author: row.fields?.byline,
            image: row.fields?.thumbnail,
          }),
        );
      } else if (p.format === "nws") {
        const e = row.properties;
        if (e.status === "Actual" && Date.parse(e.expires) > Date.now())
          push(
            article(p, e.headline, row.id, e.sent, p.name, {
              location: e.areaDesc,
              description: e.description,
              expires: e.expires,
              severity: e.severity,
            }),
          );
      } else if (p.format === "usgs") {
        const e = row.properties;
        push(
          article(p, e.title, e.url, e.time, p.name, {
            location: e.place,
            coordinates:
              row.geometry?.type === "Point"
                ? row.geometry.coordinates
                : undefined,
            updated: e.updated,
            language: "en",
          }),
        );
      } else {
        // GDELT seendate is observation time, never use it as publication time.
        push(
          article(
            p,
            row.title,
            row.url || row.link,
            row.publishedAt || (row.pubDate ? row.pubDate + " UTC" : null),
            row.source?.name || row.source_name || row.domain,
            {
              language: row.language,
              author: row.author || row.creator?.[0],
              description: row.description,
              image:
                row.socialimage || row.image || row.image_url || row.urlToImage,
              location: Array.isArray(row.country)
                ? row.country.join(", ")
                : undefined,
            },
          ),
        );
      }
    }
  }
  return result;
}
