import {feed,filters,initial} from '../services/newsReader';
import { it, expect } from "vitest";
import { gkgRows } from "../../server/news/gdelt";
import { parseProvider, providers } from "../../server/news/providers";
import { extractPhoto } from "../../server/news/photos";
it("uses official active alerts without the rejected limit parameter", () => {
  const nws = providers({}).find((p) => p.format === "nws")!;
  expect(new URL(nws.url).searchParams.has("limit")).toBe(false);
  expect(nws.headers?.Accept).toBe("application/geo+json");
});
it("maps GKG title, publisher and photo without inventing publication time", () => {
  const row = Array(27).fill("");
  row[1] = "20260310160000";
  row[3] = "example.org";
  row[4] = "https://example.org/story";
  row[18] = "https://example.org/story.jpg?b=2&a=1";
  row[26] = "<PAGE_TITLE>Research &amp; discovery</PAGE_TITLE>";
  const result = parseProvider(
    providers({}).find((p) => p.format === "gdelt")!,
    gkgRows(row.join("\t")),
  );
  expect(result[0]).toMatchObject({
    published_at: null,
    title: "Research & discovery",
    image_url: row[18],
  });
});
it("chooses article photos over generic branding and rejects unsafe links", () => {
  const html =
    '<meta property="og:image" content="https://pib.gov.in/images/indian-emblem.png"><img src="https://static.pib.gov.in/WriteReadData/userfiles/image/example.jpeg">';
  expect(extractPhoto(html, "https://pib.gov.in/")).toContain(
    "/userfiles/image/",
  );
  expect(
    extractPhoto(
      '<meta property="og:image" content="javascript:void(0)">',
      "https://www.nasa.gov/",
    ),
  ).toBe("");
});

it('surfaces real illustrated stories alongside repeated alerts without changing Latest',()=>{
 const alert={id:'1',source:'NWS',timestamp:Date.now(),title:'Warning',category:'Weather',content:'',description:'',publishedAt:'',imageUrl:''};
 const story={...alert,id:'3',source:'Report',timestamp:0,imageUrl:'https://example.org/photo.jpg'};
 const rows=[alert,{...alert,id:'2'},story];
 expect(feed(rows,initial,'Explore','',filters)[1]).toBe(story);
 expect(feed(rows,initial,'Latest','',filters)[2]).toBe(story);
});
