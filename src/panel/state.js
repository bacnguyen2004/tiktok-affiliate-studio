/**
 * Shared Side Panel state, background messaging, tab switching, and live stepper/checklist sync.
 */

import { $ } from "./dom.js";
import { directorAudio } from "../core/grok-product.js";
import { buildCompactScenesFromMasterPrompt, restoreScenePrompt } from "../core/director-scenes.js";
import { looksLikeMasterPromptV7 } from "../core/clipboard-prompt.js";
import { extractCharacterPhotos } from "../core/character-photos.js";
import { pickGrokProductUrls } from "../core/image-filter.js";

export const state = {
  activeTab: "product",
  projects: [],
  currentProject: null,
  characters: [],
  telegram: null,
  settings: {
    openaiApiKey: "",
    openaiModel: "gpt-6.2-sol",
    sendImagesApi: true,
    chatgptProjectUrl: "https://chatgpt.com/",
    grokTargetUrl: "https://grok.com/",
    videoDuration: 30,
    videoStyle: "auto",
    priceMode: "auto",
    environment: "",
  },
  selectedSkuIndex: "",
  confirmedSkuPrice: "",
  pendingClipboardText: "",
  logs: [],
};

const listeners = new Set();

export function onStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyStateChange() {
  for (const fn of listeners) {
    try { fn(state); } catch (err) { console.error("[Studio UI] listener error:", err); }
  }
  updateStepperAndChecklist();
}

export async function sendBg(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message || "Lỗi kết nối background." });
        return;
      }
      resolve(res || { ok: false, error: "Không nhận được phản hồi từ background." });
    });
  });
}

const VALID_TABS = new Set(["product", "images", "prompt", "video", "telegram", "settings"]);

export function switchTab(name) {
  const target = VALID_TABS.has(name) ? name : "product";
  state.activeTab = target;

  for (const tab of VALID_TABS) {
    const panel = $(`panel-${tab}`);
    if (panel) panel.classList.toggle("active", tab === target);
  }
  for (const step of ["product", "images", "prompt", "video"]) {
    const btn = $(`step-${step}`);
    if (btn) btn.classList.toggle("active", step === target);
  }
  $("btn-tab-telegram")?.classList.toggle("active", target === "telegram");
  $("btn-tab-settings")?.classList.toggle("active", target === "settings");
}

export function currentMasterPromptText() {
  const ta = $("master-prompt");
  if (ta) return ta.value.trim();
  const p = state.currentProject;
  return String(
    p?.prompts?.localDraft?.masterPrompt
    || p?.prompts?.videos?.[0]?.masterPrompt
    || p?.prompts?.masterPrompt
    || "",
  ).trim();
}

export function activeCharacter() {
  const p = state.currentProject;
  if (!p || p.characterDisabled) return null;
  if (p.characterId) {
    return state.characters.find((c) => c.id === p.characterId) || null;
  }
  return state.characters.find((c) => c.isDefault) || state.characters[0] || null;
}

export function currentDirectorPlan() {
  const p = state.currentProject;
  const text = currentMasterPromptText();
  const hasCharacter = !["hands", "pov", "product"].includes(state.settings.videoStyle)
    && extractCharacterPhotos(activeCharacter()).length > 0;
  const audio = directorAudio(text);
  if (audio) {
    if (!audio.length || audio.some(c => !c.line || !c.seconds)) return { ok: false, scenes: [] };
    const scenes = audio.map((c, i) => restoreScenePrompt({
      ...p?.directorScenes?.[i], index: i + 1, durationSec: c.seconds, dialogue: c.line,
    }, { hasCharacter, environment: p?.directorEnvironment, totalScenes: audio.length }));
    return { ok: true, source: "gpt", rationale: p?.directorRationale || "", scenes };
  }
  if (!text) return { ok: false, scenes: [] };
  const fb = buildCompactScenesFromMasterPrompt(text, { hasCharacter });
  return {
    ok: !!fb.ok,
    source: "fallback",
    scenes: (fb.scenes || []).map((scene) => restoreScenePrompt(scene, {
      hasCharacter, environment: fb.environment, totalScenes: fb.scenes.length,
    })),
  };
}

export function updateStepperAndChecklist() {
  const p = state.currentProject;
  const hasProduct = !!p?.product?.productId;
  const selectedImages = p?.selectedImages || [];
  const grokImgs = pickGrokProductUrls(
    p,
    selectedImages,
    state.selectedSkuIndex !== "" && state.selectedSkuIndex != null
      ? state.selectedSkuIndex
      : p?.selectedSkuIndex,
  );
  const hasImages = grokImgs.length > 0 || selectedImages.length > 0;
  const promptText = currentMasterPromptText();
  const hasPrompt = promptText.length >= 200;
  const v7Valid = looksLikeMasterPromptV7(promptText);
  const videoDone = ["GROK_PREPARED", "VIDEO_READY", "REVIEWED", "PUBLISHED"].includes(p?.status);

  $("step-product")?.classList.toggle("done", hasProduct);
  $("step-images")?.classList.toggle("done", hasImages);
  $("step-prompt")?.classList.toggle("done", hasPrompt);
  $("step-video")?.classList.toggle("done", videoDone);

  // Step 4 checklist
  const setCheck = (id, status) => {
    const el = $(id);
    if (!el) return;
    el.classList.remove("ok", "warn", "fail");
    if (status) el.classList.add(status);
  };

  setCheck("chk-item-product", hasProduct ? "ok" : "fail");
  setCheck("chk-item-images", hasImages ? "ok" : "fail");
  const imgCount = $("grok-img-count");
  if (imgCount) imgCount.textContent = String(grokImgs.length || selectedImages.length);

  const char = activeCharacter();
  const charNote = $("grok-char-note");
  if (!p || p.characterDisabled) {
    setCheck("chk-item-character", "ok");
    if (charNote) charNote.textContent = "Không dùng (tắt nhân vật)";
  } else if (extractCharacterPhotos(char).length) {
    const photos = extractCharacterPhotos(char);
    const fmt = state.settings?.videoStyle || "auto";
    const facelessFmt = ["hands", "pov", "product"].includes(fmt);
    setCheck("chk-item-character", facelessFmt ? "warn" : "ok");
    if (charNote) {
      charNote.textContent = facelessFmt
        ? `${char.name || "Nhân vật"} (${photos.length} ảnh) — KHÔNG gửi vì định dạng cảnh đang là "${fmt === "hands" ? "Chỉ tay thao tác" : "Tập trung sản phẩm"}"`
        : `${char.name || "Nhân vật"} (${photos.length} ảnh) — sẵn sàng, sẽ đính kèm sang Grok`;
    }
  } else {
    setCheck("chk-item-character", "warn");
    if (charNote) charNote.textContent = "Chưa có ảnh nhân vật";
  }

  setCheck("chk-item-prompt", v7Valid ? "ok" : hasPrompt ? "warn" : "fail");
  const promptLen = $("grok-prompt-len");
  if (promptLen) promptLen.textContent = String(promptText.length);
}
