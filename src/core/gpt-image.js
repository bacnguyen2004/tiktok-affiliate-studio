/** OpenAI Images API — multi-angle product refs (v2.6.27 style) from listing photos. */

export const BEST_IMAGE_MODEL = "gpt-image-2.6-sunburst";
export const IMAGE_MODEL_FALLBACKS = [
  "gpt-image-2.6-sunburst",
  "gpt-image-2.5-sunburst",
  "gpt-image-1.5",
];

/** v3.6.0: cheapest OpenAI image model for clean studio product refs. */
export const CHEAP_IMAGE_MODEL = "gpt-image-1-mini";
export const CHEAP_IMAGE_MODEL_FALLBACKS = [
  "gpt-image-1-mini",
  "gpt-image-1.5",
  "gpt-image-1",
  "gpt-image-2.5-sunburst",
];
export const CHEAP_IMAGE_QUALITY = "low";

const PRODUCT_LOCK = [
  "Photorealistic product photography for TikTok Shop reference. Vertical 9:16.",
  "The attached listing photos are the ONLY authority: exact shape, color, materials, opacity, logos, labels, proportions and parts.",
  "If the refs show an opaque shell, keep it opaque. Never redesign, recolor, or invent parts.",
  "Plain neutral light-gray studio background. Soft even lighting. Product large and sharp.",
  "No hands, no people, no faces, no lifestyle props, no suitcase, no food.",
  "STRICTLY FORBIDDEN: transparent/glass/cutaway bodies, any liquid/tea/steam/contents, price tags, captions, watermarks, burned-in text.",
  "Do not mix materials (e.g. plastic in refs must not become steel or glass).",
  "Show only the product itself on a clean studio background: remove any packaging boxes, cardboard boxes, gift boxes, coiled, loose or dangling power cords and cables, funnels or extra unrelated props and accessories, and promotional shop stickers, sale badges, banners, frames or shop logos from the listing photos.",
  "Keep the exact product body, color, lid, handle and a clean base exactly as in the refs.",
].join(" ");

/** Four separate angles — same as v2.6.27, with stronger identity lock. */
export const PRODUCT_ANGLE_VIEWS = [
  {
    id: "front",
    label: "Chính diện",
    prompt: `${PRODUCT_LOCK} Camera: straight-on front view, full product centered.`,
  },
  {
    id: "three-quarter",
    label: "Góc 3/4",
    prompt: `${PRODUCT_LOCK} Camera: three-quarter view from the front-right, showing depth and side together.`,
  },
  {
    id: "detail",
    label: "Chi tiết",
    prompt: `${PRODUCT_LOCK} Camera: close-up of the most distinctive exterior part (logo, lid, handle joint, rim, or texture). Exterior only.`,
  },
  {
    id: "side",
    label: "Bên / nghiêng",
    prompt: `${PRODUCT_LOCK} Camera: clean side or slight top-down silhouette showing thickness and openings on the exterior only.`,
  },
];

/** Optional: if a pack exists later, still prefer angles-only (no usage staging). */
export function buildContactSheetPrompt(opts = {}) {
  // Kept for older callers — now builds a short multi-angle instruction, not a usage sheet.
  const name = String(opts.productName || "the product").trim() || "the product";
  return [
    PRODUCT_LOCK,
    `Subject: the exact product "${name}".`,
    "Create one clear exterior product photo (single angle). Prefer front or three-quarter.",
  ].join("\n");
}

export async function editProductStill({
  apiKey,
  images,
  prompt,
  model = BEST_IMAGE_MODEL,
  size = "1024x1536",
  quality = "high",
}) {
  if (!apiKey) throw new Error("Chưa có API key OpenAI.");
  if (!images?.length) throw new Error("Cần ít nhất 1 ảnh sản phẩm.");
  if (!String(prompt || "").trim()) throw new Error("Thiếu prompt ảnh SP.");
  const files = images.slice(0, 6);

  function buildForm(includeFidelity) {
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("size", size);
    form.append("quality", quality);
    form.append("n", "1");
    if (includeFidelity) form.append("input_fidelity", "high");
    files.forEach((blob, i) => {
      const type = blob.type || "image/jpeg";
      const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
      form.append("image[]", blob, `product-${i + 1}.${ext}`);
    });
    return form;
  }

  async function post(body) {
    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body,
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  let { res, data } = await post(buildForm(true));
  if (!res.ok && /input_fidelity|unknown parameter|unrecognized/i.test(data?.error?.message || "")) {
    ({ res, data } = await post(buildForm(false)));
  }
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = data?.error?.code || "";
    throw err;
  }
  const row = data?.data?.[0];
  const b64 = row?.b64_json;
  if (!b64) throw new Error("API không trả ảnh (thiếu b64_json).");
  return {
    model: data?.model || model,
    b64,
    dataUrl: `data:image/png;base64,${b64}`,
    revisedPrompt: row?.revised_prompt || "",
    usage: data?.usage || null,
  };
}

/** First N angle views (default 2: front + three-quarter). */
export function selectAngleViews(angles = 2) {
  const n = Math.min(PRODUCT_ANGLE_VIEWS.length, Math.max(1, Number(angles) || 2));
  return PRODUCT_ANGLE_VIEWS.slice(0, n);
}

export async function editProductAngles({
  apiKey,
  images,
  views = PRODUCT_ANGLE_VIEWS,
  model = BEST_IMAGE_MODEL,
  quality = "high",
  onProgress,
}) {
  const results = [];
  const list = views.slice(0, 4);
  for (let i = 0; i < list.length; i += 1) {
    const view = list[i];
    onProgress?.({ index: i, total: list.length, view });
    const still = await editProductStill({
      apiKey,
      images,
      prompt: view.prompt,
      model,
      quality,
      size: "1024x1536",
    });
    results.push({
      id: view.id,
      label: view.label,
      prompt: view.prompt,
      ...still,
    });
  }
  return results;
}

export async function fetchImageBlobs(urls, { timeoutMs = 20000, limit = 6 } = {}) {
  const list = [...new Set((urls || []).map((u) => String(u || "").trim()).filter(Boolean))].slice(0, limit);
  const out = [];
  for (const url of list) {
    try {
      if (url.startsWith("data:image")) {
        const res = await fetch(url);
        const blob = await res.blob();
        if (blob.size >= 32) out.push(blob);
        continue;
      }
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size < 32 || !(blob.type || "").startsWith("image/")) continue;
      out.push(blob);
    } catch {
      /* skip */
    }
  }
  return out;
}
