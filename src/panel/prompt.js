/**
 * Step 3: Kịch bản bán hàng.
 * GPT writes the Vietnamese sales speech. Studio builds one Master Prompt V7 locally.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, switchTab, onStateChange, notifyStateChange, activeCharacter } from "./state.js";
import { extractCharacterPhotos } from "../core/character-photos.js";
import { applySkuIdentityPhotos } from "./images.js";
import { identityImagesForSku, skuPhotosForGrok } from "../core/image-filter.js";
import {
  speechTarget,
  countSpeech,
  speechSeconds,
  voiceFeedback,
  speechSentences,
  swapOpening,
  OPENINGS,
  PRICE_HOOK_STYLES,
  priceHookStyleFor,
} from "../core/sales-voice.js";

const TAKE_NAMES = { direct: "Bản 1", conversation: "Bản 2", benefit: "Bản 3" };
const STYLE_HINTS = {
  hybrid: "Ưu tiên đúng sản phẩm · Ảnh shop chỉ làm tham chiếu. Dựng cảnh mới, người dẫn đứng bên cạnh khi phù hợp.",
  hands: "Ưu tiên đúng sản phẩm · Tay chỉ đỡ khi cần. Không gửi ảnh nhân vật.",
};

let genDuration = 30;
let openingChoice = "auto";
let priceHookStyle = "rotate";
let videoStyle = "hybrid";
let voiceDraft = null;
let shownToken = "";
let skuKey = "";
let charKey = "";
let fillingCharacters = false;
let inspected = null;
let lastRequests = null;

function speechTargetLabel(preset) {
  const range = speechTarget(preset);
  return range.flexible ? `${range.preferredMin}–${range.preferredMax}` : `${range.min}–${range.max}`;
}

function usageSummary(usage) {
  if (!usage || (!Object.keys(usage.stages || {}).length && !usage.reused)) return "";
  const price = (usd) => (usd == null ? "chưa rõ phí" : `~$${Number(usd).toFixed(4)}`);
  const parts = [];
  if (usage.reused) parts.push("Dùng lại lời thoại");
  if (usage.stages?.narration) parts.push(`Viết thoại ${price(usage.stages.narration.usd)}`);
  if (usage.stages?.["narration-expand"]) parts.push(`Bổ sung ý ${price(usage.stages["narration-expand"].usd)}`);
  parts.push(`Tổng lần này ${price(usage.usd)} (${usage.input || 0} token vào, ${usage.output || 0} ra)`);
  return parts.join(" · ") + ".";
}

function persist(partial) {
  Object.assign(state.settings, partial);
  chrome.storage.local.set(partial).catch(() => {});
}

function syncDurationChrome() {
  const sec = genDuration === 15 ? 15 : 30;
  genDuration = sec;
  for (const item of document.querySelectorAll("#panel-prompt .dur-btn[data-sec]")) {
    const on = Number(item.dataset.sec) === sec;
    item.classList.toggle("active", on);
    item.setAttribute("aria-pressed", String(on));
  }
  const chip = $("speech-target");
  if (chip) chip.textContent = `Gợi ý ${speechTargetLabel(sec)} tiếng`;
  const hint = $("duration-hint");
  if (hint) {
    hint.textContent = sec === 30
      ? "Ưu tiên 23–30 giây. Ít dữ kiện có thể ngắn hơn, nhiều ý hữu ích có thể dài hơn 30 giây."
      : "Thoại 58–66 tiếng, nói hơi nhanh cho đủ 15 giây. Áp dụng cho API, ChatGPT Web và bot.";
  }
  const extra = $("expand-cost-hint");
  if (extra) extra.hidden = sec !== 30;
  const gen = $("btn-generate-pack");
  if (gen && !gen.disabled) gen.textContent = "Viết thoại + prompt Grok";
}

function syncStyleUi() {
  for (const item of document.querySelectorAll("#style-options .dur-btn")) {
    const on = item.dataset.style === videoStyle;
    item.classList.toggle("active", on);
    item.setAttribute("aria-pressed", String(on));
  }
  const hint = $("style-hint");
  if (hint) hint.textContent = STYLE_HINTS[videoStyle] || STYLE_HINTS.hybrid;
  const pick = $("gen-character-pick");
  if (pick) pick.disabled = videoStyle === "hands";
}

function syncHooks() {
  for (const button of document.querySelectorAll("#hook-options [data-hook]")) {
    button.setAttribute("aria-pressed", String(button.dataset.hook === openingChoice));
  }
  const wrap = $("price-hook-wrap");
  const showPrice = openingChoice === "price";
  if (wrap) wrap.hidden = !showPrice;
  for (const button of document.querySelectorAll("#price-hook-options [data-price-hook]")) {
    button.setAttribute("aria-pressed", String(button.dataset.priceHook === priceHookStyle));
  }
  const hint = $("hook-hint");
  if (!hint) return;
  hint.textContent = showPrice
    ? (PRICE_HOOK_STYLES[priceHookStyle]?.hint || "")
    : (OPENINGS[openingChoice] || "");
}

function renderChannel(channel) {
  const web = channel === "web";
  const api = $("prompt-channel-api");
  const webBox = $("prompt-channel-web");
  if (api) api.hidden = web;
  if (webBox) webBox.hidden = !web;
  for (const btn of document.querySelectorAll("#prompt-channel .channel-btn")) {
    btn.classList.toggle("is-active", btn.dataset.channel === (web ? "web" : "api"));
  }
  const hint = $("channel-hint");
  if (hint) {
    hint.textContent = web
      ? "Gửi gói sản phẩm sang GPT Project, chờ Master Prompt, rồi Đưa Grok. Không cần khóa API."
      : "Dán khóa OpenAI → Viết thoại + prompt Grok. Bot Telegram dùng API khi tắt «Tự động ChatGPT Web».";
  }
}

function renderProduct() {
  const project = state.currentProject;
  const product = project?.product;
  const name = $("gen-product");
  if (name) {
    const title = String(product?.title || "").split(/\.\s+/)[0];
    name.textContent = title || "Chưa có sản phẩm";
    name.title = product?.title || "";
  }
  const meta = $("gen-meta");
  if (meta) meta.textContent = [product?.priceDisplay || product?.price, product?.sold].filter(Boolean).join(" · ");
  const skuImgs = identityImagesForSku(product, state.selectedSkuIndex);
  const images = skuImgs.length ? skuImgs : (project?.selectedImages || []);
  const photo = $("gen-cover");
  const src = images[0] || "";
  if (photo) {
    photo.hidden = !src;
    if (src) photo.src = src;
    else photo.removeAttribute("src");
  }
  const imageBtn = $("gen-images");
  if (imageBtn) {
    imageBtn.textContent = images.length > 6
      ? `Dùng 6/${images.length} ảnh đầu`
      : images.length ? `${images.length} ảnh đã chọn` : "Chọn ảnh";
  }
  renderSku(product, project);
  renderCharacters();
  renderPricePreview();
}

function renderSku(product, project) {
  const select = $("gen-sku");
  if (!select) return;
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  const pagePrice = String(product?.priceDisplay || product?.price || "").trim();
  const key = `${product?.productId || ""}|${project?.fetchId || ""}|${skus.length}|${pagePrice}|${state.selectedSkuIndex}`;
  if (key === skuKey && select.options.length) return;
  skuKey = key;
  const previous = select.value;
  select.replaceChildren(new Option("Chọn loại muốn quảng bá", ""));
  if (pagePrice) select.add(new Option(`Sản phẩm gốc · ${pagePrice}`, "page"));
  const seen = new Set();
  for (let i = 0; i < skus.length; i += 1) {
    const sku = skus[i];
    const rowKey = `${sku.name || ""}|${sku.price || ""}`;
    if (seen.has(rowKey)) continue;
    seen.add(rowKey);
    const price = sku.priceSource === "sku" && sku.price ? ` · ${sku.price}` : " · giá cần kiểm tra";
    select.add(new Option(`${sku.name || `SKU ${i + 1}`}${price}`, String(i)));
  }
  const saved = project?.prompts?.pack?.usePagePrice ? "page" : project?.prompts?.pack?.selectedSkuIndex;
  const want = (state.selectedSkuIndex !== "" && state.selectedSkuIndex != null)
    ? String(state.selectedSkuIndex)
    : previous || (saved != null && saved !== "" ? String(saved) : "");
  if ([...select.options].some((opt) => opt.value === want)) select.value = want;
  else if (pagePrice) select.value = "page";
  else if (seen.size === 1) {
    select.value = [...select.options].find((opt) => opt.value && opt.value !== "page")?.value || "";
  }
  syncSkuPrice();
}

function syncSkuPrice() {
  const select = $("gen-sku");
  const product = state.currentProject?.product;
  const input = $("gen-sku-price");
  const confirm = $("gen-sku-confirm");
  const pagePrice = String(product?.priceDisplay || product?.price || "").trim();
  const page = select?.value === "page" || !select?.value;
  const label = $("gen-sku-price-label");
  const confirmLabel = $("gen-sku-confirm-label");
  if (page) {
    if (label) label.hidden = true;
    if (confirmLabel) confirmLabel.hidden = true;
    const caption = $("gen-sku-price-caption");
    if (caption) caption.textContent = "Giá đang hiện trên trang";
    if (input) {
      input.value = pagePrice;
      input.readOnly = true;
    }
    if (confirm) confirm.checked = false;
    renderPricePreview();
    return;
  }
  const sku = product?.skus?.[Number(select.value)];
  const trusted = !!(sku && sku.priceSource === "sku" && sku.price);
  if (label) label.hidden = !sku || trusted;
  if (confirmLabel) confirmLabel.hidden = !sku || trusted;
  if (input) {
    input.value = trusted ? sku.price || "" : "";
    input.readOnly = trusted;
  }
  if (confirm) confirm.checked = false;
  renderPricePreview();
}

function renderPricePreview() {
  const el = $("price-preview");
  if (!el) return;
  const mode = $("gen-price")?.value || "soft_price";
  const labels = {
    auto: "AI tự chọn cách nói giá theo dữ liệu trang.",
    soft_price: "Nói kiểu «chưa tới» hoặc «tầm». Không đọc đúng số.",
    exact_price: "Đọc đúng giá của loại đã chọn, sau khi kiểm tra trên TikTok.",
    no_price: "Không nhắc giá trong lời thoại.",
  };
  el.textContent = labels[mode] || labels.soft_price;
}

function renderCharacters() {
  const select = $("gen-character-pick");
  if (!select) return;
  const project = state.currentProject;
  const key = state.characters.map((c) => `${c.id}:${extractCharacterPhotos(c).length}`).join(",")
    + `|${project?.characterId || ""}|${project?.characterDisabled ? 1 : 0}`;
  if (key === charKey) return;
  charKey = key;
  fillingCharacters = true;
  select.replaceChildren(new Option("Không lộ mặt", ""));
  for (const character of state.characters) {
    const photos = extractCharacterPhotos(character).length;
    const mark = character.isDefault ? " ★" : "";
    select.add(new Option(`${character.name || "Nhân vật"}${mark} · ${photos} ảnh`, character.id));
  }
  const want = project?.characterDisabled ? "" : (project?.characterId || activeCharacter()?.id || "");
  if ([...select.options].some((opt) => opt.value === want)) select.value = want;
  fillingCharacters = false;
  syncStyleUi();
}

function characterPayload() {
  if (videoStyle === "hands") return null;
  const picked = $("gen-character-pick")?.value;
  if (!picked) return null;
  const person = state.characters.find((c) => c.id === picked) || activeCharacter();
  const images = extractCharacterPhotos(person).slice(0, 2);
  if (!images.length) return null;
  return { name: person?.name || "", lock: person?.characterLock || person?.lock || "", images };
}

function collectSettings() {
  const project = state.currentProject;
  if (!project?.productId) throw new Error("Lấy sản phẩm trước.");
  const priceMode = $("gen-price")?.value || "soft_price";
  const skuValue = $("gen-sku")?.value || "";
  const usePagePrice = !skuValue || skuValue === "page";
  const skuIndex = usePagePrice ? "" : skuValue;
  const pagePrice = String(project.product?.priceDisplay || project.product?.price || "").trim();
  const skus = project.product?.skus || [];
  let confirmedSkuPrice = usePagePrice ? pagePrice : "";
  if (!usePagePrice && priceMode === "exact_price") {
    const sku = skus[Number(skuIndex)];
    const trusted = sku?.priceSource === "sku" && !!sku?.price;
    if (!trusted) {
      const entered = $("gen-sku-price")?.value?.trim() || "";
      const amount = Number(entered.replace(/[^\d]/g, ""));
      if (!Number.isFinite(amount) || amount <= 0 || !$("gen-sku-confirm")?.checked) {
        throw new Error("Nhập giá của đúng SKU trên TikTok và đánh dấu đã kiểm tra.");
      }
      confirmedSkuPrice = entered;
    } else {
      confirmedSkuPrice = sku.price;
    }
  }
  return {
    voiceStyle: $("voice-style")?.value || "",
    voiceSamples: $("voice-samples")?.value || "",
    environment: $("video-environment")?.value?.trim() || "",
    outfit: $("video-outfit")?.value?.trim() || "",
    writerPhotos: $("writer-photos") ? $("writer-photos").checked : true,
    imageUrls: (() => {
      const proj = { ...project, selectedSkuIndex: skuIndex !== "" ? skuIndex : project.selectedSkuIndex };
      const skuImgs = skuPhotosForGrok(proj);
      return (skuImgs.length ? skuImgs : project.selectedImages || []).filter(Boolean).slice(0, 8);
    })(),
    fetchId: project.fetchId,
    productId: project.productId,
    format: videoStyle === "hands" ? "hands" : "hybrid",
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
  };
}

function showResultTab(name) {
  for (const btn of document.querySelectorAll("#panel-prompt .result-tab")) {
    const on = btn.dataset.result === name;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  for (const pane of document.querySelectorAll("#panel-prompt .result-pane")) {
    pane.hidden = pane.id !== `result-${name}`;
  }
}

function renderTimeline(pack) {
  const timeline = $("result-timeline");
  if (!timeline) return;
  timeline.replaceChildren();
  const scenes = pack?.scenes || [];
  if (!scenes.length) {
    timeline.innerHTML = `<p class="hint">Chưa có phân cảnh.</p>`;
    return;
  }
  scenes.forEach((scene, index) => {
    const card = document.createElement("div");
    card.className = "scene-card";
    const head = document.createElement("p");
    head.className = "scene-range";
    head.textContent = `${scene.start ?? "?"}–${scene.end ?? "?"}s · ${scene.beat || "Cảnh " + (index + 1)}`;
    const visual = document.createElement("p");
    visual.className = "hint";
    visual.textContent = scene.visual || "";
    const line = document.createElement("p");
    line.textContent = scene.dialogue || "";
    card.append(head, visual, line);
    timeline.appendChild(card);
  });
}

function renderAnalysis(pack) {
  const analysis = $("result-analysis-body");
  if (!analysis || !pack) return;
  analysis.innerHTML = `
    <div class="analysis-block"><h3>Sản phẩm</h3><p>${esc(pack.productName || "")}</p></div>
    <div class="analysis-block"><h3>Nhu cầu mua</h3><p>${esc(pack.buyerNeed || "")}</p></div>
    <div class="analysis-block"><h3>Điểm bán</h3><p>${esc(pack.sellingPoint || "")}</p></div>
    <div class="analysis-block"><h3>Thời lượng</h3><p>${esc(String(pack.duration || pack.durationSec || ""))} giây · ${esc(pack.format || "")}</p></div>
    <div class="analysis-block"><h3>Câu mở</h3><p>${esc(pack.hook || "")}</p></div>`;
}

function renderLook(pack) {
  const look = $("result-look-body");
  if (!look || !pack) return;
  const scenes = (pack.scenes || []).map((scene, index) =>
    `<p><strong>${esc(scene.beat || "Cảnh " + (index + 1))}</strong><br>${esc(scene.visual || "")}</p>`).join("");
  look.innerHTML = `<p>${esc(pack.productIdentityLock || "Chưa có khóa sản phẩm.")}</p>
    <p class="hint">${esc(pack.environment || "")}</p>${scenes}`;
}

function renderCompliance(pack) {
  const list = $("compliance-list");
  if (!list) return;
  list.replaceChildren();
  for (const row of pack?.compliance || []) {
    const li = document.createElement("li");
    li.className = row.status || "warn";
    const strong = document.createElement("strong");
    strong.textContent = `${row.status || "warn"} · ${row.item || ""}`;
    li.append(strong, document.createTextNode(" " + (row.note || "")));
    list.appendChild(li);
  }
  const watched = $("btn-watched");
  if (watched) {
    watched.textContent = pack?.watched ? "Đã xác nhận xem video" : "Tôi đã xem video render";
    watched.disabled = !!pack?.watched;
  }
}

/** v3.7.3: quick voiceover check under "Chỉnh lời thoại" — words, estimated seconds, pace, review notes. */
function updateVoiceCheck() {
  const field = $("voice-script");
  const help = $("voice-help");
  const review = $("voice-review");
  if (!field || !help) return;
  const text = String(field.value || "").trim();
  const pack = state.currentProject?.prompts?.pack;
  const preset = Number(pack?.duration) === 15 ? 15 : (Number(genDuration) === 15 ? 15 : 30);
  const count = countSpeech(text);
  if (!count) {
    help.textContent = "";
    if (review) { review.textContent = ""; review.hidden = true; }
    return;
  }
  const seconds = speechSeconds(text, preset);
  const pace = seconds ? Math.round((count / seconds) * 10) / 10 : 0;
  help.textContent = count + " tiếng · ước tính ~" + seconds + "s · ~" + String(pace).replace(".", ",") + " tiếng/s · " + speechSentences(text).length + " câu";
  if (review) {
    let notes = [];
    try { notes = voiceFeedback(text, preset).notes || []; } catch (_) { notes = []; }
    review.textContent = notes.join("\n");
    review.hidden = !notes.length;
  }
}

