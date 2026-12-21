import { OPENINGS, openingFor, speechTarget, speechSentences, swapOpening, countSpeech, speechSeconds, readTimelineSpeech, replaceTimelineSpeech, splitVoice, syncSpeech, voiceFeedback, PRICE_HOOK_STYLES, priceHookStyleFor, priceHookGuide } from "./core/sales-voice.js";
import { vndAmount } from "./core/voice-price.js";
import { refreshUniversal, shotIntro, promptSeconds } from "./core/universal.js";
import { cleanTitle, writerEvidence } from "./core/sales-evidence.js";
import { suggestSelectedImages, resolveProductImageUrls } from "./core/image-filter.js";
import { grokChatUrl } from "./core/grok-chat.js";
import { buildAffiliateBrief } from "./core/product-parser.js";
import { buildPhoneMessage, sendPhotoFromUrl, sendText, sendVideoFile } from "./core/telegram.js";
import {
  adaptWebRules,
  DEFAULT_GPT_WEB_SYSTEM,
  DEFAULT_CHATGPT_PROJECT,
  buildProductAnalysis,
  buildGptProjectPayload,
  chatgptProjectUrl,
  uniqueImageUrls,
  tuneSystemPrompt,
} from "./core/gpt-web.js";
import {
  renderMasterPrompt,
  reviewPack,
  buildSalesBrief,
  productCard,
  resolvePriceMode,
  DEFAULT_GPT_MODEL,
  DEFAULT_COMPLIANCE_RULES,
  COMPLIANCE_VERSION,
} from "./core/content-engine.js";

const blanks = new Map();
const $ = (sel) => {
  const found = document.querySelector(sel);
  if (found) return found;
  if (!blanks.has(sel)) blanks.set(sel, document.createElement("div"));
  return blanks.get(sel);
};
const $$ = (sel) => [...document.querySelectorAll(sel)];

$(".version-pill").textContent = `v${chrome.runtime.getManifest().version}`;
const linkEl = $("#link");
const btnFetch = $("#btn-fetch");
const btnContinue = $("#btn-continue");
const btnClearLog = $("#btn-clear-log");
const statusEl = $("#status");
const statusCard = $("#status-card");
const statusDot = $("#status-dot");
const toastEl = $("#toast");
const resultCard = $("#result-card");
const productEmpty = $("#product-empty");
const resultTitle = $("#result-title");
const resultMeta = $("#result-meta");
const resultDesc = $("#result-desc");
const videoBrief = $("#video-brief");
const briefAngle = $("#brief-angle");
const briefPoints = $("#brief-points");
const briefFacts = $("#brief-facts");
const briefTags = $("#brief-tags");
let briefScript = "";
let activePack = null;
let packProductId = "";
let genDuration = 30;
let openingChoice = "auto";
let priceHookStyle = "rotate";
let videoStyle = "hybrid"; // hybrid = Character UGC · Min | hands = Hands-only UGC
let packSaveTimer = 0;
const packPath = $("#pack-path");
const heroCover = $("#hero-cover");
const heroStatus = $("#hero-status");
const heroId = $("#hero-id");
const heroShop = $("#hero-shop");
const logEl = $("#log");
const imageGrid = $("#image-grid");
const selectedCountEl = $("#selected-count");
const masterPromptEl = $("#master-prompt");
const captionOutEl = $("#caption-out");
const chatgptImportEl = $("#chatgpt-import");
const projectListEl = $("#project-list");
const charListEl = $("#char-list");
const selectedPreview = $("#selected-preview");

/** @type {object | null} */
let currentProject = null;
let renderedSkuProduct = null;
/** @type {string[]} */
let selectedSet = [];
let charactersCache = [];
let charImages = [];
let editingCharId = null;
const MAX_CHAR_PHOTOS = 4;
let roleFilter = "all";
let toastTimer = null;

function showToast(text, kind = "") {
  if (!toastEl) return;
  toastEl.hidden = false;
  toastEl.textContent = text;
  toastEl.className = "toast" + (kind ? ` ${kind}` : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 4200);
}

function setStatus(text, kind = "") {
  statusEl.textContent = text;
  statusEl.className = "status";
  if (statusCard) {
    statusCard.className = "status-bar" + (kind ? ` ${kind}` : "");
  }
  if (kind && text) showToast(text, kind);
}

async function sendMessageWithTimeout(message, timeoutMs = 210000) {
  let timer;
  try {
    return await Promise.race([
      chrome.runtime.sendMessage(message),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Tạo prompt chờ quá lâu. Kiểm tra kết nối và thử lại.")), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function showContinue(show) {
  btnContinue.classList.toggle("hidden", !show);
  $("#btn-cancel-pending").classList.toggle("hidden", !show);
}

function switchTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
  if (name === "images") renderImageGrid();
  if (name === "prompt") {
    window.scrollTo(0, 0);
    renderGrokPanel();
  }
  if (name === "video") renderGrokPanel();
  if (name === "queue") refreshQueue();
  if (name === "history") refreshProjects();
  syncPipelineFromTab(name);
}

$$(".tab").forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
});

$$(".pipeline .pipe").forEach((pipe) => {
  pipe.addEventListener("click", () => {
    const map = { fetch: "product", images: "images", prompt: "prompt", grok: "video" };
    switchTab(map[pipe.dataset.step] || "product");
  });
});

function syncPipelineFromTab(tab) {
  const step =
    tab === "product" ? "fetch" : tab === "images" ? "images" : tab === "prompt" ? "prompt" : tab === "video" ? "grok" : null;
  if (!step) return;
  $$(".pipeline .pipe").forEach((p) => {
    p.classList.toggle("active", p.dataset.step === step);
  });
}

function updatePipelineProgress(project) {
  const status = project?.status || "";
  const hasProduct = !!(project?.product?.productId || project?.product?.title);
  const hasImages = (project?.selectedImages || []).length >= 1 || selectedSet.length >= 1;
  const hasPrompt = !!(
    project?.prompts?.localDraft?.masterPrompt ||
    project?.prompts?.videos?.[0]?.masterPrompt ||
    masterPromptEl?.value?.trim()
  );
  const grokReady = status === "GROK_PREPARED" || status === "VIDEO_READY" || status === "PUBLISHED";

  const done = {
    fetch: hasProduct,
    images: hasImages,
    prompt: hasPrompt,
    grok: grokReady,
  };

  $$(".pipeline .pipe").forEach((p) => {
    const key = p.dataset.step;
    p.classList.toggle("done", !!done[key]);
  });
}

$("#btn-goto-images")?.addEventListener("click", () => switchTab("images"));
$("#btn-goto-prompt")?.addEventListener("click", () => switchTab("prompt"));

function coverUrl(product) {
  return (
    product?.selectedImages?.[0] ||
    product?.coverImages?.[0] ||
    product?.imagesByRole?.cover?.[0] ||
    product?.gallery?.[0] ||
    ""
  );
}

function statusPillClass(status) {
  if (!status) return "";
  if (/PARTIAL|CAPTCHA|PAUSED/.test(status)) return "warn";
  if (/FAILED/.test(status)) return "warn";
  if (/READY|SELECTED|PREPARED|PUBLISHED|REVIEWED/.test(status)) return "ok";
  return "";
}

let analysisEdited = false;
let analysisProductId = "";

function productAnalysisContext() {
  const skuIndex = $("#gen-sku")?.value || "";
  const usePage = skuIndex === "page";
  const pagePrice = String(currentProject?.product?.priceDisplay || currentProject?.product?.price || "").trim();
  const sku = skuIndex === "" || usePage ? null : currentProject?.product?.skus?.[Number(skuIndex)] || null;
  const typedPrice = $("#gen-sku-price")?.value?.trim() || "";
  const skuPrice = usePage
    ? pagePrice
    : sku && (sku.priceSource === "sku" || $("#gen-sku-confirm")?.checked)
      ? (sku.priceSource === "sku" ? sku.price : typedPrice) || ""
      : "";
  const priceMode = $("#gen-price")?.value || "auto";
  const resolved = resolvePriceMode(currentProject?.product, priceMode, {
    skuIndex: usePage ? "" : skuIndex, usePagePrice: usePage, confirmedSkuPrice: skuPrice,
  });
  return {
    pricePhrase: resolved.phrase || "",
    price: resolved,
    product: currentProject?.product,
    imageCount: uniqueImageUrls(selectedSet, 6).length,
    selectedCount: selectedSet.length,
    priceMode,
    skuName: resolved.selectedSku || sku?.name || "",
    skuPrice: resolved.verified ? skuPrice : "",
    duration: genDuration === 15 ? 15 : 30,
    usePagePrice: usePage,
  };
}

function directionSettings() {
  return { environment: $("#video-environment").value.trim(), outfit: $("#video-outfit").value.trim() };
}

function webVoiceStyle() {
  const style = $("#voice-style")?.value?.trim();
  const opening = openingChoice === "price" ? PRICE_HOOK_STYLES[priceHookStyle]?.hint : "";
  return [openingChoice !== "auto" && OPENINGS[openingChoice], opening, style].filter(Boolean).join(" ");
}

function gptProjectCopyText() {
  const ctx = productAnalysisContext();
  const charSel = $("#gen-character-pick");
  const characterLabel = videoStyle === "hands" || !charSel?.value
    ? "Không lộ mặt. Không tạo mặt người. Voice-over only."
    : (charSel.selectedOptions?.[0]?.textContent || "Có nhân vật").trim();
  return buildGptProjectPayload({
    ...directionSettings(),
    characterLock: activeCharacter()?.characterLock,
    systemPrompt: $("#gpt-web-system")?.value,
    product: ctx.product,
    priceMode: ctx.priceMode,
    skuName: ctx.skuName,
    skuPrice: ctx.skuPrice,
    usePagePrice: ctx.usePagePrice,
    pricePhrase: ctx.pricePhrase,
    duration: ctx.duration,
    characterLabel,
    voiceStyle: webVoiceStyle(),
    voiceSamples: voiceSamplesEl.value,
    videoStyle,
    imageCount: ctx.imageCount,
  });
}

async function copyGptProjectPayload(button) {
  if (!currentProject?.productId) {
    setStatus("Lấy sản phẩm trước.", "warn");
    return;
  }
  const text = gptProjectCopyText();
  const label = button?.dataset?.label || button?.textContent || "Sao chép dữ liệu động · GPT Project";
  if (button && !button.dataset.label) button.dataset.label = label;
  try {
    await navigator.clipboard.writeText(text);
    if (button) {
      button.textContent = "Đã copy dữ liệu động";
      setTimeout(() => { button.textContent = button.dataset.label || label; }, 1600);
    }
    const n = uniqueImageUrls(selectedSet, 6).length;
    setStatus(
      n
        ? `Đã copy dữ liệu động. Dán vào GPT Project rồi đính kèm ${n} ảnh (không trùng).`
        : "Đã copy dữ liệu động. Chọn 3–6 ảnh rồi đính kèm tay trên GPT Project.",
      "ok",
    );
  } catch (error) {
    setStatus(String(error?.message || error || "Không copy được."), "err");
  }
}

function updateOpening(price) {
  openingChoice = openingFor(openingChoice, price);
  priceHookStyle = priceHookStyleFor(priceHookStyle);
  for (const button of $$("#hook-options button")) {
    button.disabled = button.dataset.hook === "price" && price.speak === "none";
    button.setAttribute("aria-pressed", String(button.dataset.hook === openingChoice));
  }
  const priceWrap = $("#price-hook-wrap");
  const showPriceStyles = openingChoice === "price" && price.speak !== "none";
  if (priceWrap) priceWrap.hidden = !showPriceStyles;
  for (const button of $$("#price-hook-options button")) {
    button.setAttribute("aria-pressed", String(button.dataset.priceHook === priceHookStyle));
  }
  if (showPriceStyles) {
    $("#hook-hint").textContent = PRICE_HOOK_STYLES[priceHookStyle]?.hint || priceHookGuide(priceHookStyle);
  } else {
    $("#hook-hint").textContent = OPENINGS[openingChoice];
  }
}

$("#hook-options").addEventListener("click", (event) => {
  const button = event.target.closest("[data-hook]");
  if (!button) return;
  openingChoice = button.dataset.hook;
  updateOpening(productAnalysisContext().price);
});

$("#price-hook-options")?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-price-hook]");
  if (!button) return;
  priceHookStyle = priceHookStyleFor(button.dataset.priceHook);
  chrome.storage.local.set({ priceHookStyle });
  updateOpening(productAnalysisContext().price);
  invalidatePreview();
});

function renderEvidence({ points, held, cautions, omitted }) {
  const rows = (items) => items.map(({ text, source }) => {
    const li = document.createElement("li");
    li.textContent = text;
    if (source) {
      const label = document.createElement("small");
      label.textContent = source;
      li.append(label);
    }
    return li;
  });
  $("#shop-evidence").hidden = !points.length;
  $("#evidence-list").replaceChildren(...rows(points));
  $("#evidence-warning").hidden = !cautions.length;
  $("#evidence-warning").textContent = cautions.join("\n");
  $("#evidence-limit").hidden = !omitted;
  $("#evidence-limit").textContent = `Còn ${omitted} chi tiết ưu tiên thấp ngoài giới hạn đầu vào.`;
  $("#held-evidence").hidden = !held.length;
  $("#held-count").textContent = `Đã loại ${held.length} câu quảng cáo, khó kiểm chứng hoặc quá dài`;
  $("#held-list").replaceChildren(...rows(held.slice(0, 10).map((text) => ({ text }))));
}

function refreshProductAnalysis(force = false) {
  const box = $("#gpt-web-analysis");
  const product = currentProject?.product;
  if (!box || !product) return;
  const ctx = productAnalysisContext();
  const evidence = writerEvidence(product, ctx.price.selectedSku);
  const brief = buildSalesBrief(productCard(product, ctx.price.selectedSku, evidence), ctx.price, genDuration);
  renderEvidence(evidence);
  const factTotal = evidence.points.length + evidence.titleFacts.length;
  const descLen = String(product.descriptionRaw || product.description || "").trim().length;
  $("#fact-count").textContent = factTotal === 0 && descLen >= 40
    ? `0 · có mô tả ${descLen} ký tự — Writer đọc descriptionExcerpt`
    : String(factTotal);
  updateOpening(ctx.price);
  $("#sales-brief").hidden = false;
  $("#sales-brief-text").textContent = [
    brief.item, brief.variant && `Phân loại · ${brief.variant}`,
    ctx.price.verified && ctx.price.speak !== "none" && `Giá đối chiếu · ${ctx.price.shown}`,
    brief.priceLine && `Cách nói giá · ${brief.priceLine}`,
    brief.salesLine && `Số đã bán · ${brief.salesLine}`,
    brief.evidence.length && `Theo tiêu đề · ${brief.evidence.join(" · ")}`,
    brief.afterUse && `Vệ sinh sau khi dùng · ${brief.afterUse}`,
    brief.priority,
  ].filter(Boolean).join("\n");
  const preview = $("#price-preview");
  preview.hidden = false;
  preview.classList.toggle("muted", ctx.price.speak === "none");
  if (ctx.pricePhrase) {
    const softPage = ctx.priceMode === "soft_price" && ctx.usePagePrice && product.skus?.length > 1 && !ctx.price.selectedSku;
    preview.textContent = softPage
        ? `${ctx.price.shown}  →  “${ctx.pricePhrase}” (các phân loại cùng giá)`
        : `${ctx.price.shown}  →  “${ctx.pricePhrase}”`;
  }
  else if (ctx.priceMode === "no_price") preview.textContent = "Lời thoại sẽ bỏ giá.";
  else if (ctx.price.speak === "none") {
    const pageJunk = /^(?:₫|đ)?\s*1\s*(?:₫|đ)?$/iu.test(String(product?.priceDisplay || product?.price || "").trim())
      || vndAmount(product?.priceDisplay || product?.price) < 1000;
    preview.textContent = pageJunk
      ? "Giá trang đang 1₫/ảo — chọn phân loại có giá thật hoặc nhập giá SKU. Không có giá thì hook không mở bằng giá."
      : "Chưa xác minh được giá cho loại này. Studio sẽ bỏ giá.";
  }
  else preview.textContent = ctx.priceMode === "auto" ? `AI có thể nhắc mức ${ctx.price.shown}.` : `Giá đã chọn · ${ctx.price.shown}`;
  if (!force && (box === document.activeElement || (analysisEdited && analysisProductId === product.productId))) return;
  if (analysisProductId !== product.productId) analysisEdited = false;
  analysisProductId = product.productId;
  const projectUrl = chatgptProjectUrl($("#chatgpt-project-url")?.value);
  box.value = projectUrl ? gptProjectCopyText() : buildProductAnalysis(ctx);
}

function renderResult(product, pack, project) {
  if (!product) {
    resultCard.classList.add("hidden");
    productEmpty?.classList.remove("hidden");
    return;
  }
  resultCard.classList.remove("hidden");
  productEmpty?.classList.add("hidden");

  resultTitle.textContent = product.title || "(không có tiêu đề)";
  const cover = coverUrl(product);
  if (cover) {
    heroCover.innerHTML = "";
    const img = document.createElement("img");
    img.src = cover;
    img.alt = "cover";
    img.referrerPolicy = "no-referrer";
    heroCover.appendChild(img);
  } else {
    heroCover.innerHTML = `<span class="hero-cover-empty">SP</span>`;
  }

  const st = project?.status || "PRODUCT_READY";
  heroStatus.textContent = st;
  heroStatus.className = "pill " + statusPillClass(st);
  heroId.textContent = product.productId || "";
  heroShop.textContent = [product.brand, product.seller].filter(Boolean).join(" · ") || "—";

  const coverN = (product.coverImages || product.imagesByRole?.cover || []).length;
  const selN = (project?.selectedImages || product.selectedImages || selectedSet || []).length;
  const ratingLabel = product.reviewCount
    ? `${product.rating || "—"} (${product.reviewCount})`
    : product.rating || "—";
  const stats = [
    [
      "Giá trên trang",
      product.priceOriginal
        ? `${product.priceDisplay || product.price || "—"} · gốc ${product.priceOriginal}`
        : product.priceDisplay || product.price || "—",
    ],
    ["Đã bán", product.sold || "—"],
    ["Đánh giá", ratingLabel],
    ["Ảnh", `${product.galleryCount || 0}${product.expectedCoverCount ? ` · bìa ${product.expectedCoverCount}` : ""}`],
    ["Đã chọn", String(selN)],
    ["Ảnh bìa", String(coverN)],
  ];

  resultMeta.innerHTML = "";
  for (const [k, v] of stats) {
    const div = document.createElement("div");
    div.className = "stat";
    div.innerHTML = `<span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(v)}</span>`;
    resultMeta.appendChild(div);
  }

  renderVideoBrief(product);
  renderSkuControls(product, project);

  packPath.textContent = pack?.imageCount
    ? `Downloads/${pack.folder}/images/selected/ · ${pack.imageCount} ảnh`
    : project?.packFolder
      ? `Downloads/${project.packFolder}/`
      : "Chưa tải file. Chọn ảnh rồi bấm «Tải ảnh đã chọn».";

  updatePipelineProgress(project || currentProject);
  renderGrokPanel();
  refreshProductAnalysis();
}

