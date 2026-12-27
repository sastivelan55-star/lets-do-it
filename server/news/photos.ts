import { photoUrl } from "./providers.js";

type Request = { id: string; url: string };
const allowed: Record<string, RegExp> = {
  "pib.gov.in": /^\/PressRelease(?:IframePage)?\.aspx$/i,
  "www.pib.gov.in": /^\/PressRelease(?:IframePage)?\.aspx$/i,
  "www.gov.uk": /^\/government\//,
  "www.nasa.gov": /^\/[a-z0-9-]+\//,
  "science.nasa.gov": /^\/[a-z0-9-]+\//,
  "globalvoices.org": /^\/\d{4}\//,
};
export function extractPhoto(html: string, base: string) {
  const host = new URL(base).hostname;
  const embedded = Array.from(
    html.matchAll(/<img\b[^>]{0,2048}?\s(?:data-)?src=["']([^"']+)["']/gi),
    (m) => m[1],
  );
  const social = Array.from(
    html.matchAll(/<meta\b[^>]{1,4096}>/gi),
    (m) => m[0],
  )
    .filter((tag) => /(?:og:image|twitter:image)["']/i.test(tag))
    .map((tag) => tag.match(/content=["']([^"']+)/i)?.[1]);
  for (const raw of [...social, ...embedded]) {
    const image = photoUrl(raw, base);
    if (
      !image ||
      /opengraph-image|brand|emblem|avatar|icon|banner|placeholder|crown|crest|sprite|social-share|government-identity/i.test(
        image,
      )
    )
      continue;
    const url = new URL(image);
    if (host.endsWith("pib.gov.in")) {
      if (
        url.hostname === "static.pib.gov.in" &&
        /\/userfiles\/image\//i.test(url.pathname)
      )
        return image;
    } else if (host === "www.gov.uk") {
      if (
        url.hostname === "assets.publishing.service.gov.uk" &&
        url.pathname.startsWith("/media/")
      )
        return image;
    } else if (social.includes(raw) || image.includes("/uploads/"))
      return image;
  }
  return "";
}
export async function photos(requests: Request[]) {
  const queue = requests.slice(0, 12);
  const results: { id: string; image: string }[] = [];
  const deadline = AbortSignal.timeout(11000);
  const worker = async () => {
    while (queue.length && !deadline.aborted) {
      const { id, url } = queue.shift()!;
      try {
        const target = new URL(url);
        if (
          target.protocol !== "https:" ||
          target.port ||
          target.username ||
          target.password ||
          !Object.hasOwn(allowed, target.hostname) ||
          !allowed[target.hostname].test(target.pathname)
        )
          continue;
        if (target.hostname === "pib.gov.in")
          target.hostname = "www.pib.gov.in";
        if (
          target.hostname === "www.pib.gov.in" &&
          !target.searchParams.has("reg")
        ) {
          target.searchParams.set("reg", "48");
          target.searchParams.set("lang", "2");
        }
        const res = await fetch(target, {
          redirect: "error",
          signal: AbortSignal.any([deadline, AbortSignal.timeout(3200)]),
        });
        if (
          !res.ok ||
          !res.headers.get("content-type")?.includes("text/html") ||
          !res.body
        ) {
          await res.body?.cancel();
          continue;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let html = "";
        while (html.length < 500000) {
          const { value, done } = await reader.read();
          if (done) break;
          html += decoder.decode(value, { stream: true });
        }
        await reader.cancel();
        results.push({ id, image: extractPhoto(html, url) });
      } catch {
        /* A missing or slow photo must never block a headline. */
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return results;
}
