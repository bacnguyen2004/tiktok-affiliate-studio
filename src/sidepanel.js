/**
 * TikTok Affiliate Studio v3.0.0 — Side Panel entry point.
 */

import { $, clearBanner } from "./panel/dom.js";
import { sendBg, switchTab } from "./panel/state.js";
import { initProjectsPanel, refreshProjects, checkPendingCaptcha } from "./panel/projects.js";
import { initImagesPanel, refreshCharacters } from "./panel/images.js";
import { initPromptPanel } from "./panel/prompt.js";
import { initVideoPanel, initSplitSceneSendButtons } from "./panel/video.js";
import { initTelegramPanel, refreshTelegramState } from "./panel/telegram.js";
import { initSettingsPanel, loadSettings, refreshLogs } from "./panel/settings.js";

function wireNavigation() {
  for (const step of ["product", "images", "prompt", "video"]) {
    $(`step-${step}`)?.addEventListener("click", () => switchTab(step));
  }
  $("btn-tab-telegram")?.addEventListener("click", () => {
    switchTab("telegram");
    refreshTelegramState();
  });
  $("btn-tab-settings")?.addEventListener("click", () => {
    switchTab("settings");
    refreshLogs();
  });
  $("btn-banner-close")?.addEventListener("click", () => clearBanner());
}

async function boot() {
  wireNavigation();
  initProjectsPanel();
  initImagesPanel();
  initPromptPanel();
  initVideoPanel();
  initSplitSceneSendButtons();
  initTelegramPanel();
  initSettingsPanel();

  const ver = await sendBg({ type: "GET_VERSION" });
  const verEl = $("app-version");
  if (verEl && ver?.version) verEl.textContent = ver.version;

  await loadSettings();
  await Promise.all([
    refreshCharacters(),
    refreshProjects(),
    checkPendingCaptcha(),
    refreshTelegramState(),
    refreshLogs(),
  ]);
}

boot().catch((err) => {
  console.error("[Studio UI] boot failed:", err);
});
