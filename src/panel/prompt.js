/**
 * Step 3: Master Prompt V7 generation (OpenAI API, ChatGPT Web, manual/clipboard paste with V7 validation).
 */

import { $, setBanner, showToast } from "./dom.js";
import { refreshTenSecondSendLabels, refreshDirectorSendBar } from "./video.js";
import { state, sendBg, switchTab, notifyStateChange, onStateChange, activeCharacter } from "./state.js";
import { extractCharacterPhotos } from "../core/character-photos.js";
import { inspectClipboardPrompt } from "../core/clipboard-prompt.js";
import { splitPromptIntoTwoScenes, splitPromptIntoThreeScenes, extractVoiceoverPreview } from "../core/split-scenes.js";
import { buildCompactScenesFromMasterPrompt, withClipShots, directorPlanStats } from "../core/director-scenes.js";

/**
 * v3.7.0: the scene/duration mode selector is gone. GPT Director (multi-shot clips) is the single
 * automatic workflow, so any stored legacy choice (15, 30, 30-split, 30-split3, auto-split3) is
 * normalized to "gpt-director". The legacy split helpers stay exported for compatibility.
 */
export const DIRECTOR_MODE = "gpt-director";
export function normalizeDurationChoice() {
  return DIRECTOR_MODE;
}
export function selectedDurationSeconds() {
  return 30;
}
export function splitModeSelected() {
  return false;
}
export function splitThreeModeSelected() {
  return false;
}
export function autoSplitThreeSelected() {
  return false;
}
/** v3.7.0: GPT Director is always on. */
export function directorModeSelected() {
  return true;
}

function projectHasCharacter() {
  const p = state.currentProject;
  if (p?.characterDisabled) return false;
  return extractCharacterPhotos(activeCharacter()).length > 0;
}

/** Saved GPT director scenes for this project, else compact scenes derived from the current Master Prompt. */
export function currentDirectorPlan() {
  const p = state.currentProject;
  const saved = Array.isArray(p?.directorScenes) ? p.directorScenes.filter((sc) => sc && sc.grokPrompt) : [];
  if (saved.length >= 2 && p?.prompts?.localDraft?.source === "gpt_director") {
    return { ok: true, source: "gpt", rationale: p.directorRationale || "", scenes: withClipShots(saved, { hasCharacter: projectHasCharacter() }) };
  }
  const text = $("textarea-master-prompt")?.value?.trim() || "";
  if (!text) return { ok: false, source: "", rationale: "", scenes: [] };
  const fb = buildCompactScenesFromMasterPrompt(text, { hasCharacter: projectHasCharacter() });
  return { ok: !!fb.ok, source: "fallback", rationale: "", scenes: fb.scenes || [] };
}

function directorRoleTag(scene) {
  return scene.role === "presenter" && scene.includeCharacterPhotos !== false ? "Nhân vật" : "Cận SP · chỉ gửi ảnh SP";
}

function fmtRate(n) {
  return (Math.round(n * 10) / 10).toFixed(1);
}

/** e.g. "3 clip Grok · 6 góc quay · ~24s · 92 âm tiết (~3.8 âm tiết/s)" */
function directorBadgeText(plan) {
  const st = directorPlanStats(plan.scenes);
  const who = plan.source === "gpt" ? "" : "Từ Master Prompt · ";
  return who + st.clipCount + " clip Grok · " + st.totalShots + " góc quay · ~" + st.totalDurationSec + "s · "
    + st.totalSyllables + " âm tiết (~" + fmtRate(st.syllablesPerSecond) + " âm tiết/s)";
}

function clipTitle(sc) {
  const shots = Array.isArray(sc.shots) ? sc.shots.length : 1;
  return "Clip " + sc.index + " · " + sc.durationSec + "s · " + shots + " góc · " + (sc.label || "");
}

function shotLine(sc) {
  const row = document.createElement("div");
  row.className = "director-shots";
  (sc.shots || []).forEach((sh, i) => {
    if (i > 0) {
      const arrow = document.createElement("span");
      arrow.className = "director-shot-arrow";
      arrow.textContent = "→";
      row.appendChild(arrow);
    }
    const chip = document.createElement("span");
    chip.className = "director-shot" + (sh.subject === "presenter" ? " director-shot-presenter" : "");
    const t = document.createElement("span");
    t.className = "director-shot-time";
    t.textContent = sh.timeLabel || sh.timeRange || "";
    chip.append(t, document.createTextNode(": " + (sh.actionVi || "")));
    row.appendChild(chip);
  });
  return row;
}

let lastDirectorVoiceText = "";

