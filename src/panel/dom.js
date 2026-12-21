/**
 * Strict DOM utilities for the Side Panel.
 * Never returns a silent detached <div> when an element ID is missing.
 */

let strictDomMode = false;

export function setStrictDomMode(enabled) {
  strictDomMode = !!enabled;
}

export function $(id) {
  const cleanId = String(id || "").replace(/^#/, "");
  const el = document.getElementById(cleanId);
  if (!el) {
    const msg = `[Studio UI] Không tìm thấy phần tử DOM #${cleanId}`;
    if (strictDomMode) throw new Error(msg);
    console.warn(msg);
    return null;
  }
  return el;
}

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer = null;

export function showToast(message, tone = "info", durationMs = 2600) {
  const el = $("studio-toast");
  if (!el) return;
  el.textContent = String(message || "");
  el.className = `toast ${tone}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add("hidden");
  }, durationMs);
}

export function setBanner(message, tone = "info") {
  const box = $("global-banner");
  const text = $("global-banner-text");
  if (!box || !text) return;
  if (!message) {
    box.classList.add("hidden");
    return;
  }
  text.textContent = String(message);
  box.className = `banner ${tone}`;
}

export function clearBanner() {
  const box = $("global-banner");
  if (box) box.classList.add("hidden");
}
