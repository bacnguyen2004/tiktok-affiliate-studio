/**
 * Step 3: Master Prompt V7 generation (OpenAI API, ChatGPT Web, manual/clipboard paste with V7 validation).
 */

import { $, setBanner, showToast } from "./dom.js";
import { state, sendBg, switchTab, notifyStateChange, onStateChange, activeCharacter } from "./state.js";
import { extractCharacterPhotos } from "../core/character-photos.js";
import { inspectClipboardPrompt } from "../core/clipboard-prompt.js";
import { splitPromptIntoTwoScenes } from "../core/split-scenes.js";

/** v3.2.0: "30-split" generates a normal 30s prompt and shows the 2 × 15s split view. */
export function selectedDurationSeconds() {
  const v = $("select-duration")?.value;
  if (v === "15") return 15;
  return 30;
}
export function splitModeSelected() {
  return $("select-duration")?.value === "30-split";
}

let lastSplit = { ok: false, scene1: "", scene2: "", stats: null };
export function currentSplitScenes() {
  return lastSplit;
}

export function refreshSplitScenes() {
  const text = $("textarea-master-prompt")?.value?.trim() || "";
  const r = text ? splitPromptIntoTwoScenes(text) : { ok: false, scene1: "", scene2: "", stats: null, reason: "empty" };
  lastSplit = r;
  const t1 = $("textarea-scene1");
  const t2 = $("textarea-scene2");
  if (t1) t1.value = r.ok ? r.scene1 : "";
  if (t2) t2.value = r.ok ? r.scene2 : "";
  const b1 = $("split-scene1-badge");
  const b2 = $("split-scene2-badge");
  const badge = $("split-scenes-badge");
  const note = $("split-scenes-note");
  if (r.ok) {
    const s1 = r.stats.scene1Syllables;
    const s2 = r.stats.scene2Syllables;
    if (b1) { b1.textContent = `~${s1} tiếng`; b1.className = s1 > 58 ? "chip chip-warn" : "chip chip-success"; }
    if (b2) { b2.textContent = `~${s2} tiếng`; b2.className = s2 > 58 ? "chip chip-warn" : "chip chip-success"; }
    if (badge) { badge.textContent = `Tổng ~${r.stats.totalSyllables} tiếng`; badge.className = "chip chip-accent"; }
    if (note) {
      const heavy = Math.max(s1, s2) > 58;
      note.textContent = heavy
        ? `Kịch bản khá dài cho 15 giây mỗi cảnh (Cảnh ${s1 >= s2 ? 1 : 2} ~${Math.max(s1, s2)} tiếng). Nên rút gọn lời thoại còn khoảng 90–105 tiếng cho cả 30 giây để Grok đọc kịp.`
        : "Mỗi cảnh là 1 cú máy liên tục 15 giây, không cắt cảnh — ghép Cảnh 1 + Cảnh 2 thành video 30 giây.";
    }
  } else {
    if (b1) { b1.textContent = "0 tiếng"; b1.className = "chip"; }
    if (b2) { b2.textContent = "0 tiếng"; b2.className = "chip"; }
    if (badge) {
      badge.textContent = !text ? "Chưa có prompt" : "Cần prompt có từ 2 cảnh trở lên";
      badge.className = "chip";
    }
  }
  return r;
}