function renderDirectorVoicePreview() {
  const body = $("voice-preview-body");
  const badge = $("voice-preview-badge");
  if (!body) return;
  const plan = currentDirectorPlan();
  body.textContent = "";
  lastDirectorVoiceText = "";
  if (!plan.ok || !plan.scenes.length) {
    const p = document.createElement("p");
    p.id = "voice-preview-empty";
    p.className = "muted-xs";
    p.textContent = "Chưa có kịch bản — bấm Tạo Prompt để GPT tự đạo diễn 2–4 clip Grok (3–8 góc quay).";
    body.appendChild(p);
    if (badge) { badge.textContent = "0 âm tiết"; badge.className = "chip"; }
    return;
  }
  if (badge) { badge.textContent = directorBadgeText(plan); badge.className = "chip chip-success"; }
  if (plan.rationale) {
    const r = document.createElement("p");
    r.className = "director-rationale";
    r.textContent = plan.rationale;
    body.appendChild(r);
  }
  const lines = [];
  for (const sc of plan.scenes) {
    const wrap = document.createElement("div");
    wrap.className = "director-scene-block";
    const head = document.createElement("div");
    head.className = "director-scene-head";
    const title = document.createElement("span");
    title.className = "director-scene-title";
    title.textContent = clipTitle(sc);
    const role = document.createElement("span");
    role.className = "chip director-role" + (sc.includeCharacterPhotos ? " chip-accent" : "");
    role.textContent = directorRoleTag(sc);
    const syl = document.createElement("span");
    const sylN = sc.syllables || 0;
    syl.className = sylN > Math.floor((sc.durationSec || 8) * 4.3) ? "chip chip-warn" : "chip chip-success";
    syl.textContent = sylN + " âm tiết";
    head.append(title, role, syl);
    const shots = shotLine(sc);
    const d = document.createElement("div");
    d.className = "director-dialogue";
    d.textContent = sc.dialogue || "";
    wrap.append(head, shots, d);
    body.appendChild(wrap);
    lines.push("Clip " + sc.index + " (" + sc.durationSec + "s): " + (sc.dialogue || ""));
  }
  lastDirectorVoiceText = lines.join("\n");
}

function renderDirectorDrawer() {
  const on = directorModeSelected();
  const splitBox = $("split-scenes-box");
  let host = document.getElementById("director-scenes-drawer");
  if (!on) {
    host?.remove();
    return;
  }
  if (!host && splitBox) {
    host = document.createElement("div");
    host.id = "director-scenes-drawer";
    host.className = "split-box space-top";
    splitBox.parentNode.insertBefore(host, splitBox);
  }
  if (!host) return;
  splitBox?.classList.add("hidden");
  host.textContent = "";
  const plan = currentDirectorPlan();
  const head = document.createElement("div");
  head.className = "split-scene-head";
  const t = document.createElement("span");
  t.className = "split-scene-title";
  t.textContent = "Prompt Grok ngắn gọn từng clip — GPT đạo diễn (2 góc quay / clip)";
  const b = document.createElement("span");
  b.className = plan.ok ? "chip chip-accent" : "chip";
  b.textContent = plan.ok ? plan.scenes.length + " clip · " + directorPlanStats(plan.scenes).totalShots + " góc" : "Chưa có";
  head.append(t, b);
  host.appendChild(head);
  for (const sc of plan.scenes) {
    const card = document.createElement("div");
    card.className = "director-scene-block";
    const h = document.createElement("div");
    h.className = "director-scene-head split-scene-head";
    const title = document.createElement("span");
    title.className = "director-scene-title split-scene-title";
    title.textContent = clipTitle(sc);
    const wc = document.createElement("span");
    wc.className = "chip chip-success";
    const words = String(sc.grokPrompt || "").split(/\s+/).filter(Boolean).length;
    wc.textContent = words + " từ";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn btn-ghost btn-sm director-copy-btn";
    copy.textContent = "Sao chép Clip " + sc.index;
    copy.dataset.scene = String(sc.index);
    h.append(title, wc, copy);
    const ta = document.createElement("textarea");
    ta.className = "split-text director-prompt-text";
    ta.rows = 6;
    ta.readOnly = true;
    ta.value = sc.grokPrompt || "";
    card.append(h, ta);
    host.appendChild(card);
  }
}


const ROLE_TITLES_10 = [
  "Cảnh 1 · 10s · Nhân vật mở hook",
  "Cảnh 2 · 10s · Cận SP (chỉ gửi ảnh SP)",
  "Cảnh 3 · 10s · Nhân vật chốt CTA",
];

let lastSplit = { ok: false, scene1: "", scene2: "", stats: null };
export function currentSplitScenes() {
  return lastSplit;
}