function revealSavedPack() {
  const project = state.currentProject;
  const draft = String(project?.prompts?.localDraft?.masterPrompt || "");
  const pack = project?.prompts?.pack;
  const box = $("gen-results");
  const promptEl = $("master-prompt");
  if (!project || !draft) {
    if (box && promptEl && !promptEl.value.trim()) box.hidden = true;
    const jump = $("jump-results");
    if (jump && !draft) jump.hidden = true;
    return;
  }
  const token = `${project.productId}|${project.fetchId}|${draft.length}|${pack?.variantId || ""}`;
  if (token === shownToken) return;
  shownToken = token;
  if (promptEl && document.activeElement !== promptEl) promptEl.value = draft;
  const caption = String(project.prompts?.localDraft?.caption || pack?.caption || "");
  const cap = $("caption-out");
  if (cap && document.activeElement !== cap) cap.value = caption;
  const tags = $("caption-tags");
  if (tags && document.activeElement !== tags) tags.value = (pack?.hashtags || []).join(" ");
  const voice = $("voice-script");
  if (voice && document.activeElement !== voice && Array.isArray(pack?.scenes)) {
    voice.value = pack.scenes.map((scene) => scene.dialogue || "").join("\n");
  }
  updateVoiceCheck();
  const summary = $("result-summary");
  if (summary) summary.textContent = pack?.duration ? `${pack.duration} giây · một video` : "Prompt đã lưu";
  renderTimeline(pack);
  renderAnalysis(pack);
  renderLook(pack);
  renderCompliance(pack);
  if (box) box.hidden = false;
  const jump = $("jump-results");
  if (jump) jump.hidden = false;
  const hasLook = !!String(pack?.productIdentityLock || "").trim() || (pack?.scenes || []).some((scene) => scene.visual);
  showResultTab("voice"); // v3.7.3: open the voiceover check first
}

