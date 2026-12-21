/**
 * Settings tab (API Key stored locally only, never hardcoded) + Persistent 500-entry Log Viewer.
 */

import { $, setBanner, showToast } from "./dom.js";
import { state, sendBg } from "./state.js";
import { exportStudioLogJson, exportStudioLogText, formatStudioLog } from "../core/studio-log.js";
import {
  DEFAULT_GROK_URL,
  GROK_TARGET_KEY,
  GROK_TARGET_LEGACY_KEYS,
  getGrokTargetUrl,
  grokTargetLabel,
  isCustomGrokTarget,
  readStoredGrokTarget,
  validateGrokUrlInput,
} from "../core/grok-chat.js";

const SETTINGS_KEYS = [
  "openaiApiKey",
  "openaiModel",
  "sendImagesApi",
  "chatgptProjectUrl",
  "grokTargetUrl",
  ...GROK_TARGET_LEGACY_KEYS,
  "videoDuration",
  "videoStyle",
  "priceMode",
  "environment",
];

export async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEYS);
  Object.assign(state.settings, {
    openaiApiKey: String(stored.openaiApiKey || ""),
    openaiModel: String(stored.openaiModel || "gpt-6.2-sol"),
    sendImagesApi: stored.sendImagesApi !== false,
    chatgptProjectUrl: String(stored.chatgptProjectUrl || "https://chatgpt.com/"),
    grokTargetUrl: readStoredGrokTarget(stored),
    videoDuration: Number(stored.videoDuration || 30),
    videoStyle: String(stored.videoStyle || "auto"),
    priceMode: String(stored.priceMode || "auto"),
    environment: String(stored.environment || ""),
  });

  const keyEl = $("input-openai-key");
  const modelEl = $("select-openai-model");
  const sendImgEl = $("chk-send-images-api");
  const gptUrlEl = $("input-chatgpt-url");
  const grokUrlEl = $("input-grok-url");
  const durEl = $("select-duration");
  const fmtEl = $("select-format");
  const priceEl = $("select-price-mode");
  const envEl = $("input-environment");

  if (keyEl) keyEl.value = state.settings.openaiApiKey;
  if (modelEl) modelEl.value = state.settings.openaiModel;
  if (sendImgEl) sendImgEl.checked = state.settings.sendImagesApi;
  if (gptUrlEl) gptUrlEl.value = state.settings.chatgptProjectUrl;
  syncGrokTargetFields();
  if (durEl) durEl.value = String(state.settings.videoDuration);
  if (durEl && state.settings.videoDuration !== 15) {
    try { chrome.storage?.local?.get(["splitScenesMode", "splitScenesChoice"], (st) => { const c = st?.splitScenesChoice; if (["gpt-director", "auto-split3", "30-split3", "30-split", "30", "15"].includes(c)) durEl.value = c; else if (st?.splitScenesMode && durEl.value === "30") durEl.value = "30-split"; else if (durEl.value !== "15") durEl.value = "auto-split3"; }); } catch { /* ignore */ }
  }
  if (fmtEl) fmtEl.value = state.settings.videoStyle;
  if (priceEl) priceEl.value = state.settings.priceMode;
  if (envEl) envEl.value = state.settings.environment;
}

export async function refreshLogs() {
  const res = await sendBg({ type: "GET_LOG" });
  const entries = Array.isArray(res?.entries) ? res.entries : [];
  state.logs = entries;
  renderLogs();
}

function renderLogs() {
  const filter = $("select-log-filter")?.value || "all";
  const countEl = $("log-count");
  const viewer = $("log-viewer");
  if (countEl) countEl.textContent = String(state.logs.length);
  if (!viewer) return;
  const rows = filter === "all"
    ? state.logs
    : state.logs.filter((row) => (row.level || "info") === filter);
  viewer.textContent = rows.length ? formatStudioLog(rows) : "Không có dòng nhật ký phù hợp.";
  viewer.scrollTop = viewer.scrollHeight;
}