function renderSkuControls(product, project) {
  const select = $("#gen-sku");
  if (!select || select.tagName !== "SELECT") return;
  renderedSkuProduct = product;
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  const pagePrice = String(product?.priceDisplay || product?.price || "").trim();
  const previous = select.dataset.productId === product?.productId ? select.value : "";
  select.dataset.productId = product?.productId || "";
  select.replaceChildren(new Option("Chọn loại muốn quảng bá", ""));
  if (pagePrice) select.add(new Option(`Sản phẩm gốc · ${pagePrice}`, "page"));
  const seen = new Set();
  for (let i = 0; i < skus.length; i += 1) {
    const sku = skus[i];
    const key = `${sku.name || ""}|${sku.price || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const price = sku.priceSource === "sku" && sku.price ? ` · ${sku.price}` : " · giá cần kiểm tra";
    select.add(new Option(`${sku.name || `SKU ${i + 1}`}${price}`, String(i)));
  }
  $("#gen-sku-label").hidden = !pagePrice && !skus.length;
  const saved = project?.prompts?.pack?.usePagePrice
    ? "page"
    : project?.prompts?.pack?.selectedSkuIndex;
  select.value = previous || (saved != null && saved !== "" ? String(saved) : "");
  if (!select.value && pagePrice) select.value = "page";
  else if (!select.value && seen.size === 1) select.value = [...select.options].find((opt) => opt.value && opt.value !== "page")?.value || "";
  syncSkuPrice(product);
}

function syncSkuPrice(product = renderedSkuProduct || currentProject?.product) {
  const select = $("#gen-sku");
  if (!select || select.tagName !== "SELECT") return;
  const input = $("#gen-sku-price");
  const confirm = $("#gen-sku-confirm");
  const caption = $("#gen-sku-price-caption");
  const pagePrice = String(product?.priceDisplay || product?.price || "").trim();
  if (select?.value === "page") {
    $("#gen-sku-price-label").hidden = true;
    $("#gen-sku-confirm-label").hidden = true;
    if (caption) caption.textContent = "Giá đang hiện trên trang";
    if (input) {
      input.value = pagePrice;
      input.readOnly = true;
    }
    if (confirm) confirm.checked = false;
    refreshProductAnalysis();
    return;
  }
  if (caption) caption.textContent = "Giá SKU đã kiểm tra trên TikTok";
  const sku = product?.skus?.[Number(select?.value)];
  const chosen = select?.value !== "" && !!sku;
  $("#gen-sku-price-label").hidden = !chosen || sku.priceSource === "sku";
  $("#gen-sku-confirm-label").hidden = !chosen || sku.priceSource === "sku";
  input.value = chosen && sku.priceSource === "sku" ? sku.price || "" : "";
  input.readOnly = !!(chosen && sku.priceSource === "sku");
  confirm.checked = false;
  refreshProductAnalysis();
}

function setBriefBlock(el, on) {
  if (!el) return;
  el.hidden = !on;
  const label = el.previousElementSibling;
  if (label?.classList.contains("brief-k")) label.hidden = !on;
}

function renderVideoBrief(product) {
  const brief = buildAffiliateBrief(product);
  briefScript = brief.script || "";
  const hasAny = !!(brief.angle || brief.points.length || brief.facts.length || brief.hashtags.length);
  if (videoBrief) videoBrief.hidden = !hasAny && !brief.source;

  if (briefAngle) briefAngle.textContent = brief.angle || "Chưa có câu trên trang. Video chỉ bám tên và ảnh.";
  setBriefBlock(briefAngle, true);

  if (briefPoints) {
    briefPoints.innerHTML = "";
    for (const line of brief.points) {
      const li = document.createElement("li");
      li.textContent = line;
      briefPoints.appendChild(li);
    }
    setBriefBlock(briefPoints, brief.points.length > 0);
  }

  if (briefFacts) {
    briefFacts.innerHTML = "";
    for (const fact of brief.facts) {
      const row = document.createElement("div");
      row.className = "brief-fact";
      const k = document.createElement("span");
      k.className = "k";
      k.textContent = fact.label;
      const v = document.createElement("span");
      v.className = "v";
      v.textContent = fact.value;
      row.append(k, v);
      briefFacts.appendChild(row);
    }
    setBriefBlock(briefFacts, brief.facts.length > 0);
  }

  if (briefTags) {
    briefTags.innerHTML = "";
    for (const tag of brief.hashtags) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tag";
      btn.textContent = tag;
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(tag);
          setStatus(`Đã copy ${tag}`, "ok");
        } catch {
          setStatus("Không copy được hashtag.", "err");
        }
      });
      briefTags.appendChild(btn);
    }
    setBriefBlock(briefTags, brief.hashtags.length > 0);
  }

  if (resultDesc) {
    resultDesc.textContent = brief.source || product.description || "(không có mô tả gốc)";
  }
  renderPromptSource(product);
}

function renderPromptSource(product) {
  const name = $("#gen-product");
  name.textContent = product?.title ? cleanTitle(product.title).split(/\.\s+/)[0] : "Chưa có sản phẩm";
  name.title = product?.title || "";
  const meta = $("#gen-meta");
  meta.textContent = [product?.priceDisplay || product?.price, product?.sold].filter(Boolean).join(" · ");
  meta.title = product?.productId || "";
  const photo = $("#gen-cover");
  const src = selectedSet[0] || coverUrl(product);
  photo.hidden = !src;
  photo.onerror = () => { photo.hidden = true; };
  if (src) photo.src = src;
  else photo.removeAttribute("src");
  const n = selectedSet.length;
  $("#gen-images").textContent = n > 6 ? `Dùng 6/${n} ảnh đầu` : n ? `${n} ảnh đã chọn` : "Chọn ảnh";
  updateGenCharacter();
}

for (const button of [$("#prompt-photo"), $("#gen-images")]) {
  button.addEventListener("click", () => { switchTab("images"); window.scrollTo(0, 0); });
}
$("#jump-results").addEventListener("click", () => $("#gen-results").scrollIntoView({ block: "start" }));
$("#back-to-setup").addEventListener("click", () => window.scrollTo(0, 0));
$("#to-video").addEventListener("click", () => {
  switchTab("video");
  window.scrollTo(0, 0);
});
for (const button of [$("#video-thumb"), $("#video-pick-images")]) {
  button?.addEventListener("click", () => {
    switchTab("images");
    window.scrollTo(0, 0);
  });
}
let fillingCharacters = false;
let pickedCharacterId = "";

function updateGenCharacter() {
  const select = $("#gen-character-pick");
  if (!select) return;
  const person = activeCharacter();
  fillingCharacters = true;
  select.replaceChildren(new Option("Không lộ mặt", ""));
  for (const character of charactersCache) {
    const photos = characterPhotoUrls(character).length;
    const mark = character.isDefault ? " ★" : "";
    select.add(new Option(`${character.name || "Nhân vật"}${mark} · ${photos} ảnh`, character.id));
  }
  const want = person?.id || "";
  if ([...select.options].some((opt) => opt.value === want)) select.value = want;
  fillingCharacters = false;
}

function listHtml(items) {
  const rows = (items || []).filter(Boolean);
  if (!rows.length) return "<p class=\"hint\">Không có.</p>";
  return `<ul>${rows.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`;
}

const PRICE_MODE_LABELS = {
  auto: "Tự chọn",
  no_price: "Không nói giá",
  soft_price: "Giá mềm",
  exact_price: "Giá đúng",
};

const FORMAT_LABELS = {
  auto: "Tự chọn định dạng",
  pov: "Góc nhìn không lộ mặt",
  product: "Chỉ quay sản phẩm",
  hands: "Hands-only UGC",
  hybrid: "Character UGC · Min",
  presenter: "Nhân vật AI dẫn",
};

const STYLE_HINTS = {
  hybrid: "Giữ khuôn mặt theo ảnh nhân vật. AI chọn cách xuất hiện phù hợp với sản phẩm.",
  hands: "Chỉ quay tay và sản phẩm. Giọng nữ miền Nam, không gửi ảnh nhân vật.",
};

const HOOK_LABELS = {
  auto: "Tự chọn",
  quantity_price: "Số lượng và giá",
  affordability: "Giá dễ mua",
  utility: "Công dụng",
  problem: "Vấn đề → giải pháp",
  curiosity: "Gợi tò mò",
  visual: "Ngoại hình",
  emotional: "Cảm xúc",
  seasonal: "Theo mùa / dịp lễ",
  question: "Đặt câu hỏi",
};

const PRICE_SPEAK_LABELS = {
  none: "không nói số",
  faithful: "nói đúng giá SKU hoặc bỏ",
  soft: "nói giá gần đúng",
  exact: "nói đúng giá đã khớp SKU",
};

function hookCandidatesHtml(rows) {
  const list = (rows || []).filter((row) => row?.line);
  if (!list.length) return "";
  return `<ol>${list
    .map((row) => {
      const note = row.note ? ` — ${escapeHtml(row.note)}` : "";
      return `<li><strong>${escapeHtml(String(row.score ?? ""))}</strong> · ${escapeHtml(row.line)} <span class="sub">${escapeHtml(HOOK_LABELS[row.strategy] || row.strategy || "")}${note}</span></li>`;
    })
    .join("")}</ol>`;
}

function showResultTab(name) {
  $$(".result-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.result === name);
    btn.setAttribute("aria-pressed", String(btn.dataset.result === name));
  });
  $$(".result-pane").forEach((pane) => {
    pane.hidden = pane.id !== `result-${name}`;
  });
}

const takeNames = { direct: "Bản 1", conversation: "Bản 2", benefit: "Bản 3" };
function voiceReviewHtml(rows, draft = false) {
  if (!Array.isArray(rows) || !rows.length) return "";
  const details = rows.map(({ key, selected, hits, concerns, count, closingCount }, index) => {
    const points = hits.length ? "Nhận diện qua từ khóa · " + hits.join(" · ") : "Chưa nhận diện được điểm bán qua từ khóa.";
    const length = closingCount ? `${count} tiếng · Câu chốt ${closingCount} tiếng` : "";
    return [`${index+1}. ${takeNames[key]}` + (selected ? " (mặc định)" : ""), length, points, ...concerns].filter(Boolean).join("\n");
  });
  return `<div class="analysis-block" id="${draft ? "draft-ranking" : "voice-ranking"}"><h3>So sánh lúc tạo thoại</h3>
    <p class="hint">Studio ưu tiên bản đúng cách mở, mỗi câu thêm một ý và chốt gọn. Nhận xét này giữ nguyên khi bạn sửa lời.</p>
    ${listHtml(details)}</div>`;
}

function renderVoiceChoices() {
  const controls = $("#voice-choices");
  const choices = activePack?.voiceOptions;
  const count = Object.keys(choices || {}).length;
  controls.hidden = $("#voice-compare").hidden = count < 2;
  const note = $("#take-note");
  note.hidden = !activePack?.requestedTakes || count >= activePack.requestedTakes;
  note.textContent = `Giữ ${count}/${activePack?.requestedTakes} bản. Bản thiếu lời, trùng ý hoặc sai dữ kiện được bỏ qua.`;
  if (controls.hidden) return;
  const full = $("#compare-all").getAttribute("aria-expanded") === "true";
  $("#compare-all").textContent = full ? "Chỉ xem câu mở" : `Xem cả ${count} bản`;
  for (const button of controls.querySelectorAll("[data-voice]")) {
    const selected = activePack.voiceChoice === button.dataset.voice;
    const lines = choices[button.dataset.voice];
    button.hidden = !lines;
    if (!lines) continue;
    const text = lines.join(" ").trim();
    const review = activePack.voiceReview?.find(row => row.key === button.dataset.voice);
    button.style.order = String(Object.keys(choices).indexOf(button.dataset.voice));
    button.classList.toggle("recommended", !!review?.selected);
    button.setAttribute("aria-pressed", String(selected));
    button.querySelector(".take-count").textContent = `${countSpeech(text)} tiếng`;
    button.querySelector(".take-preview").textContent = full ? lines.join("\n") : (text.match(/^.*?[.!?…](?=\s|$)/u)?.[0] || lines[0]);
  }
}

$("#compare-all").addEventListener("click", (event) => {
  const button = event.currentTarget;
  button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
  renderVoiceChoices();
});

$("#copy-voice").addEventListener("click", async () => {
  if (!activePack?.voiceScript) return;
  try {
    await navigator.clipboard.writeText($("#voice-script").value);
    $("#copy-voice").textContent = "Đã sao chép";
    setTimeout(() => { $("#copy-voice").textContent = "Sao chép thoại"; }, 1600);
  } catch {
    $("#voice-script").select();
    setStatus("Đã chọn lời thoại. Nhấn Ctrl+C để sao chép.", "warn");
  }
});

function renderSpeechBars(scenes) {
  const bar = $("#speech-bars");
  bar.replaceChildren();
  bar.hidden = !scenes?.length;
  if (bar.hidden) return;
  const fields = $$("#result-timeline .scene-dialogue");
  scenes.forEach((scene, i) => {
    const span = Number(scene.end) - Number(scene.start);
    const words = countSpeech(scene.dialogue);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "speech-segment";
    button.classList.toggle("fast", span > 0 && words > span * 4.6);
    const name = i === 0 ? "Mở" : i === scenes.length - 1 ? "Chốt" : `Cảnh ${i + 1}`;
    button.textContent = `${name} · ${words}`;
    button.title = `${scene.start}–${scene.end}s · ${words} tiếng. Mở cảnh để chỉnh.`;
    button.setAttribute("aria-label", `${name}, ${button.title}`);
    button.addEventListener("click", () => {
      showResultTab("timeline");
      fields[i]?.focus();
      fields[i]?.scrollIntoView({ block: "center" });
    });
    bar.appendChild(button);
  });
}

$("#voice-choices").addEventListener("click", (event) => {
  const choice = event.target.closest("[data-voice]")?.dataset.voice;
  const lines = activePack?.voiceOptions?.[choice];
  if (!lines || activePack.voiceChoice === choice) return;
  if (lines.length !== activePack.scenes.length || replaceTimelineSpeech(masterPromptEl.value, lines) === null) {
    setStatus("Prompt đã đổi cấu trúc. Kiểm tra lại các dòng thoại trong mục Cảnh trước khi đổi bản.", "warn");
    return;
  }
  activePack.voiceChoice = choice;
  activePack.scenes.forEach((scene, index) => { scene.dialogue = lines[index]; });
  syncVoiceEditors("choice");
});

function renderVoiceReview() {
  renderVoiceChoices();
  const review = $("#voice-review");
  const editable = !!activePack?.scenes?.length;
  $("#voice-script").disabled = !editable;
  $("#copy-voice").hidden = !editable;
  renderSpeechBars(activePack?.scenes);
  $("#voice-help").textContent = editable
    ? activePack.followSpeech
      ? "Mỗi dòng là một cảnh. Sửa lời sẽ cập nhật mốc thời gian tự động. Bấm số tiếng để sửa từng cảnh."
      : "Mỗi dòng là một cảnh. Đổi bản giữ nguyên mốc thời gian. Bấm số tiếng bên dưới để sửa từng cảnh."
    : "Tạo nội dung bằng API để sửa thoại theo cảnh. Với prompt nhập tay, sửa trực tiếp ở tab Prompt.";
  review.hidden = !editable;
  const preset = activePack?.requestedDuration ?? genDuration;
  const spoken = editable ? speechSeconds(activePack.voiceScript, preset) || activePack.duration : 0;
  $("#result-summary").textContent = editable ? `${spoken}s theo thoại · ${activePack.scenes.length} cảnh · ${countSpeech(activePack.voiceScript)} tiếng` : "";
  if (!editable) return;
  const { count, notes } = voiceFeedback(activePack.voiceScript, preset);
  if (activePack.followSpeech && activePack.duration !== spoken) notes.push("Mốc thời gian đã chỉnh riêng. Kiểm tra lại thời lượng trong Prompt.");
  review.textContent = [`Ước tính ${spoken} giây · ${count} tiếng · Gợi ý ${speechTargetLabel(preset)}`, ...notes].join("\n");
  review.classList.toggle("warn", notes.length > 0);
  const hook = $("#analysis-hook");
  if (hook) hook.textContent = activePack.hook || "";
}

function sceneHeading(pack, index) {
  const scene = pack.scenes[index];
  const timing = `${scene.start}–${scene.end}s · cảnh ${index + 1}`;
  if (!pack.usesPresenter || !Array.isArray(pack.sceneGoals)) return timing;
  return timing + (scene.spoken === "dialogue" ? " · Người dẫn" : " · Thuyết minh");
}

function syncVoiceEditors(source) {
  if (!activePack?.scenes?.length) return;
  const lines = syncSpeech(activePack);
  if (activePack.voiceOptions?.[activePack.voiceChoice]) {
    activePack.voiceOptions[activePack.voiceChoice] = [...lines];
  }
  if (source !== "voice") $("#voice-script").value = lines.join("\n");
  if (source !== "timeline") {
    $$("#result-timeline .scene-dialogue").forEach((field, index) => { field.value = lines[index] || ""; });
  }
  $$("#result-look-body .look-dialogue").forEach((field, index) => { field.textContent = lines[index] || ""; });
  if (source !== "master") {
    const updated = replaceTimelineSpeech(masterPromptEl.value, lines);
    if (updated === null) {
      setStatus("Prompt tùy chỉnh không có đủ dòng thoại. Kiểm tra và sửa trực tiếp trong Prompt trước khi gửi.", "warn");
    } else {
      masterPromptEl.value = activePack.promptVersion === 7 ? refreshUniversal(activePack, updated) : updated;
      if (activePack.promptVersion === 7) {
        $$("#result-timeline .scene-range").forEach((field, i) => { field.textContent = sceneHeading(activePack, i); });
        $$("#result-timeline .scene-visual").forEach((field, i) => { field.value = activePack.scenes[i].visual; });
        $$("#result-look-body .look-visual").forEach((field, i) => { field.textContent = activePack.scenes[i].visual; });
        $$("#result-look-body .look-time").forEach((field, i) => {
          const scene = activePack.scenes[i];
          field.textContent = `${scene.start}–${scene.end}s`;
        });
        const duration = $("#analysis-duration");
        if (duration) duration.textContent = activePack.duration + "s";
      }
    }
  }
  renderVoiceReview();
  schedulePackSave();
  renderGrokPanel();
}

function schedulePackSave() {
  clearTimeout(packSaveTimer);
  packSaveTimer = setTimeout(() => { packSaveTimer = 0; persistPack(); }, 500);
}

async function persistPack() {
  if (!activePack || !currentProject?.productId) return;
  if (packProductId && packProductId !== currentProject.productId) return;
  if (activePack.boundProductId && activePack.boundProductId !== currentProject.productId) return;
  const liveItems = new Set(["Lời thoại", "Hook", "Thời lượng", "Giá", "SKU", "Phụ kiện", "Dữ kiện", "Caption", "Timeline"]);
  activePack.compliance = [
    ...(activePack.compliance || []).filter((note) => !liveItems.has(note.item)),
    ...reviewPack(activePack, currentProject.product, []).filter((note) => liveItems.has(note.item)),
  ];
  renderCompliance(activePack);
  const res = await chrome.runtime.sendMessage({
    type: "SAVE_PACK_DRAFT",
    productId: currentProject.productId,
    pack: activePack,
    masterPrompt: masterPromptEl?.value || "",
  });
  if (res?.ok && res.project?.productId === currentProject?.productId && res.project?.prompts?.pack?.variantId === activePack?.variantId) {
    currentProject = res.project;
  } else if (res?.error) {
    setStatus(res.error, "warn");
  }
}

function lookCopyText(pack) {
  const scenes = (pack?.scenes || []).map((scene, i) =>
    `${i + 1}. ${scene.start}–${scene.end}s\nVisual: ${scene.visual || "(trống)"}\nDialogue: ${scene.dialogue || ""}`
  ).join("\n\n");
  return [
    "### PRODUCT IDENTITY LOCK",
    pack?.productIdentityLock || "(chưa có)",
    "",
    "### ENVIRONMENT",
    pack?.environment || "(chưa có)",
    "",
    "### PHYSICAL REALISM",
    (pack?.physicalRules || []).length ? pack.physicalRules.map((rule) => `• ${rule}`).join("\n") : "(chưa có)",
    "",
    "### SCENE VISUALS",
    scenes || "(chưa có cảnh)",
  ].join("\n");
}

function renderLookPane(pack) {
  const body = $("#result-look-body");
  if (!body) return;
  const rules = (pack?.physicalRules || []).filter(Boolean);
  const scenes = pack?.scenes || [];
  const sceneHtml = scenes.length
    ? scenes.map((scene, index) => `
        <article class="look-scene">
          <header><span class="look-time">${escapeHtml(String(scene.start))}–${escapeHtml(String(scene.end))}s</span><span class="sub">Cảnh ${index + 1}</span></header>
          <p class="look-visual">${escapeHtml(scene.visual || "(chưa mô tả hình)")}</p>
          <p class="look-dialogue">${escapeHtml(scene.dialogue || "")}</p>
        </article>`).join("")
    : `<p class="hint">Chưa có phân cảnh.</p>`;
  body.innerHTML = `
    <div class="analysis-block">
      <h3>Product Identity Lock</h3>
      <pre class="look-pre">${escapeHtml(pack?.productIdentityLock || "Chưa có. Bấm Viết thoại + prompt Grok để tạo khóa SP ngắn theo ảnh.")}</pre>
    </div>
    <div class="analysis-block">
      <h3>Environment</h3>
      <p>${escapeHtml(pack?.environment || "(chưa có)")}</p>
    </div>
    <div class="analysis-block">
      <h3>Physical Realism</h3>
      ${rules.length ? `<ul>${rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join("")}</ul>` : `<p class="hint">Chưa có quy tắc vật lý.</p>`}
    </div>
    <div class="analysis-block">
      <h3>Mô tả cảnh (visual)</h3>
      <div class="look-scenes">${sceneHtml}</div>
    </div>`;
}

function renderPack(pack, masterText) {
  activePack = pack;
  $("#compare-all").setAttribute("aria-expanded", "false");
  if (pack.scenes?.length) {
    const spoken = readTimelineSpeech(masterText);
    if (spoken.length === pack.scenes.length) pack.scenes.forEach((scene, i) => { scene.dialogue = spoken[i]; });
    syncSpeech(pack);
  }
  $("#gen-results").hidden = $("#jump-results").hidden = false;
  const analysis = $("#result-analysis-body");
  if (analysis) {
    const formatName = FORMAT_LABELS[pack.format] || pack.format || "";
    const priceMode = PRICE_MODE_LABELS[pack.priceModeRequested] || pack.priceModeRequested || "";
    const priceSpeak = pack.pricePhrase || PRICE_SPEAK_LABELS[pack.priceSpeak] || "";
    const priceLine = [priceMode, priceSpeak, pack.priceVerified ? "SKU khớp" : "chưa khớp SKU"].filter(Boolean).join(" · ");
    const identityPreview = String(pack.productIdentityLock || "").trim();
    analysis.innerHTML = `
      <div class="analysis-block"><h3>Sản phẩm</h3><p>${escapeHtml(pack.productName || "")}</p><p class="sub">${escapeHtml([pack.category, pack.skuSummary].filter(Boolean).join(" · "))}</p></div>
      <div class="analysis-block"><h3>Nhu cầu mua</h3><p>${escapeHtml(pack.buyerNeed || "")}</p></div>
      <div class="analysis-block"><h3>Điểm bán mạnh nhất</h3><p>${escapeHtml(pack.sellingPoint || "")}</p></div>
      ${voiceReviewHtml(pack.voiceReview)}
      <div class="analysis-block"><h3>Định dạng video</h3><p>${escapeHtml(formatName)} · <span id="analysis-duration">${escapeHtml(String(pack.duration || pack.durationSec || ""))}s</span></p></div>
      <div class="analysis-block"><h3>Ý tưởng video</h3><p>${escapeHtml(pack.concept || "")}</p></div>
      <div class="analysis-block"><h3>Câu mở</h3><p id="analysis-hook">${escapeHtml(pack.hook || "")}</p></div>
      ${(pack.hookCandidates || []).length ? `<div class="analysis-block"><h3>Câu mở khác</h3>${hookCandidatesHtml(pack.hookCandidates)}</div>` : ""}
      <div class="analysis-block"><h3>Giá</h3><p>${escapeHtml(priceLine)}</p></div>
      <div class="analysis-block"><h3>Ngoại hình (rút gọn)</h3><p class="look-snip">${escapeHtml(identityPreview ? identityPreview.slice(0, 280) + (identityPreview.length > 280 ? "…" : "") : "Chưa có — tạo prompt để có khóa SP theo ảnh.")}</p><button type="button" class="prompt-link" id="jump-look">Xem đủ Ngoại hình →</button></div>
      <div class="analysis-block"><h3>Thấy trong ảnh</h3>${listHtml(pack.seenInImages)}</div>
      <div class="analysis-block"><h3>Chưa xác minh</h3>${listHtml(pack.unverifiedClaims)}</div>`;
    analysis.querySelector("#jump-look")?.addEventListener("click", () => showResultTab("look"));
  }
  renderLookPane(pack);
  if (masterPromptEl) masterPromptEl.value = masterText || "";
  const timeline = $("#result-timeline");
  if (timeline) {
    timeline.innerHTML = "";
    (pack.scenes || []).forEach((scene, index) => {
      const card = document.createElement("div");
      card.className = "scene-card";
      const head = document.createElement("p");
      head.className = "scene-range";
      head.textContent = sceneHeading(pack, index);
      const visualLabel = document.createElement("label");
      visualLabel.className = "scene-label";
      visualLabel.textContent = Array.isArray(pack.sceneGoals) ? "Mục tiêu hình ảnh" : "Mô tả hình (visual)";
      const visual = document.createElement("textarea");
      visual.className = "scene-visual";
      visual.rows = 3;
      visual.value = scene.visual || "";
      visual.placeholder = "GPT mô tả cảnh quay / sản phẩm ở đây";
      visual.addEventListener("input", () => {
        if (!activePack?.scenes?.[index]) return;
        const shot = activePack.scenes[index];
        if ([6, 7].includes(activePack.promptVersion)) {
          shot.manualVisual = true;
          const existing = shotIntro(shot);
          if (masterPromptEl.value.includes(existing)) {
            masterPromptEl.value = masterPromptEl.value.replace(existing, () => shotIntro({ ...shot, visual: visual.value }));
          } else {
            setStatus("Cảnh trong prompt đã chỉnh riêng. Sửa hình trực tiếp ở tab Prompt để gửi Grok.", "warn");
          }
        }
        shot.visual = visual.value;
        renderLookPane(activePack);
        schedulePackSave();
      });
      const dialogueLabel = document.createElement("label");
      dialogueLabel.className = "scene-label";
      dialogueLabel.textContent = "Lời thoại";
      const input = document.createElement("textarea");
      input.className = "scene-dialogue";
      input.rows = 2;
      input.value = scene.dialogue || "";
      input.addEventListener("input", () => {
        if (!activePack?.scenes?.[index]) return;
        activePack.scenes[index].dialogue = input.value;
        syncVoiceEditors("timeline");
      });
      card.append(head, visualLabel, visual, dialogueLabel, input);
      timeline.appendChild(card);
    });
    if (!(pack.scenes || []).length) timeline.innerHTML = `<p class="hint">Chưa có phân cảnh.</p>`;
  }
  const voice = $("#voice-script");
  if (voice) voice.value = (pack.scenes || []).map((scene) => scene.dialogue || "").join("\n");
  renderVoiceReview();
  if (captionOutEl) captionOutEl.value = pack.caption || "";
  const tags = $("#caption-tags");
  if (tags) tags.value = (pack.hashtags || []).join(" ");
  const coverTitle = $("#cover-title");
  if (coverTitle) coverTitle.value = pack.coverTitle || "";
  const coverPrompt = $("#cover-prompt");
  if (coverPrompt) coverPrompt.value = pack.coverPrompt || "";
  renderCompliance(pack);
  const watched = $("#btn-watched");
  if (watched) {
    watched.textContent = pack.watched ? "Đã xác nhận xem video" : "Tôi đã xem video render";
    watched.disabled = !!pack.watched;
  }
  renderGrokPanel();
}

function renderCompliance(pack) {
  const list = $("#compliance-list");
  if (list) {
    list.innerHTML = "";
    for (const row of pack.compliance || []) {
      const li = document.createElement("li");
      li.className = row.status || "warn";
      const strong = document.createElement("strong");
      strong.textContent = `${row.status || "warn"} · ${row.item || ""}`;
      li.append(strong, document.createTextNode(row.note || ""));
      list.appendChild(li);
    }
  }
}

function clearPackEditors() {
  activePack = null;
  renderVoiceReview();
  if (masterPromptEl) masterPromptEl.value = "";
  if (captionOutEl) captionOutEl.value = "";
  const voice = $("#voice-script");
  if (voice) voice.value = "";
  const tags = $("#caption-tags");
  if (tags) tags.value = "";
  const coverTitle = $("#cover-title");
  if (coverTitle) coverTitle.value = "";
  const coverPrompt = $("#cover-prompt");
  if (coverPrompt) coverPrompt.value = "";
  const analysis = $("#result-analysis-body");
  if (analysis) analysis.innerHTML = `<p class="hint">Chưa có bản tạo cho sản phẩm này.</p>`;
  const look = $("#result-look-body");
  if (look) look.innerHTML = `<p class="hint">Chưa có khóa ngoại hình. Tạo nội dung bằng API để xem Product Identity và mô tả cảnh.</p>`;
  const timeline = $("#result-timeline");
  if (timeline) timeline.innerHTML = "";
  const list = $("#compliance-list");
  if (list) list.innerHTML = "";
}

function showProjectPack(project) {
  if (packProductId !== project?.productId || currentVideoFetchId !== project?.fetchId) {
    closeVoiceDraft();
    telegramVideoFile = null;
    $("#gen-usage").textContent = "";
    resetInspector();
    currentVideoFetchId = project?.fetchId;
    if ($("#telegram-video")) $("#telegram-video").value = "";
    if ($("#telegram-video-name")) {
      $("#telegram-video-name").textContent = "Chưa chọn file video.";
      $("#telegram-video-name").classList.remove("has-file");
    }
  }
  packProductId = project?.productId || "";
  const pack = project?.prompts?.pack;
  const boundOk = !pack?.boundProductId || pack.boundProductId === project?.productId;
  const draft = project?.prompts?.localDraft;
  const draftText = typeof draft?.masterPrompt === "string" ? draft.masterPrompt : "";
  if (pack?.variantId && boundOk) {
    renderPack(pack, draftText || renderMasterPrompt(pack, { duration: pack.duration || 30, format: pack.format }));
    const hasLook = !!String(pack.productIdentityLock || "").trim() || (pack.scenes || []).some((scene) => scene.visual);
    showResultTab(hasLook ? "look" : pack.voiceOptions ? "voice" : "prompt");
    return;
  }
  clearPackEditors();
  const box = $("#gen-results");
  $("#jump-results").hidden = !draftText;
  if (draftText) {
    if (box) box.hidden = false;
    if (masterPromptEl) masterPromptEl.value = draftText;
    if (captionOutEl && draft?.caption) captionOutEl.value = draft.caption;
    const analysis = $("#result-analysis-body");
    if (analysis) {
      analysis.innerHTML = `<p class="hint">Đây là prompt đã lưu của sản phẩm này. Bấm Tạo toàn bộ nội dung để có phân tích, timeline và kiểm tra mới.</p>`;
    }
    showResultTab("prompt");
  } else if (box) {
    box.hidden = true;
  }
  renderGrokPanel();
}

function syncApiKeyFields(fromPrompt) {
  const promptKey = $("#gpt-key-prompt");
  const advKey = $("#gpt-key");
  const promptModel = $("#gpt-model-prompt");
  const advModel = $("#gpt-model");
  if (fromPrompt) {
    if (advKey && promptKey) advKey.value = promptKey.value;
    if (advModel && promptModel) advModel.value = promptModel.value || DEFAULT_GPT_MODEL;
  } else {
    if (promptKey && advKey) promptKey.value = advKey.value;
    if (promptModel && advModel) promptModel.value = advModel.value || DEFAULT_GPT_MODEL;
  }
}

function saveGptSettings() {
  const key = ($("#gpt-key")?.value || $("#gpt-key-prompt")?.value || "").trim();
  const model = ($("#gpt-model")?.value || $("#gpt-model-prompt")?.value || "").trim() || DEFAULT_GPT_MODEL;
  if ($("#gpt-key")) $("#gpt-key").value = key;
  if ($("#gpt-model")) $("#gpt-model").value = model;
  if ($("#gpt-key-prompt")) $("#gpt-key-prompt").value = key;
  if ($("#gpt-model-prompt")) $("#gpt-model-prompt").value = model;
  chrome.storage.local.set({ openaiApiKey: key, openaiModel: model });
}

["#gpt-key", "#gpt-model", "#gpt-key-prompt", "#gpt-model-prompt"].forEach((sel) => {
  $(sel)?.addEventListener("change", () => {
    syncApiKeyFields(sel.includes("prompt"));
    saveGptSettings();
  });
  $(sel)?.addEventListener("blur", () => {
    syncApiKeyFields(sel.includes("prompt"));
    saveGptSettings();
  });
});

$("#btn-copy-brief")?.addEventListener("click", async () => {
  if (!briefScript) {
    setStatus("Chưa có mô tả để copy.", "warn");
    return;
  }
  try {
    await navigator.clipboard.writeText(briefScript);
    setStatus("Đã copy brief video.", "ok");
  } catch {
    setStatus("Không copy được brief.", "err");
  }
});

function urlsForFilter(product) {
  if (!product) return [];
  const cover = product.coverImages || product.imagesByRole?.cover || [];
  const detail = product.detailImages || product.imagesByRole?.detail || [];
  const gallery = product.gallery || [];
  if (roleFilter === "cover") return cover.length ? cover : gallery.slice(0, product.expectedCoverCount || 12);
  if (roleFilter === "detail") return detail.length ? detail : [];
  if (roleFilter === "selected") return selectedSet;
  const seen = new Set();
  const out = [];
  for (const u of [...cover, ...detail, ...gallery]) {
    if (!u || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

function roleOf(url, product) {
  const cover = new Set(product.coverImages || product.imagesByRole?.cover || []);
  const detail = new Set(product.detailImages || product.imagesByRole?.detail || []);
  if (cover.has(url)) return "cover";
  if (detail.has(url)) return "detail";
  return "other";
}

function renderImageGrid() {
  const product = currentProject?.product;
  imageGrid.innerHTML = "";
  if (!product) {
    imageGrid.innerHTML = `<p class="hint">Chưa có sản phẩm. Lấy SP ở tab Sản phẩm trước.</p>`;
    selectedCountEl.textContent = `0 đã chọn`;
    return;
  }

  const urls = urlsForFilter(product);
  selectedCountEl.textContent = `${selectedSet.length} đã chọn`;

  for (const url of urls) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "img-card" + (selectedSet.includes(url) ? " selected" : "");
    card.title = url;
    const img = document.createElement("img");
    img.src = url;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.alt = "product";
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = roleOf(url, product);
    const mark = document.createElement("span");
    mark.className = "check-mark";
    mark.textContent = "✓";
    card.append(img, badge, mark);
    card.addEventListener("click", () => toggleSelect(url, card));
    imageGrid.appendChild(card);
  }
  refreshProductAnalysis();
}

function toggleSelect(url, card) {
  const i = selectedSet.indexOf(url);
  if (i >= 0) selectedSet.splice(i, 1);
  else selectedSet.push(url);
  card.classList.toggle("selected", i < 0);
  selectedCountEl.textContent = `${selectedSet.length} đã chọn`;
  refreshProductAnalysis();
  renderGrokPanel();
  renderPromptSource(currentProject?.product);
  updatePipelineProgress(currentProject);
}

$$(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    $$(".chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    roleFilter = chip.dataset.role;
    renderImageGrid();
  });
});

$("#btn-suggest").addEventListener("click", () => {
  const p = currentProject?.product;
  if (!p) return;
  selectedSet = suggestSelectedImages({ ...p, selectedImages: [] }, { max: 6 });
  renderImageGrid();
  renderGrokPanel();
  renderPromptSource(currentProject?.product);
});

$("#btn-clear-sel").addEventListener("click", () => {
  selectedSet = [];
  renderImageGrid();
  renderGrokPanel();
  renderPromptSource(currentProject?.product);
});

$("#btn-save-sel").addEventListener("click", async () => {
  if (!currentProject?.productId) {
    setStatus("Chưa có project.", "err");
    return;
  }
  const res = await chrome.runtime.sendMessage({
    type: "SET_SELECTED_IMAGES",
    productId: currentProject.productId,
    urls: selectedSet,
  });
  if (!res?.ok) {
    setStatus(res?.error || "Lưu ảnh thất bại", "err");
    return;
  }
  if (res.project?.productId !== currentProject?.productId) return;
  currentProject = res.project;
  selectedSet = [...(res.project.selectedImages || [])];
  renderImageGrid();
  setStatus(
    res.scrubbed
      ? `Đã lọc và lưu ${selectedSet.length} ảnh đúng SP này.`
      : `Đã lưu ${selectedSet.length} ảnh trong project. Bấm «Tải ảnh đã chọn» khi muốn lưu file.`,
    "ok",
  );
  renderResult(currentProject.product, null, currentProject);
});

$("#btn-download-sel").addEventListener("click", async () => {
  if (!currentProject?.productId) {
    setStatus("Chưa có sản phẩm.", "err");
    return;
  }
  if (!selectedSet.length) {
    setStatus("Chọn ít nhất 1 ảnh trước khi tải.", "warn");
    return;
  }
  const btn = $("#btn-download-sel");
  btn.disabled = true;
  btn.textContent = "Đang tải…";
  setStatus(`Đang tải ${selectedSet.length} ảnh đã chọn…`);
  try {
    const res = await chrome.runtime.sendMessage({
      type: "DOWNLOAD_SELECTED",
      productId: currentProject.productId,
      urls: selectedSet,
    });
    if (!res?.ok) {
      setStatus(res?.error || "Tải ảnh thất bại", "err");
      return;
    }
    if (res.project?.productId !== currentProject?.productId) return;
    currentProject = res.project;
    const n = res.pack.imageCount;
    const failed = res.pack.failed || [];
    const warning = failed.length ? ` · Chưa tải được ảnh số ${failed.join(", ")}` : "";
    setStatus(`Đã tải ${n}/${res.pack.selectedCount} ảnh → Downloads/${res.pack.folder}/images/selected/${warning}`, failed.length ? "warn" : "ok");
    renderResult(currentProject.product, res.pack, currentProject);
  } catch (e) {
    setStatus(String(e?.message || e), "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "Tải ảnh đã chọn";
  }
});

let lastGptStillUrls = [];

function syncGptSheetButton() {
  const btn = $("#btn-gpt-still");
  const status = $("#gpt-still-status");
  if (!btn) return;
  btn.disabled = !selectedSet.length;
  if (!selectedSet.length) {
    if (status) status.textContent = "Chọn 1–6 ảnh SP gốc rồi bấm GPT sheet nhiều góc.";
  } else if (status && !lastGptStillUrls.length) {
    status.textContent = "Sẵn sàng tạo 4 góc SP rời (như v2.6.27) — khóa form theo ảnh gốc.";
  }
}

$("#btn-gpt-still")?.addEventListener("click", async () => {
  setStatus("Tạo ảnh GPT đang tạm tắt (tốn phí / lag). Dùng ảnh listing → viết thoại → Đưa Grok.", "warn");
  return;
  if (!currentProject?.productId) {
    setStatus("Lấy sản phẩm trước.", "warn");
    return;
  }
  const generated = new Set(
    (currentProject?.prompts?.generatedStills || []).map((s) => s?.dataUrl).filter(Boolean)
  );
  const refs = uniqueImageUrls(selectedSet, 8).filter((u) => !generated.has(u)).slice(0, 6);
  if (!refs.length) {
    setStatus("Chọn ảnh SP gốc trên listing (không chỉ sheet GPT).", "warn");
    return;
  }
  const btn = $("#btn-gpt-still");
  const box = $("#gpt-still-box");
  const status = $("#gpt-still-status");
  const grid = $("#gpt-still-grid");
  const actions = $("#gpt-still-actions");
  if (box) box.hidden = false;
  if (grid) {
    grid.hidden = true;
    grid.innerHTML = "";
  }
  if (actions) actions.hidden = true;
  lastGptStillUrls = [];
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Đang gen 4 góc…";
  }
  if (status) status.textContent = `Sunburst tạo 4 góc SP từ ${Math.min(refs.length, 6)} ảnh gốc (kiểu v2.6.27)…`;
  setStatus("GPT Images · 4 góc SP…");
  try {
    const res = await sendMessageWithTimeout({
      type: "GENERATE_PRODUCT_STILL",
      productId: currentProject.productId,
      imageUrls: refs.slice(0, 6),
      angles: 4,
      quality: "high",
    }, 600000);
    if (!res?.ok) {
      if (status) status.textContent = res?.error || "GPT Images lỗi.";
      setStatus(res?.error || "GPT Images lỗi.", "err");
      return;
    }
    const stills = Array.isArray(res.stills) ? res.stills : (res.dataUrl ? [{ label: "Sheet", dataUrl: res.dataUrl }] : []);
    lastGptStillUrls = stills.map((s) => s.dataUrl).filter(Boolean);
    if (grid && stills.length) {
      grid.innerHTML = stills.map((s) => `
        <figure class="img-card selected" style="margin:0">
          <img src="${s.dataUrl}" alt="${escapeHtml(s.label || "sheet")}" loading="lazy" referrerpolicy="no-referrer" />
          <figcaption class="hint" style="padding:4px 6px">${escapeHtml(s.label || "Sheet nhiều góc")}</figcaption>
        </figure>`).join("");
      grid.hidden = false;
    }
    if (actions) actions.hidden = !lastGptStillUrls.length;
    if (status) status.textContent = `${res.message || "Xong."} Model: ${res.model}`;
    setStatus(res.message || `Đã tạo ${lastGptStillUrls.length} góc SP.`, "ok");
    const refreshed = await chrome.runtime.sendMessage({ type: "GET_PROJECT", productId: currentProject.productId });
    if (refreshed?.project) currentProject = refreshed.project;
  } catch (e) {
    if (status) status.textContent = String(e?.message || e);
    setStatus(String(e?.message || e), "err");
  } finally {
    if (btn) {
      btn.textContent = "GPT tạo 4 góc SP";
      syncGptSheetButton();
    }
  }
});

$("#btn-gpt-still-use")?.addEventListener("click", () => {
  if (!lastGptStillUrls.length) {
    setStatus("Chưa có ảnh góc GPT để thêm.", "warn");
    return;
  }
  for (const url of [...lastGptStillUrls].reverse()) {
    if (!selectedSet.includes(url)) selectedSet.unshift(url);
  }
  if (selectedSet.length > 8) selectedSet.length = 8;
  selectedCountEl.textContent = `${selectedSet.length} đã chọn`;
  renderImageGrid();
  renderGrokPanel();
  syncGptSheetButton();
  setStatus(`Đã thêm ${Math.min(lastGptStillUrls.length, 8)} góc GPT vào ảnh gửi Grok.`, "ok");
});

function renderGrokPanel() {
  if (!selectedPreview) return;
  const draft = currentProject?.prompts?.localDraft;
  const fromWeb = !activePack && draft?.source === "chatgpt_web";
  const sent = fromWeb && currentProject.status === "GROK_PREPARED";
  const seconds = promptSeconds(masterPromptEl?.value) || activePack?.duration || draft?.duration || genDuration;
  const hasPromptText = !!(masterPromptEl?.value || "").trim();
  $("#view-web-prompt").hidden = !fromWeb;
  $("#btn-prepare-grok").textContent = sent ? "Gửi lại vào chat Grok / Muse" : "Đưa vào chat Grok / Muse";
  $("#grok-duration-hint").textContent = sent
    ? "Đã gửi prompt từ ChatGPT Web. Kiểm tra Grok/Muse trước khi gửi lại."
    : !hasPromptText
      ? "Chưa có prompt. Viết hoặc dán ở tab Prompt, bấm Lưu, rồi gửi tại đây."
      : "Gửi một Master Prompt " + seconds + " giây và ảnh đã chọn vào chat Grok hoặc Muse, một lần.";
  const format = activePack?.format || currentProject?.prompts?.localDraft?.format || videoStyle;
  const needsFace = format === "presenter" || format === "hybrid";
  const person = needsFace ? activeCharacter() : null;
  const personPhotos = characterPhotoUrls(person);
  const checks = {
    product: !!(currentProject?.product?.productId || currentProject?.product?.title),
    images: selectedSet.length >= 1,
    character: !needsFace || personPhotos.length >= 1,
    prompt: !!(masterPromptEl?.value || "").trim(),
    caption: !!(captionOutEl?.value || "").trim(),
  };
  $$("#grok-checklist li").forEach((li) => {
    li.classList.toggle("done", !!checks[li.dataset.key]);
  });
  const faceItem = document.querySelector('#grok-checklist li[data-key="character"]');
  if (faceItem) {
    faceItem.textContent = format === "hands" ? "Hands-only" : needsFace ? "Mặt" : "Không";
  }

  const product = currentProject?.product;
  const title = $("#video-title");
  if (title) {
    title.textContent = product?.title ? cleanTitle(product.title).split(/\.\s+/)[0] : "Chưa có sản phẩm";
    title.title = product?.title || "";
  }
  const meta = $("#video-meta");
  if (meta) {
    const sec = !checks.prompt && genDuration === 30 ? "Theo thoại" : seconds + "s";
    meta.textContent = [product?.priceDisplay || product?.price, sec, "9:16"].filter(Boolean).join(" · ");
  }
  const cover = $("#video-cover");
  if (cover) {
    const src = selectedSet[0] || coverUrl(product);
    cover.hidden = !src;
    cover.onerror = () => { cover.hidden = true; };
    if (src) cover.src = src;
    else cover.removeAttribute("src");
  }
  const ready = $("#video-ready");
  if (ready) {
    const missing = [];
    if (!checks.product) missing.push("sản phẩm");
    if (!checks.images) missing.push("ảnh");
    if (!checks.prompt) missing.push("prompt");
    if (needsFace && !checks.character) missing.push("ảnh mặt");
    ready.textContent = missing.length ? `Thiếu ${missing[0]}` : "Sẵn sàng";
    ready.className = missing.length ? "pill warn" : "pill ok";
  }
  const count = $("#video-image-count");
  if (count) {
    const n = selectedSet.length;
    count.textContent = !n ? "" : n > 6 ? `Gửi 6/${n}` : `${n} ảnh`;
  }

  selectedPreview.innerHTML = "";
  const shown = uniqueImageUrls(selectedSet, 6);
  if (!shown.length) {
    selectedPreview.innerHTML = `<p class="hint">Chưa chọn ảnh. Chọn ở tab Ảnh.</p>`;
  } else {
    for (const url of shown) {
      const img = document.createElement("img");
      img.src = url;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.alt = "ref";
      selectedPreview.appendChild(img);
    }
  }
  const charLabel = $("#grok-char-label");
  if (charLabel) {
    charLabel.textContent = format === "hands"
      ? "Hands-only — không gửi ảnh Min"
      : !needsFace
        ? "Không gửi ảnh mặt"
        : personPhotos.length
          ? `Gửi kèm ${Math.min(personPhotos.length, 4)} ảnh nhân vật`
          : "Chưa có ảnh nhân vật";
  }
  const preview = $("#video-caption");
  if (preview) {
    const name = product?.title ? cleanTitle(product.title).split(/\.\s+/)[0] : "";
    const price = product?.priceDisplay || product?.price || "";
    preview.replaceChildren();
    if (!name && !price) {
      preview.className = "phone-preview is-empty";
      preview.textContent = "Chưa có sản phẩm để gửi.";
    } else {
      preview.className = "phone-preview";
      const kicker = document.createElement("p");
      kicker.className = "phone-kicker";
      kicker.textContent = "Telegram";
      preview.appendChild(kicker);
      if (name) {
        const titleEl = document.createElement("p");
        titleEl.className = "phone-title";
        titleEl.textContent = name;
        preview.appendChild(titleEl);
      }
      if (price) {
        const priceEl = document.createElement("p");
        priceEl.className = "phone-price";
        priceEl.textContent = price;
        preview.appendChild(priceEl);
      }
    }
  }
  if (needsFace) renderGrokCharacter(personPhotos);
  else {
    const grid = $("#grok-char-photos");
    if (grid) grid.innerHTML = "";
  }
  syncGptSheetButton();
  renderPromptPage();
}

function savedPromptFields() {
  const draft = currentProject?.prompts?.localDraft;
  const video = currentProject?.prompts?.videos?.[0];
  return {
    prompt: String(draft?.masterPrompt || video?.masterPrompt || "").trim(),
    caption: String(draft?.caption || currentProject?.prompts?.pack?.caption || "").trim(),
  };
}

function renderPromptPage() {
  const productLine = $("#prompt-product");
  const state = $("#prompt-state");
  const save = $("#btn-save-prompt");
  const title = currentProject?.product?.title ? cleanTitle(currentProject.product.title).split(/\.\s+/)[0] : "";
  if (productLine) {
    const count = selectedSet.length;
    productLine.textContent = title
      ? `${title}${count ? ` · ${count} ảnh đã chọn` : " · chưa chọn ảnh"}`
      : "Chưa có sản phẩm. Lấy SP trước.";
  }
  const prompt = String(masterPromptEl?.value || "").trim();
  const caption = String(captionOutEl?.value || "").trim();
  const saved = savedPromptFields();
  const dirty = prompt !== saved.prompt || caption !== saved.caption;
  if (state) {
    state.textContent = !prompt ? "Trống" : dirty ? "Chưa lưu" : "Đã lưu";
    state.className = !prompt ? "pill soft" : dirty ? "pill warn" : "pill ok";
  }
  if (save) save.disabled = !currentProject?.productId;
}

let projectRequest = 0;
async function loadProject(productId) {
  const request = ++projectRequest;
  if (packSaveTimer) {
    clearTimeout(packSaveTimer);
    packSaveTimer = 0;
    await persistPack();
  }
  const res = await chrome.runtime.sendMessage({ type: "GET_PROJECT", productId });
  if (request !== projectRequest || !res?.ok || !res.project) return;
  currentProject = res.project;
  selectedSet = [...(res.project.selectedImages || [])];
  linkEl.value = res.project.product?.pageUrl || linkEl.value;
  renderResult(res.project.product, { folder: res.project.packFolder }, res.project);
  renderImageGrid();
  showProjectPack(res.project);
  updatePipelineProgress(currentProject);
}

async function refreshProjects() {
  const res = await chrome.runtime.sendMessage({ type: "LIST_PROJECTS" });
  const projects = res?.projects || [];
  projectListEl.innerHTML = "";
  if (!projects.length) {
    projectListEl.innerHTML = `<li><div class="sub">Chưa có dự án.</div></li>`;
    return;
  }
  for (const p of projects) {
    const li = document.createElement("li");
    const stClass = statusPillClass(p.status);
    li.innerHTML = `
      <div class="row-top">
        <div class="title">${escapeHtml((p.title || p.productId || "").slice(0, 72))}</div>
        <span class="pill ${stClass}">${escapeHtml(p.status || "")}</span>
      </div>
      <div class="sub">${escapeHtml(p.productId)} · ảnh ${p.selectedCount || 0}/${p.galleryCount || 0}</div>`;
    li.addEventListener("click", () => {
      loadProject(p.productId);
      switchTab("product");
    });
    projectListEl.appendChild(li);
  }
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

$("#btn-refresh-projects").addEventListener("click", refreshProjects);

async function refreshLog() {
  const data = await chrome.runtime.sendMessage({ type: "GET_LOG" });
  renderLog(data);
}

function renderLog(data) {
  const lines = Array.isArray(data?.actionLog) ? data.actionLog.slice(-50) : [];
  logEl.textContent = lines
    .map((e) => {
      const t = e.at ? e.at.slice(11, 19) : "";
      return `${t} ${e.line || ""}`;
    })
    .join("\n");
}

async function doFetch(continueMode) {
  const link = linkEl.value.trim();
  if (!continueMode && !link) {
    setStatus("Dán link vt.tiktok.com hoặc /view/product/…", "err");
    return;
  }

  const request = ++projectRequest;
  btnFetch.disabled = true;
  btnContinue.disabled = true;
  btnFetch.textContent = "…";
  setStatus(continueMode ? "Đang scrape lại sau captcha…" : "Đang mở TikTok và lấy dữ liệu…");

  try {
    const res = await chrome.runtime.sendMessage({
      type: continueMode ? "FETCH_CONTINUE" : "FETCH_PRODUCT",
      link,
      waitMs: continueMode ? 8000 : 20000,
    });

    if (request !== projectRequest) return;
    if (res?.needCaptcha || res?.status === "CAPTCHA_REQUIRED") {
      showContinue(true);
      setStatus(res.message || "Cần giải captcha tay trên tab TikTok.", "warn");
      return;
    }

    if (res?.status === "PARTIAL" || res?.partial) {
      showContinue(true);
      currentProject = res.project || currentProject;
      selectedSet = [...(currentProject?.selectedImages || res.product?.selectedImages || [])];
      setStatus(res.message || `PARTIAL — ${res.product?.galleryCount || 0} ảnh.`, "warn");
      renderResult(res.product, res.pack, currentProject);
      renderImageGrid();
      showProjectPack(currentProject);
      refreshProjects();
      return;
    }

    if (!res?.ok) {
      showContinue(!!res?.keepTab);
      setStatus(res?.message || res?.error || "Thất bại.", "err");
      if (res?.product) renderResult(res.product, null, res.project);
      return;
    }

    showContinue(false);
    currentProject = res.project;
    selectedSet = [...(res.project?.selectedImages || res.product?.selectedImages || [])];
    const n = res.product.galleryCount || 0;
    const sel = selectedSet.length;
    setStatus(res.message || `OK — ${n} ảnh · chọn ${sel}`, res.stopQueue || res.webWarning ? "warn" : "ok");
    renderResult(res.product, res.pack, currentProject);
    renderImageGrid();
    showProjectPack(currentProject);
    refreshProjects();
  } catch (e) {
    setStatus(String(e?.message || e), "err");
  } finally {
    btnFetch.disabled = false;
    btnContinue.disabled = false;
    btnFetch.textContent = "Lấy SP";
    refreshLog();
  }
}

btnFetch.addEventListener("click", () => doFetch(false));
btnContinue.addEventListener("click", () => doFetch(true));
$("#btn-cancel-pending").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({ type: "CANCEL_PENDING" });
  if (result?.ok) showContinue(false);
  setStatus(result?.ok ? "Đã bỏ lần lấy đang chờ." : result?.error, result?.ok ? "ok" : "warn");
});
btnClearLog?.addEventListener("click", async (e) => {
  e.preventDefault();
  e.stopPropagation();
  await chrome.runtime.sendMessage({ type: "CLEAR_LOG" });
  refreshLog();
});

$("#btn-chatgpt-bundle").addEventListener("click", async () => {
  if (!currentProject?.productId) {
    setStatus("Chưa có project.", "err");
    return;
  }
  const ctx = productAnalysisContext();
  const res = await chrome.runtime.sendMessage({
    type: "BUILD_CHATGPT_BUNDLE",
    config: { ...directionSettings(), duration: genDuration, format: videoStyle, skuName: ctx.skuName,
      pricePhrase: ctx.pricePhrase || (ctx.price.verified && ctx.price.speak !== "none" ? ctx.price.shown : ""),
      voiceStyle: webVoiceStyle(), voiceSamples: voiceSamplesEl.value },
    productId: currentProject.productId,
  });
  if (!res?.ok) {
    setStatus(res?.error || "Bundle lỗi", "err");
    return;
  }
  try {
    await navigator.clipboard.writeText(res.text);
    setStatus("Đã copy bundle ChatGPT. Dán + upload ảnh đã chọn.", "ok");
  } catch {
    masterPromptEl.value = res.text;
    setStatus("Clipboard lỗi — bundle nằm trong ô Master Prompt.", "warn");
  }
  switchTab("prompt");
});

$("#btn-open-chatgpt").addEventListener("click", async () => {
  const targetUrl = chatgptProjectUrl($("#chatgpt-project-url")?.value) || "";
  await chrome.runtime.sendMessage({ type: "OPEN_CHATGPT", targetUrl });
});

$("#btn-import-json").addEventListener("click", async () => {
  if (!currentProject?.productId) {
    setStatus("Chưa có project.", "err");
    return;
  }
  const res = await chrome.runtime.sendMessage({
    type: "IMPORT_CHATGPT_JSON",
    productId: currentProject.productId,
    raw: chatgptImportEl.value,
  });
  if (!res?.ok) {
    setStatus(`Import lỗi: ${res?.error || "unknown"}`, "err");
    return;
  }
  currentProject = res.project;
  const v = res.data?.videos?.[0];
  clearPackEditors();
  $("#gen-results").hidden = $("#jump-results").hidden = false;
  showResultTab("prompt");
  if (v?.masterPrompt && masterPromptEl) masterPromptEl.value = v.masterPrompt;
  if (v?.caption && captionOutEl) captionOutEl.value = v.caption;
  setStatus(`Import OK — ${res.data?.videos?.length || 0} variant.`, "ok");
  updatePipelineProgress(currentProject);
  renderGrokPanel();
  refreshProjects();
});

$("#btn-local-prompt").addEventListener("click", async () => {
  if (!currentProject?.productId) {
    setStatus("Chưa có project.", "err");
    return;
  }
  const res = await chrome.runtime.sendMessage({
    type: "BUILD_LOCAL_PROMPT",
    productId: currentProject.productId,
    config: { ...directionSettings(), duration: genDuration, voice: "south", format: videoStyle, skuName: productAnalysisContext().skuName },
  });
  if (!res?.ok) {
    setStatus(res?.error || "Draft lỗi", "err");
    return;
  }
  clearPackEditors();
  if (masterPromptEl) masterPromptEl.value = res.draft.masterPrompt || "";
  if (captionOutEl) captionOutEl.value = res.draft.caption || "";
  $("#gen-results").hidden = $("#jump-results").hidden = false;
  showResultTab("prompt");
  setStatus(res.draft.note || "Đã tạo draft local.", "ok");
  updatePipelineProgress(currentProject);
  renderGrokPanel();
});

const gptWebSystemEl = $("#gpt-web-system");
if (gptWebSystemEl) gptWebSystemEl.value = DEFAULT_GPT_WEB_SYSTEM;

const voiceStyleEl = $("#voice-style");
const voiceSamplesEl = $("#voice-samples");
for (const [field, clear, key] of [
  [voiceStyleEl, $("#clear-style"), "voiceStyle"],
  [voiceSamplesEl, $("#clear-voice-samples"), "voiceSamples"],
]) {
  field.addEventListener("input", () => {
    clear.hidden = !field.value;
    chrome.storage.local.set({ [key]: field.value });
  });
  clear.addEventListener("click", () => {
    field.value = "";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.focus();
  });
}

let promptChannel = "api";

function renderPromptChannel(channel = "api") {
  promptChannel = channel === "web" ? "web" : "api";
  const isWeb = promptChannel === "web";
  if ($("#prompt-channel-api")) $("#prompt-channel-api").hidden = isWeb;
  if ($("#prompt-channel-web")) $("#prompt-channel-web").hidden = !isWeb;
  $(".prompt-writing")?.classList.toggle("channel-api-only", !isWeb);
  for (const btn of $$(".channel-btn")) {
    btn.classList.toggle("is-active", btn.dataset.channel === promptChannel);
  }
  if ($("#channel-hint")) {
    $("#channel-hint").textContent = isWeb
      ? "Gửi gói sản phẩm sang GPT Project, chờ Master Prompt, rồi Đưa Grok. Không cần khóa API."
      : "Dán khóa OpenAI → Viết thoại + prompt Grok. Bot Telegram dùng API khi tắt «Tự động ChatGPT Web».";
  }
  if ($("#web-flow-pill")) $("#web-flow-pill").textContent = isWeb ? "Web" : "API";
}

$$(".channel-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const next = btn.dataset.channel === "web" ? "web" : "api";
    await chrome.storage.local.set({
      promptChannel: next,
      ...(next === "web" ? {} : { webAuto: false }),
    });
    renderPromptChannel(next);
    if (next === "api") renderWebMode(false);
    setStatus(next === "api" ? "Đang dùng API OpenAI." : "Đang dùng ChatGPT Web.", "ok");
  });
});

function renderWebProgress(step) {
  const status = $("#gpt-send-status");
  if (!status || !step) return;
  status.hidden = false;
  status.textContent = step.message || "";
  status.classList.toggle("web-status-warn", !!step.warning);
  status.classList.toggle("web-status-done", !!step.done && !step.warning);
  const text = String(step.message || "").toLowerCase();
  let active = "send";
  if (/đã lưu|đưa grok|sang grok|đã gửi grok|chatgpt web → grok/.test(text)) active = "grok";
  else if (/đã lưu prompt|lưu prompt/.test(text)) active = "save";
  else if (/chờ|đang chờ|viết prompt/.test(text)) active = "wait";
  else if (/đang gửi|chuẩn bị|ảnh/.test(text)) active = "send";
  if (step.done && !step.warning) active = "grok";
  const order = ["send", "wait", "save", "grok"];
  const index = order.indexOf(active);
  for (const item of $$("#web-flow-steps li")) {
    const at = order.indexOf(item.dataset.step);
    item.classList.toggle("is-active", at === index);
    item.classList.toggle("is-done", at >= 0 && at < index);
  }
}

function renderWebMode(enabled) {
  if ($("#web-auto")) $("#web-auto").checked = !!enabled;
  if ($("#web-action-hint")) {
    $("#web-action-hint").textContent = enabled
      ? "Tự động Web sau Lấy SP / bot đã bật. Gửi link Telegram → ChatGPT Web → Grok."
      : "Bot dùng API OpenAI (cần khóa). Bật công tắc Sản phẩm nếu muốn bot chạy ChatGPT Web.";
  }
  if ($("#web-auto-hint")) $("#web-auto-hint").hidden = !enabled;
  if ($("#telegram-route")) {
    $("#telegram-route").textContent = "Chỉ gửi sang Grok khi đã có prompt. Không viết prompt mới.";
  }
}

$("#web-auto").addEventListener("change", async (event) => {
  const webAuto = event.target.checked;
  await chrome.storage.local.set({
    webAuto,
    promptChannel: webAuto ? "web" : "api",
  });
  renderWebMode(webAuto);
  renderPromptChannel(webAuto ? "web" : "api");
  setStatus(
    webAuto
      ? "Bot/Lấy SP dùng ChatGPT Web → Grok."
      : "Bot dùng API OpenAI. Kiểm tra khóa API trên tab Prompt.",
    "ok",
  );
});

chrome.storage.local.get(["webAuto", "promptChannel"]).then((data) => {
  const enabled = data.webAuto === true;
  const channel = data.promptChannel === "web" || enabled ? "web" : "api";
  if (data.webAuto == null && data.promptChannel == null) {
    chrome.storage.local.set({ webAuto: false, promptChannel: "api" });
  } else if (data.promptChannel == null) {
    chrome.storage.local.set({ promptChannel: enabled ? "web" : "api" });
  }
  renderWebMode(enabled);
  renderPromptChannel(channel);
});
chrome.storage.session.get("webProgress").then(({ webProgress }) => {
  if (webProgress && Date.now() - webProgress.at < 255000) {
    renderWebProgress(webProgress);
    if (!webProgress.done) setStatus(webProgress.message);
  }
});

for (const id of ["video-environment", "video-outfit"]) {
  $("#" + id).addEventListener("input", () => chrome.storage.local.set(directionSettings()));
}
$("#writer-photos").addEventListener("change", event => chrome.storage.local.set({ writerPhotos: event.target.checked }));
chrome.storage.local.get(["openaiApiKey", "openaiModel", "voiceStyle", "voiceSamples", "complianceRules", "complianceVersion", "gptWebSystemPrompt", "videoDuration", "grokTargetUrl", "videoStyle", "chatgptProjectUrl", "priceHookStyle", "environment", "outfit", "writerPhotos"], (data) => {
  $("#video-environment").value = data.environment || "";
  $("#video-outfit").value = data.outfit || "";
  $("#writer-photos").checked = data.writerPhotos !== false;
  voiceStyleEl.value = data?.voiceStyle || "";
  $("#clear-style").hidden = !voiceStyleEl.value;
  voiceSamplesEl.value = data?.voiceSamples || "";
  $("#clear-voice-samples").hidden = !voiceSamplesEl.value;
  const key = data?.openaiApiKey || "";
  const model = data?.openaiModel || DEFAULT_GPT_MODEL;
  if ($("#gpt-key")) $("#gpt-key").value = key;
  if ($("#gpt-model")) $("#gpt-model").value = model;
  if ($("#gpt-key-prompt")) $("#gpt-key-prompt").value = key;
  if ($("#gpt-model-prompt")) $("#gpt-model-prompt").value = model;
  const oldPriceRules = [
    "Không nói giá cụ thể, giảm giá, giá thấp nhất, khan hiếm hoặc hạn khuyến mãi.",
    "Chỉ nói giá khi chế độ giá cho phép. Giá mềm nói tròn bằng lời. Giá đúng chỉ khi giá hiển thị khớp mọi SKU. Không bịa giảm giá, giá thấp nhất, khan hiếm hoặc hạn khuyến mãi.",
  ];
  const newPriceRule = DEFAULT_COMPLIANCE_RULES.split("\n")[3];
  let text = data?.complianceRules || DEFAULT_COMPLIANCE_RULES;
  let versionValue = data?.complianceVersion || COMPLIANCE_VERSION;
  const staleRule = oldPriceRules.find((rule) => text.includes(rule));
  if (versionValue !== COMPLIANCE_VERSION && staleRule) {
    text = text.replace(staleRule, newPriceRule);
    versionValue = COMPLIANCE_VERSION;
    chrome.storage.local.set({ complianceRules: text, complianceVersion: COMPLIANCE_VERSION });
  }
  const rules = $("#compliance-rules");
  if (rules) rules.value = text;
  const version = $("#compliance-version");
  if (version) version.value = versionValue;
  if (data?.videoDuration === 15 || data?.videoDuration === 30) {
    genDuration = data.videoDuration;
  }
  syncDurationChrome();
  if (data?.priceHookStyle) priceHookStyle = priceHookStyleFor(data.priceHookStyle);
  if (data?.videoStyle === "hands" || data?.videoStyle === "hybrid") {
    videoStyle = data.videoStyle;
  }
  syncVideoStyleUi();
  const grokTarget = $("#grok-target");
  if (grokTarget && data?.grokTargetUrl) grokTarget.value = data.grokTargetUrl;
  const gptProject = $("#chatgpt-project-url");
  if (gptProject) {
    const saved = chatgptProjectUrl(data.chatgptProjectUrl ?? DEFAULT_CHATGPT_PROJECT);
    gptProject.value = saved;
    if (data.chatgptProjectUrl == null) {
      chrome.storage.local.set({ chatgptProjectUrl: saved });
    }
  }
  if (gptWebSystemEl && typeof data?.gptWebSystemPrompt === "string") {
    const tuned = tuneSystemPrompt(data.gptWebSystemPrompt);
    gptWebSystemEl.value = adaptWebRules(tuned, genDuration, false);
    if (tuned !== data.gptWebSystemPrompt) chrome.storage.local.set({ gptWebSystemPrompt: tuned });
  }
});

$("#chatgpt-project-url")?.addEventListener("change", () => {
  const field = $("#chatgpt-project-url");
  const raw = field?.value || "";
  if (!raw.trim()) {
    chrome.storage.local.set({ chatgptProjectUrl: "" });
    setStatus("Đã xóa link GPT Project. Lần sau mở chatgpt.com thường.", "ok");
    refreshProductAnalysis(true);
    return;
  }
  const url = chatgptProjectUrl(raw);
  if (!url) {
    setStatus("Chỉ nhận link chatgpt.com (Project /g/g-p-…).", "warn");
    return;
  }
  field.value = url;
  chrome.storage.local.set({ chatgptProjectUrl: url });
  setStatus("Đã lưu GPT Project. «Gửi sang GPT Project» sẽ mở đúng trang này.", "ok");
  refreshProductAnalysis(true);
});

$("#grok-target")?.addEventListener("change", () => {
  const field = $("#grok-target");
  const raw = field?.value || "";
  if (!raw.trim()) {
    chrome.storage.local.remove("grokTargetUrl");
    setStatus("Để trống. Prompt gửi vào chat Grok đang mở.", "ok");
    return;
  }
  const url = grokChatUrl(raw);
  if (!url) {
    setStatus("Chỉ nhận link grok.com hoặc muse.ai. Xóa ô để dùng chat Grok đang mở.", "warn");
    return;
  }
  field.value = url;
  chrome.storage.local.set({ grokTargetUrl: url });
  const site = /muse\.ai/i.test(url) ? "Muse" : "Grok";
  setStatus(`Prompt sẽ gửi vào link ${site} này.`, "ok");
});

gptWebSystemEl?.addEventListener("input", () => {
  chrome.storage.local.set({ gptWebSystemPrompt: gptWebSystemEl.value });
});

$("#btn-gpt-web-reset")?.addEventListener("click", () => {
  if (gptWebSystemEl) gptWebSystemEl.value = adaptWebRules(DEFAULT_GPT_WEB_SYSTEM, genDuration, false);
  chrome.storage.local.remove("gptWebSystemPrompt");
  setStatus("Đã trả system prompt về mặc định.", "ok");
});

$("#gpt-web-analysis")?.addEventListener("input", () => {
  analysisEdited = true;
});
$("#btn-analysis-refresh")?.addEventListener("click", () => {
  analysisEdited = false;
  refreshProductAnalysis(true);
  setStatus("Đã lấy lại phân tích từ trang sản phẩm.", "ok");
});
$("#gen-price")?.addEventListener("change", () => refreshProductAnalysis());
$("#gen-sku-confirm")?.addEventListener("change", () => refreshProductAnalysis());
$("#gen-sku-price")?.addEventListener("input", () => refreshProductAnalysis());

function saveComplianceSettings() {
  chrome.storage.local.set({
    complianceRules: $("#compliance-rules")?.value || DEFAULT_COMPLIANCE_RULES,
    complianceVersion: $("#compliance-version")?.value?.trim() || COMPLIANCE_VERSION,
  });
}

$("#compliance-rules")?.addEventListener("change", saveComplianceSettings);
$("#compliance-version")?.addEventListener("change", saveComplianceSettings);

function speechTargetLabel(preset) {
  const range = speechTarget(preset);
  return range.flexible ? `${range.preferredMin}–${range.preferredMax}` : `${range.min}–${range.max}`;
}

function syncDurationChrome() {
  const sec = genDuration === 15 ? 15 : 30;
  syncStyleHint();
  if (gptWebSystemEl) gptWebSystemEl.value = adaptWebRules(gptWebSystemEl.value, sec, false);
  $$(".dur-btn").forEach((item) => {
    if (!item.dataset.sec) return;
    item.classList.toggle("active", Number(item.dataset.sec) === sec);
    item.setAttribute("aria-pressed", String(Number(item.dataset.sec) === sec));
  });
  $("#speech-target").textContent = `Gợi ý ${speechTargetLabel(sec)} tiếng`;
  $("#duration-hint").textContent = sec === 30
    ? "Ưu tiên 23–30 giây. Ít dữ kiện có thể ngắn hơn, nhiều ý hữu ích có thể dài hơn 30 giây."
    : "Ưu tiên lời thoại gọn cho video 15 giây. Áp dụng cho API, ChatGPT Web và bot.";
  $("#expand-cost-hint").hidden = sec !== 30;
  const gen = $("#btn-generate-pack");
  if (gen && !gen.disabled) gen.textContent = `Viết thoại + prompt Grok · ${sec === 15 ? "15s" : "Linh hoạt"} · V7`;
  renderGrokPanel();
  if ($("#telegram-route")) {
    $("#telegram-route").textContent = "Chỉ gửi sang Grok khi đã có prompt. Không viết prompt mới.";
  }
}

$$(".dur-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const sec = Number(btn.dataset.sec);
    if (sec !== 15 && sec !== 30) return;
    genDuration = sec;
    syncDurationChrome();
    refreshProductAnalysis();
    chrome.storage.local.set({ videoDuration: sec });
  });
});

$("#gen-sku")?.addEventListener("change", () => syncSkuPrice());

$$(".result-tab").forEach((btn) => {
  btn.addEventListener("click", () => showResultTab(btn.dataset.result));
});


$("#btn-copy-look")?.addEventListener("click", async () => {
  if (!activePack) {
    setStatus("Chưa có kết quả để sao chép.", "warn");
    return;
  }
  try {
    await navigator.clipboard.writeText(lookCopyText(activePack));
    setStatus("Đã copy Ngoại hình + mô tả cảnh.", "ok");
  } catch (error) {
    setStatus(String(error?.message || error), "err");
  }
});

function bindPackField(selector, apply) {
  $(selector)?.addEventListener("input", () => {
    if (!activePack || (packProductId && packProductId !== currentProject?.productId)) return;
    apply(activePack);
    schedulePackSave();
    renderGrokPanel();
  });
}

$("#voice-script").addEventListener("input", (event) => {
  if (!activePack?.scenes?.length) return;
  const lines = splitVoice(event.target.value, activePack.scenes);
  activePack.scenes.forEach((scene, index) => { scene.dialogue = lines[index]; });
  syncVoiceEditors("voice");
});
bindPackField("#caption-out", (pack) => {
  pack.caption = $("#caption-out").value;
});
bindPackField("#caption-tags", (pack) => {
  pack.hashtags = $("#caption-tags").value.split(/\s+/).map((tag) => tag.trim()).filter(Boolean);
});
bindPackField("#cover-title", (pack) => {
  pack.coverTitle = $("#cover-title").value;
});
bindPackField("#cover-prompt", (pack) => {
  pack.coverPrompt = $("#cover-prompt").value;
});

captionOutEl?.addEventListener("input", () => {
  updatePipelineProgress(currentProject);
  renderGrokPanel();
});

$("#btn-save-prompt")?.addEventListener("click", () => savePromptPage());
$("#btn-prompt-to-video")?.addEventListener("click", () => switchTab("video"));

async function savePromptPage() {
  if (!currentProject?.productId) {
    setStatus("Lấy sản phẩm trước.", "warn");
    return;
  }
  const button = $("#btn-save-prompt");
  if (button) button.disabled = true;
  const masterPrompt = String(masterPromptEl?.value || "").trim();
  const caption = String(captionOutEl?.value || "").trim();
  try {
    const res = await chrome.runtime.sendMessage({
      type: "SAVE_PROMPT",
      productId: currentProject.productId,
      fetchId: currentProject.fetchId,
      masterPrompt,
      caption,
    });
    if (!res?.ok) {
      setStatus(res?.error || "Chưa lưu được prompt.", "err");
      return;
    }
    if (res.project?.productId === currentProject.productId) currentProject = res.project;
    if (activePack) activePack.caption = caption;
    renderGrokPanel();
    updatePipelineProgress(currentProject);
    setStatus(res.message || "Đã lưu prompt.", masterPrompt ? "ok" : "warn");
  } catch (error) {
    setStatus(error.message || "Chưa lưu được prompt.", "err");
  } finally {
    if (button) button.disabled = !currentProject?.productId;
  }
}

masterPromptEl?.addEventListener("input", () => {
  updatePipelineProgress(currentProject);
  renderGrokPanel();
  if (!activePack) return;
  const lines = readTimelineSpeech(masterPromptEl.value);
  if (lines.length && lines.length === activePack.scenes?.length) {
    activePack.scenes.forEach((scene, index) => { scene.dialogue = lines[index]; });
    syncVoiceEditors("master");
  } else schedulePackSave();
});

$("#btn-copy-gpt-project")?.addEventListener("click", () => copyGptProjectPayload($("#btn-copy-gpt-project")));
$("#btn-copy-gpt-project-fold")?.addEventListener("click", () => copyGptProjectPayload($("#btn-copy-gpt-project-fold")));

$("#btn-gpt-web").addEventListener("click", () => sendPanelToChatGpt(false));
$("#btn-gpt-to-grok").addEventListener("click", () => sendPanelToChatGpt(true));
function looksLikeClipboardPrompt(text) {
  return String(text || "").trim().length >= 400;
}

async function readClipboardPrompt() {
  try {
    if (!navigator.clipboard?.readText) return "";
    return String(await navigator.clipboard.readText() || "");
  } catch {
    return "";
  }
}

async function readPendingMasterPrompt() {
  try {
    const data = await chrome.storage.session.get(["pendingMasterPrompt", "pendingMasterPromptAt"]);
    const text = String(data?.pendingMasterPrompt || "").trim();
    const at = Number(data?.pendingMasterPromptAt) || 0;
    if (!looksLikeClipboardPrompt(text)) return "";
    // Keep for ~30 minutes
    if (at && Date.now() - at > 30 * 60 * 1000) return "";
    return text;
  } catch {
    return "";
  }
}

async function clearPendingMasterPrompt() {
  try {
    await chrome.storage.session.remove(["pendingMasterPrompt", "pendingMasterPromptAt", "pendingMasterPromptVia"]);
  } catch { /* */ }
}

async function saveCapturedPrompt(sourceText, via) {
  const text = String(sourceText || "").trim();
  if (!looksLikeClipboardPrompt(text)) {
    return { ok: false, error: "Text chưa giống Master Prompt. Dán đủ nội dung GPT rồi thử lại." };
  }
  const res = await chrome.runtime.sendMessage({
    type: "SAVE_MASTER_PROMPT",
    productId: currentProject.productId,
    duration: genDuration,
    masterPrompt: text,
  });
  if (res?.ok) {
    const paste = $("#gpt-prompt-paste");
    if (paste) paste.value = "";
    await clearPendingMasterPrompt();
    setStatus(res.message || `Đã lưu prompt (${via}).`, "ok");
    await refreshProjects();
    await loadProject(currentProject.productId);
    showTab("video");
  }
  return res || { ok: false, error: "Chưa lưu được prompt." };
}

$("#btn-save-pasted-prompt")?.addEventListener("click", async () => {
  if (!currentProject?.product) {
    setStatus("Chưa có sản phẩm. Lấy sản phẩm trước.", "warn");
    return;
  }
  const button = $("#btn-save-pasted-prompt");
  if (button) button.disabled = true;
  try {
    let text = String($("#gpt-prompt-paste")?.value || "").trim();
    if (!looksLikeClipboardPrompt(text)) {
      const clip = await readClipboardPrompt();
      if (looksLikeClipboardPrompt(clip)) {
        text = clip;
        const paste = $("#gpt-prompt-paste");
        if (paste) paste.value = clip;
      }
    }
    if (!looksLikeClipboardPrompt(text)) {
      setStatus("Dán prompt vào ô (Ctrl+V sau khi Sao chép trên GPT) rồi bấm Lưu.", "warn");
      $("#gpt-prompt-paste")?.focus();
      return;
    }
    const res = await saveCapturedPrompt(text, "dán");
    if (!res?.ok) setStatus(res?.error || "Chưa lưu được prompt đã dán.", "err");
  } catch (error) {
    setStatus(error.message || "Chưa lưu được prompt đã dán.", "err");
  } finally {
    if (button) button.disabled = false;
  }
});

$("#btn-capture-gpt-reply")?.addEventListener("click", async () => {
  if (!currentProject?.product) {
    setStatus("Chưa có sản phẩm. Lấy sản phẩm trước.", "warn");
    return;
  }
  const button = $("#btn-capture-gpt-reply");
  if (button) button.disabled = true;
  setStatus("Đang lấy Master Prompt…");
  try {
    // 0) Content script already saved when you clicked Sao chép on GPT
    const pending = await readPendingMasterPrompt();
    if (looksLikeClipboardPrompt(pending)) {
      const saved = await saveCapturedPrompt(pending, "auto Sao chép");
      if (saved?.ok) return;
    }

    // 1) Clipboard already filled by ChatGPT «Đã sao chép…»
    let clip = await readClipboardPrompt();
    if (looksLikeClipboardPrompt(clip)) {
      const saved = await saveCapturedPrompt(clip, "clipboard");
      if (saved?.ok) return;
    }

    // 2) Click Sao chép + extract DOM text from the ChatGPT tab (no clipboard needed)
    setStatus("Đang lấy prompt từ tab ChatGPT…");
    const clicked = await chrome.runtime.sendMessage({ type: "CLICK_CHATGPT_COPY" });
    if (clicked?.text && looksLikeClipboardPrompt(clicked.text)) {
      const saved = await saveCapturedPrompt(clicked.text, "DOM");
      if (saved?.ok) return;
    }

    await new Promise((r) => setTimeout(r, 400));
    window.focus?.();
    const pending2 = await readPendingMasterPrompt();
    if (looksLikeClipboardPrompt(pending2)) {
      const saved = await saveCapturedPrompt(pending2, "auto Sao chép");
      if (saved?.ok) return;
    }
    clip = await readClipboardPrompt();
    if (looksLikeClipboardPrompt(clip)) {
      const saved = await saveCapturedPrompt(clip, "clipboard");
      if (saved?.ok) return;
    }

    // 3) CAPTURE fallback (DOM poll via background)
    const res = await chrome.runtime.sendMessage({
      type: "CAPTURE_CHATGPT_PROMPT",
      productId: currentProject.productId,
      duration: genDuration,
      clipboardText: looksLikeClipboardPrompt(clip) ? clip : (clicked?.text || ""),
    });
    if (res?.ok) {
      await clearPendingMasterPrompt();
      setStatus(res.message || "Đã lấy prompt từ ChatGPT.", "ok");
      await refreshProjects();
      await loadProject(currentProject.productId);
      showTab("video");
      return;
    }

    setStatus(
      "Chưa lấy được. Trên GPT bấm Sao chép (đợi toast xanh Studio) → quay lại bấm «Lấy prompt». Hoặc Ctrl+V vào ô Dán → Lưu.",
      "warn",
    );
    $("#gpt-prompt-paste")?.focus();
  } catch (error) {
    setStatus(error.message || "Chưa lấy được prompt. Dán vào ô dưới rồi bấm Lưu.", "err");
    $("#gpt-prompt-paste")?.focus();
  } finally {
    if (button) button.disabled = false;
  }
});

async function sendPanelToChatGpt(toGrok) {
  const report = (message, kind) => {
    renderWebProgress({
      message,
      done: kind === "ok" || kind === "err" || kind === "warn",
      warning: kind === "err" || kind === "warn",
      at: Date.now(),
    });
    setStatus(message, kind);
  };
  if (!currentProject?.productId) {
    setStatus("Lấy sản phẩm trước.", "warn");
    return;
  }
  const imageUrls = resolveProductImageUrls(currentProject.product, selectedSet, 6);
  if (!imageUrls.length) {
    setStatus("Chọn ảnh sản phẩm trước khi mở GPT.", "warn");
    return;
  }
  if (imageUrls.length < uniqueImageUrls(selectedSet, 6).length) {
    setStatus(`Đã lọc còn ${imageUrls.length} ảnh đúng sản phẩm này (bỏ ảnh SP khác).`, "warn");
  }
  const btn = $(toGrok ? "#btn-gpt-to-grok" : "#btn-gpt-web");
  const label = btn.textContent;
  const ctx = productAnalysisContext();
  $("#btn-gpt-web").disabled = $("#btn-gpt-to-grok").disabled = true;
  btn.textContent = "Đang mở GPT…";
  report("Đang mở ChatGPT và gửi " + imageUrls.length + " ảnh…");
  try {
    const rawUrl = $("#chatgpt-project-url").value.trim();
    const targetUrl = chatgptProjectUrl(rawUrl);
    if (rawUrl && !targetUrl) throw new Error("Kiểm tra link GPT Project.");
    const charSel = $("#gen-character-pick");
    const characterLabel = videoStyle === "hands" || !charSel?.value
      ? "Không lộ mặt. Không tạo mặt người. Voice-over only."
      : (charSel.selectedOptions?.[0]?.textContent || "Có nhân vật").trim();
    const res = await chrome.runtime.sendMessage({
      type: "PREPARE_GPT_WEB",
      ...directionSettings(),
      characterLock: activeCharacter()?.characterLock,
      toGrok,
      fetchId: currentProject.fetchId,
      duration: genDuration,
      productId: currentProject.productId,
      imageUrls,
      targetUrl,
      priceMode: ctx.priceMode,
      pricePhrase: ctx.pricePhrase,
      skuName: ctx.skuName,
      skuPrice: ctx.skuPrice,
      usePagePrice: ctx.usePagePrice,
      selectedCount: ctx.selectedCount,
      videoStyle,
      voiceStyle: webVoiceStyle(),
      voiceSamples: voiceSamplesEl.value,
      characterLabel,
      systemPrompt: gptWebSystemEl?.value ?? "",
      analysisText: $("#gpt-web-analysis")?.value ?? "",
    });
    if (!res?.ok) {
      report(res?.error || res?.message || "Không mở được ChatGPT.", "err");
      return;
    }
    report(res.message || "Đã đưa ảnh sang ChatGPT.", res.warning ? "warn" : "ok");
  } catch (error) {
    report(String(error?.message || error), "err");
  } finally {
    $("#btn-gpt-web").disabled = $("#btn-gpt-to-grok").disabled = false;
    btn.textContent = label;
  }
}

function usageSummary(usage) {
  if (!usage || (!Object.keys(usage.stages).length && !usage.reused)) return "";
  const price = (usd) => usd == null ? "chưa rõ phí" : `~$${usd.toFixed(4)}`;
  const parts = [];
  if (usage.reused) parts.push("Dùng lại lời thoại");
  if (usage.stages.narration) parts.push(`Viết thoại ${price(usage.stages.narration.usd)}`);
  if (usage.stages["narration-expand"]) parts.push(`Bổ sung ý ${price(usage.stages["narration-expand"].usd)}`);
  if (usage.stages.direction) parts.push(`Dựng cảnh ${price(usage.stages.direction.usd)}`);
  parts.push(`Tổng lần này ${price(usage.usd)} (${usage.input} token vào, ${usage.output} ra)`);
  return parts.join(" · ") + ".";
}

// This panel keeps only the latest pair of request bodies in memory.
// Never include request headers or binary image data in the inspector.
let lastRequests = null;
let inspected = null;
let previewSequence = 0;

function resetInspector(requests = null) {
  previewSequence++;
  lastRequests = requests;
  inspected = null;
  $("#last-writer").hidden = !requests?.writer;
  $("#last-director").hidden = !requests?.director;
  $("#inspect-body").hidden = true;
  $("#inspect-json").value = "";
  $("#inspect-status").textContent = "";
}

function syncStyleHint() {
  const hint = $("#style-hint");
  if (!hint) return;
  hint.textContent = genDuration === 30 && videoStyle === "hybrid"
    ? "Có ảnh nhân vật, AI chọn lúc người dẫn xuất hiện theo từng câu. Với thao tác khó, ưu tiên để người dẫn giải thích bên sản phẩm."
    : STYLE_HINTS[videoStyle] || STYLE_HINTS.hybrid;
}

function syncVideoStyleUi() {
  for (const button of $$("#style-options button")) {
    const on = button.dataset.style === videoStyle;
    button.classList.toggle("active", on);
    button.setAttribute("aria-pressed", String(on));
  }
  syncStyleHint();
  const charSel = $("#gen-character-pick");
  if (charSel) {
    charSel.disabled = videoStyle === "hands";
    if (videoStyle === "hands") charSel.value = "";
  }
}

function generationSettings() {
  if (!currentProject?.productId) throw new Error("Lấy sản phẩm trước.");
  const format = videoStyle === "hands" ? "hands" : "hybrid";
  const priceMode = $("#gen-price")?.value || "auto";
  const skuValue = $("#gen-sku")?.value || "";
  const usePagePrice = skuValue === "page";
  const skuIndex = usePagePrice ? "" : skuValue;
  const skus = currentProject.product?.skus || [];
  const pagePrice = String(currentProject.product?.priceDisplay || currentProject.product?.price || "").trim();
  const requiresVerifiedPrice = priceMode === "exact_price";
  if (usePagePrice && requiresVerifiedPrice && !Number(pagePrice.replace(/[^\d]/g, ""))) {
    throw new Error("Trang không có giá đang hiện. Chọn đúng loại hoặc nhập giá.");
  }
  if (usePagePrice && requiresVerifiedPrice && !productAnalysisContext().price.verified) {
    throw new Error("Giá trang chưa khớp phân loại. Chọn đúng loại và kiểm tra giá.");
  }
  if (requiresVerifiedPrice && !usePagePrice && !skus.length) {
    throw new Error("Chưa lấy được SKU và giá. Lấy lại sản phẩm trước khi chọn nói giá.");
  }
  if (requiresVerifiedPrice && !usePagePrice && !skuIndex) {
    throw new Error("Chọn đúng loại sản phẩm muốn nói giá.");
  }
  const selectedSku = skuIndex === "" ? null : skus[Number(skuIndex)];
  const trustedSkuPrice = selectedSku?.priceSource === "sku" && !!selectedSku.price;
  let confirmedSkuPrice = usePagePrice ? pagePrice : priceMode === "soft_price" ? productAnalysisContext().skuPrice : "";
  if (!usePagePrice && requiresVerifiedPrice && selectedSku && !trustedSkuPrice) {
    const entered = $("#gen-sku-price")?.value?.trim() || "";
    const amount = Number(entered.replace(/[^\d]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0 || !$("#gen-sku-confirm")?.checked) {
      throw new Error("Nhập giá của đúng SKU trên TikTok và đánh dấu đã kiểm tra.");
    }
    confirmedSkuPrice = entered;
  }
  return {
    voiceStyle: voiceStyleEl.value,
    voiceSamples: voiceSamplesEl.value,
    ...directionSettings(),
    writerPhotos: $("#writer-photos").checked,
    imageUrls: uniqueImageUrls(selectedSet, 6),
    fetchId: currentProject.fetchId,
    productId: currentProject.productId,
    format,
    hook: openingChoice,
    priceHookStyle: priceHookStyleFor(priceHookStyle),
    priceMode,
    skuIndex,
    confirmedSkuPrice,
    usePagePrice,
    niche: "general",
    duration: genDuration,
    pace: "balanced",
    continuityLock: true,
    complianceRules: $("#compliance-rules")?.value || "",
    complianceVersion: $("#compliance-version")?.value || "",
  };
}

function renderRequest() {
  if (!inspected) return;
  const mode = $("#inspect-part").value;
  const field = $("#inspect-json");
  if (mode === "body") field.value = JSON.stringify(inspected, null, 2);
  else if (mode === "schema") field.value = JSON.stringify(inspected.text.format, null, 2);
  else if (mode === "instructions") field.value = inspected.input[0].content;
  else field.value = JSON.stringify(JSON.parse(inspected.input[1].content[0].text), null, 2);
  field.scrollTop = 0;
  $("#inspect-body").hidden = false;
}

function inspectRequest(body, label) {
  inspected = body;
  $("#inspect-status").textContent = `${label} · ${body.model}`;
  renderRequest();
}

$("#preview-writer").addEventListener("click", async () => {
  const seq = ++previewSequence;
  const status = $("#inspect-status");
  $("#inspect-body").hidden = true;
  status.textContent = "Đang đọc dữ liệu dự án…";
  try {
    const result = await chrome.runtime.sendMessage({ ...generationSettings(), type: "PREVIEW_NARRATION" });
    if (seq !== previewSequence) return;
    if (!result?.ok) throw new Error(result?.error || "Không đọc được dữ liệu.");
    inspectRequest(result.writer, "Xem trước lượt viết thoại");
  } catch (error) {
    if (seq === previewSequence) status.textContent = error.message;
  }
});
for (const [id, stage, label] of [["#last-writer", "writer", "Lời nhắc đã dùng"], ["#last-director", "director", "Dựng cảnh đã gửi"]]) {
  $(id).addEventListener("click", () => {
    previewSequence++;
    if (lastRequests) inspectRequest(lastRequests[stage], label);
  });
}
$("#inspect-part").addEventListener("change", renderRequest);
$("#copy-input").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText($("#inspect-json").value);
    button.textContent = "Đã chép";
    setTimeout(() => { button.textContent = "Sao chép"; }, 1500);
  } catch {
    $("#inspect-json").select();
    $("#inspect-status").textContent = "Nhấn Ctrl+C để sao chép.";
  }
});
function invalidatePreview() {
  if (!$("#api-inspector").open && !inspected) return;
  if (inspected && (inspected === lastRequests?.writer || inspected === lastRequests?.director)) return;
  previewSequence++;
  resetInspector(lastRequests);
  $("#inspect-status").textContent = "Thiết lập đã đổi. Bấm xem trước để cập nhật.";
}
$("#panel-prompt").addEventListener("input", (event) => {
  if (event.target.closest(".gen-card, #advanced-settings") && !event.target.closest("#api-inspector")) invalidatePreview();
});
$("#hook-options").addEventListener("click", invalidatePreview);
$(".dur-row").addEventListener("click", invalidatePreview);

let voiceDraft = null;
function markPreviousResult(previous) {
  $("#script-result-title").textContent = previous ? "Kết quả lần tạo trước" : "Kết quả";
  $("#script-result-title").classList.toggle("previous", previous);
  $("#jump-results").textContent = previous ? "Kết quả cũ ↓" : "Kết quả ↓";
}
function closeVoiceDraft() {
  voiceDraft = null;
  markPreviousResult(false);
  $("#voice-draft").hidden = true;
  $("#draft-swap").hidden = true;
  $("#draft-alt").textContent = "";
  $("#draft-text").value = "";
  $("#draft-options").replaceChildren();
  $("#draft-review").replaceChildren();
  $("#draft-status").textContent = "";
}

function updateDraftMeter() {
  const text = $("#draft-text").value;
  const preset = voiceDraft.script.requestedDuration ?? genDuration;
  const { count, notes } = voiceFeedback(text, preset);
  const first = speechSentences(text)[0];
  const pair = voiceDraft.script.openingOptions?.[voiceDraft.choice];
  const alt = pair?.includes(first) && pair.find(line => line !== first);
  $("#draft-swap").hidden = !alt || swapOpening(text, alt) === text;
  $("#draft-alt").textContent = alt || "";
  const meter = $("#draft-meter");
  const timing = (preset === 15 ? "" : `Ước tính ${speechSeconds(text, preset)} giây · `) + "Gợi ý " + speechTargetLabel(preset);
  meter.textContent = [`Mở ${countSpeech(first)} tiếng · Tổng ${count} · ${timing}`, ...notes].join("\n");
  meter.classList.toggle("needs-edit", notes.length > 0);
  $("#draft-approve").disabled = !count;
}

function chooseDraft(key) {
  voiceDraft.choice = key;
  for (const button of $$("#draft-options button")) {
    button.setAttribute("aria-pressed", String(key === button.dataset.choice));
  }
  $("#draft-text").value = voiceDraft.edits[key];
  updateDraftMeter();
}

function showVoiceDraft(draft) {
  closeVoiceDraft();
  const { script } = draft;
  const edits = Object.fromEntries(Object.entries(script.voiceOptions).map(([k, lines]) => [k, lines.join(" ")]));
  voiceDraft = { ...draft, edits };
  const until = new Date(draft.expires).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  $("#draft-note").textContent = `Chưa tạo Master Prompt. Duyệt trước ${until} và giữ bảng này mở. Studio sẽ chia cảnh theo đoạn bạn chọn (không gọi GPT dựng cảnh).`;
  for (const {key, selected} of script.voiceReview) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.choice = key;
    button.className = "voice-option" + (selected ? " recommended" : "");
    const name = document.createElement("span");
    name.className = "take-title";
    name.textContent = takeNames[key];
    const count = document.createElement("span");
    count.className = "take-count";
    count.textContent = countSpeech(edits[key]) + " tiếng";
    name.appendChild(count);
    const intro = document.createElement("span");
    intro.className = "take-preview";
    intro.textContent = edits[key].match(/^.*?[.!?…](?=\s|$)/u)?.[0] || edits[key];
    button.append(name, intro);
    button.addEventListener("click", () => chooseDraft(key));
    $("#draft-options").append(button);
  }
  $("#draft-review").innerHTML = voiceReviewHtml(script.voiceReview, true);
  chooseDraft(script.voiceChoice);
  $("#voice-draft").hidden = false;
  markPreviousResult(true);
  $("#voice-draft").scrollIntoView({ block: "start" });
}

$("#draft-text").addEventListener("input", event => {
  if (!voiceDraft) return;
  const text = event.target.value;
  voiceDraft.edits[voiceDraft.choice] = text;
  const current = $('#draft-options [aria-pressed="true"]');
  current.querySelector(".take-count").textContent = countSpeech(text) + " tiếng";
  current.querySelector(".take-preview").textContent = text.match(/^.*?[.!?…](?=\s|$)/u)?.[0] || text;
  updateDraftMeter();
});
$("#draft-swap").addEventListener("click", () => {
  const field = $("#draft-text");
  field.value = swapOpening(field.value, $("#draft-alt").textContent);
  field.dispatchEvent(new Event("input"));
  field.scrollTop = 0;
});
$("#draft-reset").addEventListener("click", () => {
  $("#draft-text").value = voiceDraft.script.voiceOptions[voiceDraft.choice].join(" ");
  $("#draft-text").dispatchEvent(new Event("input"));
});
$("#draft-dismiss").addEventListener("click", closeVoiceDraft);
$("#btn-write-only").addEventListener("click", () => generateContent("review"));
$("#draft-approve").addEventListener("click", () => generateContent("approve"));
$("#btn-generate-pack").addEventListener("click", () => generateContent("auto"));

async function generateContent(mode) {
  const approving = mode === "approve";
  const reviewFirst = mode === "review";
  if (approving && !voiceDraft) return;
  if (!currentProject?.productId) {
    setStatus("Lấy sản phẩm trước.", "warn");
    return;
  }
  if (!selectedSet.length) {
    setStatus("Chọn ảnh sản phẩm trước. GPT cần ảnh trong request.", "warn");
    return;
  }
  let settings;
  try {
    settings = generationSettings();
  } catch (error) {
    setStatus(error.message, "warn");
    $("#gen-usage").textContent = error.message;
    return;
  }
  if (videoStyle !== "hands" && $("#gen-character-pick").disabled) {
    setStatus("Đang lưu lựa chọn nhân vật. Đợi một chút rồi tạo lại.", "warn");
    return;
  }
  const person = videoStyle === "hands" ? null : activeCharacter();
  const photos = characterPhotoUrls(person);
  const btn = $(approving ? "#draft-approve" : reviewFirst ? "#btn-write-only" : "#btn-generate-pack");
  const previousLabel = btn.textContent;
  const lock = $$("#btn-generate-pack, #btn-write-only, #voice-draft button, #draft-text").filter(el => !el.disabled);
  for (const el of lock) el.disabled = true;
  const usage = $(approving ? "#draft-status" : "#gen-usage");
  const requestId = crypto.randomUUID();
  const onProgress = (message) => {
    if (message.type !== "GENERATION_PROGRESS" || message.requestId !== requestId) return;
    const building = message.stage === "prompt" || message.stage === "direction";
    btn.textContent = building ? "Đang tạo prompt Grok…" : "Đang viết 1 bản thoại…";
    const text = building
      ? (message.reused ? "Dùng lại lời thoại đã lưu. " : "Đã chọn lời thoại. ") + "Đang dựng Master Prompt theo ảnh (không gọi GPT mô tả SP)."
      : message.stage === "narration-expand" ? "Đang bổ sung ý từ thông tin sản phẩm…" : "Đang viết một bản thoại.";
    if (usage) usage.textContent = text;
    setStatus(text);
  };
  chrome.runtime.onMessage.addListener(onProgress);
  onProgress({ type: "GENERATION_PROGRESS", requestId, stage: approving ? "prompt" : "narration" });
  try {
    const last = await sendMessageWithTimeout({
        type: "GENERATE_PACK",
        requestId,
        ...settings,
        reviewFirst,
        approved: approving ? { ticket: voiceDraft.ticket, choice: voiceDraft.choice, text: $("#draft-text").value } : undefined,
        systemPrompt: tuneSystemPrompt(gptWebSystemEl?.value || ""),
        character: photos.length ? {
          name: person.name || "",
          lock: person.characterLock || person.lock || "",
          images: photos.slice(0, 2),
        } : null,
    }, 420000);
    if (!last?.ok) {
        const errorText = last?.error || "GPT không trả kết quả. Thử lại.";
        if (usage) usage.textContent = [errorText, usageSummary(last?.usage)].filter(Boolean).join(" ");
        setStatus(errorText, "err");
        return;
    }
    if (last.draft) {
      if (currentProject?.fetchId !== settings.fetchId || currentProject?.productId !== settings.productId) return;
      resetInspector(last.requests);
      usage.textContent = `${last.model} · ${usageSummary(last.usage)}`;
      showVoiceDraft({ ...last.draft, usage: last.usage });
      setStatus("Đã viết xong. Chọn hoặc sửa lời thoại trước khi tạo prompt Grok.", "ok");
      return;
    }
    if (last.project?.productId !== currentProject?.productId || last.project?.fetchId !== currentProject?.fetchId) {
      refreshProjects();
      setStatus("Đã lưu nội dung trong lịch sử của sản phẩm đã chọn trước đó.", "ok");
      return;
    }
    const writing = approving && voiceDraft?.usage;
    const summary = writing && last.usage ? {
      stages: { ...writing.stages, ...last.usage.stages },
      input: writing.input + last.usage.input, output: writing.output + last.usage.output,
      usd: writing.usd == null || last.usage.usd == null ? null : writing.usd + last.usage.usd,
    } : last.usage;
    closeVoiceDraft();
    currentProject = last.project;
    showProjectPack(currentProject);
    resetInspector(last.requests);
    const warn = (last?.warnings || []).join(" ");
    const productImages = last?.productImageCount ?? last?.imageCount ?? 0;
    const characterImages = last?.characterImageCount || 0;
    const sent = characterImages
      ? `Đã gửi ${productImages} ảnh sản phẩm và ${characterImages} ảnh nhân vật.`
      : `Đã gửi ${productImages} ảnh sản phẩm. Không gửi ảnh nhân vật.`;
    $("#gen-usage").textContent = `${last.model || DEFAULT_GPT_MODEL} · ${sent} ${usageSummary(summary)}`.trim();
    const hasLook = !!String(currentProject?.prompts?.pack?.productIdentityLock || "").trim()
      || (currentProject?.prompts?.pack?.scenes || []).some((scene) => scene.visual);
    if (hasLook) showResultTab("look");
    setStatus(
      warn || (hasLook ? `Đã tạo (chỉ GPT viết thoại). Tab Ngoại hình = khóa SP ngắn theo ảnh. ${sent}` : `Đã tạo nội dung. ${sent}`),
      warn ? "warn" : "ok",
    );
    if ($("#panel-prompt").classList.contains("active")) {
      $("#gen-results").hidden = false;
      $("#gen-results").scrollIntoView({ block: "start" });
    }
    refreshProjects();
  } catch (error) {
    const errorText = `Tạo prompt bị ngắt: ${String(error?.message || error)}. Nạp lại extension rồi thử lại.`;
    if (usage) usage.textContent = errorText;
    setStatus(errorText, "err");
  } finally {
    chrome.runtime.onMessage.removeListener(onProgress);
    for (const el of lock) el.disabled = false;
    btn.textContent = previousLabel;
    syncDurationChrome();
  }
}

$("#btn-watched")?.addEventListener("click", async () => {
  if (!currentProject?.productId || !activePack) {
    setStatus("Chưa có bản nội dung.", "warn");
    return;
  }
  const res = await chrome.runtime.sendMessage({
    type: "MARK_WATCHED",
    productId: currentProject.productId,
  });
  if (!res?.ok) {
    setStatus(res?.error || "Không xác nhận được.", "err");
    return;
  }
  currentProject = res.project;
  showProjectPack(currentProject);
  setStatus("Đã đánh dấu sau khi xem video. Kiểm lại các mục fail trước khi đăng.", "ok");
});

async function copyMasterPrompt(button) {
  const text = String(
    masterPromptEl?.value?.trim()
    || currentProject?.prompts?.localDraft?.masterPrompt
    || currentProject?.prompts?.videos?.[0]?.masterPrompt
    || ""
  ).trim();
  if (!text) {
    setStatus("Chưa có prompt đã lưu.", "warn");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Đã copy Master Prompt.", "ok");
    if (button) {
      const label = button.textContent;
      button.textContent = "Đã copy";
      setTimeout(() => { button.textContent = label; }, 1600);
    }
  } catch {
    setStatus("Copy thất bại.", "err");
  }
}

$("#btn-copy-prompt").addEventListener("click", () => copyMasterPrompt($("#btn-copy-prompt")));
$("#btn-copy-grok-prompt")?.addEventListener("click", () => copyMasterPrompt($("#btn-copy-grok-prompt")));

$("#view-web-prompt").addEventListener("click", () => {
  switchTab("prompt");
  showResultTab("prompt");
  $("#gen-results").scrollIntoView({ block: "start" });
});

$("#btn-prepare-grok").addEventListener("click", async () => {
  if (!currentProject?.productId) {
    setStatus("Chưa có project.", "err");
    return;
  }
  const packFormat = activePack?.format || currentProject.prompts?.localDraft?.format || videoStyle;
  const faceless = packFormat === "hands" || packFormat === "pov" || packFormat === "product";
  const person = faceless ? null : activeCharacter();
  const request = projectRequest;
  // Prefer images saved on this project — avoid leftover UI selection from another SP.
  const savedImages = currentProject.selectedImages || [];
  const grokImages = resolveProductImageUrls(
    currentProject.product,
    savedImages.length ? savedImages : selectedSet,
    6,
  );
  if (!grokImages.length) {
    setStatus("Chọn ảnh đúng sản phẩm này rồi bấm Lưu ảnh / Đã chọn trước khi đưa Grok.", "warn");
    return;
  }
  if (uniqueImageUrls(selectedSet, 6).some((url) => !grokImages.includes(url) && !savedImages.includes(url))) {
    setStatus(`Chỉ gửi ${grokImages.length} ảnh đã lưu của SP này (đã bỏ ảnh SP khác).`, "warn");
  }
  selectedSet = [...grokImages];
  const res = await chrome.runtime.sendMessage({
    type: "PREPARE_GROK",
    fetchId: currentProject.fetchId,
    imageUrls: grokImages,
    productId: currentProject.productId,
    masterPrompt: String(masterPromptEl?.value || "").trim()
      || currentProject.prompts?.localDraft?.masterPrompt
      || currentProject.prompts?.videos?.[0]?.masterPrompt
      || "",
    caption: captionOutEl?.value || "",
    format: packFormat,
    usesPresenter: faceless ? false : activePack?.usesPresenter,
    characterDataUrls: faceless ? [] : characterPhotoUrls(person).slice(0, 4),
  });
  if (request !== projectRequest) return;
  if (!res?.ok) {
    setStatus(res?.error || "Grok prepare lỗi", "err");
    return;
  }
  if (res.masterPrompt) {
    try {
      await navigator.clipboard.writeText(res.masterPrompt);
    } catch {
      /* ignore */
    }
    masterPromptEl.value = res.masterPrompt;
  }
  if (res.fill?.sent || (currentProject.prompts?.localDraft?.source !== "chatgpt_web" && res.fill?.filled && res.fill?.allFilesReady)) {
    currentProject = { ...currentProject, status: "GROK_PREPARED" };
  }
  updatePipelineProgress(currentProject);
  setStatus(res.message || "Đã chuẩn bị Grok.", res.warning ? "warn" : "ok");
  switchTab("video");
});

function characterPhotoUrls(character) {
  return (character?.referenceImages || [])
    .map((item) => (typeof item === "string" ? item : item?.dataUrl))
    .filter((url) => typeof url === "string" && url.startsWith("data:image"));
}

function activeCharacter() {
  if (currentProject?.characterDisabled || !charactersCache.length) return null;
  if (currentProject?.characterId) {
    const linked = charactersCache.find((c) => c.id === currentProject.characterId);
    if (linked) return linked;
  }
  if (pickedCharacterId) {
    const picked = charactersCache.find((c) => c.id === pickedCharacterId);
    if (picked) return picked;
  }
  return charactersCache.find((c) => c.isDefault) || charactersCache[0] || null;
}

function renderGrokCharacter(urls) {
  const grid = $("#grok-char-photos");
  if (!grid) return;
  grid.innerHTML = "";
  if (!urls.length) {
    grid.innerHTML = `<p class="hint">Chưa có ảnh nhân vật. Thêm ở tab Prompt → Nhân vật AI.</p>`;
    return;
  }
  for (const url of urls) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "nhân vật";
    grid.appendChild(img);
  }
}

function renderCharPhotos() {
  const grid = $("#char-photo-grid");
  if (!grid) return;
  grid.innerHTML = "";
  if (!charImages.length) {
    grid.innerHTML = `<p class="hint">Chưa có ảnh. Chọn ảnh AI của nhân vật.</p>`;
    return;
  }
  for (const photo of charImages) {
    const card = document.createElement("div");
    card.className = "char-photo";
    const img = document.createElement("img");
    img.src = photo.dataUrl;
    img.alt = "nhân vật";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "char-photo-x";
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      charImages = charImages.filter((item) => item.id !== photo.id);
      renderCharPhotos();
    });
    card.append(img, remove);
    grid.appendChild(card);
  }
}

async function fileToCharPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const max = 768;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.72);
}

function loadCharacterIntoForm(character) {
  editingCharId = character?.id || null;
  $("#char-name").value = character?.name || "";
  $("#char-lock").value = character?.characterLock || character?.lock || "";
  $("#char-default").checked = !!character?.isDefault;
  charImages = characterPhotoUrls(character).map((dataUrl) => ({ id: crypto.randomUUID(), dataUrl }));
  renderCharPhotos();
}

async function refreshCharacters() {
  const res = await chrome.runtime.sendMessage({ type: "LIST_CHARACTERS" });
  charactersCache = res?.characters || [];
  charListEl.innerHTML = "";
  for (const c of charactersCache) {
    const li = document.createElement("li");
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = `${c.name || c.id}${c.isDefault ? " · mặc định" : ""}`;
    const sub = document.createElement("div");
    sub.className = "sub";
    const photos = characterPhotoUrls(c);
    sub.textContent = `${photos.length} ảnh · ${(c.characterLock || c.lock || "").slice(0, 72)}`;
    li.append(title, sub);
    if (photos.length) {
      const row = document.createElement("div");
      row.className = "mini-row";
      for (const url of photos.slice(0, 4)) {
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        row.appendChild(img);
      }
      li.appendChild(row);
    }
    li.addEventListener("click", () => {
      loadCharacterIntoForm(c);
      setStatus(`Đang sửa ${c.name || "nhân vật"}.`, "ok");
    });
    charListEl.appendChild(li);
  }
  renderGrokPanel();
  updateGenCharacter();
}

$("#char-photos")?.addEventListener("change", async (e) => {
  const files = [...(e.target.files || [])];
  e.target.value = "";
  const room = MAX_CHAR_PHOTOS - charImages.length;
  if (room <= 0) {
    setStatus("Tối đa 4 ảnh nhân vật.", "warn");
    return;
  }
  const take = files.filter((file) => file.type.startsWith("image/")).slice(0, room);
  try {
    for (const file of take) {
      const dataUrl = await fileToCharPhoto(file);
      charImages.push({ id: crypto.randomUUID(), dataUrl });
    }
  } catch (err) {
    setStatus(String(err?.message || err), "err");
  }
  if (files.length > room) setStatus("Chỉ giữ tối đa 4 ảnh.", "warn");
  renderCharPhotos();
});

function startNextCharacter() {
  loadCharacterIntoForm(null);
  $("#char-default").checked = charactersCache.length === 0;
  const name = $("#char-name");
  if (name) {
    name.value = "";
    name.placeholder = `Acc ${charactersCache.length + 1}`;
    name.focus();
  }
}

$("#btn-new-char")?.addEventListener("click", () => {
  startNextCharacter();
  setStatus("Nhân vật mới. Thả ảnh rồi bấm Lưu.", "ok");
});

async function saveCharacter({ thenNew = false } = {}) {
  const name = $("#char-name").value.trim() || (editingCharId ? "Nhân vật" : `Acc ${charactersCache.length + 1}`);
  const characterLock = $("#char-lock").value.trim();
  if (!characterLock && !charImages.length) {
    setStatus("Thêm ảnh nhân vật. Khóa mặt có thể để trống.", "err");
    return false;
  }
  const res = await chrome.runtime.sendMessage({
    type: "SAVE_CHARACTER",
    productId: currentProject?.productId || "",
    character: {
      id: editingCharId || undefined,
      name,
      characterLock,
      isDefault: $("#char-default").checked,
      referenceImages: charImages.map((photo) => photo.dataUrl),
    },
  });
  if (!res?.ok) {
    setStatus(res?.error || "Lưu nhân vật lỗi", "err");
    return false;
  }
  editingCharId = res.character.id;
  pickedCharacterId = res.character.id;
  if (res.project) currentProject = res.project;
  else if (currentProject) currentProject.characterId = res.character.id;
  await refreshCharacters();
  if (thenNew) {
    startNextCharacter();
    setStatus(`Đã lưu ${res.character.name}. Thả ảnh acc tiếp theo rồi bấm Lưu.`, "ok");
  } else {
    setStatus(`Đã lưu ${res.character.name} · ${charImages.length} ảnh.`, "ok");
  }
  return true;
}

$("#btn-save-char").addEventListener("click", () => saveCharacter());
$("#btn-save-next-char")?.addEventListener("click", () => saveCharacter({ thenNew: true }));

$("#style-options")?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-style]");
  if (!button) return;
  videoStyle = button.dataset.style === "hands" ? "hands" : "hybrid";
  chrome.storage.local.set({ videoStyle });
  syncVideoStyleUi();
  renderGrokPanel();
  if (videoStyle === "hands" && genDuration !== 15) {
    setStatus("Hands-only dùng được cả chế độ 15s và linh hoạt theo thoại.", "ok");
  } else {
    setStatus(videoStyle === "hands"
      ? "Hands-only UGC — chỉ tay, không gửi ảnh Min."
      : "Character UGC — Min trên camera.", "ok");
  }
});

$("#gen-character-pick")?.addEventListener("change", async (event) => {
  if (fillingCharacters) return;
  if (videoStyle === "hands") {
    setStatus("Hands-only không dùng ảnh nhân vật.", "ok");
    return;
  }
  const characterId = event.target.value || "";
  pickedCharacterId = characterId;
  const person = charactersCache.find((c) => c.id === characterId);
  if (!currentProject?.productId) {
    setStatus(person ? `Video này dùng ${person.name}.` : "Video này không gắn mặt nhân vật.", "ok");
    renderGrokPanel();
    return;
  }
  const select = event.target;
  select.disabled = true;
  const res = await chrome.runtime.sendMessage({
    type: "ASSIGN_CHARACTER",
    productId: currentProject.productId,
    characterId,
  }).catch((error) => ({ ok: false, error: error.message })).finally(() => { select.disabled = false; });
  if (res?.project?.productId !== currentProject?.productId || res?.project?.fetchId !== currentProject?.fetchId) {
    updateGenCharacter();
    if (!res?.ok) setStatus(res?.error || "Chưa lưu được nhân vật.", "warn");
    return;
  }
  currentProject = res.project;
  setStatus(person ? `Video này dùng ${person.name}.` : "Video này không gắn mặt nhân vật.", res?.ok ? "ok" : "warn");
  renderGrokPanel();
});

function renderStudioLog(rows) {
  const box = $("#studio-log");
  if (!box) return;
  const list = Array.isArray(rows) ? rows : [];
  box.value = list.map((row) => `[${row.at || "--:--:--"}] ${row.text}`).join("\n");
  box.scrollTop = box.scrollHeight;
}

$("#btn-studio-log-clear")?.addEventListener("click", () => {
  chrome.storage.session.set({ studioLog: [] });
  renderStudioLog([]);
});

chrome.storage.session.get("studioLog").then(({ studioLog }) => renderStudioLog(studioLog));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.studioLog) {
    renderStudioLog(changes.studioLog.newValue || []);
  }
  if (area === "session" && changes.webProgress?.newValue) {
    const step = changes.webProgress.newValue;
    renderWebProgress(step);
    if (promptChannel !== "web") renderPromptChannel("web");
    setStatus(step.message, step.warning ? "warn" : step.done ? "ok" : "");
    // keep channel visible for live Web runs without forcing forever

    if (step.done) {
      refreshProjects();
      if (!btnFetch.disabled && currentProject?.fetchId === step.fetchId) loadProject(step.productId);
    }
  }
  if (area !== "local") return;
  if (changes.webAuto) renderWebMode(!!changes.webAuto.newValue);
  if (changes.promptChannel) renderPromptChannel(changes.promptChannel.newValue);
  if (changes.actionLog) renderLog({ actionLog: changes.actionLog.newValue });
  if (changes.pendingCaptcha) showContinue(!!changes.pendingCaptcha.newValue);
  if (changes.telegramQueue || changes.telegramConfig || changes.telegramHold) refreshQueue();
});

chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  const url = tab?.url || "";
  if (/tiktok\.com/i.test(url) && (/\/product\//.test(url) || /vt\.tiktok/.test(url))) {
    if (!linkEl.value) linkEl.value = url;
  }
});

const QUEUE_LABEL = {
  pending: "Chờ",
  fetching: "Đang lấy",
  producing: "Đang xử lý",
  ready: "Xong",
  review: "Cần kiểm tra",
  partial: "Thiếu ảnh",
  captcha: "Captcha",
  failed: "Lỗi",
  duplicate: "Trùng",
};

let telegramVideoFile = null;
let currentVideoFetchId = null;

function queueWhen(ts) {
  const date = new Date(ts || 0);
  if (!ts || Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.getDate()}/${date.getMonth() + 1} ${time}`;
}

const QUEUE_PILL = {
  ready: "ok",
  review: "warn",
  failed: "danger",
  captcha: "warn",
  partial: "warn",
  fetching: "accent",
  producing: "accent",
  pending: "soft",
  duplicate: "soft",
};

function renderTelegram(state) {
  if (!state) return;
  const enabled = $("#telegram-enabled");
  const auto = $("#telegram-auto");
  const produce = $("#telegram-produce");
  if (enabled) enabled.checked = !!state.enabled;
  if (auto) auto.checked = state.autoFetch !== false;
  if (produce) produce.checked = state.autoProduce !== false;
  const token = $("#telegram-token");
  if (token && state.hasToken && !token.value) token.placeholder = "Token đã lưu";
  const botName = $("#bot-name");
  const botChat = $("#bot-chat");
  const botPill = $("#bot-pill");
  const botMark = $("#bot-mark");
  const holdEl = $("#bot-hold");
  if (botName) {
    botName.textContent = state.botUsername
      ? `@${state.botUsername}`
      : state.hasToken
        ? "Bot đã lưu token"
        : "Chưa nối bot";
  }
  if (botChat) {
    botChat.textContent = !state.hasToken
      ? "Dán token từ @BotFather rồi bấm Lưu"
      : state.chatId
        ? `Điện thoại đã khóa · ${state.chatId}`
        : "Nhắn bot một tin từ điện thoại để khóa máy";
  }
  if (botPill && botMark) {
    const paused = !!state.hold;
    const live = !!(state.enabled && state.listening);
    const label = paused ? "Tạm dừng" : live ? "Đang nghe" : state.enabled ? "Đã bật" : "Tắt";
    const kind = paused ? "warn" : live ? "ok" : state.enabled ? "accent" : "soft";
    botPill.textContent = label;
    botPill.className = `pill ${kind}`;
    botMark.textContent = state.botUsername ? state.botUsername.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "TG" : "TG";
    botMark.className = `bot-mark ${paused || (state.enabled && !live) ? "wait" : live ? "live" : ""}`.trim();
  }
  const holdText = state.hold ? String(state.hold).replace(/\s+/g, " ").trim() : "";
  if (holdEl) {
    holdEl.hidden = !holdText;
    holdEl.textContent = holdText ? `Tạm dừng: ${holdText.slice(0, 180)}` : "";
  }
  const resume = $("#btn-telegram-resume");
  if (resume) resume.hidden = !holdText;
  const stateEl = $("#telegram-state");
  if (stateEl) {
    stateEl.textContent = !state.hasToken
      ? "Chưa có token."
      : state.enabled && state.listening
        ? "Studio đang mở nên bot nghe liên tục."
        : state.enabled
          ? "Đã bật nhận link. Mở Studio để bot nghe liên tục."
          : "Bot đang tắt. Bật Nhận link để lấy sản phẩm từ điện thoại.";
  }
  const badge = $("#queue-badge");
  const count = state.pendingCount || 0;
  if (badge) {
    badge.hidden = count <= 0;
    badge.textContent = String(count);
  }
  const list = $("#telegram-queue");
  if (!list) return;
  list.innerHTML = "";
  const rows = state.queue || [];
  const summary = $("#queue-summary");
  const empty = $("#queue-empty");
  const waiting = rows.filter((item) => item.status === "pending").length;
  const captchaCount = rows.filter((item) => item.status === "captcha").length;
  const review = rows.filter((item) => item.status === "review").length;
  const active = rows.filter((item) => item.status === "fetching" || item.status === "producing").length;
  if (summary) {
    summary.textContent = !rows.length
      ? "Chưa có link"
      : state.hold
        ? `${rows.length} mục · ${waiting} chờ lấy · đang dừng`
        : active
          ? `${rows.length} mục · đang chạy`
          : waiting
            ? `${rows.length} mục · ${waiting} chờ lấy`
            : `${rows.length} mục`;
    if (review) summary.textContent += ` · ${review} cần kiểm tra`;
    if (captchaCount) summary.textContent += ` · ${captchaCount} captcha`;
  }
  if (empty) empty.hidden = rows.length > 0;
  list.hidden = !rows.length;
  if (!rows.length) return;
  for (const item of rows) {
    const li = document.createElement("li");
    li.dataset.status = item.status || "";
    const title = item.title || item.url || item.productId || "Link";
    const when = queueWhen(item.createdAt);
    const meta = [item.productId || item.url || "", when].filter(Boolean).join(" · ");
    const pill = QUEUE_PILL[item.status] || "soft";
    li.innerHTML = `
      <div class="row-top">
        <div class="title">${escapeHtml(String(title).slice(0, 90))}</div>
        <span class="pill ${pill}">${escapeHtml(QUEUE_LABEL[item.status] || item.status || "")}</span>
      </div>
      <div class="sub">${escapeHtml(meta)}${item.note ? ` · ${escapeHtml(item.note)}` : ""}</div>`;
    const actions = document.createElement("div");
    actions.className = "row-actions";
    const add = (label, onClick) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn ghost sm";
      button.textContent = label;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        onClick();
      });
      actions.appendChild(button);
    };
    if (["pending", "failed", "partial"].includes(item.status)) {
      add(item.status === "pending" ? "Lấy" : "Thử lại", () => fetchQueued(item.id));
    }
    if (item.status === "captcha") {
      add("Mở captcha", async () => {
        const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_OPEN_CAPTCHA", id: item.id });
        if (!res?.ok) setStatus(res?.error || "Không mở được tab TikTok.", "warn");
        else setStatus("Giải captcha rồi bấm Tiếp tục tại đúng sản phẩm trong Hàng đợi.", "warn");
      });
      add("Tiếp tục", () => fetchQueued(item.id));
    }
    if (["ready", "review"].includes(item.status) && item.productId && item.note !== "Đã gửi Grok") {
      add("Đưa Grok", () => produceQueued(item.id));
    }
    if (!["fetching", "producing"].includes(item.status)) add("Xóa", () => removeQueued(item.id));
    li.appendChild(actions);
    if (item.productId) {
      li.addEventListener("click", () => {
        loadProject(item.productId);
        switchTab("product");
      });
    }
    list.appendChild(li);
  }
}

