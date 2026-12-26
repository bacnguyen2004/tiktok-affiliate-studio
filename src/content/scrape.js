/**
 * Injected into TikTok Shop PDP / Security Check pages.
 * Returns { ok, security, product } — never throws across the bridge.
 */
(() => {
  function isSecurityCheckPage() {
    const title = (document.title || "").trim();
    const text = (document.body?.innerText || "").slice(0, 4000);
    const hasRouter = !!document.querySelector("script#__MODERN_ROUTER_DATA__");
    const onProductPath = /\/view\/product\/\d{10,}/.test(location.href);
    const hasProductDom = !!document.querySelector(
      '[class*="product"], [data-e2e*="product"], img[src*="ibyteimg"], img[src*="tiktokcdn"]'
    );
    const hasProductMarkers = hasRouter || (onProductPath && hasProductDom);

    if (title === "Security Check" || /security check/i.test(title)) {
      if (hasProductMarkers && !visibleCaptchaUi()) return false;
      return true;
    }
    if (visibleCaptchaUi() && !hasRichProductPayload()) return true;
    if (/verify you are human|are you a human|captcha/i.test(text) && !hasRichProductPayload()) {
      return visibleCaptchaUi() || !!document.querySelector("#captcha_container, #captcha-config");
    }
    return false;
  }

  function visibleCaptchaUi() {
    const nodes = document.querySelectorAll(
      "#captcha_container, [class*='captcha'], [id*='captcha'], iframe[src*='captcha']"
    );
    for (const el of nodes) {
      const r = el.getBoundingClientRect?.();
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") continue;
      if (r && (r.width < 8 || r.height < 8)) continue;
      return true;
    }
    return false;
  }

  function hasRichProductPayload() {
    try {
      const raw = document.querySelector("script#__MODERN_ROUTER_DATA__")?.textContent;
      if (!raw || raw.length < 200) return false;
      return /product_info|"images"\s*:/.test(raw);
    } catch {
      return false;
    }
  }

  function parseRouterData() {
    const el = document.querySelector("script#__MODERN_ROUTER_DATA__");
    if (!el?.textContent) return null;
    try {
      return JSON.parse(el.textContent);
    } catch {
      return null;
    }
  }

  function looksLikeProductInfo(obj) {
    if (!obj || typeof obj !== "object") return false;
    const id = obj.product_id || obj.productId || obj.id;
    const title =
      obj.title ||
      obj.product_name ||
      obj.productName ||
      obj?.product_base?.title ||
      obj?.product_base?.product_name;
    const images =
      obj.images ||
      obj.image ||
      obj.gallery ||
      obj?.product_base?.images ||
      obj?.product_base?.image;
    return !!(id || title) && !!(images || title);
  }

  function findProductInfo(root) {
    const hits = [];
    const seen = new Set();
    function walk(node, depth) {
      if (!node || depth > 14) return;
      if (typeof node !== "object") return;
      if (seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        for (const item of node) walk(item, depth + 1);
        return;
      }
      if (looksLikeProductInfo(node)) hits.push(node);
      if (node.product_info && looksLikeProductInfo(node.product_info)) hits.push(node.product_info);
      if (node.component_data?.product_info && looksLikeProductInfo(node.component_data.product_info)) {
        hits.push(node.component_data.product_info);
      }
      for (const k of Object.keys(node)) walk(node[k], depth + 1);
    }
    walk(root, 0);
    if (!hits.length) return null;
    const target = location.pathname.match(/\/product\/(\d{10,})/)?.[1] ||
      new URL(location.href).searchParams.get("product_id");
    // Prefer the requested listing over richer cards from the recommendation feed.
    let best = null;
    let bestRank = -1;
    let bestSize = -1;
    for (const candidate of new Set(hits)) {
      const id = candidate.product_id ?? candidate.productId ?? candidate.product_base?.product_id ?? candidate.id;
      const idStr = id != null ? String(id).trim() : "";
      const isImpreciseNumber = typeof id === "number" && !Number.isSafeInteger(id);
      const exact = !!target && !isImpreciseNumber && idStr === String(target);
      // Reject any candidate (string or numeric) whose 10+ digit ID does not match the target URL product ID.
      if (target && idStr && !exact && /^\d{10,}$/.test(idStr)) continue;
      if (target && isImpreciseNumber) continue;
      const rank = (exact ? 4 : 0) + (candidate.product_base ? 2 : 0) + (candidate.images ? 1 : 0);
      if (rank < bestRank) continue;
      const size = JSON.stringify(candidate).length;
      if (rank > bestRank || size > bestSize) {
        best = candidate;
        bestRank = rank;
        bestSize = size;
      }
    }
    return best;
  }

  function pickBestUrl(urlList) {
    if (!Array.isArray(urlList) || !urlList.length) return "";
    const scored = urlList
      .filter((u) => typeof u === "string" && /^https?:\/\//.test(u))
      .map((u) => {
        let score = u.length;
        if (/~tplv-.*resize[^/]*:(\d+):(\d+)/i.test(u)) {
          const m = u.match(/:(\d+):(\d+)/);
          if (m) score = Math.max(+m[1], +m[2]) * 10;
        }
        if (/origin|original|noop|imageview/i.test(u)) score += 5000;
        if (/\.heic|\.png|\.jpeg|\.jpg/i.test(u)) score += 200;
        if (/webp/i.test(u)) score += 50;
        return { u, score };
      })
      .sort((a, b) => b.score - a.score);
    return scored[0]?.u || urlList[0] || "";
  }

  function fingerprintUrl(url) {
    try {
      const u = new URL(url);
      // Stable id is usually the hex blob before ~tplv-
      const m = u.pathname.match(/\/([a-f0-9]{20,}[^/~]*)/i);
      if (m) return m[1].toLowerCase().replace(/\.(webp|jpeg|jpg|png|heic|image)$/i, "");
      const path = u.pathname
        .replace(/~tplv-[^/]+/i, "")
        .replace(/:\d+:\d+/g, "")
        .replace(/\.(webp|jpeg|jpg|png|heic|image)$/i, "");
      return path.split("/").filter(Boolean).slice(-1)[0] || path;
    } catch {
      return url.split("?")[0];
    }
  }

  /** Soft filter — bỏ avatar/icon/badge/banner; giữ ảnh SP thật. */
  function isJunkImageUrl(url) {
    if (!url || typeof url !== "string") return true;
    if (!/^https?:\/\//.test(url)) return true;
    if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(url)) return true;
    if (/avatar|avt-|emoji|badge|sprite|star_shop|top_choice|guarantee|watermark|qrcode|qr_code/i.test(url)) {
      return true;
    }
    if (/tiktokx-cropcenter:\d+:\d+/i.test(url)) return true;
    if (/resize-(?:png|webp):\d{1,2}:\d{1,2}/i.test(url)) return true; // <100px chips
    const tiny = url.match(/(?:resize|crop)(?:-png|-webp)?:(\d{1,3}):(\d{1,3})/i);
    if (tiny) {
      const w = +tiny[1];
      const h = +tiny[2];
      if (w > 0 && h > 0 && (w < 150 || h < 150) && w < 400 && h < 400) return true;
    }
    const banner = url.match(/resize(?:-png|-webp)?:(\d{3,4}):(\d{2,3})(?:\.|$|\?)/i);
    if (banner) {
      const w = +banner[1];
      const h = +banner[2];
      if (w >= 600 && h > 0 && w / h >= 4) return true;
    }
    return false;
  }

  function collectImageUrlsFromValue(val, out) {
    if (!val) return;
    if (typeof val === "string") {
      if (/^https?:\/\//.test(val) && /(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(val)) out.push(val);
      return;
    }
    if (Array.isArray(val)) {
      if (val.length && typeof val[0] === "string") {
        const best = pickBestUrl(val);
        if (best) out.push(best);
        else val.forEach((x) => collectImageUrlsFromValue(x, out));
        return;
      }
      val.forEach((x) => collectImageUrlsFromValue(x, out));
      return;
    }
    if (typeof val === "object") {
      if (Array.isArray(val.url_list)) {
        const best = pickBestUrl(val.url_list);
        if (best) out.push(best);
      } else if (typeof val.url === "string") {
        out.push(val.url);
      } else if (typeof val.uri === "string" && /^https?:/.test(val.uri)) {
        out.push(val.uri);
      }
      for (const k of Object.keys(val)) {
        if (/image|gallery|cover|photo|pic|banner|media|thumb|url_list|urls/i.test(k)) {
          collectImageUrlsFromValue(val[k], out);
        }
      }
    }
  }

  /** Ảnh bìa chính từ product_base.images (ưu tiên cao nhất). */
  function pickSkuImage(s) {
    if (!s || typeof s !== "object") return "";
    const raw = [];
    harvestSkuUrls(s, raw, 0);
    for (const url of raw) {
      const n = acceptSkuImage(url);
      if (n) return n;
    }
    return "";
  }

  function harvestSkuUrls(node, out, depth) {
    if (!node || depth > 6) return;
    if (typeof node === "string") {
      if (/^https?:\/\//.test(node) && /(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(node)) out.push(node);
      return;
    }
    if (Array.isArray(node)) {
      node.slice(0, 30).forEach((x) => harvestSkuUrls(x, out, depth + 1));
      return;
    }
    if (typeof node !== "object") return;
    for (const k of Object.keys(node)) harvestSkuUrls(node[k], out, depth + 1);
  }

  function collectNamedSpecImages(info) {
    const out = [];
    const seen = new Set();
    function walk(node, depth) {
      if (!node || depth > 8 || typeof node !== "object") return;
      if (seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        node.slice(0, 80).forEach((x) => walk(x, depth + 1));
        return;
      }
      const name = String(
        node.spec_value || node.prop_value || node.value_name || node.spec_value_name || node.name || "",
      ).trim();
      const raw = [];
      collectImageUrlsFromValue(
        node.image || node.img || node.spec_image || node.icon || node.thumbnail || node.sku_img || node.pic,
        raw,
      );
      if (name && raw.length) {
        const img = acceptSkuImage(raw[0]);
        if (img) out.push({ name, image: img });
      }
      for (const k of Object.keys(node)) {
        if (k === "skus" || k === "sku_list") continue;
        walk(node[k], depth + 1);
      }
    }
    walk(info, 0);
    return out;
  }

  function skuTilesFromDom() {
    const tiles = [];
    const imgs = document.querySelectorAll(
      "img[src*='ibyteimg'], img[src*='tiktokcdn'], img[src*='byteimg'], img[data-src*='ibyteimg'], img[data-src*='tiktokcdn']",
    );
    imgs.forEach((img) => {
      const box = img.closest("button, [role='button'], label, li, div") || img.parentElement;
      if (!box) return;
      const t = (box.innerText || "").replace(/\s+/g, " ").trim();
      if (!t || t.length > 80) return;
      if (/₫|đã bán|flash sale|freeship/i.test(t) && !/chổi|loại|combo|dẹt|tròn|xám|xanh/i.test(t)) return;
      const src = img.currentSrc || img.src || img.getAttribute("data-src") || "";
      const n = acceptSkuImage(src);
      if (!n) return;
      tiles.push({ name: t, image: n });
    });
    document.querySelectorAll("[style*='ibyteimg'], [style*='tiktokcdn'], [style*='byteimg']").forEach((el) => {
      const m = String(el.getAttribute("style") || "").match(/url\(["']?(https?:[^"')]+)/i);
      if (!m) return;
      const box = el.closest("button, [role='button'], label, li, div") || el;
      const t = (box.innerText || "").replace(/\s+/g, " ").trim();
      if (!t || t.length > 80) return;
      const n = acceptSkuImage(m[1]);
      if (n) tiles.push({ name: t, image: n });
    });
    return tiles;
  }

  function matchSkuImage(name, named, tiles) {
    const fromNamed = named.find((row) => namesMatchSku(name, row.name));
    if (fromNamed?.image) return fromNamed.image;
    const fromTile = tiles.find((row) => namesMatchSku(name, row.name));
    return fromTile?.image || "";
  }

  function extractCoverImagesFromInfo(info) {
    if (!info || typeof info !== "object") return [];
    const raw = [];
    collectImageUrlsFromValue(info?.product_base?.images, raw);
    collectImageUrlsFromValue(info?.product_base?.image, raw);
    collectImageUrlsFromValue(info?.images, raw);
    collectImageUrlsFromValue(info?.image, raw);
    collectImageUrlsFromValue(info?.gallery, raw);
    collectImageUrlsFromValue(info?.product_base?.image_list, raw);
    collectImageUrlsFromValue(info?.image_list, raw);
    return normalizeGallery(raw, 24);
  }

  /** Ảnh mô tả / chi tiết (không phải related feed). */
  function extractDetailImagesFromInfo(info) {
    if (!info || typeof info !== "object") return [];
    const raw = [];
    const keys = [
      "desc_images",
      "description_images",
      "detail_images",
      "product_desc_images",
      "desc_img",
    ];
    for (const k of keys) {
      collectImageUrlsFromValue(info?.[k], raw);
      collectImageUrlsFromValue(info?.product_base?.[k], raw);
    }
    // Shallow: desc-like containers only
    const seen = new Set();
    function walk(node, depth, keyHint) {
      if (!node || depth > 6) return;
      if (typeof node !== "object") return;
      if (seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        node.slice(0, 40).forEach((x) => walk(x, depth + 1, keyHint));
        return;
      }
      if (Array.isArray(node.url_list) && /desc|detail|spec|feature/i.test(keyHint || "")) {
        const best = pickBestUrl(node.url_list);
        if (best) raw.push(best);
      }
      for (const [k, v] of Object.entries(node)) {
        if (/sku|seller|review|comment|logistic|video|avatar|recommend|related|similar/i.test(k)) continue;
        if (/desc|detail|spec|feature|property|content_image/i.test(k)) walk(v, depth + 1, k);
      }
    }
    walk(info, 0, "");
    return normalizeGallery(raw, 40);
  }

  /** Gom mọi ảnh từ product_info (như bản đầu) — dùng làm gallery đầy đủ. */
  function extractAllImagesFromInfo(info) {
    if (!info || typeof info !== "object") return [];
    const raw = [];
    collectImageUrlsFromValue(info?.product_base?.images, raw);
    collectImageUrlsFromValue(info?.product_base?.image, raw);
    collectImageUrlsFromValue(info?.images, raw);
    collectImageUrlsFromValue(info?.image, raw);
    collectImageUrlsFromValue(info?.gallery, raw);
    collectImageUrlsFromValue(info?.product_base?.image_list, raw);
    collectImageUrlsFromValue(info?.image_list, raw);
    for (const [k, v] of Object.entries(info)) {
      if (/image|gallery|cover|photo|banner|media|pic/i.test(k)) {
        collectImageUrlsFromValue(v, raw);
      }
    }
    const seen = new Set();
    function walk(node, depth) {
      if (!node || depth > 10) return;
      if (typeof node !== "object") return;
      if (seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        if (node.length && typeof node[0] === "string" && /^https?:/.test(node[0])) {
          const best = pickBestUrl(node);
          if (best) raw.push(best);
          return;
        }
        node.slice(0, 80).forEach((x) => walk(x, depth + 1));
        return;
      }
      if (Array.isArray(node.url_list)) {
        const best = pickBestUrl(node.url_list);
        if (best) raw.push(best);
      }
      for (const [k, v] of Object.entries(node)) {
        if (/sku|seller|review|comment|logistic|video|avatar/i.test(k) && depth > 2) continue;
        walk(v, depth + 1);
      }
    }
    walk(info, 0);
    return normalizeGallery(raw, 80);
  }

  function splitDescriptionAndHashtags(raw) {
    const text = String(raw || "").trim();
    if (!text) return { description: "", hashtags: [], specs: "" };
    const hashtagRe = /#[\w\u00C0-\u024F\u1E00-\u1EFF]+/gu;
    const tags = [];
    const seen = new Set();
    let m;
    while ((m = hashtagRe.exec(text))) {
      const t = m[0];
      const key = t.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        tags.push(t);
      }
    }
    let body = text
      .replace(/-{3,}/g, "\n")
      .replace(hashtagRe, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
    const specLines = [];
    const descLines = [];
    for (const line of body.split(/\n+/)) {
      const l = line.trim();
      if (!l) continue;
      if (
        /^(kích thước|trọng lượng|chất liệu|phong cách|màu sắc|dung tích|công suất|xuất xứ|thương hiệu|sku|size|weight|material)\b/i.test(
          l
        ) ||
        /\b\d+\s*[x×*]\s*\d+/i.test(l)
      ) {
        specLines.push(l);
      } else {
        descLines.push(l);
      }
    }
    return {
      description: descLines.join("\n\n").trim() || body,
      specs: specLines.join("\n").trim(),
      hashtags: tags,
    };
  }

  /** Quét toàn bộ URL ảnh trong __MODERN_ROUTER_DATA__. */
  function harvestAllUrlsFromRouterText() {
    const raw = document.querySelector("script#__MODERN_ROUTER_DATA__")?.textContent || "";
    if (raw.length < 200) return [];
    const found = [];
    const re = /https:\\\/\\\/[^"\\]+(?:ibyteimg|byteimg|tiktokcdn)[^"\\]+/gi;
    const re2 = /https:\/\/[^"\\]+(?:ibyteimg|byteimg|tiktokcdn)[^"\\]+/gi;
    let m;
    while ((m = re.exec(raw))) found.push(m[0].replace(/\\\//g, "/").replace(/\\u002F/g, "/"));
    while ((m = re2.exec(raw))) found.push(m[0]);
    return normalizeGallery(found, 80);
  }

  function normalizeGallery(urls, max = 80) {
    const seen = new Set();
    const out = [];
    for (const url of urls) {
      if (isJunkImageUrl(url)) continue;
      const fp = fingerprintUrl(url);
      if (seen.has(fp)) continue;
      seen.add(fp);
      out.push(preferLargeVariant(url));
      if (out.length >= max) break;
    }
    return out;
  }

  function preferLargeVariant(url) {
    return String(url || "")
      .replace(/~tplv-([^/:]+)-resize-webp:\d+:\d+/i, "~tplv-$1-resize-webp:1200:1200")
      .replace(/~tplv-([^/:]+)-resize:\d+:\d+/i, "~tplv-$1-resize:1200:1200")
      .replace(/resize-webp:\d+:\d+/i, "resize-webp:1200:1200")
      .replace(/(?<![~\w])resize:\d+:\d+/gi, "resize:1200:1200");
  }

  function acceptSkuImage(url) {
    if (!url || typeof url !== "string") return "";
    if (!/^https?:\/\//.test(url)) return "";
    if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(url)) return "";
    if (/avatar|avt-|emoji|badge|sprite|qrcode|qr_code/i.test(url)) return "";
    return preferLargeVariant(url);
  }

  function foldVi(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function skuShapeKey(name) {
    const f = foldVi(name);
    if (/\bcombo\b/.test(f) || /2\s*choi/.test(f)) return "combo";
    if (/\bxanh\b/.test(f)) return "xanh";
    if (/\btron\b/.test(f)) return "tron";
    if (/\bdet\b/.test(f) || /\bdep\b/.test(f)) return "det";
    return f;
  }

  function namesMatchSku(skuName, tileName) {
    const a = foldVi(skuName);
    const b = foldVi(tileName);
    if (!a || !b) return false;
    if (a === b || a.includes(b) || b.includes(a)) return true;
    const ka = skuShapeKey(a);
    const kb = skuShapeKey(b);
    return ka && kb && ka === kb && ka !== a && kb !== b;
  }

  /** Read "9/9" counter (chỉ để hiển thị kỳ vọng, không cắt ảnh). */
  function readCoverCounter() {
    const nodes = document.querySelectorAll("span, div, p");
    let best = null;
    for (const el of nodes) {
      const t = (el.textContent || "").trim();
      if (t.length > 12) continue;
      const m = t.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
      if (!m) continue;
      const cur = +m[1];
      const total = +m[2];
      if (total >= 1 && total <= 24 && cur >= 1 && cur <= total) {
        if (!best || total > best.total) best = { cur, total, el };
      }
    }
    return best;
  }

  /** DOM: lấy hết ảnh CDN trên trang (như bản đầu). */
  function collectDomAllImages() {
    const counter = readCoverCounter();
    const urls = [];
    document
      .querySelectorAll(
        'img[src*="ibyteimg"], img[src*="tiktokcdn"], img[src*="byteimg"], img[data-src*="ibyteimg"], img[data-src*="tiktokcdn"]'
      )
      .forEach((img) => {
        const src = img.currentSrc || img.src || img.getAttribute("data-src") || "";
        if (src) urls.push(src);
        const srcset = img.getAttribute("srcset");
        if (srcset) {
          srcset.split(",").forEach((part) => {
            const u = part.trim().split(/\s+/)[0];
            if (u) urls.push(u);
          });
        }
      });
    document.querySelectorAll("[style*='ibyteimg'], [style*='tiktokcdn'], [style*='byteimg']").forEach((el) => {
      const m = String(el.getAttribute("style") || "").match(/url\(["']?(https?:[^"')]+)/i);
      if (m) urls.push(m[1]);
    });
    return { urls: normalizeGallery(urls, 80), expected: counter?.total || null };
  }

  function textFrom(el) {
    return (el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim();
  }

  /** Text above the review histogram — a star-bar count must never become a price. */
  function buyBoxText() {
    const full = document.body?.innerText || "";
    const cut = full.search(/Đánh giá của khách hàng|Customer reviews|Đánh giá toàn cầu/i);
    return (cut > 80 ? full.slice(0, cut) : full).slice(0, 6000);
  }

  function parseVndToken(raw) {
    const t = String(raw || "").replace(/\s+/g, "");
    const m = t.match(/(\d{1,3}(?:[.,]\d{3})+)/);
    if (!m) return null;
    const n = Number(m[1].replace(/[.,]/g, ""));
    if (!Number.isFinite(n) || n < 1000) return null;
    return { n, display: "₫" + m[1].replace(/,/g, ".") };
  }

  function classTokens(el) {
    return String(el?.className || "");
  }

  /**
   * Buy box is split spans, not one text node:
   *   -48% | ₫ | 34.999 | line-through 67.000₫
   *   4.8 + SVG star | 3.0K | 56.5K đã được bán
   * The star is an SVG, so a ★ regex never sees it.
   * priceSource "node" means these elements matched. "text" is the flat fallback.
   */
  function extractBuyBox() {
    let price = "";
    let priceOriginal = "";
    let sold = "";
    let rating = "";
    let reviewCount = "";
    let priceSource = "";

    const spans = document.querySelectorAll ? document.querySelectorAll("span") : [];
    for (const el of spans) {
      const cls = classTokens(el);
      if (!/\bH2-Semibold\b/.test(cls) || /\bline-through\b/.test(cls)) continue;
      const raw = textFrom(el).replace(/\s+/g, "");
      if (!raw || raw.length > 16 || /%/.test(raw)) continue;
      if (!/^(\d{1,3}(?:[.,]\d{3})+)$/.test(raw)) continue;
      const parsed = parseVndToken(raw);
      if (!parsed) continue;
      price = parsed.display;
      priceSource = "node";
      break;
    }

    for (const el of spans) {
      if (!/\bline-through\b/.test(classTokens(el))) continue;
      const parsed = parseVndToken(textFrom(el));
      if (!parsed) continue;
      if (!price || parsed.n !== Number(String(price).replace(/[^\d]/g, ""))) {
        priceOriginal = parsed.display;
        break;
      }
    }

    for (const el of spans) {
      const t = textFrom(el);
      if (!t || t.length > 32) continue;
      const m = t.match(/^(\d+(?:[.,]\d+)?[KkMm]?)\s*(đã được bán|đã bán|sold)$/i);
      if (!m) continue;
      sold = `${m[1]} ${m[2]}`;
      break;
    }

    for (const el of spans) {
      if (!/\bSmallText1-Semibold\b/.test(classTokens(el))) continue;
      const t = textFrom(el);
      if (!/^[0-5][.,]\d$/.test(t)) continue;
      const parent = el.parentElement;
      if (!parent || !parent.querySelector?.("svg")) continue;
      rating = t.replace(",", ".");
      const regs = parent.querySelectorAll ? parent.querySelectorAll("span") : [];
      for (const s of regs) {
        if (!/\bSmallText1-Regular\b/.test(classTokens(s))) continue;
        const rt = textFrom(s);
        if (/^\d+(?:[.,]\d+)?[KkMm]$/.test(rt)) {
          reviewCount = rt.replace(",", ".");
          break;
        }
      }
      break;
    }

    if (!price || !priceOriginal || !sold || !rating) {
      const flat = buyBoxText().replace(/\s+/g, " ");
      if (!price) {
        const row = flat.match(
          /-?\d{1,2}\s*%\s*(?:₫\s*)?(\d{1,3}(?:[.,]\d{3})+)\s*(?:₫|đ)?\s*(\d{1,3}(?:[.,]\d{3})+)\s*(?:₫|đ)?/i
        );
        if (row) {
          const sale = parseVndToken(row[1]);
          const origin = parseVndToken(row[2]);
          if (sale) {
            price = sale.display;
            if (!priceSource) priceSource = "text";
          }
          if (!priceOriginal && origin && (!sale || origin.n !== sale.n)) priceOriginal = origin.display;
        }
      }
      if (!price) {
        const saleOnly = flat.match(/₫\s*(\d{1,3}(?:[.,]\d{3})+)/);
        const parsed = saleOnly && parseVndToken(saleOnly[1]);
        if (parsed) {
          price = parsed.display;
          if (!priceSource) priceSource = "text";
        }
      }
      if (!sold) {
        const soldM = flat.match(/(\d+(?:[.,]\d+)?[KkMm]?)\s*(đã được bán|đã bán|sold)/i);
        if (soldM) sold = `${soldM[1]} ${soldM[2]}`;
      }
      if (!rating) {
        // "4.8 3.0K" — the star is an SVG. Do not match the "4.9" inside "34.999".
        const rateM = flat.match(
          /(?:^|[^\d.,])([0-5][.,]\d)(?!\d)\s+(\d+(?:[.,]\d+)?[KkMm])\b/
        );
        if (rateM) {
          rating = rateM[1].replace(",", ".");
          if (!reviewCount) reviewCount = rateM[2].replace(",", ".");
        }
      }
    }

    return { price, priceOriginal, sold, rating, reviewCount, priceSource };
  }

  function extractDomPrice() {
    return extractBuyBox().price;
  }

  function extractDomReviewCount() {
    return extractBuyBox().reviewCount;
  }

  function extractDomSold() {
    return extractBuyBox().sold;
  }

  function extractDomRating() {
    return extractBuyBox().rating;
  }

  function extractFromVisibleDom() {
    const title =
      textFrom(document.querySelector("h1")) ||
      textFrom(document.querySelector('[data-e2e*="product-title"], [class*="Title"]')) ||
      document.querySelector('meta[property="og:title"]')?.content ||
      "";

    const desc =
      document.querySelector('meta[property="og:description"]')?.content ||
      document.querySelector('meta[name="description"]')?.content ||
      "";

    const box = extractBuyBox();
    const price = box.price;
    const priceOriginal = box.priceOriginal;
    const sold = box.sold;
    const rating = box.rating;
    const reviewCount = box.reviewCount;
    const priceSource = box.priceSource;
    const ogImage = document.querySelector('meta[property="og:image"]')?.content || "";
    const allImgs = collectDomAllImages();

    return {
      title,
      description: desc,
      price,
      priceOriginal,
      priceSource,
      sold,
      rating,
      reviewCount,
      ogImage,
      gallery: allImgs.urls,
      expectedCoverCount: allImgs.expected,
    };
  }

  function dig(obj, paths) {
    for (const path of paths) {
      let cur = obj;
      let ok = true;
      for (const key of path.split(".")) {
        if (cur && typeof cur === "object" && key in cur) cur = cur[key];
        else {
          ok = false;
          break;
        }
      }
      if (ok && cur != null && cur !== "") return cur;
    }
    return "";
  }

  /** "34.999₫" / "₫34.999" / "67.000" → "₫34.999". Rejects bare integers. */
  function normalizeVndDisplay(raw, sym = "₫") {
    const t = String(raw || "").replace(/\s+/g, "");
    if (!t || t === "[object Object]") return "";
    const m = t.match(/^(?:₫|đ)?(\d{1,3}(?:[.,]\d{3})+)(?:₫|đ)?$/i);
    if (!m) return "";
    const n = Number(m[1].replace(/[.,]/g, ""));
    if (!Number.isFinite(n) || n < 1000) return "";
    return sym + m[1].replace(/,/g, ".");
  }

  function formatPrice(val) {
    if (val == null || val === "") return "";
    if (typeof val === "number" && Number.isFinite(val)) {
      if (val < 1000) return "";
      return "₫" + Math.round(val).toLocaleString("vi-VN");
    }
    if (typeof val === "string") {
      const t = val.trim();
      if (!t || t === "[object Object]") return "";
      const norm = normalizeVndDisplay(t);
      if (norm) return norm;
      if (/^[₫$€£]/.test(t) || /VND|USD|đ/i.test(t) || /^[\d.,]+$/.test(t)) return t;
      return t;
    }
    if (typeof val === "object") {
      const sym = val.currency_symbol || val.symbol || "₫";
      // Buy-box strings. max_sku_price is a different SKU and is not the shown price.
      const formatted =
        val.sale_price_format ||
        val.real_price ||
        val.real_price_format ||
        val.price_format ||
        val.min_sku_price ||
        val.min_price_format ||
        "";
      if (formatted) {
        const norm = normalizeVndDisplay(formatted, sym);
        if (norm) return norm;
        const s = String(formatted).trim();
        if (/[₫$€£]/.test(s)) return s;
        return `${sym}${s}`;
      }
      const dec =
        val.sale_price_decimal ||
        val.real_price_decimal ||
        val.price_decimal ||
        val.min_price ||
        val.sale_price ||
        val.price;
      if (dec != null && dec !== "" && typeof dec !== "object") {
        const n = Number(dec);
        if (Number.isFinite(n)) {
          if (n >= 1000) return sym + Math.round(n).toLocaleString("vi-VN");
          // sale_price_decimal "1" is flash junk — show the list price instead of ₫1
          if (val.origin_price_format) return normalizeVndDisplay(val.origin_price_format, sym);
          if (val.original_price) return normalizeVndDisplay(val.original_price, sym);
          if (val.origin_price_decimal) {
            const o = Number(val.origin_price_decimal);
            if (Number.isFinite(o) && o >= 1000) return sym + Math.round(o).toLocaleString("vi-VN");
          }
          return "";
        }
        return `${sym}${dec}`;
      }
    }
    return "";
  }

  function formatOriginal(val) {
    if (!val || typeof val !== "object") return "";
    const sym = val.currency_symbol || val.symbol || "₫";
    const formatted =
      val.origin_price_format || val.original_price || val.min_sku_original_price || "";
    if (!formatted) return "";
    return normalizeVndDisplay(formatted, sym) || "";
  }

  /** 56482 → 56.5K, 3039 → 3.0K. Matches the PDP compact label. */
  function compactCount(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) return "";
    if (v >= 1000000) {
      const m = v / 1000000;
      const s = m >= 100 ? String(Math.round(m)) : m.toFixed(1);
      return `${s}M`;
    }
    if (v >= 1000) {
      const k = v / 1000;
      const s = k >= 100 ? String(Math.round(k)) : k.toFixed(1);
      return `${s}K`;
    }
    return String(Math.round(v));
  }

  function formatSold(val) {
    if (val == null || val === "") return "";
    if (typeof val === "string") {
      const t = val.trim();
      if (/đã được bán|đã bán|sold|lượt bán/i.test(t)) return t;
      if (/^\d+(?:[.,]\d+)?[KkMm]$/.test(t)) return `${t.replace(",", ".")} đã được bán`;
      const digits = t.replace(/[.\s]/g, "").replace(",", "");
      if (/^\d+$/.test(digits)) return formatSold(Number(digits));
      return t;
    }
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return `${compactCount(val)} đã được bán`;
    }
    return "";
  }

  function formatReviewCount(val) {
    if (val == null || val === "") return "";
    const t = String(val).trim();
    if (/^\d+(?:[.,]\d+)?[KkMm]$/.test(t)) return t.replace(",", ".");
    const digits = t.replace(/[.\s]/g, "").replace(/,/g, "");
    if (/^\d+$/.test(digits)) return compactCount(Number(digits));
    return t;
  }

  function formatRating(val) {
    if (val == null || val === "") return "";
    if (typeof val === "object") {
      const s = val.score ?? val.rating ?? val.average ?? val.value;
      return formatRating(s);
    }
    const n = Number(String(val).replace(",", "."));
    if (Number.isFinite(n) && n >= 0 && n <= 5) {
      // bare 1 with no decimals is often a wrong field; still return if that's all we have
      return String(Math.round(n * 10) / 10);
    }
    const t = String(val).trim();
    if (/^[0-5]([.,]\d)?$/.test(t)) return t.replace(",", ".");
    return "";
  }

  function isJunkDescription(text) {
    if (!text || typeof text !== "string") return true;
    const t = text.trim();
    if (t.length < 20) return true;
    if (t === "[object Object]") return true;
    if (/^https?:\/\//i.test(t)) return true;
    // PDP chrome / CTAs
    if (
      /Add to (cart|Showcase)|Buy now|Shipping fee|Guaranteed by|View shop|Add to cart|Mua ngay|Thêm vào giỏ|Phí vận chuyển/i.test(
        t
      )
    ) {
      return true;
    }
    // Generic TikTok Shop og marketing (not real product copy)
    if (/trên TikTok Shop\.?\s*Săn giá siêu hời/i.test(t)) return true;
    if (/Mua sắm ngay để nhận ưu đãi độc quyền/i.test(t)) return true;
    return false;
  }

  function stringifyDescValue(val) {
    if (val == null) return "";
    if (typeof val === "string") return val.trim();
    if (typeof val === "number") return String(val);
    if (Array.isArray(val)) {
      return val
        .map((x) => stringifyDescValue(x))
        .filter((x) => x && !isJunkDescription(x))
        .join("\n");
    }
    if (typeof val === "object") {
      // common rich-text / block shapes
      if (typeof val.text === "string") return val.text.trim();
      if (typeof val.content === "string") return val.content.trim();
      if (Array.isArray(val.paragraphs)) return stringifyDescValue(val.paragraphs);
      if (Array.isArray(val.list)) return stringifyDescValue(val.list);
      if (Array.isArray(val.blocks)) return stringifyDescValue(val.blocks);
    }
    return "";
  }

  function extractDomProductDetails() {
    const headings = [...document.querySelectorAll("h1,h2,h3,h4,div,span,p,button")];
    const start = headings.find((el) =>
      /^(product details|mô tả sản phẩm|chi tiết sản phẩm|mô tả|description|thông tin chi tiết)$/i.test(
        textFrom(el)
      )
    );
    if (!start) return "";
    let root = start.parentElement;
    for (let i = 0; i < 4 && root; i++) {
      const t = textFrom(root);
      if (t.length > 80 && t.length < 6000 && !isJunkDescription(t)) {
        // strip the heading itself
        const cleaned = t.replace(/^(product details|mô tả sản phẩm|chi tiết sản phẩm|mô tả|description)\s*/i, "").trim();
        if (cleaned.length > 40 && !isJunkDescription(cleaned)) return cleaned;
      }
      root = root.parentElement;
    }
    // sibling content
    let sib = start.nextElementSibling;
    for (let i = 0; i < 5 && sib; i++) {
      const t = textFrom(sib);
      if (t.length > 40 && t.length < 6000 && !isJunkDescription(t)) return t;
      sib = sib.nextElementSibling;
    }
    return "";
  }

  function extractDescription(info, dom) {
    const preferredPaths = [
      "product_base.product_desc",
      "product_base.description",
      "product_base.desc_detail",
      "product_base.desc",
      "product_desc",
      "desc_detail",
      "description_detail",
      "product_description",
      "selling_points",
      "product_base.selling_points",
      "features",
      "product_base.features",
    ];
    const preferred = [];
    for (const path of preferredPaths) {
      const raw = dig(info, [path]);
      const text = stringifyDescValue(raw);
      if (text && !isJunkDescription(text)) preferred.push(text);
    }

    // Shallow walk: only explicit desc-like keys, skip product_detail objects that hold reviews/UI
    const texts = [];
    const seen = new Set();
    function walk(node, depth, keyHint) {
      if (!node || depth > 5) return;
      if (typeof node === "string") {
        const t = node.trim();
        if (!isJunkDescription(t) && t.length < 8000 && !seen.has(t)) {
          // require keyHint for generic strings
          if (keyHint || t.length > 60) {
            seen.add(t);
            texts.push(t);
          }
        }
        return;
      }
      if (typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.slice(0, 30).forEach((x) => walk(x, depth + 1, keyHint));
        return;
      }
      for (const [k, v] of Object.entries(node)) {
        if (/^product_detail$|^review|^seller|^logistic|^shipping|^sku/i.test(k)) continue;
        if (/desc|feature|selling_point|highlight|spec|property_value|product_prop/i.test(k)) {
          walk(v, depth + 1, k);
        }
      }
    }
    walk(info, 0, "");

    const domDetails = extractDomProductDetails() || "";
    const merged = [...preferred, ...texts.sort((a, b) => b.length - a.length)];
    if (domDetails) merged.push(domDetails);

    const out = [];
    const u = new Set();
    for (const t of merged) {
      if (isJunkDescription(t)) continue;
      const key = t.slice(0, 100);
      if (u.has(key)) continue;
      u.add(key);
      out.push(t);
    }

    if (out.length) return out.slice(0, 6).join("\n\n");

    // Last resort: og description only if not junk marketing
    const og = dom?.description || "";
    if (og && !isJunkDescription(og)) return og;
    return "";
  }

  function buildProduct(info, dom) {
    const urlId = String((location.pathname.match(/\/product\/(\d{10,})/) || [])[1] || "");
    const rawInfoId = dig(info, ["product_id", "productId", "product_base.product_id", "id"]);
    const infoId = rawInfoId != null ? String(rawInfoId).trim() : "";
    if (urlId && infoId && /^\d{10,}$/.test(infoId) && infoId !== urlId) {
      info = null;
    }
    const productId = String(urlId || infoId || "");

    const title =
      dig(info, [
        "title",
        "product_name",
        "productName",
        "product_base.title",
        "product_base.product_name",
        "product_base.name",
      ]) ||
      dom.title ||
      "";

    const priceRaw = dig(info, [
      "product_price_info",
      "product_base.price",
      "price",
      "product_price_info.sale_price_format",
      "product_price_info.real_price",
      "sale_price",
      "min_price",
    ]);
    const jsonPrice = formatPrice(priceRaw);
    const skuPriceObj = Array.isArray(info?.skus) ? info.skus[0]?.price : null;
    const jsonOriginal = formatOriginal(priceRaw) || formatOriginal(skuPriceObj);
    let price = "";
    let priceOriginal = dom.priceOriginal || jsonOriginal || "";
    // The buy-box spans win. A flat-text guess loses to real_price when it looks like a review count.
    if (dom.price && (dom.priceSource === "node" || !jsonPrice)) {
      price = dom.price;
    } else if (dom.price && jsonPrice) {
      const domN = Number(String(dom.price).replace(/[^\d]/g, ""));
      const jsonN = Number(String(jsonPrice).replace(/[^\d]/g, ""));
      if (dom.priceSource !== "node" && jsonN >= 10000 && domN > 0 && domN < 10000 && domN !== jsonN) {
        price = jsonPrice;
      } else {
        price = dom.price;
      }
    } else {
      price = jsonPrice || "";
      const digits = Number(String(price).replace(/[^\d]/g, ""));
      const rawText = typeof priceRaw === "string" || typeof priceRaw === "number" ? String(priceRaw) : "";
      const looksWrong =
        !price ||
        /^₫?\s*1$|^₫?\s*0$/i.test(String(price).replace(/\s/g, "")) ||
        (Number.isFinite(digits) && digits > 0 && digits < 10000 && !!rawText && !/[.,]\d{3}/.test(rawText));
      if (looksWrong) price = "";
    }

    const soldRaw = dig(info, [
      "product_base.sold_count",
      "sold_count",
      "product_detail_review.sold_count",
      "product_base.sold",
      "sold",
      "sales",
    ]);
    let sold = "";
    if (dom.sold && /đã được bán|đã bán|sold/i.test(dom.sold)) sold = dom.sold;
    else sold = formatSold(soldRaw) || "";

    const ratingRaw = dig(info, [
      "review.product_rating",
      "review.product_rating_str",
      "product_detail_review.product_rating",
      "product_detail_review.score",
      "review_score",
      "product_rating",
      "product_base.rating",
      "review.score",
    ]);
    let rating = dom.rating ? formatRating(dom.rating) : "";
    if (!rating) rating = formatRating(ratingRaw);

    const reviewCountRaw = dig(info, [
      "review.review_count",
      "review.review_count_str",
      "product_detail_review.review_count",
      "product_detail_review.count",
      "review_count",
      "product_base.review_count",
    ]);
    const reviewCount = String(dom.reviewCount || formatReviewCount(reviewCountRaw) || "");

    const brand =
      dig(info, [
        "brand.name",
        "brand_name",
        "brand",
        "product_base.brand",
        "seller.shop_name",
        "seller.name",
        "shop_name",
      ]) || "";
    const brandStr = typeof brand === "object" ? brand.name || brand.brand_name || "" : String(brand || "");

    const seller =
      dig(info, ["seller.shop_name", "seller.name", "shop.name", "shop_name"]) || "";
    const sellerStr = typeof seller === "object" ? seller.name || seller.shop_name || "" : String(seller || "");

    const expected = dom.expectedCoverCount || 0;

    const coverFromInfo = extractCoverImagesFromInfo(info);
    const detailFromInfo = extractDetailImagesFromInfo(info);
    const fromInfo = extractAllImagesFromInfo(info);
    const fromDom = Array.isArray(dom.gallery) ? dom.gallery : [];
    const fromText = harvestAllUrlsFromRouterText();

    // Cover: router product_base first; if thin, take first N from DOM by counter
    let coverImages = coverFromInfo.length
      ? coverFromInfo
      : normalizeGallery(fromDom, expected || 12).slice(0, expected || 12);
    if (!coverImages.length && fromInfo.length) {
      coverImages = fromInfo.slice(0, expected || 12);
    }

    const coverFp = new Set(coverImages.map(fingerprintUrl));
    const detailImages = normalizeGallery(
      detailFromInfo.filter((u) => !coverFp.has(fingerprintUrl(u))),
      40
    );
    const detailFp = new Set(detailImages.map(fingerprintUrl));

    const merged = [...coverImages, ...detailImages, ...fromInfo, ...fromDom, ...fromText];
    if (dom.ogImage) merged.push(dom.ogImage);
    let gallery = normalizeGallery(merged, 80);

    // Related = gallery not in cover/detail (heuristic)
    const relatedImages = gallery.filter(
      (u) => !coverFp.has(fingerprintUrl(u)) && !detailFp.has(fingerprintUrl(u))
    );

    let gallerySource = "all";
    if (coverFromInfo.length) gallerySource = "router-cover+all";
    else if (fromDom.length >= fromInfo.length) gallerySource = "dom+all";
    else if (fromInfo.length) gallerySource = "router+all";
    else if (fromText.length) gallerySource = "router-text+all";

    const descriptionRaw = extractDescription(info, dom);
    const split = splitDescriptionAndHashtags(descriptionRaw);
    const description = split.description;
    const hashtags = split.hashtags;
    const specs = split.specs;
    const selectedImages = normalizeGallery([...coverImages, ...detailImages], 8);

    // Specs / SKU hints
    const skus = [];
    try {
      const skuRoot = info?.skus || info?.sku_list || info?.product_base?.skus;
      if (Array.isArray(skuRoot)) {
        for (const s of skuRoot.slice(0, 40)) {
          const props =
            s.sku_sale_props ||
            s.sale_props ||
            s.prop_vals ||
            s.properties ||
            [];
          let name = s.sku_name || s.name || s.prop || "";
          if (!name && Array.isArray(props)) {
            name = props
              .map((p) => p.prop_value || p.value || p.name || "")
              .filter(Boolean)
              .join(" / ");
          }
          let skuPrice = formatPrice(s.price || s.sale_price || s.product_price_info || "");
          // Flash "₫1" junk — fall back to product-level price later
          if (/^₫\s*1$/.test(skuPrice.replace(/\s/g, "")) || skuPrice === "₫1") {
            skuPrice = "";
          }
          skus.push({
            id: String(s.sku_id || s.id || ""),
            name: String(name || ""),
            price: skuPrice,
            priceSource: skuPrice ? "sku" : "unknown",
            image: pickSkuImage(s),
          });
        }
      }
    } catch {
      /* ignore */
    }
    if (price) {
      for (const s of skus) {
        if (!s.price) {
          s.price = price;
          s.priceSource = "page_fallback";
        }
      }
    }
    const namedSpecs = collectNamedSpecImages(info);
    const tiles = skuTilesFromDom();
    for (const s of skus) {
      const matched = matchSkuImage(s.name, namedSpecs, tiles);
      if (matched) s.image = matched;
    }
    const skuImgs = skus.map((s) => s.image).filter(Boolean);
    if (skuImgs.length) gallery = normalizeGallery([...skuImgs, ...gallery], 80);

    let pageUrl = location.href.split("#")[0];
    try {
      const u = new URL(pageUrl);
      const idMatch = u.pathname.match(/\/product\/(\d{10,})/);
      if (idMatch) pageUrl = `https://www.tiktok.com/view/product/${idMatch[1]}`;
    } catch {
      /* keep */
    }

    const expectedCoverCount = dom.expectedCoverCount || coverImages.length || 0;

    return {
      productId,
      title: typeof title === "object" ? String(title?.name || title?.title || "") : String(title || ""),
      price,
      priceDisplay: price,
      priceOriginal,
      sold,
      rating,
      reviewCount,
      brand: brandStr,
      seller: sellerStr,
      description,
      descriptionRaw,
      specs,
      hashtags,
      gallery,
      galleryCount: gallery.length,
      coverImages,
      detailImages,
      relatedImages,
      selectedImages,
      imagesByRole: {
        cover: coverImages,
        detail: detailImages,
        related: relatedImages,
        junk: [],
      },
      expectedCoverCount,
      gallerySource,
      skus,
      skuPrices: skus.map((s) => ({ id: s.id, name: s.name, price: s.price, priceSource: s.priceSource })),
      pageUrl,
      scrapedAt: new Date().toISOString(),
      source: info && Object.keys(info).length ? "router+dom" : "dom",
    };
  }

  function scrape() {
    if (isSecurityCheckPage()) {
      return { ok: false, security: true, status: "CAPTCHA_REQUIRED", product: null, pageUrl: location.href };
    }

    const router = parseRouterData();
    const info = router ? findProductInfo(router) : null;
    const dom = extractFromVisibleDom();
    const product = buildProduct(info || {}, dom);

    const hasIdentity = !!(product.productId || product.title);
    const galleryN = product.galleryCount || 0;
    const coverN = (product.coverImages || []).length;

    if (!hasIdentity) {
      return {
        ok: false,
        security: false,
        status: "FAILED",
        error: "no_product_data",
        product,
        pageUrl: location.href,
      };
    }

    // PARTIAL: có SP nhưng chưa có ảnh (hoặc gần như không có)
    if (galleryN < 1) {
      return {
        ok: false,
        partial: true,
        security: false,
        status: "PARTIAL",
        error: "no_images",
        product,
        pageUrl: location.href,
        hasRouter: !!router,
        hasInfo: !!info,
      };
    }

    // Thin cover: có vài ảnh DOM nhưng chưa đủ bìa kỳ vọng → vẫn ok nhưng đánh dấu thin
    const expect = product.expectedCoverCount || 0;
    const thinCover = expect >= 4 && coverN > 0 && coverN < Math.min(expect, 4);

    return {
      ok: true,
      security: false,
      status: thinCover ? "PARTIAL" : "OK",
      partial: thinCover,
      product,
      pageUrl: location.href,
      hasRouter: !!router,
      hasInfo: !!info,
    };
  }

  // executeScript(files) uses this return value as results[0].result
  try {
    return scrape();
  } catch (e) {
    return { ok: false, security: false, error: String(e?.message || e), pageUrl: location.href };
  }
})();
