/**
 * Post-scrape image classification & selection helpers (ES module).
 * Scrape.js has parallel junk rules for injection; keep both in sync when changing filters.
 */

const JUNK_RE =
  /avatar|avt-|emoji|badge|sprite|star_shop|top_choice|guarantee|icon_|logo_|watermark|qrcode|qr_code/i;
const BANNER_RE = /resize(?:-png|-webp)?:(\d{3,4}):(\d{2,3})(?:\.|$|\?)/i;
const TINY_RE = /(?:resize|crop)(?:-png|-webp)?:(\d{1,3}):(\d{1,3})/i;

export function fingerprintUrl(url) {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/([a-f0-9]{20,}[^/~]*)/i);
    if (m) return m[1].toLowerCase().replace(/\.(webp|jpeg|jpg|png|heic|image)$/i, "");
    const path = u.pathname
      .replace(/~tplv-[^/]+/i, "")
      .replace(/:\d+:\d+/g, "")
      .replace(/\.(webp|jpeg|jpg|png|heic|image)$/i, "");
    return path.split("/").filter(Boolean).slice(-1)[0] || path;
  } catch {
    return String(url).split("?")[0];
  }
}

export function isJunkImageUrl(url) {
  if (!url || typeof url !== "string") return true;
  if (!/^https?:\/\//.test(url)) return true;
  if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(url)) return true;
  if (JUNK_RE.test(url)) return true;
  if (/tiktokx-cropcenter:\d+:\d+/i.test(url)) return true;
  if (/resize-(?:png|webp):\d{1,2}:\d{1,2}/i.test(url)) return true;
  const tiny = url.match(TINY_RE);
  if (tiny) {
    const w = +tiny[1];
    const h = +tiny[2];
    if (w > 0 && h > 0 && (w < 150 || h < 150) && w < 400 && h < 400) return true;
  }
  const banner = url.match(BANNER_RE);
  if (banner) {
    const w = +banner[1];
    const h = +banner[2];
    if (w >= 600 && h > 0 && w / h >= 4) return true; // wide shop banners
  }
  return false;
}

export function preferLargeVariant(url) {
  return String(url)
    .replace(/~tplv-([^/:]+)-resize-webp:\d+:\d+/i, "~tplv-$1-resize-webp:1200:1200")
    .replace(/~tplv-([^/:]+)-resize:\d+:\d+/i, "~tplv-$1-resize:1200:1200");
}

export function normalizeGallery(urls, max = 80) {
  const seen = new Set();
  const out = [];
  for (const url of urls || []) {
    if (isJunkImageUrl(url)) continue;
    const fp = fingerprintUrl(url);
    if (seen.has(fp)) continue;
    seen.add(fp);
    out.push(preferLargeVariant(url));
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Suggest 4–8 reference images: prefer cover, then detail; skip related/junk.
 * @param {{ cover?: string[], detail?: string[], gallery?: string[], selectedImages?: string[] }} product
 * @param {{ max?: number }} opts
 */
export function suggestSelectedImages(product, opts = {}) {
  const max = opts.max ?? 8;
  if (Array.isArray(product?.selectedImages) && product.selectedImages.length) {
    const listing = productImageFingerprints({ ...product, selectedImages: [] });
    const hasListing = !!((product?.gallery?.length || 0) +
      (product?.coverImages?.length || product?.imagesByRole?.cover?.length || 0) +
      (product?.detailImages?.length || product?.imagesByRole?.detail?.length || 0));
    const selected = normalizeGallery(product.selectedImages, max)
      .filter((url) => !hasListing || listing.has(fingerprintUrl(url)));
    if (selected.length) return selected;
  }
  const cover = product?.imagesByRole?.cover || product?.coverImages || [];
  const detail = product?.imagesByRole?.detail || product?.detailImages || [];
  const gallery = product?.gallery || [];
  const related = new Set((product?.relatedImages || product?.imagesByRole?.related || []).map(fingerprintUrl));
  const candidates = gallery.filter((url) => !related.has(fingerprintUrl(url)));
  return normalizeGallery([...cover, ...detail, ...candidates], max);
}

/** Fingerprints of listing images that belong to this product (not related/junk). */
export function productImageFingerprints(product) {
  const related = new Set(
    (product?.relatedImages || product?.imagesByRole?.related || []).map(fingerprintUrl),
  );
  const junk = new Set((product?.junkImages || product?.imagesByRole?.junk || []).map(fingerprintUrl));
  // Allowlist = gallery/cover/detail only. Never selectedImages (can carry another SP).
  const raw = [
    ...(product?.gallery || []),
    ...(product?.coverImages || product?.imagesByRole?.cover || []),
    ...(product?.detailImages || product?.imagesByRole?.detail || []),
  ];
  const out = new Set();
  for (const url of raw) {
    if (!url || typeof url !== "string") continue;
    if (!/^https?:\/\//.test(url)) continue;
    if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(url)) continue;
    if (JUNK_RE.test(url)) continue;
    const fp = fingerprintUrl(url);
    if (!fp || related.has(fp) || junk.has(fp)) continue;
    out.add(fp);
  }
  return out;
}

/** Normalized listing URLs for this product (display / fallback). */
export function productImagePool(product) {
  const allowed = productImageFingerprints(product);
  const raw = [
    ...(product?.gallery || []),
    ...(product?.coverImages || product?.imagesByRole?.cover || []),
    ...(product?.detailImages || product?.imagesByRole?.detail || []),
    ...(product?.selectedImages || []),
  ];
  return normalizeGallery(raw.filter((url) => allowed.has(fingerprintUrl(url))), 80);
}

/**
 * Keep only images for this product. Prefer the user's selection when it still
 * matches the listing; otherwise fall back to saved selectedImages / suggestions.
 */
export function resolveProductImageUrls(product, preferred = [], max = 6) {
  const allowed = productImageFingerprints(product);
  const pick = (urls) => {
    const out = [];
    const seen = new Set();
    for (const url of urls || []) {
      const key = String(url || "").trim();
      if (!key) continue;
      const fp = fingerprintUrl(key);
      if (!allowed.has(fp) || seen.has(fp)) continue;
      seen.add(fp);
      // Keep the listing URL as-is — rewriting size often 404s when attaching from Grok.
      out.push(key);
      if (out.length >= max) break;
    }
    return out;
  };
  const fromPreferred = pick(preferred);
  if (fromPreferred.length) return fromPreferred;
  const fromSaved = pick(product?.selectedImages || []);
  if (fromSaved.length) return fromSaved;
  return suggestSelectedImages({ ...product, selectedImages: [] }, { max }).slice(0, max);
}

export function classifyRoles(product) {
  const cover = normalizeGallery(product?.coverImages || product?.imagesByRole?.cover || [], 24);
  const detail = normalizeGallery(product?.detailImages || product?.imagesByRole?.detail || [], 40);
  const related = normalizeGallery(product?.relatedImages || product?.imagesByRole?.related || [], 40);
  const junk = normalizeGallery(product?.junkImages || product?.imagesByRole?.junk || [], 40);
  const all = normalizeGallery([...(product?.gallery || []), ...cover, ...detail], 80);
  return {
    cover: cover.length ? cover : all.slice(0, product?.expectedCoverCount || 12),
    detail,
    related,
    junk,
    gallery: all,
  };
}

/** Character reference photos stored as data URLs. */
export function characterPhotos(character) {
  return (character?.referenceImages || [])
    .map((item) => (typeof item === "string" ? item : item?.dataUrl))
    .filter((url) => typeof url === "string" && url.startsWith("data:image"));
}
