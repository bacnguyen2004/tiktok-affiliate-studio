/**
 * Step 4: Grok / Muse pre-flight checklist, exact image preview, send & status monitoring.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, currentMasterPromptText, activeCharacter, notifyStateChange, onStateChange } from "./state.js";
import { grokFreshChatUrl } from "../core/grok-chat.js";
import { extractCharacterPhotos } from "../core/character-photos.js";

function renderVideoPanel() {
  const p = state.currentProject;
  const strip = $("grok-image-strip");
  const badge = $("video-state-badge");

  if (badge) {
    if (!p) {
      badge.textContent = "Chưa có SP";
      badge.className = "chip";
    } else if (p.status === "VIDEO_READY") {
      badge.textContent = "Video đã xong";
      badge.className = "chip chip-success";
    } else if (p.status === "GROK_PREPARED") {
      badge.textContent = "Đã gửi Grok";
      badge.className = "chip chip-accent";
    } else {
      badge.textContent = "Chưa gửi";
      badge.className = "chip";
    }
  }

  if (strip) {
    const imgs = p?.selectedImages || [];
    const char = activeCharacter();
    const charImgs = extractCharacterPhotos(char);
    if (!imgs.length && !charImgs.length) {
      strip.innerHTML = '<span class="muted-xs">Chưa có ảnh nào được chọn. Quay lại Bước 2 để chọn ảnh.</span>';
    } else {
      const prodHtml = imgs.map((u, i) => `<img src="${esc(u)}" alt="SP ${i + 1}" title="Ảnh sản phẩm ${i + 1}" />`).join("");
      const charHtml = charImgs.map((u, i) => `<img src="${esc(u)}" alt="NV ${i + 1}" title="Ảnh nhân vật ${i + 1}" style="border-color:#3b82f6" />`).join("");
      strip.innerHTML = prodHtml + charHtml;
    }
  }
}

function showGrokResult(title, detail, tone = "info") {
  const box = $("grok-result-box");
  const t = $("grok-result-title");
  const d = $("grok-result-detail");
  if (!box || !t || !d) return;
  t.textContent = title;
  d.textContent = detail;
  box.className = `alert-box ${tone} space-top`;
}

export function initVideoPanel() {
  onStateChange(() => {
    renderVideoPanel();
  });

  $("btn-send-grok")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) {
      setBanner("Chọn sản phẩm ở Bước 1 trước.", "warning");
      return;
    }
    const selectedImages = p.selectedImages || [];
    if (!selectedImages.length) {
      setBanner("Chưa có ảnh sản phẩm nào được chọn. Hãy chọn ít nhất 1 ảnh ở Bước 2.", "warning");
      return;
    }
    const masterPrompt = currentMasterPromptText();
    if (!masterPrompt) {
      setBanner("Chưa có Master Prompt V7. Hãy tạo hoặc dán prompt ở Bước 3 trước.", "warning");
      return;
    }

    const char = activeCharacter();
    const characterDataUrls = extractCharacterPhotos(char);
    const btn = $("btn-send-grok");
    if (btn) btn.disabled = true;
    setBanner(`Đang đóng gói ${selectedImages.length} ảnh SP${characterDataUrls.length ? ` + ${characterDataUrls.length} ảnh NV` : ""} và đưa sang Grok / Muse...`, "info");

    try {
      const res = await sendBg({
        type: "PREPARE_GROK",
        productId: p.productId,
        fetchId: p.fetchId,
        masterPrompt,
        caption: $("textarea-caption")?.value?.trim() || "",
        sourceImageUrls: selectedImages,
        characterDataUrls,
        format: $("select-format")?.value || "auto",
        manual: true,
      });

      if (!res?.ok) {
        setBanner(res?.error || "Không đưa được sang Grok.", "error");
        showGrokResult("Không thể gửi Grok", res?.error || "Lỗi không xác định.", "error");
        return;
      }

      const sent = !!res.fill?.sent;
      const tone = sent ? "success" : (res.warning || res.fill?.error ? "warning" : "info");
      setBanner(res.message || "Đã xử lý yêu cầu Grok.", tone);
      showGrokResult(
        sent ? "Đã gửi vào Grok / Muse" : "Cần kiểm tra trên tab Grok",
        res.message || "",
        tone,
      );

      const updated = await sendBg({ type: "GET_PROJECT", productId: p.productId });
      if (updated?.ok && updated.project) state.currentProject = updated.project;
      notifyStateChange();
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("btn-open-grok-tab")?.addEventListener("click", () => {
    const url = grokFreshChatUrl(state.settings.grokTargetUrl) || "https://grok.com/";
    chrome.tabs.create({ url });
  });

  $("btn-mark-video-done")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) return;
    const res = await sendBg({ type: "MARK_WATCHED", productId: p.productId });
    if (res?.ok) {
      const updated = await sendBg({ type: "GET_PROJECT", productId: p.productId });
      if (updated?.ok && updated.project) state.currentProject = updated.project;
      notifyStateChange();
      showToast("Đã đánh dấu Video hoàn tất.", "success");
    }
  });
}
