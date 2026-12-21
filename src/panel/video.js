/**
 * Step 4: Grok / Muse pre-flight checklist, exact image preview, send & status monitoring.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, currentMasterPromptText, activeCharacter, notifyStateChange, onStateChange } from "./state.js";
import { grokFreshChatUrl } from "../core/grok-chat.js";
import { extractCharacterPhotos } from "../core/character-photos.js";
import { splitPromptIntoTwoScenes, splitPromptIntoThreeScenes } from "../core/split-scenes.js";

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

// v3.2.0: send one split 15s part (Cảnh 1 / Cảnh 2) to Grok with the same product + character photos.
async function sendSplitSceneToGrok(part, btnId) {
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
  const split = splitPromptIntoTwoScenes(masterPrompt);
  const scenePrompt = part === 2 ? split.scene2 : split.scene1;
  if (!split.ok || !scenePrompt) {
    setBanner("Chưa tách được 2 cảnh từ Master Prompt (cần VIDEO STORY có ít nhất 2 cảnh).", "warning");
    return;
  }
  const characterDataUrls = extractCharacterPhotos(activeCharacter());
  const btn = $(btnId);
  if (btn) btn.disabled = true;
  setBanner(`Đang gửi Cảnh ${part} (15s, 1 cú máy liên tục) sang Grok với ${selectedImages.length} ảnh SP${characterDataUrls.length ? ` + ${characterDataUrls.length} ảnh NV` : ""}...`, "info");
  try {
    const res = await sendBg({
      type: "PREPARE_GROK",
      productId: p.productId,
      fetchId: p.fetchId,
      masterPrompt,
      promptOverride: scenePrompt,
      singleShot: true,
      scenePart: part,
      duration: 15,
      caption: $("textarea-caption")?.value?.trim() || "",
      sourceImageUrls: selectedImages,
      characterDataUrls,
      format: $("select-format")?.value || "auto",
      manual: true,
    });
    if (!res?.ok) {
      setBanner(res?.error || `Không gửi được Cảnh ${part} sang Grok.`, "error");
      showGrokResult(`Không thể gửi Cảnh ${part}`, res?.error || "Lỗi không xác định.", "error");
      return;
    }
    const sent = !!res.fill?.sent;
    const tone = sent ? "success" : (res.warning || res.fill?.error ? "warning" : "info");
    setBanner(res.message || `Đã xử lý Cảnh ${part}.`, tone);
    showGrokResult(sent ? `Đã gửi Cảnh ${part} (15s) vào Grok / Muse` : `Cần kiểm tra Cảnh ${part} trên tab Grok`, res.message || "", tone);
  } finally {
    if (btn) btn.disabled = false;
  }
}


// v3.3.0: send one 10s part of the 3 × 10s sales split. Cảnh 2 (hands-only close-up) sends product photos only.
async function sendTenSecondSceneToGrok(part, btnId) {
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
  const auto = $("select-duration")?.value === "auto-split3";
  const split = splitPromptIntoThreeScenes(masterPrompt, { autoDuration: auto });
  const meta = split.sceneMeta?.[part - 1] || { includeCharacterPhotos: part !== 2 };
  const scenePrompt = split.scenes?.[part - 1] || "";
  if (!split.ok || !scenePrompt) {
    setBanner("Chưa tách được 3 cảnh từ Master Prompt (cần VIDEO STORY có lời thoại).", "warning");
    return;
  }
  const includeCharacterPhotos = meta.includeCharacterPhotos !== false;
  const characterDataUrls = includeCharacterPhotos ? extractCharacterPhotos(activeCharacter()) : [];
  const btn = $(btnId);
  if (btn) btn.disabled = true;
  const sceneSecs = meta.durationSec || split.stats?.sceneDurations?.[part - 1] || 10;
  setBanner(`Đang gửi Cảnh ${part} (${sceneSecs}s, 1 cú máy liên tục) sang Grok với ${selectedImages.length} ảnh SP${characterDataUrls.length ? ` + ${characterDataUrls.length} ảnh NV` : includeCharacterPhotos ? "" : " (không gửi ảnh nhân vật)"}...`, "info");
  try {
    const res = await sendBg({
      type: "PREPARE_GROK",
      productId: p.productId,
      fetchId: p.fetchId,
      masterPrompt,
      promptOverride: scenePrompt,
      singleShot: true,
      scenePart: part,
      sceneCount: 3,
      sceneDuration: sceneSecs,
      duration: 15,
      includeCharacterPhotos,
      skipCharacterPhotos: !includeCharacterPhotos,
      caption: $("textarea-caption")?.value?.trim() || "",
      sourceImageUrls: selectedImages,
      characterDataUrls,
      format: $("select-format")?.value || "auto",
      manual: true,
    });
    if (!res?.ok) {
      setBanner(res?.error || `Không gửi được Cảnh ${part} sang Grok.`, "error");
      showGrokResult(`Không thể gửi Cảnh ${part}`, res?.error || "Lỗi không xác định.", "error");
      return;
    }
    const sent = !!res.fill?.sent;
    const tone = sent ? "success" : (res.warning || res.fill?.error ? "warning" : "info");
    setBanner(res.message || `Đã xử lý Cảnh ${part}.`, tone);
    showGrokResult(sent ? `Đã gửi Cảnh ${part} (${sceneSecs}s) vào Grok / Muse` : `Cần kiểm tra Cảnh ${part} trên tab Grok`, res.message || "", tone);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// v3.4.0: label the 3-scene send buttons with each scene's seconds (auto mode computes them).
export function refreshTenSecondSendLabels() {
  const auto = $("select-duration")?.value === "auto-split3";
  const masterPrompt = currentMasterPromptText();
  const split = masterPrompt ? splitPromptIntoThreeScenes(masterPrompt, { autoDuration: auto }) : null;
  const d = split?.ok ? (split.stats.sceneDurations || [10, 10, 10]) : [10, 10, 10];
  const roles = ["Hook", "Cận SP", "CTA"];
  for (let i = 1; i <= 3; i += 1) {
    const b = $("btn-send-grok-scene" + i + "-10s");
    if (b) b.textContent = `Gửi Cảnh ${i} (${d[i - 1]}s · ${roles[i - 1]}) → Grok`;
  }
  const note = $("grok-split3-send-note");
  if (note) {
    note.textContent = auto
      ? `Chế độ tự tính giây theo thoại: Cảnh 1 nhân vật mở hook, Cảnh 2 cận sản phẩm (chỉ gửi ảnh SP), Cảnh 3 nhân vật chốt CTA. Tổng ${d[0] + d[1] + d[2]}s (${d.join("s + ")}s).`
      : "Chế độ 3 cảnh × 10s: Cảnh 1 nhân vật mở hook, Cảnh 2 cận sản phẩm (chỉ gửi ảnh SP), Cảnh 3 nhân vật chốt CTA.";
  }
}

export function initSplitSceneSendButtons() {
  $("btn-send-grok-scene1")?.addEventListener("click", () => sendSplitSceneToGrok(1, "btn-send-grok-scene1"));
  $("btn-send-grok-scene2")?.addEventListener("click", () => sendSplitSceneToGrok(2, "btn-send-grok-scene2"));
  $("btn-send-grok-scene1-10s")?.addEventListener("click", () => sendTenSecondSceneToGrok(1, "btn-send-grok-scene1-10s"));
  $("btn-send-grok-scene2-10s")?.addEventListener("click", () => sendTenSecondSceneToGrok(2, "btn-send-grok-scene2-10s"));
  $("btn-send-grok-scene3-10s")?.addEventListener("click", () => sendTenSecondSceneToGrok(3, "btn-send-grok-scene3-10s"));
}