function closeVoiceDraft() {
  voiceDraft = null;
  const box = $("voice-draft");
  if (box) box.hidden = true;
  const text = $("draft-text");
  if (text) text.value = "";
  $("draft-options")?.replaceChildren();
  const review = $("draft-review");
  if (review) review.replaceChildren();
  const status = $("draft-status");
  if (status) status.textContent = "";
}

function updateDraftMeter() {
  if (!voiceDraft) return;
  const text = $("draft-text")?.value || "";
  const preset = voiceDraft.script.requestedDuration ?? genDuration;
  const { count, notes } = voiceFeedback(text, preset);
  const first = speechSentences(text)[0];
  const meter = $("draft-meter");
  if (meter) {
    const timing = (preset === 15 ? "" : `Ước tính ${speechSeconds(text, preset)} giây · `) + "Gợi ý " + speechTargetLabel(preset);
    meter.textContent = [`Mở ${countSpeech(first)} tiếng · Tổng ${count} · ${timing}`, ...(notes || [])].join("\n");
  }
  const approve = $("draft-approve");
  if (approve) approve.disabled = !count;
  const pair = voiceDraft.script.openingOptions?.[voiceDraft.choice];
  const alt = pair?.includes(first) && pair.find((line) => line !== first);
  const swap = $("draft-swap");
  if (swap) swap.hidden = !alt || swapOpening(text, alt) === text;
  const altEl = $("draft-alt");
  if (altEl) altEl.textContent = alt || "";
}

