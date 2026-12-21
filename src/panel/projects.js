/**
 * Step 1: TikTok Shop product fetch, captcha resume, project selector, and SKU selection.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg, switchTab, notifyStateChange } from "./state.js";

const STATUS_LABELS = {
  NEW: "Mới",
  FETCHING: "Đang lấy",
  PRODUCT_READY: "Đã lấy SP",
  PARTIAL: "Thiếu dữ liệu",
  IMAGES_SELECTED: "Đã chọn ảnh",
  PROMPT_READY: "Đã có Prompt",
  GROK_PREPARED: "Đã gửi Grok",
  GENERATING: "Đang tạo video",
  VIDEO_READY: "Video đã xong",
  REVIEWED: "Đã duyệt",
  PUBLISHED: "Đã đăng",
  FAILED: "Lỗi",
  CAPTCHA_REQUIRED: "Cần Captcha",
};

export async function refreshProjects(selectId = null) {
  const res = await sendBg({ type: "LIST_PROJECTS" });
  if (!res?.ok) return;
  state.projects = res.projects || [];
  renderProjectSelect();

  const targetId = selectId || state.currentProject?.productId || state.projects[0]?.productId || "";
  if (targetId) {
    await loadProject(targetId);
  } else {
    state.currentProject = null;
    renderCurrentProduct();
    notifyStateChange();
  }
}

export async function loadProject(productId) {
  if (!productId) return;
  const res = await sendBg({ type: "GET_PROJECT", productId });
  if (!res?.ok || !res.project) return;
  state.currentProject = res.project;
  state.selectedSkuIndex = "";
  state.confirmedSkuPrice = "";
  const sel = $("select-project");
  if (sel) sel.value = productId;
  renderCurrentProduct();
  notifyStateChange();
}

function renderProjectSelect() {
  const sel = $("select-project");
  if (!sel) return;
  if (!state.projects.length) {
    sel.innerHTML = '<option value="">— Chưa có dự án —</option>';
    return;
  }
  sel.innerHTML = state.projects
    .map((p) => {
      const label = (p.title || p.productId).slice(0, 48);
      const st = STATUS_LABELS[p.status] || p.status;
      return `<option value="${esc(p.productId)}">[${esc(st)}] ${esc(label)}</option>`;
    })
    .join("");
  if (state.currentProject?.productId) {
    sel.value = state.currentProject.productId;
  }
}

export function renderCurrentProduct() {
  const p = state.currentProject;
  const empty = $("product-empty");
  const detail = $("product-detail");
  if (!p?.product) {
    empty?.classList.remove("hidden");
    detail?.classList.add("hidden");
    return;
  }
  empty?.classList.add("hidden");
  detail?.classList.remove("hidden");

  const prod = p.product;
  const thumb = $("product-thumb");
  if (thumb) {
    thumb.src = p.selectedImages?.[0] || prod.coverImages?.[0] || prod.gallery?.[0] || "";
  }
  const title = $("product-title");
  if (title) title.textContent = prod.title || "(Không có tiêu đề)";
  const idBadge = $("product-id-badge");
  if (idBadge) idBadge.textContent = `ID: ${p.productId}`;
  const statusBadge = $("product-status-badge");
  if (statusBadge) {
    statusBadge.textContent = STATUS_LABELS[p.status] || p.status;
    statusBadge.className = p.status === "VIDEO_READY"
      ? "chip chip-success"
      : p.status === "GROK_PREPARED"
        ? "chip chip-accent"
        : p.status === "FAILED" || p.status === "PARTIAL"
          ? "chip chip-warn"
          : "chip";
  }
  const priceEl = $("product-price");
  if (priceEl) priceEl.textContent = prod.priceDisplay || prod.price || "Chưa rõ giá";
  const soldEl = $("product-sold");
  if (soldEl) soldEl.textContent = [prod.sold, prod.rating].filter(Boolean).join(" · ");

  const skuSel = $("select-sku");
  const skus = Array.isArray(prod.skus) ? prod.skus : [];
  if (skuSel) {
    const opts = ['<option value="">Tự động theo sản phẩm gốc</option>'];
    skus.forEach((sku, idx) => {
      const priceLabel = sku.priceSource === "sku" && sku.price ? ` — ${sku.price}` : " (chưa có giá riêng)";
      opts.push(`<option value="${idx}">${esc(sku.name || `Phân loại ${idx + 1}`)}${esc(priceLabel)}</option>`);
    });
    skuSel.innerHTML = opts.join("");
    skuSel.value = state.selectedSkuIndex;
  }
  updateSkuNote();

  const descPre = $("product-desc-preview");
  if (descPre) {
    const parts = [prod.description || "(Không có mô tả)", prod.specs ? `\n--- Thông số ---\n${prod.specs}` : ""].filter(Boolean);
    descPre.textContent = parts.join("\n");
  }
}

function updateSkuNote() {
  const note = $("sku-price-note");
  if (!note) return;
  const skus = state.currentProject?.product?.skus || [];
  if (state.selectedSkuIndex === "" || !skus.length) {
    note.textContent = skus.length > 1
      ? `Có ${skus.length} phân loại. Chọn đúng phân loại để đọc giá chính xác.`
      : "";
    return;
  }
  const sku = skus[Number(state.selectedSkuIndex)];
  if (!sku) {
    note.textContent = "";
    return;
  }
  if (sku.priceSource === "sku" && sku.price) {
    note.textContent = `Giá riêng của phân loại này: ${sku.price}`;
  } else {
    note.textContent = "Phân loại này chưa có giá riêng — Studio sẽ bỏ giá trừ khi bạn nhập giá xác nhận bên dưới.";
  }
}

export async function checkPendingCaptcha() {
  const res = await sendBg({ type: "GET_PENDING" });
  const box = $("captcha-box");
  if (box) box.classList.toggle("hidden", !res?.pending);
}

export function initProjectsPanel() {
  $("btn-fetch-product")?.addEventListener("click", async () => {
    const input = $("input-tiktok-url");
    const link = input?.value?.trim() || "";
    if (!link) {
      setBanner("Vui lòng dán link sản phẩm TikTok Shop trước khi bấm Lấy SP.", "warning");
      return;
    }
    const btn = $("btn-fetch-product");
    if (btn) btn.disabled = true;
    setBanner("Đang mở TikTok Shop và trích xuất dữ liệu sản phẩm...", "info");
    try {
      const res = await sendBg({ type: "FETCH_PRODUCT", link });
      await checkPendingCaptcha();
      if (res?.status === "CAPTCHA_REQUIRED") {
        setBanner("TikTok yêu cầu giải Captcha. Giải trên tab vừa mở rồi bấm «Tiếp tục lấy SP».", "warning");
        return;
      }
      if (!res?.ok) {
        setBanner(res?.error || res?.message || "Không lấy được sản phẩm TikTok.", "error");
        return;
      }
      const tone = res.warning ? "warning" : "success";
      setBanner(res.message || "Đã lấy xong sản phẩm TikTok Shop!", tone);
      if (res.product?.productId) {
        await refreshProjects(res.product.productId);
      } else {
        await refreshProjects();
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("btn-captcha-continue")?.addEventListener("click", async () => {
    setBanner("Đang tiếp tục lấy dữ liệu sau khi giải Captcha...", "info");
    const res = await sendBg({ type: "FETCH_CONTINUE" });
    await checkPendingCaptcha();
    if (!res?.ok) {
      setBanner(res?.error || res?.message || "Chưa lấy được sản phẩm sau Captcha.", "error");
      return;
    }
    setBanner(res.message || "Đã lấy sản phẩm thành công!", res.warning ? "warning" : "success");
    await refreshProjects(res.product?.productId || null);
  });

  $("btn-captcha-cancel")?.addEventListener("click", async () => {
    await sendBg({ type: "CANCEL_PENDING" });
    await checkPendingCaptcha();
    showToast("Đã hủy chờ Captcha.");
  });

  $("select-project")?.addEventListener("change", (e) => {
    loadProject(e.target.value);
  });

  $("btn-delete-project")?.addEventListener("click", async () => {
    const id = state.currentProject?.productId;
    if (!id) return;
    const res = await sendBg({ type: "DELETE_PROJECT", productId: id });
    if (res?.ok) {
      showToast("Đã xóa dự án.", "success");
      state.currentProject = null;
      await refreshProjects();
    } else {
      setBanner(res?.error || "Không xóa được dự án.", "error");
    }
  });

  $("select-sku")?.addEventListener("change", (e) => {
    state.selectedSkuIndex = e.target.value;
    updateSkuNote();
  });

  $("input-confirmed-price")?.addEventListener("input", (e) => {
    state.confirmedSkuPrice = e.target.value.trim();
  });

  $("btn-next-images")?.addEventListener("click", () => switchTab("images"));
}
