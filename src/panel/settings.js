/**
 * Settings tab (API Key stored locally only, never hardcoded) + Persistent 500-entry Log Viewer.
 */

import { $, setBanner, showToast } from "./dom.js";
import { state, sendBg } from "./state.js";
import { exportStudioLogJson, exportStudioLogText, formatStudioLog } from "../core/studio-log.js";

const SETTINGS_KEYS = [
  "openaiApiKey",
  "openaiModel",
  "sendImagesApi",
  "chatgptProjectUrl",
  "grokTargetUrl",
  "videoDuration",
  "videoStyle",
  "priceMode",
  "environment",
];

export async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEYS);
  Object.assign(state.settings, {
    openaiApiKey: String(stored.openaiApiKey || ""),
    openaiModel: String(stored.openaiModel || "gpt-5.4-mini"),
    sendImagesApi: stored.sendImagesApi !== false,
    chatgptProjectUrl: String(stored.chatgptProjectUrl || "https://chatgpt.com/"),
    grokTargetUrl: String(stored.grokTargetUrl || "https://grok.com/"),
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
  if (grokUrlEl) grokUrlEl.value = state.settings.grokTargetUrl;
  if (durEl) durEl.value = String(state.settings.videoDuration);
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
    const next = {
      openaiApiKey: $("input-openai-key")?.value?.trim() || "",
      openaiModel: $("select-openai-model")?.value || "gpt-5.4-mini",
      sendImagesApi: !!$("chk-send-images-api")?.checked,
      chatgptProjectUrl: $("input-chatgpt-url")?.value?.trim() || "https://chatgpt.com/",
      grokTargetUrl: $("input-grok-url")?.value?.trim() || "https://grok.com/",
      videoDuration: Number($("select-duration")?.value || 30),
      videoStyle: $("select-format")?.value || "auto",
      priceMode: $("select-price-mode")?.value || "auto",
      environment: $("input-environment")?.value?.trim() || "",
    };
    Object.assign(state.settings, next);
    await chrome.storage.local.set(next);
    showToast("Đã lưu cài đặt cục bộ.", "success");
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