function chooseDraft(key) {
  if (!voiceDraft) return;
  voiceDraft.choice = key;
  for (const button of document.querySelectorAll("#draft-options button")) {
    button.setAttribute("aria-pressed", String(key === button.dataset.choice));
  }
  const field = $("draft-text");
  if (field) field.value = voiceDraft.edits[key] || "";
  updateDraftMeter();
}

function showVoiceDraft(draft) {
  closeVoiceDraft();
  const script = draft.script;
  const edits = Object.fromEntries(Object.entries(script.voiceOptions || {}).map(([key, lines]) => [
    key,
    Array.isArray(lines) ? lines.join(" ") : String(lines || ""),
  ]));
  voiceDraft = { ...draft, edits };
  const until = new Date(draft.expires).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const note = $("draft-note");
  if (note) note.textContent = `Chưa tạo Master Prompt. Duyệt trước ${until}. Studio chia cảnh theo đoạn bạn chọn, không gọi GPT dựng cảnh.`;
  const host = $("draft-options");
  for (const row of script.voiceReview || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.choice = row.key;
    button.className = "voice-option" + (row.selected ? " recommended" : "");
    const name = document.createElement("span");
    name.className = "take-title";
    name.textContent = TAKE_NAMES[row.key] || row.key;
    const count = document.createElement("span");
    count.className = "take-count";
    count.textContent = ` ${countSpeech(edits[row.key] || "")} tiếng`;
    name.appendChild(count);
    const intro = document.createElement("span");
    intro.className = "take-preview";
    intro.textContent = (edits[row.key] || "").match(/^.*?[.!?…](?=\s|$)/u)?.[0] || edits[row.key] || "";
    button.append(name, intro);
    button.addEventListener("click", () => chooseDraft(row.key));
    host?.appendChild(button);
  }
  const review = $("draft-review");
  if (review) {
    review.textContent = (script.voiceReview || []).map((row, index) =>
      `${index + 1}. ${TAKE_NAMES[row.key] || row.key}${row.selected ? " (mặc định)" : ""}`).join("\n");
  }
  const box = $("voice-draft");
  if (box) {
    box.hidden = false;
    box.scrollIntoView({ block: "start" });
  }
  chooseDraft(script.voiceChoice || script.voiceReview?.find((row) => row.selected)?.key || "direct");
}

