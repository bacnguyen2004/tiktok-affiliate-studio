/**
 * Step 2: Product image gallery selection, pack download, and character reference photos.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, switchTab, notifyStateChange, onStateChange } from "./state.js";
import { identityImagesForSku, preferSkuIdentityImages, suggestSelectedImages } from "../core/image-filter.js";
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
        if (cur.length >= 8) {
          showToast("Tối đa 8 ảnh sản phẩm.", "warning");
          return;
        }
        cur.push(url);
      }
      await saveSelection(cur);
    });
  });
}

export async function applySkuIdentityPhotos(skuIndex) {
  const p = state.currentProject;
  if (!p?.product || skuIndex === "" || skuIndex == null || skuIndex === "page") return;
  p.selectedSkuIndex = skuIndex;
  const next = identityImagesForSku(p.product, skuIndex);
  const urls = next.length ? next : preferSkuIdentityImages(p.product, p.selectedImages || [], skuIndex);
  const prev = p.selectedImages || [];
  if (urls.length === prev.length && urls.every((url, i) => url === prev[i]) && String(p.selectedSkuIndex) === String(skuIndex)) {
    return;
  }
  await saveSelection(urls, skuIndex);
  showToast(
    urls.length > 1
      ? `Grok dùng ${urls.length} ảnh phân loại (poster combo + từng cây cùng màu). Không gallery.`
      : "Grok dùng 1 ảnh phân loại đang chọn (ô Kích thước).",
    "success",
  );
}

async function saveSelection(urls, skuIndex) {
  const p = state.currentProject;
  if (!p?.productId) return;
  const res = await sendBg({ type: "SET_SELECTED_IMAGES", productId: p.productId, urls, skuIndex });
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
