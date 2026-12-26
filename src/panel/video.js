/**
 * Step 4: Grok / Muse pre-flight checklist, exact image preview, send & status monitoring.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, currentMasterPromptText, activeCharacter, notifyStateChange, onStateChange, currentDirectorPlan } from "./state.js";
import { grokFreshChatUrl } from "../core/grok-chat.js";
import { extractCharacterPhotos } from "../core/character-photos.js";
import { pickGrokProductUrls } from "../core/image-filter.js";
import { splitPromptIntoTwoScenes, splitPromptIntoThreeScenes } from "../core/split-scenes.js";
import { buildGrokProductPrompt } from "../core/grok-product.js";
import { directorPlanStats } from "../core/director-scenes.js";

function grokImages(p = state.currentProject) {
  const skuIndex = state.selectedSkuIndex !== "" && state.selectedSkuIndex != null
    ? state.selectedSkuIndex
    : p?.selectedSkuIndex;
  return pickGrokProductUrls(p, p?.selectedImages || [], skuIndex);
}

function isStudioMaster(text) {
  const body = String(text || "").trim();
  return /^(?:VIDEO OBJECTIVE\b|Create (?:a|one) complete \d+)/i.test(body)
    || /PRODUCT IDENTITY LOCK/i.test(body);
}

function currentCaption() {
  return $("caption-out")?.value?.trim() || "";
}

function fullVideoRequest() {
  const p = state.currentProject;
  const characterDataUrls = ["hands", "product", "pov"].includes(state.settings.videoStyle)
    ? [] : extractCharacterPhotos(activeCharacter());
  const raw = currentMasterPromptText();
  if (isStudioMaster(raw)) return { prompt: raw, characterDataUrls, verbatim: true };
  const variant = p?.product?.skus?.[state.selectedSkuIndex]?.name || p?.prompts?.localDraft?.selectedSkuName;
  const prompt = buildGrokProductPrompt(raw, {
    productName: p?.product?.title,
    variant,
    hasCharacter: characterDataUrls.length > 0,
    environment: p?.directorEnvironment || state.settings.environment,
  });
  return { prompt, characterDataUrls, verbatim: false };
}

function renderVideoPanel() {
  const { prompt, characterDataUrls } = fullVideoRequest();
  $("grok-full-text").value = prompt || "";
  $("grok-full-preview").classList.toggle("hidden", !prompt);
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
    const imgs = grokImages(p);
    const charImgs = characterDataUrls;
    if (!imgs.length && !charImgs.length) {
      strip.innerHTML = '<span class="muted-xs">Chưa có ảnh nào được chọn. Quay lại Bước 2 để chọn ảnh.</span>';
    } else {
      const prodHtml = imgs.map((u, i) => `<img src="${esc(u)}" alt="SP ${i + 1}" title="Ảnh sản phẩm ${i + 1}" />`).join("");
      const charHtml = charImgs.map((u, i) => `<img src="${esc(u)}" alt="NV ${i + 1}" title="Ảnh nhân vật ${i + 1}" style="border-color:#3b82f6" />`).join("");
      const skipped = Math.max(0, (p.selectedImages || []).filter(Boolean).length - imgs.length);
      const usingSku = (p?.product?.skus || []).some((s) => s?.image);
      const note = imgs.length
        ? '<span class="muted-xs">Gửi ' + imgs.length + (usingSku ? ' ảnh phân loại (ô Kích thước)' : ' ảnh SP') + (skipped ? ' (đã bỏ ' + skipped + ' ảnh lệch SKU)' : usingSku ? '' : ' đã chọn') + ' sang Grok.</span>'
        : "";
      strip.innerHTML = prodHtml + charHtml + note;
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
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || (message.type !== "GROK_VIDEO_READY" && message.type !== "GROK_VIDEO_STATUS")) return;
    const current = state.currentProject;
    if (!current || message.productId !== current.productId) return;
    if (message.ok) {
      current.status = "VIDEO_READY";
      const listed = state.projects?.find((item) => item.productId === message.productId);
      if (listed) listed.status = "VIDEO_READY";
      notifyStateChange();
      showGrokResult("Video Grok đã xong", message.detail || "Đã thấy video trên Grok.", "success");
      showToast("Video Grok đã xong.", "success");
      return;
    }
    if (!message.detail || current.status === "VIDEO_READY") return;
    const badge = $("video-state-badge");
    if (badge) {
      badge.textContent = "Đang tạo video";
      badge.className = "chip chip-accent";
    }
    showGrokResult("Grok đang tạo video", message.detail, "info");
  });

  onStateChange(() => {
    refreshDirectorSendBar();
    renderVideoPanel();
  });

  $("btn-copy-grok-full").addEventListener("click", async () => {
    const field = $("grok-full-text");
    try {
      await navigator.clipboard.writeText(field.value);
      showToast("Đã sao chép prompt Grok.", "success");
    } catch {
      field.select();
      setBanner("Nhấn Ctrl+C để sao chép prompt đã chọn.", "warning");
    }
  });

  $("btn-send-grok")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) {
      setBanner("Chọn sản phẩm ở Bước 1 trước.", "warning");
      return;
    }
    const selectedImages = grokImages(p);
    if (!selectedImages.length) {
      setBanner("Chưa có ảnh sản phẩm nào được chọn. Hãy chọn ít nhất 1 ảnh ở Bước 2.", "warning");
      return;
    }
    const masterPrompt = currentMasterPromptText();
    if (!masterPrompt) {
      setBanner("Chưa có Master Prompt V7. Hãy tạo hoặc dán prompt ở Bước 3 trước.", "warning");
      return;
    }

    const { prompt, characterDataUrls } = fullVideoRequest();
    if (!prompt && masterPrompt.startsWith("GPT đạo diễn")) {
      setBanner("Thiếu dòng Audio hoặc số giây của clip. Kiểm tra lại kịch bản ở Bước 3.", "warning");
      return;
    }
    const btn = $("btn-send-grok");
    if (btn) btn.disabled = true;
    setBanner(`Đang đóng gói ${selectedImages.length} ảnh SP${characterDataUrls.length ? ` + ${characterDataUrls.length} ảnh NV` : ""} và đưa sang Grok / Muse...`, "info");

    try {
      const res = await sendBg({
        type: "PREPARE_GROK",
        productId: p.productId,
        fetchId: p.fetchId,
        masterPrompt,
        promptOverride: prompt || "",
        compactDirectorPrompt: !!prompt,
        skipCharacterPhotos: !characterDataUrls.length,
        caption: currentCaption(),
        sourceImageUrls: selectedImages,
        skuIndex: state.selectedSkuIndex !== "" && state.selectedSkuIndex != null ? state.selectedSkuIndex : p?.selectedSkuIndex,
        characterDataUrls,
        format: state.settings.videoStyle || "auto",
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
  const selectedImages = grokImages(p);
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
      caption: currentCaption(),
      sourceImageUrls: selectedImages,
      skuIndex: state.selectedSkuIndex !== "" && state.selectedSkuIndex != null ? state.selectedSkuIndex : p?.selectedSkuIndex,
      characterDataUrls,
      format: state.settings.videoStyle || "auto",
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
  const selectedImages = grokImages(p);
  if (!selectedImages.length) {
    setBanner("Chưa có ảnh sản phẩm nào được chọn. Hãy chọn ít nhất 1 ảnh ở Bước 2.", "warning");
    return;
  }
  const masterPrompt = currentMasterPromptText();
  if (!masterPrompt) {
    setBanner("Chưa có Master Prompt V7. Hãy tạo hoặc dán prompt ở Bước 3 trước.", "warning");
    return;
  }
  const auto = false; // v3.7.0: legacy 3-scene bars are hidden; kept for compatibility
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
      caption: currentCaption(),
      sourceImageUrls: selectedImages,
      skuIndex: state.selectedSkuIndex !== "" && state.selectedSkuIndex != null ? state.selectedSkuIndex : p?.selectedSkuIndex,
      characterDataUrls,
      format: state.settings.videoStyle || "auto",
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
  const auto = false; // v3.7.0: legacy 3-scene bars are hidden; kept for compatibility
  const masterPrompt = currentMasterPromptText();
  const split = masterPrompt ? splitPromptIntoThreeScenes(masterPrompt, { autoDuration: auto }) : null;
  const d = split?.ok ? (split.stats.sceneDurations || [10, 10, 10]) : [10, 10, 10];
  const roles = ["Hook", "Toàn SP", "CTA"];
  for (let i = 1; i <= 3; i += 1) {
    const b = $("btn-send-grok-scene" + i + "-10s");
    if (b) b.textContent = `Gửi Cảnh ${i} (${d[i - 1]}s · ${roles[i - 1]}) → Grok`;
  }
  const note = $("grok-split3-send-note");
  if (note) {
    note.textContent = auto
      ? `Chế độ tự tính giây theo thoại: Cảnh 1 nhân vật mở hook, Cảnh 2 toàn sản phẩm (chỉ gửi ảnh SP), Cảnh 3 nhân vật chốt CTA. Tổng ${d[0] + d[1] + d[2]}s (${d.join("s + ")}s).`
      : "Chế độ 3 cảnh × 10s: Cảnh 1 nhân vật mở hook, Cảnh 2 toàn sản phẩm (chỉ gửi ảnh SP), Cảnh 3 nhân vật chốt CTA.";
  }
}

export function initSplitSceneSendButtons() {
  $("btn-send-grok-scene1")?.addEventListener("click", () => sendSplitSceneToGrok(1, "btn-send-grok-scene1"));
  $("btn-send-grok-scene2")?.addEventListener("click", () => sendSplitSceneToGrok(2, "btn-send-grok-scene2"));
  $("btn-send-grok-scene1-10s")?.addEventListener("click", () => sendTenSecondSceneToGrok(1, "btn-send-grok-scene1-10s"));
  $("btn-send-grok-scene2-10s")?.addEventListener("click", () => sendTenSecondSceneToGrok(2, "btn-send-grok-scene2-10s"));
  $("btn-send-grok-scene3-10s")?.addEventListener("click", () => sendTenSecondSceneToGrok(3, "btn-send-grok-scene3-10s"));
}

// v3.5.0: GPT Director — dynamic N send buttons (2–4 scenes) with compact positive prompts.
// v3.7.0: GPT Director is the only Step 3/4 workflow (legacy mode selector removed).
function directorModeOn() {
  return true;
}

export function refreshDirectorSendBar() {
  const bar = $("grok-director-scene-bar");
  const note = $("grok-director-send-note");
  if (!bar) return;
  const on = directorModeOn();
  bar.classList.toggle("hidden", !on);
  note?.classList.toggle("hidden", !on);
  if (!on) return;
  for (const id of ["grok-split-send-bar", "grok-split-send-note", "grok-split3-send-bar", "grok-split3-send-note"]) $(id)?.classList.add("hidden");
  const plan = currentDirectorPlan();
  $("grok-individual-clips").classList.toggle("hidden", !plan.ok);
  bar.textContent = "";
  if (!plan.ok || !plan.scenes.length) {
    const empty = document.createElement("p");
    empty.className = "muted-xs";
    empty.textContent = "Chưa có clip đạo diễn. Tạo Prompt ở Bước 3 để GPT tự đạo diễn.";
    bar.appendChild(empty);
    return;
  }
  for (const sc of plan.scenes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary btn-sm director-send-btn";
    btn.dataset.scene = String(sc.index);
    const shots = Array.isArray(sc.shots) && sc.shots.length ? sc.shots.length : 1;
    const who = sc.includeCharacterPhotos ? "Nhân vật" : "chỉ ảnh SP";
    btn.textContent = "Gửi Clip " + sc.index + " (" + sc.durationSec + "s · " + shots + " góc · " + who + ") → Grok";
    btn.title = (sc.shots || []).map((sh) => (sh.timeLabel || sh.timeRange) + ": " + sh.actionVi).join(" → ");
    btn.addEventListener("click", () => sendDirectorSceneToGrok(sc.index, btn));
    bar.appendChild(btn);
  }
  if (note) {
    const st = directorPlanStats(plan.scenes);
    const secs = plan.scenes.map((sc) => sc.durationSec + "s");
    note.textContent = st.clipCount + " clip Grok · " + st.totalShots + " cảnh quay trong "
      + st.totalDurationSec + "s (" + secs.join(" + ") + "). Clip chỉ có sản phẩm không gửi ảnh nhân vật.";
  }
}

async function sendDirectorSceneToGrok(index, btn) {
  const p = state.currentProject;
  if (!p?.productId) {
    setBanner("Chọn sản phẩm ở Bước 1 trước.", "warning");
    return;
  }
  const selectedImages = grokImages(p);
  if (!selectedImages.length) {
    setBanner("Chưa có ảnh sản phẩm nào được chọn. Hãy chọn ít nhất 1 ảnh ở Bước 2.", "warning");
    return;
  }
  const plan = currentDirectorPlan();
  const scene = plan.scenes.find((sc) => sc.index === index);
  if (!scene?.grokPrompt) {
    setBanner("Chưa có prompt đạo diễn cho Clip " + index + ".", "warning");
    return;
  }
  const includeCharacterPhotos = scene.includeCharacterPhotos === true;
  const characterDataUrls = includeCharacterPhotos ? extractCharacterPhotos(activeCharacter()) : [];
  if (btn) btn.disabled = true;
  setBanner("Đang gửi Clip " + index + " (" + scene.durationSec + "s, prompt ngắn) sang Grok với " + selectedImages.length + " ảnh SP"
    + (characterDataUrls.length ? " + " + characterDataUrls.length + " ảnh NV" : includeCharacterPhotos ? "" : " (không gửi ảnh nhân vật)") + "...", "info");
  try {
    const res = await sendBg({
      type: "PREPARE_GROK",
      productId: p.productId,
      fetchId: p.fetchId,
      masterPrompt: currentMasterPromptText(),
      promptOverride: scene.grokPrompt,
      compactDirectorPrompt: true,
      singleShot: true,
      scenePart: index,
      sceneCount: plan.scenes.length,
      sceneDuration: scene.durationSec,
      duration: 15,
      includeCharacterPhotos,
      skipCharacterPhotos: !includeCharacterPhotos,
      caption: currentCaption(),
      sourceImageUrls: selectedImages,
      skuIndex: state.selectedSkuIndex !== "" && state.selectedSkuIndex != null ? state.selectedSkuIndex : p?.selectedSkuIndex,
      characterDataUrls,
      format: state.settings.videoStyle || "auto",
      manual: true,
    });
    if (!res?.ok) {
      setBanner(res?.error || "Không gửi được Clip " + index + " sang Grok.", "error");
      showGrokResult("Không thể gửi Clip " + index, res?.error || "Lỗi không xác định.", "error");
      return;
    }
    const sent = !!res.fill?.sent;
    const tone = sent ? "success" : (res.warning || res.fill?.error ? "warning" : "info");
    setBanner(res.message || "Đã xử lý Cảnh " + index + ".", tone);
    showGrokResult(sent ? "Đã gửi Clip " + index + " (" + scene.durationSec + "s) vào Grok / Muse" : "Cần kiểm tra Clip " + index + " trên tab Grok", res.message || "", tone);
  } finally {
    if (btn) btn.disabled = false;
  }
}