function inspectRequest(body, label) {
  inspected = body;
  const status = $("inspect-status");
  if (status) status.textContent = `${label} · ${body?.model || ""}`;
  const field = $("inspect-json");
  const mode = $("inspect-part")?.value || "data";
  if (!field || !body) return;
  if (mode === "body") field.value = JSON.stringify(body, null, 2);
  else if (mode === "schema") field.value = JSON.stringify(body.text?.format, null, 2);
  else if (mode === "instructions") field.value = body.input?.[0]?.content || "";
  else {
    try { field.value = JSON.stringify(JSON.parse(body.input?.[1]?.content?.[0]?.text || "{}"), null, 2); }
    catch { field.value = body.input?.[1]?.content?.[0]?.text || ""; }
  }
  const wrap = $("inspect-body");
  if (wrap) wrap.hidden = false;
}

async function generateContent(mode) {
  const approving = mode === "approve";
  const reviewFirst = mode === "review";
  if (approving && !voiceDraft) return;
  const project = state.currentProject;
  if (!project?.productId) {
    setBanner("Lấy sản phẩm trước.", "warning");
    return;
  }
  const skuImgs = skuPhotosForGrok(project);
  if (!(skuImgs.length || project.selectedImages?.length)) {
    setBanner("Chọn ảnh sản phẩm trước. GPT cần ảnh trong request.", "warning");
    return;
  }
  let settings;
  try {
    settings = collectSettings();
  } catch (error) {
    setBanner(error.message, "warning");
    const usage = $("gen-usage");
    if (usage) usage.textContent = error.message;
    return;
  }
  const person = characterPayload();
  const btn = $(approving ? "draft-approve" : reviewFirst ? "btn-write-only" : "btn-generate-pack");
  const previousLabel = btn?.textContent || "";
  const lock = ["btn-generate-pack", "btn-write-only", "draft-approve", "draft-text"]
    .map((id) => $(id))
    .filter((el) => el && !el.disabled);
  for (const el of lock) el.disabled = true;
  const usage = $(approving ? "draft-status" : "gen-usage");
  const requestId = crypto.randomUUID();
  const onProgress = (message) => {
    if (message?.type !== "GENERATION_PROGRESS" || message.requestId !== requestId) return;
    const building = message.stage === "prompt" || message.stage === "direction";
    if (btn) btn.textContent = building ? "Đang tạo prompt Grok…" : "Đang viết thoại…";
    const text = building
      ? (message.reused ? "Dùng lại lời thoại đã lưu. " : "Đã chọn lời thoại. ") + "Đang dựng Master Prompt theo ảnh."
      : message.stage === "narration-expand"
        ? "Đang bổ sung ý từ thông tin sản phẩm…"
        : "Đang viết một bản thoại.";
    if (usage) usage.textContent = text;
    setBanner(text, "info");
  };
  chrome.runtime.onMessage.addListener(onProgress);
  onProgress({ type: "GENERATION_PROGRESS", requestId, stage: approving ? "prompt" : "narration" });
  try {
    const last = await sendBg({
      type: "GENERATE_PACK",
      requestId,
      ...settings,
      reviewFirst,
      approved: approving ? {
        ticket: voiceDraft.ticket,
        choice: voiceDraft.choice,
        text: $("draft-text")?.value || "",
      } : undefined,
      character: person,
    });
    if (!last?.ok) {
      const errorText = last?.error || "GPT không trả kết quả. Thử lại.";
      if (usage) usage.textContent = [errorText, usageSummary(last?.usage)].filter(Boolean).join(" ");
      setBanner(errorText, "error");
      return;
    }
    if (last.draft) {
      if (usage) usage.textContent = `${last.model || ""} · ${usageSummary(last.usage)}`.trim();
      lastRequests = last.requests || null;
      showVoiceDraft(last.draft);
      setBanner("Đã viết xong. Chọn hoặc sửa lời thoại trước khi tạo prompt Grok.", "success");
      return;
    }
    closeVoiceDraft();
    if (last.project) state.currentProject = last.project;
    shownToken = "";
    notifyStateChange();
    lastRequests = last.requests || null;
    const productImages = last.productImageCount ?? last.imageCount ?? 0;
    const characterImages = last.characterImageCount || 0;
    const sent = characterImages
      ? `Đã gửi ${productImages} ảnh sản phẩm và ${characterImages} ảnh nhân vật.`
      : `Đã gửi ${productImages} ảnh sản phẩm. Không gửi ảnh nhân vật.`;
    const usageEl = $("gen-usage");
    if (usageEl) usageEl.textContent = `${last.model || ""} · ${sent} ${usageSummary(last.usage)}`.trim();
    const warn = (last.warnings || []).join(" ");
    setBanner(warn || `Đã tạo một video. ${sent}`, warn ? "warning" : "success");
    $("gen-results")?.scrollIntoView({ block: "start" });
  } catch (error) {
    const errorText = `Tạo prompt bị ngắt: ${error?.message || error}`;
    if (usage) usage.textContent = errorText;
    setBanner(errorText, "error");
  } finally {
    chrome.runtime.onMessage.removeListener(onProgress);
    for (const el of lock) el.disabled = false;
    if (btn) btn.textContent = previousLabel;
    syncDurationChrome();
  }
}

