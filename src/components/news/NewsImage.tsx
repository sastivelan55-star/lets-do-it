import { useState } from "react";
import type { NewsArticleItem } from "../../pages/PulseFlowPage";
import { sanitizeMediaUrl } from "../../utils/urlSanitizer";

function publisherImage(url?: string) {
  try {
    const site = new URL(url || "");
    if (site.hostname === "api.weather.gov")
      return "https://www.weather.gov/images/nws/noaa_logo.png";
    if (site.hostname.endsWith("pib.gov.in"))
      return "https://static.pib.gov.in/WriteReadData/specificdocs/photo/2021/aug/ph202183101.png";
    return site.protocol === "https:" ? site.origin + "/favicon.ico" : "";
  } catch {
    return "";
  }
}
export function NewsImage({
  item,
  height,
}: {
  item: NewsArticleItem;
  height: number;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const photo = sanitizeMediaUrl(item.imageUrl);
  const original = photo?.startsWith("https:") && !failed.includes(photo);
  const src = original ? photo : publisherImage(item.url);
  const small = height <= 90;
  return (
    <div
      style={{
        width: small ? height : "100%",
        height,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        borderRadius: small ? 8 : 12,
        background: "rgba(128,142,160,.1)",
        marginBottom: small ? 0 : 12,
      }}
    >
      {src && !failed.includes(src) ? (
        <img
          src={src}
          alt={original ? item.title : item.source + " publisher icon"}
          title={
            original ? "Publisher image" : "Publisher icon · " + item.source
          }
          loading="lazy"
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailed((v) => [...v, src])}
          onLoad={(e) => {
            if (original && e.currentTarget.naturalWidth < 48)
              setFailed((v) => [...v, src]);
          }}
          style={{
            width: original ? "100%" : small ? 32 : 62,
            height: original ? "100%" : small ? 32 : 62,
            objectFit: original ? "cover" : "contain",
            minHeight: 0,
            maxHeight: height,
          }}
        />
      ) : (
        <span
          aria-label={item.source}
          style={{ fontWeight: 700, fontSize: small ? 16 : 28 }}
        >
          {item.source.slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}
