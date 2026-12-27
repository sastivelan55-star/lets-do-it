import { it, expect } from "vitest";
import { feed, filters, place, initial, rank } from "../services/newsReader";
import type { NewsArticleItem } from "../pages/PulseFlowPage";
const now = Date.now();
const item: NewsArticleItem = {
  id: "1",
  source: "A",
  timestamp: now,
  title: "Salem weather",
  category: "Weather",
  location: "Salem",
  language: "en",
  content: "",
  publishedAt: "",
  imageUrl: "",
  description: "",
};
const other = {
  ...item,
  id: "2",
  source: "B",
  title: "Chennai technology",
  location: "Chennai",
  category: "Technology",
};
const rows = [item, other];
it.each([
  "Salem la inniku enna nadanthuchu?",
  "சேலம் இன்று",
  "Salem today",
  "Saalem",
])("matches %s", (q) => {
  expect(feed(rows, initial, "Latest", q, filters, undefined, now)).toEqual([
    item,
  ]);
});
it("personalizes by city, topic and profession", () => {
  const farmer = {
    ...initial,
    places: [{ ...place, city: "Salem" }],
    role: "Farmer",
  };
  const tech = {
    ...initial,
    places: [{ ...place, city: "Chennai" }],
    interests: ["Technology"],
  };
  expect(feed(rows, farmer, "For you", "", filters)[0]).toBe(item);
  expect(feed(rows, tech, "For you", "", filters)[0]).toBe(other);
  expect(rank(item, farmer, now).score).toBeGreaterThan(
    rank(item, initial, now).score,
  );
});
it("only uses event coordinates for distance", () => {
  expect(
    feed(
      [item, { ...other, latitude: 11, longitude: 78 }],
      initial,
      "Latest",
      "within 20 km of my location",
      filters,
      { latitude: 11, longitude: 78 },
    ).map((a) => a.id),
  ).toEqual(["2"]);
});
it("respects tracking opt out, hides and filters without changing publication dates", () => {
  expect(rank(item, { ...initial, signals: { Weather: 100 } }, now)).toEqual(
    rank(item, initial, now),
  );
  expect(
    feed(rows, { ...initial, hidden: ["A"] }, "Latest", "", filters),
  ).toEqual([other]);
  expect(
    feed([{ ...item, timestamp: 0 }, other], initial, "Latest", "", {
      ...filters,
      period: "today",
      publisher: "A",
    }),
  ).toEqual([]);
});