async function refreshQueue() {
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_STATE" }).catch(() => null);
  if (res?.queue) renderTelegram(res);
}

async function saveTelegram({ toast = false, includeToken = false } = {}) {
  const res = await chrome.runtime.sendMessage({
    type: "TELEGRAM_SAVE",
    token: includeToken ? $("#telegram-token")?.value.trim() || "" : "",
    enabled: !!$("#telegram-enabled")?.checked,
    autoFetch: !!$("#telegram-auto")?.checked,
    autoProduce: !!$("#telegram-produce")?.checked,
  });
  if (!res?.ok) {
    setStatus(res?.error || "Không lưu được bot.", "err");
    refreshQueue();
    return;
  }
  if (includeToken && $("#telegram-token")) $("#telegram-token").value = "";
  renderTelegram(res);
  if (toast) setStatus(res.enabled ? "Đã bật nhận link Telegram." : "Đã lưu. Bot đang tắt.", "ok");
}

async function fetchQueued(id) {
  setStatus("Đang lấy sản phẩm trong hàng đợi…");
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_FETCH_ONE", id });
  if (res?.queue) renderTelegram(res);
  if (res?.fetchStatus === "CAPTCHA_REQUIRED" || res?.status === "CAPTCHA_REQUIRED") {
    setStatus(res.message || "Đã bỏ qua link gặp captcha.", "warn");
    return;
  }
  if (!res?.ok) {
    setStatus(res?.message || res?.error || "Không lấy được sản phẩm.", "err");
    return;
  }
  setStatus(res?.message || "Đã xử lý link trong hàng đợi.", res?.fetchStatus === "PARTIAL" ? "warn" : "ok");
  refreshProjects();
}

