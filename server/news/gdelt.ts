import { inflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";

// GKG 2.1 is an official 15-minute snapshot. Field 1 is discovery, not publication.
export function gkgRows(tsv: string) {
  const rows = [];
  const domains = new Map<string, number>();
  for (const line of tsv.split("\n")) {
    const fields = line.split("\t");
    const title = fields[26]
      ?.match(/<PAGE_TITLE>([^<]+)<\/PAGE_TITLE>/)?.[1]
      ?.trim();
    const domain = fields[3];
    if (
      !title ||
      !domain ||
      !/^https?:\/\//i.test(fields[4]) ||
      !/^https:\/\//i.test(fields[18])
    )
      continue;
    if ((domains.get(domain) || 0) >= 3) continue;
    domains.set(domain, (domains.get(domain) || 0) + 1);
    rows.push({
      title: title
        .replaceAll("&amp;", "&")
        .replaceAll("&#39;", "'")
        .replaceAll("&quot;", '"'),
      url: fields[4],
      domain,
      socialimage: fields[18],
    });
    if (rows.length === 60) break;
  }
  if (!rows.length) throw Error("No valid GKG entries");
  return JSON.stringify({ articles: rows });
}
export async function latestGkg(manifest: string, signal: AbortSignal) {
  const match = manifest.match(
    /^(\d+)\s+([a-f0-9]{32})\s+https?:\/\/data\.gdeltproject\.org\/gdeltv2\/(\d{14}\.gkg\.csv\.zip)\s*$/im,
  );
  if (!match || Number(match[1]) > 16_000_000)
    throw Error("Invalid GKG manifest");
  const res = await fetch("https://data.gdeltproject.org/gdeltv2/" + match[3], {
    signal,
    redirect: "error",
  });
  if (!res.ok || !res.body) throw Error("GKG download failed");
  const zip = Buffer.alloc(Number(match[1]));
  let pos = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (pos + value.length > zip.length) {
      await reader.cancel();
      throw Error("Oversized GKG");
    }
    zip.set(value, pos);
    pos += value.length;
  }
  if (
    pos !== zip.length ||
    createHash("md5").update(zip).digest("hex") !== match[2] ||
    zip.readUInt32LE(0) !== 0x04034b50 ||
    zip.readUInt16LE(8) !== 8
  )
    throw Error("Invalid GKG archive");
  const offset = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
  return gkgRows(
    inflateRawSync(zip.subarray(offset), {
      maxOutputLength: 96_000_000,
    }).toString("utf8"),
  );
}