export function refreshSplitScenes() {
  const text = $("textarea-master-prompt")?.value?.trim() || "";
  const three = splitThreeModeSelected();
  const auto = autoSplitThreeSelected();
  const r = text
    ? (three ? splitPromptIntoThreeScenes(text, { autoDuration: auto }) : splitPromptIntoTwoScenes(text))
    : { ok: false, scene1: "", scene2: "", scene3: "", stats: null, reason: "empty" };
  lastSplit = r;
  const count = three ? 3 : 2;
  const warnAt = auto ? 48 : three ? 38 : 58;
  const durs = three && r.ok ? (r.stats.sceneDurations || [10, 10, 10]) : [10, 10, 10];
  $("split-scene3-card")?.classList.toggle("hidden", !three);
  const title = $("split-scenes-title");
  if (title) title.textContent = auto ? "Prompt chi tiết từng cảnh — 3 cảnh, tự tính giây" : three ? "Prompt chi tiết từng cảnh — 3 cảnh × 10s (= 30s)" : "Prompt chi tiết từng cảnh — 2 cảnh × 15s (= 30s)";
  const texts = [r.scene1, r.scene2, r.scene3];
  const syls = r.ok
    ? (three ? r.stats.sceneSyllables : [r.stats.scene1Syllables, r.stats.scene2Syllables])
    : [0, 0, 0];
  for (let i = 1; i <= 3; i += 1) {
    const ta = $("textarea-scene" + i);
    if (ta) ta.value = r.ok ? (texts[i - 1] || "") : "";
    const t = $("split-scene" + i + "-title");
    if (t) t.textContent = three ? ROLE_TITLES_10[i - 1].replace(" · 10s · ", ` · ${durs[i - 1]}s · `) : `Cảnh ${i} (15s)`;
    const b = $("split-scene" + i + "-badge");
    if (b) {
      if (r.ok && i <= count) {
        b.textContent = auto ? `${syls[i - 1]} âm tiết · ${durs[i - 1]}s` : `~${syls[i - 1]} tiếng`;
        b.className = syls[i - 1] > warnAt ? "chip chip-warn" : "chip chip-success";
      } else {
        b.textContent = "0 tiếng";
        b.className = "chip";
      }
    }
  }
  const badge = $("split-scenes-badge");
  const note = $("split-scenes-note");
  if (r.ok) {
    if (badge) { badge.textContent = auto ? `Tổng ~${r.stats.totalDurationSec}s (${durs.join("s + ")}s)` : `Tổng ~${r.stats.totalSyllables} tiếng`; badge.className = "chip chip-accent"; }
    if (note) {
      const used = syls.slice(0, count);
      const max = Math.max(...used);
      const heavyIdx = used.indexOf(max) + 1;
      if (max > warnAt) {
        note.textContent = auto
          ? `Cảnh ${heavyIdx} có ~${max} tiếng — dài hơn mức 15 giây đọc kịp (≤ 48). Nên rút gọn lời thoại của cảnh đó.`
          : three
          ? `Kịch bản khá dài cho 10 giây mỗi cảnh (Cảnh ${heavyIdx} ~${max} tiếng, nên ≤ 38). Nên rút gọn lời thoại còn khoảng 90–105 tiếng cho cả 30 giây để Grok đọc kịp.`
          : `Kịch bản khá dài cho 15 giây mỗi cảnh (Cảnh ${heavyIdx} ~${max} tiếng). Nên rút gọn lời thoại còn khoảng 90–105 tiếng cho cả 30 giây để Grok đọc kịp.`;
      } else {
        note.textContent = auto
          ? `Mỗi cảnh là 1 cú máy liên tục, số giây tự tính theo lời thoại (${durs.join("s + ")}s = ${r.stats.totalDurationSec}s): Cảnh 1 nhân vật mở hook, Cảnh 2 cận sản phẩm chỉ có tay (chỉ gửi ảnh SP), Cảnh 3 nhân vật chốt CTA.`
          : three
          ? "Mỗi cảnh là 1 cú máy liên tục 10 giây: Cảnh 1 nhân vật mở hook, Cảnh 2 cận sản phẩm chỉ có tay (chỉ gửi ảnh SP), Cảnh 3 nhân vật chốt CTA — ghép lại thành video 30 giây."
          : "Mỗi cảnh là 1 cú máy liên tục 15 giây, không cắt cảnh — ghép Cảnh 1 + Cảnh 2 thành video 30 giây.";
      }
    }
  } else {
    if (badge) {
      badge.textContent = !text ? "Chưa có prompt" : `Cần prompt có đủ lời thoại để tách ${count} cảnh`;
      badge.className = "chip";
    }
    if (note) {
      note.textContent = auto
        ? "Mỗi cảnh là 1 cú máy liên tục, số giây tự tính theo lời thoại (6–15 giây mỗi cảnh)."
        : three
        ? "Mỗi cảnh là 1 cú máy liên tục 10 giây — ghép Cảnh 1 + Cảnh 2 + Cảnh 3 thành video 30 giây."
        : "Mỗi cảnh là 1 cú máy liên tục 15 giây, không cắt cảnh — ghép Cảnh 1 + Cảnh 2 thành video 30 giây.";
    }
  }
  refreshSplitSendBars();
  refreshVoiceoverPreview();
  refreshTenSecondSendLabels();
  if (directorModeSelected()) renderDirectorVoicePreview();
  else $("split-scenes-box")?.classList.remove("hidden");
  renderDirectorDrawer();
  refreshDirectorSendBar();
  return r;
}