function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function initSettingsPanel() {
  $("btn-save-settings")?.addEventListener("click", async () => {
    const grokUrlCheck = validateGrokUrlInput($("input-grok-url")?.value);
    if (!grokUrlCheck.ok) {
      setBanner(grokUrlCheck.error, "error");
      $("input-grok-url")?.focus();
      return;
    }
    const next = {
      openaiApiKey: $("input-openai-key")?.value?.trim() || "",
      openaiModel: $("select-openai-model")?.value || "gpt-6.2-sol",
      sendImagesApi: !!$("chk-send-images-api")?.checked,
      chatgptProjectUrl: $("input-chatgpt-url")?.value?.trim() || "https://chatgpt.com/",
      grokTargetUrl: grokUrlCheck.url,
      videoDuration: $("select-duration")?.value === "15" ? 15 : 30,
      videoStyle: $("select-format")?.value || "auto",
      priceMode: $("select-price-mode")?.value || "auto",
      environment: $("input-environment")?.value?.trim() || "",
    };
    Object.assign(state.settings, next);
    await chrome.storage.local.set(next);
    syncGrokTargetFields();
    showToast("Đã lưu cài đặt cục bộ.", "success");
  });

  $("btn-video-grok-save")?.addEventListener("click", () => saveGrokTargetFromVideo(false));
  $("input-video-grok-url")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveGrokTargetFromVideo(false);
    }
  });
  $("btn-video-grok-reset")?.addEventListener("click", () => saveGrokTargetFromVideo(true));

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    const keys = [GROK_TARGET_KEY, ...GROK_TARGET_LEGACY_KEYS];
    if (!keys.some((key) => key in changes)) return;
    chrome.storage.local.get(keys).then((stored) => {
      state.settings.grokTargetUrl = readStoredGrokTarget(stored);
      syncGrokTargetFields();
    }).catch(() => {});
  });

  $("select-log-filter")?.addEventListener("change", () => renderLogs());
  $("btn-log-refresh")?.addEventListener("click", () => refreshLogs());

  $("btn-log-export-json")?.addEventListener("click", () => {
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    triggerDownload(`tiktok-studio-log-${ts}.json`, exportStudioLogJson(state.logs), "application/json");
    showToast("Đã xuất nhật ký .JSON", "success");
  });

  $("btn-log-export-txt")?.addEventListener("click", () => {
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    triggerDownload(`tiktok-studio-log-${ts}.txt`, exportStudioLogText(state.logs), "text/plain;charset=utf-8");
    showToast("Đã xuất nhật ký .TXT", "success");
  });

  $("btn-log-clear")?.addEventListener("click", async () => {
    await sendBg({ type: "CLEAR_LOG" });
    state.logs = [];
    renderLogs();
    setBanner("Đã xóa nhật ký hệ thống.", "info");
  });
}

/** Show the saved Grok / Project Grok link in both Cài đặt and Bước 4. */
export function syncGrokTargetFields() {
  const saved = String(state.settings.grokTargetUrl || "").trim();
  const custom = isCustomGrokTarget(saved);
  const shown = custom ? getGrokTargetUrl(saved) : "";
  const settingsEl = $("input-grok-url");
  const videoEl = $("input-video-grok-url");
  if (settingsEl && document.activeElement !== settingsEl) settingsEl.value = shown || (saved && !custom ? saved : "");
  if (videoEl && document.activeElement !== videoEl) videoEl.value = shown;
  const badge = $("video-grok-target-badge");
  if (badge) {
    badge.textContent = grokTargetLabel(saved);
    badge.className = custom ? "chip chip-accent" : "chip";
  }
  setVideoGrokHint(
    custom
      ? "Sẽ gửi vào: " + getGrokTargetUrl(saved)
      : "Chưa đặt link riêng — gửi vào " + DEFAULT_GROK_URL + " (tab Grok đang mở hoặc tab mới).",
    "",
  );
}

function setVideoGrokHint(text, tone) {
  const hint = $("video-grok-target-hint");
  if (!hint) return;
  hint.textContent = text;
  hint.className = "muted-xs grok-target-hint" + (tone ? " " + tone : "");
}

async function saveGrokTargetFromVideo(reset) {
  const input = $("input-video-grok-url");
  const check = reset ? { ok: true, url: "", error: "" } : validateGrokUrlInput(input?.value);
  if (!check.ok) {
    setVideoGrokHint(check.error, "error");
    showToast(check.error, "error");
    input?.focus();
    return;
  }
  if (reset && input) input.value = "";
  state.settings.grokTargetUrl = check.url;
  if (check.url) await chrome.storage.local.set({ [GROK_TARGET_KEY]: check.url });
  else await chrome.storage.local.remove([GROK_TARGET_KEY, ...GROK_TARGET_LEGACY_KEYS]);
  if (input) input.blur();
  syncGrokTargetFields();
  const msg = check.url
    ? "Đã lưu link " + grokTargetLabel(check.url) + "."
    : "Đã về link Grok mặc định.";
  setVideoGrokHint(msg + (check.url ? " Sẽ gửi vào: " + check.url : ""), "ok");
  showToast(msg, "success");
}
