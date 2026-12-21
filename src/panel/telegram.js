/**
 * Telegram Bot & Queue tab — Safe pairing (pairCode / pending confirmation / explicit Chat ID)
 * and explicit "Xóa Webhook" button.
 */

import { $, esc, setBanner, showToast } from "./dom.js";
import { state, sendBg } from "./state.js";

const QUEUE_STATUS_LABELS = {
  pending: "Chờ xử lý",
  fetching: "Đang lấy SP",
  producing: "Đang tạo",
  captcha: "Cần Captcha",
  review: "Cần duyệt",
  ready: "Sẵn sàng",
  partial: "Một phần",
  failed: "Lỗi",
  done: "Đã xong",
};

export async function refreshTelegramState() {
  const res = await sendBg({ type: "TELEGRAM_STATE" });
  if (!res || res.error) return;
  state.telegram = res;
  renderTelegramPanel();
}

function renderTelegramPanel() {
  const tg = state.telegram;
  if (!tg) return;

  const badge = $("tg-status-badge");
  if (badge) {
    if (tg.enabled && tg.chatId) {
      badge.textContent = tg.botUsername ? `@${tg.botUsername} · Đã ghép` : "Đang chạy";
      badge.className = "chip chip-success";
    } else if (tg.enabled) {
      badge.textContent = "Chờ ghép nối";
      badge.className = "chip chip-warn";
    } else {
      badge.textContent = "Tắt";
      badge.className = "chip";
    }
  }

  const chkEnabled = $("chk-tg-enabled");
  const chkFetch = $("chk-tg-autofetch");
  const chkProd = $("chk-tg-autoproduce");
  const inputChat = $("input-tg-chatid");
  const pairCodeEl = $("tg-pair-code");

  if (chkEnabled) chkEnabled.checked = !!tg.enabled;
  if (chkFetch) chkFetch.checked = tg.autoFetch !== false;
  if (chkProd) chkProd.checked = tg.autoProduce !== false;
  if (inputChat && document.activeElement !== inputChat) {
    inputChat.value = tg.chatId || "";
  }
  if (pairCodeEl) pairCodeEl.textContent = tg.pairCode || "------";

  const pendingBox = $("tg-pending-pair");
  const pendingInfo = $("tg-pending-pair-info");
  if (pendingBox && pendingInfo) {
    if (tg.pendingPair?.chatId && !tg.chatId) {
      const who = [tg.pendingPair.fromName, tg.pendingPair.username ? `@${tg.pendingPair.username}` : ""].filter(Boolean).join(" · ");
      pendingInfo.textContent = `Người nhắn: ${who || "Không rõ tên"} (Chat ID: ${tg.pendingPair.chatId}). Bấm Xác nhận nếu đây là tài khoản của bạn.`;
      pendingBox.classList.remove("hidden");
    } else {
      pendingBox.classList.add("hidden");
    }
  }

  const queue = Array.isArray(tg.queue) ? tg.queue : [];
  const qCount = $("tg-queue-count");
  if (qCount) qCount.textContent = String(queue.length);

  const navBadge = $("badge-tg-count");
  const pendingCount = queue.filter((q) => ["pending", "fetching", "producing", "captcha"].includes(q.status)).length;
  if (navBadge) {
    navBadge.textContent = String(pendingCount);
    navBadge.classList.toggle("hidden", pendingCount === 0);
  }

  const list = $("tg-queue-list");
  if (!list) return;
  if (!queue.length) {
    list.innerHTML = '<div class="empty-state">Hàng đợi Telegram đang trống.</div>';
    return;
  }

  list.innerHTML = queue
    .map((item) => {
      const tone = item.status === "ready" ? "chip-success"
        : item.status === "captcha" || item.status === "review" ? "chip-warn"
          : item.status === "failed" ? "chip-danger"
            : "chip-accent";
      return `<div class="queue-row" data-id="${esc(item.id)}">
        <div class="queue-row-top">
          <div class="queue-row-title">${esc(item.title || item.url)}</div>
          <span class="chip ${tone}">${esc(QUEUE_STATUS_LABELS[item.status] || item.status)}</span>
        </div>
        <div class="muted-xs">${esc(item.note || item.url)}</div>
        <div class="btn-row">
          ${item.status === "captcha" ? `<button class="btn btn-primary btn-sm" data-act="captcha" data-id="${esc(item.id)}">Mở Captcha</button>` : ""}
          ${["pending", "failed", "partial"].includes(item.status) ? `<button class="btn btn-secondary btn-sm" data-act="fetch" data-id="${esc(item.id)}">Lấy SP</button>` : ""}
          ${item.productId ? `<button class="btn btn-ghost btn-sm" data-act="produce" data-id="${esc(item.id)}">Đưa Grok</button>` : ""}
          <button class="btn btn-danger-ghost btn-sm" data-act="remove" data-id="${esc(item.id)}">Xóa</button>
        </div>
      </div>`;
    })
    .join("");

  list.querySelectorAll("button[data-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const act = btn.dataset.act;
      if (act === "captcha") await sendBg({ type: "TELEGRAM_OPEN_CAPTCHA", id });
      else if (act === "fetch") await sendBg({ type: "TELEGRAM_FETCH_ONE", id });
      else if (act === "produce") await sendBg({ type: "TELEGRAM_PRODUCE", id });
      else if (act === "remove") await sendBg({ type: "TELEGRAM_REMOVE", id });
      await refreshTelegramState();
    });
  });
}

