/**
 * Step 2: Product image gallery selection, pack download, and character reference photos.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, switchTab, notifyStateChange, onStateChange } from "./state.js";
import { suggestSelectedImages } from "../core/image-filter.js";
import { extractCharacterPhotos } from "../core/character-photos.js";

let editingCharPhotos = [];

export async function refreshCharacters() {
  const res = await sendBg({ type: "LIST_CHARACTERS" });
  if (!res?.ok) return;
  state.characters = res.characters || [];
  renderCharacterControls();
  notifyStateChange();
}

function renderImageGrid() {
  const grid = $("image-grid");
  const countEl = $("selected-img-count");
  const p = state.currentProject;
  if (!grid) return;

  if (!p?.product) {
    grid.innerHTML = '<div class="muted-sm">Chọn hoặc lấy sản phẩm ở Bước 1 trước.</div>';
    if (countEl) countEl.textContent = "0";
    return;
  }

  const gallery = p.product.gallery || p.product.coverImages || [];
  const selected = new Set(p.selectedImages || []);
  if (countEl) countEl.textContent = String(selected.size);

  if (!gallery.length) {
    grid.innerHTML = '<div class="muted-sm">Sản phẩm này chưa có ảnh trong bộ sưu tập.</div>';
    return;
  }

  const orderMap = new Map();
  (p.selectedImages || []).forEach((u, i) => orderMap.set(u, i + 1));

  grid.innerHTML = gallery
    .map((url, idx) => {
      const isSel = selected.has(url);
      const badge = isSel ? `<span class="img-tile-badge">${orderMap.get(url)}</span>` : "";
      return `<button type="button" class="img-tile ${isSel ? "selected" : ""}" data-idx="${idx}" title="Bấm để chọn/bỏ ảnh">
        <img src="${esc(url)}" loading="lazy" alt="Ảnh ${idx + 1}" />
        ${badge}
      </button>`;
    })
    .join("");

  grid.querySelectorAll(".img-tile").forEach((tile) => {
    tile.addEventListener("click", async () => {
      const idx = Number(tile.dataset.idx);
      const url = gallery[idx];
      if (!url) return;
      const cur = [...(state.currentProject.selectedImages || [])];
      const pos = cur.indexOf(url);
      if (pos !== -1) cur.splice(pos, 1);
      else {
        if (cur.length >= 6) {
          showToast("Tối đa 6 ảnh sản phẩm.", "warning");
          return;
        }
        cur.push(url);
      }
      await saveSelection(cur);
    });
  });
}

async function saveSelection(urls) {
  const p = state.currentProject;
  if (!p?.productId) return;
  const res = await sendBg({ type: "SET_SELECTED_IMAGES", productId: p.productId, urls });
  if (!res?.ok) {
    setBanner(res?.error || "Không lưu được danh sách ảnh.", "error");
    return;
  }
  state.currentProject = res.project || { ...p, selectedImages: urls };
  notifyStateChange();
}

function renderCharacterControls() {
  const p = state.currentProject;
  const chk = $("chk-use-character");
  const sec = $("character-section");
  const sel = $("select-character");

  const enabled = !!(p && !p.characterDisabled);
  if (chk) chk.checked = enabled;
  if (sec) sec.classList.toggle("hidden", !enabled);

  if (sel) {
    if (!state.characters.length) {
      sel.innerHTML = '<option value="">— Chưa có nhân vật —</option>';
    } else {
      sel.innerHTML = state.characters
        .map((c) => `<option value="${esc(c.id)}">${esc(c.name || "Nhân vật")} (${extractCharacterPhotos(c).length} ảnh)</option>`)
        .join("");
      if (p?.characterId) sel.value = p.characterId;
    }
  }
}

function renderEditingCharPhotos() {
  const strip = $("char-photo-preview");
  if (!strip) return;
  strip.innerHTML = editingCharPhotos
    .map((src, i) => `<img src="${esc(src)}" alt="Ảnh nhân vật ${i + 1}" />`)
    .join("");
}

export function initImagesPanel() {
  onStateChange(() => {
    renderImageGrid();
    renderCharacterControls();
    renderCleanRefs();
  });

  $("btn-generate-clean-refs")?.addEventListener("click", () => generateCleanRefs());
  $("btn-clear-clean-refs")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) return;
    const res = await sendBg({ type: "SET_CLEAN_REFS_PREFS", productId: p.productId, clear: true });
    if (res?.ok && res.project) { state.currentProject = res.project; notifyStateChange(); showToast("Đã xóa ảnh SP sạch.", "success"); }
    else setBanner(res?.error || "Không xóa được ảnh sạch.", "error");
  });
  $("chk-use-clean-refs")?.addEventListener("change", async (ev) => {
    const p = state.currentProject;
    if (!p?.productId) return;
    const res = await sendBg({ type: "SET_CLEAN_REFS_PREFS", productId: p.productId, useCleanRefsForGrok: !!ev.target.checked });
    if (res?.ok && res.project) { state.currentProject = res.project; notifyStateChange(); }
  });

  $("btn-img-suggest")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.product) return;
    const suggested = suggestSelectedImages(p.product);
    await saveSelection(suggested);
    showToast(`Đã chọn ${suggested.length} ảnh gợi ý tốt nhất.`, "success");
  });

  $("btn-img-clear")?.addEventListener("click", async () => {
    await saveSelection([]);
  });

  $("btn-download-pack")?.addEventListener("click", async () => {
    const p = state.currentProject;
    if (!p?.productId) return;
    setBanner("Đang tải gói ảnh + product.json về máy...", "info");
    const res = await sendBg({
      type: "DOWNLOAD_SELECTED",
      productId: p.productId,
      urls: p.selectedImages || [],
    });
    if (res?.ok) {
      setBanner(`Đã tải ${res.imageCount} ảnh vào thư mục ${res.folder}`, "success");
    } else {
      setBanner(res?.error || "Không tải được gói ảnh.", "error");
    }
  });

  $("btn-next-prompt")?.addEventListener("click", () => switchTab("prompt"));

  $("chk-use-character")?.addEventListener("change", async (e) => {
    const p = state.currentProject;
    if (!p?.productId) return;
    const useChar = !!e.target.checked;
    const charId = useChar ? ($("select-character")?.value || state.characters[0]?.id || null) : null;
    const res = await sendBg({
      type: "ASSIGN_CHARACTER",
      productId: p.productId,
      characterId: charId,
      disabled: !useChar,
    });
    if (res?.ok && res.project) {
      state.currentProject = res.project;
      notifyStateChange();
    }
  });

  $("select-character")?.addEventListener("change", async (e) => {
    const p = state.currentProject;
    if (!p?.productId) return;
    const res = await sendBg({
      type: "ASSIGN_CHARACTER",
      productId: p.productId,
      characterId: e.target.value || null,
      disabled: false,
    });
    if (res?.ok && res.project) {
      state.currentProject = res.project;
      notifyStateChange();
    }
  });

  $("btn-char-new")?.addEventListener("click", () => {
    editingCharPhotos = [];
    const nameEl = $("input-char-name");
    const lockEl = $("input-char-lock");
    if (nameEl) nameEl.value = "";
    if (lockEl) lockEl.value = "";
    renderEditingCharPhotos();
    $("character-editor")?.classList.remove("hidden");
  });

  $("btn-char-cancel")?.addEventListener("click", () => {
    $("character-editor")?.classList.add("hidden");
  });

  $("input-char-files")?.addEventListener("change", async (e) => {
    const files = [...(e.target.files || [])].slice(0, 4);
    editingCharPhotos = [];
    for (const file of files) {
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      });
      if (dataUrl.startsWith("data:image")) editingCharPhotos.push(dataUrl);
    }
    renderEditingCharPhotos();
  });

  $("btn-char-save")?.addEventListener("click", async () => {
    const name = $("input-char-name")?.value?.trim() || "";
    const lock = $("input-char-lock")?.value?.trim() || "";
    if (!name) {
      setBanner("Nhập tên nhân vật trước khi lưu.", "warning");
      return;
    }
    const res = await sendBg({
      type: "SAVE_CHARACTER",
      character: {
        id: crypto.randomUUID(),
        name,
        lock,
        images: editingCharPhotos,
        referenceImages: editingCharPhotos,
        isDefault: state.characters.length === 0,
      },
    });
    if (!res?.ok) {
      setBanner(res?.error || "Không lưu được nhân vật.", "error");
      return;
    }
    $("character-editor")?.classList.add("hidden");
    showToast("Đã lưu nhân vật.", "success");
    await refreshCharacters();
  });

  $("btn-char-delete")?.addEventListener("click", async () => {
    const id = $("select-character")?.value;
    if (!id) return;
    const res = await sendBg({ type: "DELETE_CHARACTER", id });
    if (res?.ok) {
      showToast("Đã xóa nhân vật.", "success");
      await refreshCharacters();
    }
  });
}

// v3.6.0: clean studio product refs for Grok (cheapest OpenAI image model).
function renderCleanRefs() {
  const p = state.currentProject;
  const chk = $("chk-use-clean-refs");
  const status = $("clean-ref-status");
  const strip = $("clean-ref-preview");
  const clearBtn = $("btn-clear-clean-refs");
  const clean = Array.isArray(p?.cleanProductImages) ? p.cleanProductImages.filter((x) => x && x.dataUrl) : [];
  if (chk) {
    chk.checked = p?.useCleanRefsForGrok !== false;
    chk.disabled = !p?.productId;
  }
  if (clearBtn) clearBtn.disabled = !clean.length;
  if (status) {
    status.textContent = !p?.productId
      ? "Chọn sản phẩm ở Bước 1 trước."
      : clean.length
        ? "Đã có " + clean.length + " ảnh SP sạch (" + (clean[0].model || "OpenAI") + ")" + (p.useCleanRefsForGrok === false ? " — đang tắt ưu tiên, Grok dùng ảnh gốc." : " — sẽ ưu tiên gửi sang Grok.")
        : "Chưa có ảnh SP sạch.";
  }
  if (strip) {
    strip.textContent = "";
    for (const img of clean) {
      const item = document.createElement("div");
      item.className = "clean-ref-item";
      const el = document.createElement("img");
      el.src = img.dataUrl;
      el.alt = img.label || "Ảnh SP sạch";
      const lab = document.createElement("span");
      lab.textContent = img.label || "";
      item.append(el, lab);
      strip.appendChild(item);
    }
  }
}

async function generateCleanRefs() {
  const p = state.currentProject;
  if (!p?.productId) {
    setBanner("Chọn sản phẩm ở Bước 1 trước.", "warning");
    return;
  }
  if (!(p.selectedImages || []).length) {
    setBanner("Chọn ít nhất 1 ảnh sản phẩm trước khi tạo ảnh sạch.", "warning");
    return;
  }
  const btn = $("btn-generate-clean-refs");
  if (btn) btn.disabled = true;
  const status = $("clean-ref-status");
  if (status) status.textContent = "Đang tạo 2 ảnh SP sạch bằng gpt-image-1-mini... (có thể mất 1–2 phút)";
  setBanner("Đang tạo 2 ảnh SP sạch (Chính diện + Góc 3/4) bằng OpenAI...", "info");
  try {
    const res = await sendBg({
      type: "GENERATE_CLEAN_REFS",
      productId: p.productId,
      imageUrls: p.selectedImages || [],
      cheap: true,
      maxAngles: 2,
    });
    if (!res?.ok) {
      setBanner(res?.error || "Không tạo được ảnh SP sạch.", "error");
      renderCleanRefs();
      return;
    }
    if (res.project) state.currentProject = res.project;
    notifyStateChange();
    setBanner(res.message || "Đã tạo ảnh SP sạch.", "success");
  } finally {
    if (btn) btn.disabled = false;
  }
}