async function copyText(text, okMessage) {
  const value = String(text || "").trim();
  if (!value) {
    setBanner("Chưa có nội dung để sao chép.", "warning");
    return;
  }
  try {
    await navigator.clipboard.writeText(value);
    showToast(okMessage, "success");
  } catch {
    setBanner("Không sao chép được. Hãy chọn nội dung rồi nhấn Ctrl+C.", "warning");
  }
}

async function savePastedPrompt(text) {
  const project = state.currentProject;
  const value = String(text || "").trim();
  if (!project?.productId) {
    setBanner("Lấy sản phẩm trước.", "warning");
    return;
  }
  if (value.length < 80) {
    setBanner("Prompt còn quá ngắn. Dán Master Prompt rồi lưu.", "warning");
    return;
  }
  const res = await sendBg({
    type: "CAPTURE_CHATGPT_PROMPT",
    productId: project.productId,
    fetchId: project.fetchId,
    clipboardText: value,
    duration: genDuration,
  });
  if (!res?.ok) {
    setBanner(res?.error || "Chưa lưu được prompt.", "error");
    return;
  }
  const updated = await sendBg({ type: "GET_PROJECT", productId: project.productId });
  if (updated?.project) state.currentProject = updated.project;
  shownToken = "";
  notifyStateChange();
  setBanner(res.message || "Đã lưu prompt.", "success");
}

async function sendWeb(toGrok) {
  const project = state.currentProject;
  if (!project?.productId) {
    setBanner("Lấy sản phẩm trước.", "warning");
    return;
  }
  let settings;
  try { settings = collectSettings(); }
  catch (error) {
    setBanner(error.message, "warning");
    return;
  }
  const status = $("gpt-send-status");
  if (status) status.textContent = toGrok ? "Đang gửi ChatGPT, rồi chờ để đưa Grok…" : "Đang mở GPT Project…";
  setBanner(status?.textContent || "Đang mở ChatGPT…", "info");
  const targetUrl = $("chatgpt-project-url")?.value?.trim() || state.settings.chatgptProjectUrl;
  if (targetUrl) persist({ chatgptProjectUrl: targetUrl });
  const res = await sendBg({
    type: "PREPARE_GPT_WEB",
    productId: project.productId,
    fetchId: project.fetchId,
    imageUrls: settings.imageUrls,
    toGrok,
    duration: settings.duration,
    format: settings.format,
    priceMode: settings.priceMode,
    environment: settings.environment,
    outfit: settings.outfit,
    voiceStyle: settings.voiceStyle,
    voiceSamples: settings.voiceSamples,
    usePagePrice: settings.usePagePrice,
    skuIndex: settings.skuIndex,
    confirmedSkuPrice: settings.confirmedSkuPrice,
    targetUrl,
    character: characterPayload(),
    systemPrompt: $("gpt-web-system")?.value || "",
  });
  const message = res?.message || res?.error || (res?.ok ? "Đã gửi." : "Không gửi được sang ChatGPT.");
  if (status) status.textContent = message;
  setBanner(message, res?.ok ? "success" : "error");
  if (res?.ok && toGrok) {
    const updated = await sendBg({ type: "GET_PROJECT", productId: project.productId });
    if (updated?.project) {
      state.currentProject = updated.project;
      shownToken = "";
      notifyStateChange();
    }
  }
}