async function copyScene(part) {
  const r = refreshSplitScenes();
  const text = part === 2 ? r.scene2 : r.scene1;
  if (!r.ok || !text) {
    showToast("Chưa tách được cảnh từ Master Prompt.", "warning");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Đã sao chép Cảnh ${part} (15s)!`, "success");
  } catch {
    const ta = $(part === 2 ? "textarea-scene2" : "textarea-scene1");
    ta?.focus();
    ta?.select();
    setBanner("Không sao chép được tự động. Hãy nhấn Ctrl+C để sao chép.", "warning");
  }
}


function renderPromptFields() {
  const p = state.currentProject;
  const taPrompt = $("textarea-master-prompt");
  const taCaption = $("textarea-caption");
  const badge = $("prompt-source-badge");
  const draft = p?.prompts?.localDraft || p?.prompts?.videos?.[0] || null;

  if (taPrompt && document.activeElement !== taPrompt) {
    taPrompt.value = draft?.masterPrompt || p?.prompts?.masterPrompt || "";
  }
  if (taCaption && document.activeElement !== taCaption) {
    taCaption.value = draft?.caption || p?.prompts?.pack?.caption || "";
  }
  if (badge) {
    const src = draft?.source || (p?.prompts?.pack ? "api" : "");
    const labels = {
      chatgpt_web: "ChatGPT Web",
      api: "OpenAI API",
      panel: "Chỉnh tay",
      saved_prompt: "Prompt đã lưu",
      clipboard: "Clipboard",
    };
    badge.textContent = labels[src] || (taPrompt?.value?.trim() ? "Đã có Prompt" : "Chưa có");
    badge.className = taPrompt?.value?.trim() ? "chip chip-success" : "chip";
  }
}

function promptCharacterPayload() {
  const c = activeCharacter();
  if (!c) return null;
  return { name: c.name || "", lock: c.lock || c.characterLock || "", images: extractCharacterPhotos(c) };
}

function promptDirectionOptions() {
  return {
    duration: $("select-duration")?.value ? selectedDurationSeconds() : (Number(state.settings.videoDuration) === 15 ? 15 : 30),
    format: $("select-format")?.value || state.settings.videoStyle || "auto",
    priceMode: $("select-price-mode")?.value || state.settings.priceMode || "auto",
    environment: $("input-environment")?.value?.trim() || state.settings.environment || "",
    skuIndex: state.selectedSkuIndex,
    confirmedSkuPrice: state.confirmedSkuPrice,
  };
}

function showClipboardPreview(text, reason) {
  state.pendingClipboardText = text;
  const box = $("clipboard-preview-box");
  const reasonEl = $("clipboard-preview-reason");
  const preEl = $("clipboard-preview-text");
  if (reasonEl) reasonEl.textContent = reason;
  if (preEl) preEl.textContent = text.slice(0, 600) + (text.length > 600 ? "\n..." : "");
  box?.classList.remove("hidden");
}

function hideClipboardPreview() {
  state.pendingClipboardText = "";
  $("clipboard-preview-box")?.classList.add("hidden");
}

async function saveMasterPrompt(masterPrompt, source = "panel") {
  const p = state.currentProject;
  if (!p?.productId) {
    setBanner("Chọn sản phẩm ở Bước 1 trước khi lưu prompt.", "warning");
    return false;
  }
  const text = String(masterPrompt || "").trim();
  if (!text) {
    setBanner("Master Prompt đang trống.", "warning");
    return false;
  }
  const duration = selectedDurationSeconds();
  const caption = $("textarea-caption")?.value?.trim() || "";
  const res = await sendBg({
    type: "SAVE_MASTER_PROMPT",
    productId: p.productId,
    masterPrompt: text,
    caption,
    duration,
    source,
  });
  if (!res?.ok) {
    setBanner(res?.error || "Không lưu được Master Prompt.", "error");
    return false;
  }
  if (res.project) state.currentProject = res.project;
  else {
    state.currentProject = {
      ...p,
      status: "PROMPT_READY",
      prompts: {
        ...(p.prompts || {}),
        localDraft: { masterPrompt: text, caption, duration, source },
      },
    };
  }
  notifyStateChange();
  showToast("Đã lưu Master Prompt V7.", "success");
  return true;
}

export function initPromptPanel() {
  onStateChange(() => {
    renderPromptFields();
    refreshSplitScenes();
  });

  $("textarea-master-prompt")?.addEventListener("input", () => {
    notifyStateChange();
    refreshSplitScenes();
  });

  $("select-duration")?.addEventListener("change", () => {
    const split = splitModeSelected();
    try { chrome.storage?.local?.set({ splitScenesMode: split }); } catch { /* ignore */ }
    const box = $("split-scenes-box");
    if (split && box) box.open = true;
    refreshSplitScenes();
  });
  try {
    chrome.storage?.local?.get(["splitScenesMode"], (stored) => {
      const sel = $("select-duration");
      if (stored?.splitScenesMode && sel && sel.value === "30") sel.value = "30-split";
    });
  } catch { /* ignore */ }

  $("btn-copy-scene1")?.addEventListener("click", () => copyScene(1));
  $("btn-copy-scene2")?.addEventListener("click", () => copyScene(2));
  refreshSplitScenes();

  $("btn-gen-api")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) {
      setBanner("Chọn sản phẩm ở Bước 1 trước khi tạo prompt.", "warning");
      return;
    }
    const btn = $("btn-gen-api");
    if (btn) btn.disabled = true;
    setBanner("Đang gọi OpenAI API tạo kịch bản & Master Prompt V7...", "info");
    try {
      const opts = promptDirectionOptions();
      const res = await sendBg({
        type: "GENERATE_PACK",
        productId: p.productId,
        fetchId: p.fetchId,
        urls: p.selectedImages || [],
        model: state.settings.openaiModel,
        sendImages: state.settings.sendImagesApi,
        ...opts,
        character: promptCharacterPayload(),
      });
      if (!res?.ok) {
        setBanner(res?.error || "OpenAI API không tạo được prompt.", "error");
        return;
      }
      const taPrompt = $("textarea-master-prompt");
      const taCaption = $("textarea-caption");
      if (taPrompt && res.masterPrompt) taPrompt.value = res.masterPrompt;
      if (taCaption && res.caption) taCaption.value = res.caption;
      const usageEl = $("api-usage-line");
      if (usageEl) {
        const imgs = res.imagesSent ?? res.productImageCount ?? 0;
        const usd = res.usage?.usd != null ? ` · ~$${Number(res.usage.usd).toFixed(4)}` : "";
        usageEl.textContent = `Model: ${res.model || state.settings.openaiModel} · Ảnh gửi API: ${imgs}${usd}`;
        usageEl.classList.remove("hidden");
      }
      const updated = await sendBg({ type: "GET_PROJECT", productId: p.productId });
      if (updated?.ok && updated.project) state.currentProject = updated.project;
      notifyStateChange();
      const hasWarn = Array.isArray(res.warnings) && res.warnings.length > 0;
      setBanner(
        hasWarn ? `Đã tạo Master Prompt V7 (Lưu ý: ${res.warnings[0]})` : "Đã tạo Master Prompt V7 bằng OpenAI API!",
        hasWarn ? "warning" : "success",
      );
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("btn-gen-chatgpt-web")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) {
      setBanner("Chọn sản phẩm ở Bước 1 trước.", "warning");
      return;
    }
    const btn = $("btn-gen-chatgpt-web");
    if (btn) btn.disabled = true;
    setBanner("Đang mở tab ChatGPT Web và điền yêu cầu + ảnh sản phẩm...", "info");
    try {
      const opts = promptDirectionOptions();
      const res = await sendBg({
        type: "PREPARE_GPT_WEB",
        productId: p.productId,
        urls: p.selectedImages || [],
        ...opts,
        character: promptCharacterPayload(),
      });
      if (!res?.ok) {
        setBanner(res?.error || "Không điền được sang ChatGPT Web.", "error");
        return;
      }
      setBanner(res.message || "Đã điền yêu cầu sang ChatGPT Web. Đợi trả lời xong rồi bấm «Lấy từ tab GPT».", res.warning ? "warning" : "success");
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("btn-pull-chatgpt")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) {
      setBanner("Chọn sản phẩm ở Bước 1 trước.", "warning");
      return;
    }
    setBanner("Đang đọc câu trả lời mới nhất từ tab ChatGPT...", "info");
    const clicked = await sendBg({ type: "CLICK_CHATGPT_COPY" });
    const raw = String(clicked?.text || "").trim();
    if (!raw) {
      setBanner(clicked?.error || "Chưa lấy được nội dung từ tab ChatGPT. Hãy sao chép câu trả lời rồi dùng nút «Dán Clipboard».", "warning");
      return;
    }
    const check = inspectClipboardPrompt(raw);
    if (!check.ok) {
      showClipboardPreview(raw, check.reason);
      setBanner("Nội dung từ tab ChatGPT chưa đủ cấu trúc V7 — xem trước trước khi quyết định lưu.", "warning");
      return;
    }
    const ta = $("textarea-master-prompt");
    if (ta) ta.value = raw;
    await saveMasterPrompt(raw, "chatgpt_web");
    setBanner("Đã lấy và lưu Master Prompt V7 từ ChatGPT Web!", "success");
  });

  $("btn-paste-clipboard")?.addEventListener("click", async () => {
    let clip = "";
    try {
      clip = await navigator.clipboard.readText();
    } catch {
      setBanner("Trình duyệt chặn đọc Clipboard tự động. Hãy dán trực tiếp (Ctrl+V) vào ô Master Prompt rồi bấm Lưu.", "warning");
      return;
    }
    const check = inspectClipboardPrompt(clip);
    if (!check.ok) {
      showClipboardPreview(clip, check.reason);
      setBanner("Nội dung Clipboard chưa khớp cấu trúc Master Prompt V7. Xem trước bên dưới.", "warning");
      return;
    }
    hideClipboardPreview();
    const ta = $("textarea-master-prompt");
    if (ta) ta.value = clip.trim();
    await saveMasterPrompt(clip.trim(), "clipboard");
  });

  $("btn-clipboard-force")?.addEventListener("click", async () => {
    const text = state.pendingClipboardText;
    hideClipboardPreview();
    if (!text) return;
    const ta = $("textarea-master-prompt");
    if (ta) ta.value = text.trim();
    await saveMasterPrompt(text.trim(), "clipboard");
  });

  $("btn-clipboard-dismiss")?.addEventListener("click", () => hideClipboardPreview());

  $("btn-copy-prompt")?.addEventListener("click", async () => {
    const text = $("textarea-master-prompt")?.value?.trim() || "";
    if (!text) {
      showToast("Chưa có prompt để sao chép.", "warning");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast("Đã sao chép Master Prompt!", "success");
    } catch {
      setBanner("Không sao chép được tự động. Hãy bôi đen ô prompt và nhấn Ctrl+C.", "warning");
    }
  });

  $("btn-save-prompt")?.addEventListener("click", async () => {
    const text = $("textarea-master-prompt")?.value?.trim() || "";
    const ok = await saveMasterPrompt(text, "panel");
    if (ok) switchTab("video");
  });

  $("btn-next-video")?.addEventListener("click", () => switchTab("video"));
}