/** Show the matching Grok send buttons in Step 4. */
export function refreshSplitSendBars() {
  if (directorModeSelected()) {
    for (const id of ["grok-split-send-bar", "grok-split-send-note", "grok-split3-send-bar", "grok-split3-send-note"]) $(id)?.classList.add("hidden");
    return;
  }
  const three = splitThreeModeSelected();
  for (const id of ["grok-split-send-bar", "grok-split-send-note"]) $(id)?.classList.toggle("hidden", three);
  for (const id of ["grok-split3-send-bar", "grok-split3-send-note"]) $(id)?.classList.toggle("hidden", !three);
}

async function copyScene(part) {
  const r = refreshSplitScenes();
  const three = splitThreeModeSelected();
  const text = part === 3 ? r.scene3 : part === 2 ? r.scene2 : r.scene1;
  if (!r.ok || !text) {
    showToast("Chưa tách được cảnh từ Master Prompt.", "warning");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    const secs = three ? (r.stats?.sceneDurations?.[part - 1] || 10) : 15;
    showToast(`Đã sao chép Cảnh ${part} (${secs}s)!`, "success");
  } catch {
    const ta = $("textarea-scene" + part);
    ta?.focus();
    ta?.select();
    setBanner("Không sao chép được tự động. Hãy nhấn Ctrl+C để sao chép.", "warning");
  }
}


// v3.3.1: Vietnamese voiceover preview ("Lời thoại tiếng Việt — Check nhanh") above the Master Prompt.
let lastVoicePreview = null;

function currentDurationMode() {
  return DIRECTOR_MODE;
}

export function refreshVoiceoverPreview() {
  const box = $("voice-preview-box");
  const body = $("voice-preview-body");
  if (!box || !body) return null;
  const text = $("textarea-master-prompt")?.value?.trim() || "";
  const pv = extractVoiceoverPreview(text, currentDurationMode());
  lastVoicePreview = pv;
  const badge = $("voice-preview-badge");
  body.textContent = "";
  if (pv.empty) {
    const p = document.createElement("p");
    p.id = "voice-preview-empty";
    p.className = "muted-xs";
    p.textContent = pv.placeholder;
    body.appendChild(p);
    if (badge) { badge.textContent = "0 âm tiết"; badge.className = "chip"; }
    return pv;
  }
  if (badge) {
    badge.textContent = pv.auto
      ? `${pv.totalSyllables} âm tiết · Tổng ~${pv.auto.totalDurationSec}s (${pv.auto.sceneDurations.join("s + ")}s)`
      : `${pv.totalSyllables} âm tiết · ~${pv.estimatedSeconds}s / ${pv.target}s`;
    badge.className = pv.overBudget ? "chip chip-warn" : "chip chip-success";
    badge.title = pv.overBudget
      ? (pv.auto ? "Có cảnh dài hơn mức 15 giây đọc kịp (> 48 âm tiết)." : "Lời thoại dài hơn thời lượng — Grok có thể đọc không kịp câu chốt.")
      : "Lời thoại nằm trong thời lượng.";
  }
  const multi = pv.blocks.length > 1;
  for (const block of pv.blocks) {
    const wrap = document.createElement("div");
    wrap.className = "voice-block";
    if (multi || pv.mode === "30" || pv.mode === "15") {
      const head = document.createElement("div");
      head.className = "voice-block-head";
      const title = document.createElement("span");
      title.className = "voice-block-title";
      title.textContent = block.title;
      head.appendChild(title);
      if (multi) {
        const b = document.createElement("span");
        b.className = block.over ? "chip chip-warn" : "chip chip-success";
        b.textContent = pv.auto ? `${block.syllables} âm tiết · ${block.durationSec}s` : `~${block.syllables} âm tiết`;
        head.appendChild(b);
      }
      wrap.appendChild(head);
    }
    for (const l of block.lines) {
      const row = document.createElement("div");
      row.className = "voice-line";
      const time = document.createElement("span");
      time.className = "voice-time";
      time.textContent = l.time;
      const txt = document.createElement("span");
      txt.className = "voice-text";
      const lab = document.createElement("span");
      lab.className = "voice-label";
      lab.textContent = l.label === "Voiceover" ? "VO" : "NV";
      lab.title = l.label === "Voiceover" ? "Voiceover (chỉ giọng đọc)" : "Dialogue (nhân vật nói)";
      txt.appendChild(lab);
      txt.appendChild(document.createTextNode(l.text));
      row.appendChild(time);
      row.appendChild(txt);
      wrap.appendChild(row);
    }
    body.appendChild(wrap);
  }
  return pv;
}