function onPromptClick(event) {
  const dur = event.target.closest?.(".dur-btn[data-sec]");
  if (dur) {
    const sec = Number(dur.dataset.sec);
    if (sec !== 15 && sec !== 30) return;
    genDuration = sec;
    persist({ videoDuration: sec });
    syncDurationChrome();
    return;
  }
  const style = event.target.closest?.("#style-options [data-style]");
  if (style) {
    videoStyle = style.dataset.style === "hands" ? "hands" : "hybrid";
    persist({ videoStyle });
    syncStyleUi();
    return;
  }
  const hook = event.target.closest?.("#hook-options [data-hook]");
  if (hook) {
    openingChoice = hook.dataset.hook || "auto";
    syncHooks();
    return;
  }
  const priceHook = event.target.closest?.("#price-hook-options [data-price-hook]");
  if (priceHook) {
    priceHookStyle = priceHookStyleFor(priceHook.dataset.priceHook);
    persist({ priceHookStyle });
    syncHooks();
    return;
  }
  const channel = event.target.closest?.(".channel-btn");
  if (channel) {
    const next = channel.dataset.channel === "web" ? "web" : "api";
    persist({ promptChannel: next });
    renderChannel(next);
    return;
  }
  const tab = event.target.closest?.(".result-tab");
  if (tab?.dataset.result) {
    showResultTab(tab.dataset.result);
    return;
  }
  const id = event.target.closest?.("button")?.id;
  if (id === "btn-generate-pack") generateContent("auto");
  else if (id === "btn-write-only") generateContent("review");
  else if (id === "draft-approve") generateContent("approve");
  else if (id === "draft-dismiss") closeVoiceDraft();
  else if (id === "draft-reset" && voiceDraft) {
    const field = $("draft-text");
    if (field) field.value = voiceDraft.script.voiceOptions?.[voiceDraft.choice]?.join?.(" ") || voiceDraft.edits[voiceDraft.choice] || "";
    field?.dispatchEvent(new Event("input"));
  } else if (id === "draft-swap") {
    const field = $("draft-text");
    if (!field) return;
    field.value = swapOpening(field.value, $("draft-alt")?.textContent || "");
    field.dispatchEvent(new Event("input"));
  } else if (id === "prompt-photo" || id === "gen-images") switchTab("images");
  else if (id === "jump-results") $("gen-results")?.scrollIntoView({ block: "start" });
  else if (id === "back-to-setup") $("panel-prompt")?.scrollIntoView({ block: "start" });
  else if (id === "to-video") switchTab("video");
  else if (id === "btn-copy-prompt") copyText($("master-prompt")?.value, "Đã sao chép Master Prompt.");
  else if (id === "copy-voice") {
    const cleanVoice = String($("voice-script")?.value || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n");
    copyText(cleanVoice, "Đã sao chép lời thoại.");
  }
  else if (id === "btn-copy-look") copyText($("result-look-body")?.innerText, "Đã sao chép ngoại hình.");
  else if (id === "clear-style") {
    const field = $("voice-style");
    if (field) field.value = "";
    persist({ voiceStyle: "" });
  } else if (id === "clear-voice-samples") {
    const field = $("voice-samples");
    if (field) field.value = "";
    persist({ voiceSamples: "" });
  } else if (id === "btn-gpt-web") sendWeb(false);
  else if (id === "btn-gpt-to-grok") sendWeb(true);
  else if (id === "btn-save-pasted-prompt") savePastedPrompt($("gpt-prompt-paste")?.value);
  else if (id === "btn-capture-gpt-reply") captureGptReply();
  else if (id === "preview-writer") previewWriter();
  else if (id === "copy-input") copyText($("inspect-json")?.value, "Đã sao chép.");
  else if (id === "btn-watched") markWatched();
  else if (id === "btn-studio-log-clear") {
    const log = $("studio-log");
    if (log) log.value = "";
  }
}

function onPromptChange(event) {
  const id = event.target?.id;
  if (id === "gen-sku") {
    syncSkuPrice();
    const v = event.target?.value;
    if (v && v !== "page") {
      state.selectedSkuIndex = v;
      const skuSel = document.getElementById("select-sku");
      if (skuSel) skuSel.value = v;
      applySkuIdentityPhotos(v);
    }
  }
  if (id === "gen-price") {
    persist({ priceMode: event.target.value || "soft_price" });
    renderPricePreview();
  }
  if (id === "gen-character-pick" && !fillingCharacters) {
    const project = state.currentProject;
    if (!project?.productId) return;
    sendBg({
      type: "ASSIGN_CHARACTER",
      productId: project.productId,
      characterId: event.target.value || null,
    }).then((res) => {
      if (res?.project) {
        state.currentProject = res.project;
        charKey = "";
        notifyStateChange();
      }
    });
  }
  if (id === "gpt-model-prompt") persist({ openaiModel: event.target.value.trim() || "gpt-6.2-sol" });
  if (id === "writer-photos") persist({ writerPhotos: !!event.target.checked });
  if (id === "inspect-part" && inspected) inspectRequest(inspected, "Xem trước");
}

function onPromptInput(event) {
  const id = event.target?.id;
  if (id === "draft-text" && voiceDraft) {
    voiceDraft.edits[voiceDraft.choice] = event.target.value;
    updateDraftMeter();
  }
  if (id === "voice-script") updateVoiceCheck();
  if (id === "voice-style") persist({ voiceStyle: event.target.value });
  if (id === "voice-samples") persist({ voiceSamples: event.target.value });
  if (id === "video-environment") persist({ environment: event.target.value.trim() });
  if (id === "video-outfit") persist({ outfit: event.target.value.trim() });
  if (id === "gpt-key-prompt") {
    const key = event.target.value.trim();
    persist({ openaiApiKey: key });
    const settingsKey = $("input-openai-key");
    if (settingsKey && document.activeElement !== settingsKey) settingsKey.value = key;
  }
  if (id === "master-prompt") notifyStateChange();
}

async function previewWriter() {
  const status = $("inspect-status");
  if (status) status.textContent = "Đang đọc dữ liệu dự án…";
  try {
    const result = await sendBg({ ...collectSettings(), type: "PREVIEW_NARRATION" });
    if (!result?.ok) throw new Error(result?.error || "Không đọc được dữ liệu.");
    inspectRequest(result.writer, "Xem trước lượt viết thoại");
  } catch (error) {
    if (status) status.textContent = error.message;
  }
}

async function captureGptReply() {
  const clicked = await sendBg({ type: "CLICK_CHATGPT_COPY" });
  const raw = String(clicked?.text || "").trim();
  if (!raw) {
    setBanner(clicked?.error || "Chưa lấy được nội dung. Hãy Sao chép trên ChatGPT rồi dán vào ô.", "warning");
    return;
  }
  const paste = $("gpt-prompt-paste");
  if (paste) paste.value = raw;
  await savePastedPrompt(raw);
}

async function markWatched() {
  const project = state.currentProject;
  if (!project?.productId) return;
  const res = await sendBg({ type: "MARK_WATCHED", productId: project.productId });
  if (!res?.ok) {
    setBanner(res?.error || "Không xác nhận được.", "error");
    return;
  }
  if (res.project) state.currentProject = res.project;
  shownToken = "";
  notifyStateChange();
  setBanner("Đã đánh dấu sau khi xem video.", "success");
}

function applyStored(data) {
  if (!data) return;
  if (data.videoDuration === 15 || data.videoDuration === 30) genDuration = data.videoDuration;
  if (data.videoStyle === "hands" || data.videoStyle === "hybrid") videoStyle = data.videoStyle;
  if (data.priceHookStyle) priceHookStyle = priceHookStyleFor(data.priceHookStyle);
  const price = $("gen-price");
  if (price && data.priceMode) price.value = data.priceMode;
  const voice = $("voice-style");
  if (voice && !voice.value && data.voiceStyle) voice.value = data.voiceStyle;
  const samples = $("voice-samples");
  if (samples && !samples.value && data.voiceSamples) samples.value = data.voiceSamples;
  const env = $("video-environment");
  if (env && !env.value && data.environment) env.value = data.environment;
  const outfit = $("video-outfit");
  if (outfit && !outfit.value && data.outfit) outfit.value = data.outfit;
  const photos = $("writer-photos");
  if (photos && data.writerPhotos === false) photos.checked = false;
  const key = $("gpt-key-prompt");
  if (key && !key.value) key.value = data.openaiApiKey || state.settings.openaiApiKey || "";
  const model = $("gpt-model-prompt");
  if (model) model.value = data.openaiModel || state.settings.openaiModel || "gpt-6.2-sol";
  const projectUrl = $("chatgpt-project-url");
  if (projectUrl && !projectUrl.value) projectUrl.value = data.chatgptProjectUrl || state.settings.chatgptProjectUrl || "";
  renderChannel(data.promptChannel === "web" ? "web" : "api");
  syncDurationChrome();
  syncStyleUi();
  syncHooks();
}

export function initPromptPanel() {
  const root = $("panel-prompt");
  if (!root) return;
  root.addEventListener("click", onPromptClick);
  root.addEventListener("change", onPromptChange);
  root.addEventListener("input", onPromptInput);
  onStateChange(() => {
    renderProduct();
    revealSavedPack();
  });
  chrome.storage?.local?.get([
    "openaiApiKey", "openaiModel", "voiceStyle", "voiceSamples", "videoDuration", "videoStyle",
    "priceMode", "priceHookStyle", "environment", "outfit", "writerPhotos", "chatgptProjectUrl", "promptChannel",
  ], applyStored);
  syncDurationChrome();
  syncStyleUi();
  syncHooks();
  renderChannel("api");
}