async function removeQueued(id) {
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_REMOVE", id });
  if (res?.queue) renderTelegram(res);
}

async function produceQueued(id) {
  setStatus("Đang gửi prompt đã lưu sang Grok…");
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_PRODUCE", id });
  if (res?.queue) renderTelegram(res);
  if (!res?.ok) {
    setStatus(res?.message || res?.error || "Chưa gửi được vào Grok.", "err");
    return;
  }
  setStatus(res?.message || "Đã gửi vào Grok.", "ok");
  refreshProjects();
}

$("#btn-telegram-save")?.addEventListener("click", () => saveTelegram({ toast: true, includeToken: true }));
$("#telegram-enabled")?.addEventListener("change", () => saveTelegram());
$("#telegram-auto")?.addEventListener("change", () => saveTelegram());
$("#telegram-produce")?.addEventListener("change", () => saveTelegram());
$("#btn-telegram-poll")?.addEventListener("click", async () => {
  setStatus("Đang kéo tin Telegram…");
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_POLL" });
  if (!res?.ok) {
    setStatus(res?.error || "Không kiểm tra được Telegram.", "err");
    return;
  }
  renderTelegram(res);
  setStatus(res.listening ? "Đang nghe liên tục." : "Đã kéo tin mới.", "ok");
});
$("#btn-telegram-reset")?.addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_RESET_CHAT" });
  if (res?.queue) renderTelegram(res);
  setStatus("Đã mở khóa chat. Nhắn bot từ điện thoại muốn dùng.", "ok");
});
$("#btn-telegram-clear")?.addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_CLEAR_DONE" });
  if (res?.queue) renderTelegram(res);
});
$("#btn-telegram-next")?.addEventListener("click", async () => {
  setStatus("Đang lấy sản phẩm tiếp theo…");
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_FETCH_NEXT" });
  if (res?.queue) renderTelegram(res);
  if (res?.empty) {
    setStatus("Hàng đợi không còn sản phẩm chờ.", "ok");
    return;
  }
  if (res?.fetchStatus === "CAPTCHA_REQUIRED") {
    setStatus(res.message || "Đã bỏ qua link gặp captcha.", "warn");
    return;
  }
  setStatus(res?.message || "Đã lấy một sản phẩm.", res?.ok ? "ok" : "warn");
  refreshProjects();
});
$("#btn-telegram-resume")?.addEventListener("click", async () => {
  setStatus("Đã gỡ tạm dừng. Đang chạy tiếp hàng đợi…");
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_DRAIN" });
  if (res?.queue) renderTelegram(res);
  setStatus(res?.ok || res?.started ? "Đã tiếp tục hàng đợi." : (res?.error || "Không chạy tiếp được."), res?.ok || res?.started ? "ok" : "warn");
});
$("#btn-telegram-drain")?.addEventListener("click", async () => {
  setStatus("Bắt đầu lấy lần lượt. Cứ để Chrome mở.");
  const res = await chrome.runtime.sendMessage({ type: "TELEGRAM_DRAIN" });
  if (res?.queue) renderTelegram(res);
  if (!res?.ok) setStatus(res?.error || "Không bắt đầu được hàng đợi.", "err");
});
$("#telegram-video")?.addEventListener("change", (event) => {
  telegramVideoFile = event.target.files?.[0] || null;
  const name = $("#telegram-video-name");
  if (!name) return;
  name.textContent = telegramVideoFile
    ? `${telegramVideoFile.name} · ${Math.max(1, Math.ceil(telegramVideoFile.size / 1048576))}MB`
    : "Chưa chọn file video.";
  name.classList.toggle("has-file", !!telegramVideoFile);
});
$("#btn-telegram-send")?.addEventListener("click", async () => {
  if (!currentProject?.product) {
    setStatus("Chưa có sản phẩm để gửi.", "warn");
    return;
  }
  if (telegramVideoFile && telegramVideoFile.size > 50 * 1024 * 1024) {
    setStatus("Video lớn hơn 50MB. Telegram không nhận.", "warn");
    return;
  }
  const video = telegramVideoFile;
  const cover = selectedSet[0] || coverUrl(currentProject.product);
  const request = projectRequest;
  const stored = await chrome.storage.local.get("telegramConfig");
  if (request !== projectRequest) return;
  const cfg = stored.telegramConfig || {};
  if (!cfg.token || !cfg.chatId) {
    setStatus("Chưa nối bot. Mở Hàng đợi, dán token và nhắn bot một tin.", "warn");
    return;
  }
  const product = currentProject.product;
  const card = buildPhoneMessage({
    headline: video ? "Video" : "Sản phẩm",
    title: product.title || "",
    price: product.priceDisplay || product.price || "",
    pageUrl: product.pageUrl || "",
  });
  const photoCard = video
    ? buildPhoneMessage({ title: product.title || "", price: product.priceDisplay || product.price || "" })
    : card;
  const button = $("#btn-telegram-send");
  button.disabled = true;
  try {
    let coverError = "";
    if (cover) {
      try {
        await sendPhotoFromUrl(cfg.token, cfg.chatId, cover, photoCard, { html: true });
      } catch (error) {
        coverError = `Ảnh bìa chưa gửi được. ${error.message}`;
      }
    }
    if (video) {
      await sendVideoFile(cfg.token, cfg.chatId, video, card, { html: true });
    } else if (!cover || coverError) {
      await sendText(cfg.token, cfg.chatId, card);
    }
    setStatus(coverError || "Đã gửi về Telegram.", coverError ? "warn" : "ok");
  } catch (error) {
    setStatus(error?.message || "Không gửi được Telegram.", "err");
  } finally {
    button.disabled = false;
  }
});

let telegramPort = null;

function connectTelegramListen() {
  if (telegramPort) return;
  try {
    telegramPort = chrome.runtime.connect({ name: "telegram-listen" });
  } catch {
    telegramPort = null;
    return;
  }
  telegramPort.onDisconnect.addListener(() => {
    telegramPort = null;
    setTimeout(connectTelegramListen, 400);
  });
}

refreshLog();
refreshProjects();
refreshCharacters();
renderGrokPanel();
connectTelegramListen();
refreshQueue();
chrome.runtime.sendMessage({ type: "GET_PENDING" }).then((r) => {
  if (r?.pending) showContinue(true);
});
chrome.storage.local.get(["lastProjectId", "lastProduct", "lastPack"]).then((data) => {
  if (projectRequest) return;
  if (data?.lastProjectId) loadProject(data.lastProjectId);
  else if (data?.lastProduct) {
    renderResult(data.lastProduct, data.lastPack, null);
    selectedSet = [...(data.lastProduct.selectedImages || [])];
    renderImageGrid();
    renderGrokPanel();
  }
});