async function copyVoiceover() {
  if (directorModeSelected()) {
    renderDirectorVoicePreview();
    if (!lastDirectorVoiceText) { showToast("Chưa có lời thoại để sao chép.", "warning"); return; }
    try { await navigator.clipboard.writeText(lastDirectorVoiceText); showToast("Đã sao chép lời thoại tiếng Việt!", "success"); }
    catch { setBanner("Không sao chép được tự động. Hãy bôi đen lời thoại và nhấn Ctrl+C.", "warning"); }
    return;
  }
  const pv = refreshVoiceoverPreview();
  if (!pv || pv.empty || !pv.fullText) {
    showToast("Chưa có lời thoại để sao chép.", "warning");
    return;
  }
  try {
    await navigator.clipboard.writeText(pv.fullText);
    showToast("Đã sao chép lời thoại tiếng Việt!", "success");
  } catch {
    setBanner("Không sao chép được tự động. Hãy bôi đen lời thoại và nhấn Ctrl+C.", "warning");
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
      gpt_director: "GPT đạo diễn",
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
    duration: selectedDurationSeconds(),
    format: state.settings.videoStyle || "auto",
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

  // v3.7.0: legacy stored mode choices are normalized to GPT Director (multi-shot clips).
  try {
    chrome.storage?.local?.get(["splitScenesMode", "splitScenesChoice"], (stored) => {
      if (stored?.splitScenesChoice !== DIRECTOR_MODE || stored?.splitScenesMode) {
        try { chrome.storage?.local?.set({ splitScenesMode: false, splitScenesChoice: normalizeDurationChoice(stored?.splitScenesChoice) }); } catch { /* ignore */ }
      }
      refreshSplitScenes();
    });
  } catch { /* ignore */ }

  document.addEventListener("click", async (ev) => {
    const btn = ev.target?.closest?.(".director-copy-btn");
    if (!btn) return;
    const idx = Number(btn.dataset.scene);
    const sc = currentDirectorPlan().scenes.find((x) => x.index === idx);
    if (!sc?.grokPrompt) { showToast("Chưa có prompt cảnh này.", "warning"); return; }
    try { await navigator.clipboard.writeText(sc.grokPrompt); showToast("Đã sao chép prompt Clip " + idx + "!", "success"); }
    catch { setBanner("Không sao chép được tự động.", "warning"); }
  });
  $("btn-copy-scene1")?.addEventListener("click", () => copyScene(1));
  $("btn-copy-scene2")?.addEventListener("click", () => copyScene(2));
  $("btn-copy-scene3")?.addEventListener("click", () => copyScene(3));
  $("btn-copy-voiceover")?.addEventListener("click", () => copyVoiceover());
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
        durationMode: DIRECTOR_MODE,
        directorMode: true,
        character: promptCharacterPayload(),
      });
      if (!res?.ok) {
        setBanner(res?.error || "OpenAI API không tạo được prompt.", "error");
        return;
      }
      const taPrompt = $("textarea-master-prompt");
      const taCaption = $("textarea-caption");
      if (taPrompt && res.masterPrompt) taPrompt.value = res.masterPrompt;
      if (Array.isArray(res.directorScenes) && state.currentProject) {
        state.currentProject = { ...state.currentProject, directorScenes: res.directorScenes, directorRationale: res.directorRationale || "" };
      }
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
        Array.isArray(res.directorScenes) ? "GPT đã đạo diễn " + res.directorScenes.length + " clip Grok · " + directorPlanStats(res.directorScenes).totalShots + " góc quay!" : hasWarn ? `Đã tạo Master Prompt V7 (Lưu ý: ${res.warnings[0]})` : "Đã tạo Master Prompt V7 bằng OpenAI API!",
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