export function initTelegramPanel() {
  $("btn-tg-save")?.addEventListener("click", async () => {
    const token = $("input-tg-token")?.value?.trim() || "";
    const chatId = $("input-tg-chatid")?.value?.trim() || "";
    const res = await sendBg({
      type: "TELEGRAM_SAVE",
      token,
      chatId,
      enabled: !!$("chk-tg-enabled")?.checked,
      autoFetch: !!$("chk-tg-autofetch")?.checked,
      autoProduce: !!$("chk-tg-autoproduce")?.checked,
    });
    if (res?.ok === false) {
      setBanner(res.error || "Không lưu được cấu hình Telegram.", "error");
      return;
    }
    const tokenInput = $("input-tg-token");
    if (tokenInput) tokenInput.value = "";
    state.telegram = res;
    renderTelegramPanel();
    showToast("Đã lưu cấu hình Telegram.", "success");
  });

  $("btn-tg-poll")?.addEventListener("click", async () => {
    const res = await sendBg({ type: "TELEGRAM_POLL" });
    if (res && !res.error) {
      state.telegram = res;
      renderTelegramPanel();
      showToast("Đã kiểm tra tin nhắn mới.");
    }
  });

  $("btn-tg-delete-webhook")?.addEventListener("click", async () => {
    const res = await sendBg({ type: "TELEGRAM_DELETE_WEBHOOK" });
    if (res?.ok) {
      setBanner(res.message || "Đã xóa Webhook Telegram.", "success");
      await refreshTelegramState();
    } else {
      setBanner(res?.error || "Không xóa được Webhook.", "error");
    }
  });

  $("btn-tg-confirm-pair")?.addEventListener("click", async () => {
    const res = await sendBg({ type: "TELEGRAM_CONFIRM_PAIR" });
    if (res?.ok) {
      setBanner(res.message || "Đã xác nhận ghép nối Telegram!", "success");
      await refreshTelegramState();
    } else {
      setBanner(res?.error || "Không xác nhận được ghép nối.", "error");
    }
  });

  $("btn-tg-reject-pair")?.addEventListener("click", async () => {
    await sendBg({ type: "TELEGRAM_REJECT_PAIR" });
    showToast("Đã từ chối yêu cầu ghép nối.");
    await refreshTelegramState();
  });

  $("btn-tg-regen-code")?.addEventListener("click", async () => {
    const res = await sendBg({ type: "TELEGRAM_REGENERATE_PAIR" });
    if (res?.ok) {
      await refreshTelegramState();
      showToast("Đã tạo mã ghép nối mới.", "success");
    }
  });

  $("btn-tg-drain")?.addEventListener("click", async () => {
    const res = await sendBg({ type: "TELEGRAM_DRAIN" });
    if (res?.ok === false) setBanner(res.error || "Không chạy được hàng đợi.", "warning");
    else showToast("Đã bắt đầu chạy hàng đợi Telegram.", "success");
    await refreshTelegramState();
  });

  $("btn-tg-clear-done")?.addEventListener("click", async () => {
    await sendBg({ type: "TELEGRAM_CLEAR_DONE" });
    await refreshTelegramState();
    showToast("Đã dọn các mục hoàn tất.");
  });
}
