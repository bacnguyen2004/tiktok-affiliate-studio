/** Runs inside the ChatGPT tab. Must not close over imports. */

export async function fillChatGptComposer(payload) {
  const logs = [];
  const note = (line) => { logs.push(String(line)); };
  const fail = (error, extra = {}) => ({
    ok: false, filled: false, attached: 0, productFiles: 0, allFilesReady: false, sent: false,
    inputFound: false, logs, error, ...extra,
  });

  try {
  const automatic = !!payload?.automatic;
  const manual = !!payload?.manual;
  const clearFirst = payload?.clearFirst !== false;
  const text = String(payload?.text || "");
  const imageBagKey = String(payload?.imageBagKey || "");
  const imageUrls = (payload?.imageUrls || []).filter(Boolean).slice(0, 6);
  if (!text) return fail("Chưa có yêu cầu tạo prompt.");
  if (!imageBagKey && !imageUrls.length) return fail("Chọn ảnh sản phẩm trước khi mở GPT.");

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function deepQuery(selector, root = document) {
    const out = [...root.querySelectorAll(selector)];
    for (const host of root.querySelectorAll("*")) {
      if (host.shadowRoot) out.push(...deepQuery(selector, host.shadowRoot));
    }
    return out;
  }

  function boxOf(el) {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const hidden = style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0;
    return { rect, hidden };
  }

  function visible(el) {
    if (!el) return false;
    const { rect, hidden } = boxOf(el);
    return !hidden && rect.width >= 8 && rect.height >= 8;
  }

  function labelOf(el) {
    return `${el.getAttribute?.("aria-label") || ""} ${el.getAttribute?.("data-testid") || ""} ${el.id || ""} ${el.getAttribute?.("title") || ""}`.toLowerCase();
  }

  function findComposer() {
    const nodes = deepQuery("#pending-conversation-input, #prompt-textarea, [data-composer-markdown], [data-mobile-composer-prompt], .ProseMirror[role='textbox'], [contenteditable='true'], textarea");
    const ranked = [...new Set(nodes)]
      .map((el) => ({ el, ...boxOf(el) }))
      .filter((item) => !item.hidden && item.rect.width >= 80 && item.rect.height >= 8);
    ranked.sort((a, b) => b.rect.bottom - a.rect.bottom || b.rect.width - a.rect.width);
    return ranked[0]?.el || null;
  }

  function findStop() {
    return deepQuery("button, [role='button']").find((el) => visible(el) && /stop|dừng/.test(labelOf(el)));
  }

  let composer = null;
  for (let i = 0; i < 30 && !composer; i += 1) {
    composer = findComposer();
    if (!composer) await sleep(400);
  }
  if (!composer) {
    const loggedOut = deepQuery("[data-testid='login-button'], [data-testid='signup-button']").some(visible)
      || /log in|sign up|đăng nhập/i.test(document.body?.innerText || "");
    return {
      ok: false,
      filled: false,
      attached: 0,
      productFiles: 0,
      allFilesReady: false,
      sent: false,
      error: loggedOut
        ? "Chưa thấy ô chat. Mở chatgpt.com, đăng nhập, rồi bấm lại."
        : "Trang ChatGPT chưa hiện ô nhập. Bấm vào ô chat rồi thử lại.",
    };
  }
  if (findStop()) {
    return {
      ok: false,
      filled: false,
      attached: 0,
      productFiles: 0,
      allFilesReady: false,
      sent: false,
      error: "ChatGPT đang trả lời. Đợi xong rồi bấm lại.",
    };
  }

  function composerText() {
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) return composer.value || "";
    return composer.innerText || composer.textContent || "";
  }

  function copyCount() {
    const now = composerText();
    const needle = text.slice(0, 40);
    if (!needle) return 0;
    let count = 0;
    let from = 0;
    while (from < now.length) {
      const at = now.indexOf(needle, from);
      if (at < 0) break;
      count += 1;
      from = at + needle.length;
    }
    return count;
  }

  function replacePlain(value) {
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
      const proto = composer instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (set) set.call(composer, value);
      else composer.value = value;
      composer.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    composer.focus();
    document.execCommand("selectAll", false);
    document.execCommand("delete", false);
    composer.textContent = value;
    composer.dispatchEvent(new InputEvent("input", { bubbles: true, data: value, inputType: "insertText" }));
  }

  if (automatic) {
    try {
      const project = payload?.targetUrl
        ? new URL(payload.targetUrl).pathname.match(/^\/g\/(g-[^/]+)/)?.[1]?.split("-").slice(0, 3).join("-")
        : "";
      if (!/^https:\/\/(www\.)?chatgpt\.com$/.test(location.origin) ||
          (project && !location.pathname.startsWith("/g/" + project)) ||
          document.querySelector("[data-testid='login-button']")?.getClientRects().length) {
        return fail("Kiểm tra đăng nhập và quyền truy cập GPT Project.");
      }
    } catch {
      return fail("Link GPT Project không hợp lệ.");
    }
  }

  // Clear everything first (user request): new chat if needed, then empty composer.
  async function clickNewChat() {
    const btn = deepQuery("button, a, [role='button']").find((el) => {
      if (!visible(el)) return false;
      const label = `${labelOf(el)} ${el.textContent || ""}`.toLowerCase();
      return /new chat|chat mới|bắt đầu cuộc trò chuyện mới|temporary chat/.test(label)
        || el.getAttribute?.("data-testid") === "create-new-chat-button";
    });
    if (!btn) return false;
    btn.click();
    note("Đã bấm New chat");
    await sleep(900);
    return true;
  }

  if (clearFirst) {
    const hasTurns = !!document.querySelector('[data-message-author-role="user"], [data-message-author-role="assistant"]');
    if (hasTurns) {
      note("Chat đã có tin — thử New chat rồi gửi");
      const ok = await clickNewChat();
      if (!ok && automatic && !manual) {
        return fail("ChatGPT đang có nội dung. Cần mở chat mới trong Project.");
      }
      await sleep(400);
    }
    if (composerText().trim()) {
      note("Xóa hết chữ trong ô chat");
      replacePlain("");
      await sleep(150);
    }
  }

  composer.focus();
  composer.click();
  const marker = text.slice(0, 24);
  if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
    replacePlain(text);
  } else {
    replacePlain("");
    await sleep(80);
    const data = new DataTransfer();
    data.setData("text/plain", text);
    composer.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
    await sleep(200);
    if (copyCount() !== 1) {
      try {
        document.execCommand("insertText", false, text);
      } catch {
        /* paste is the main path */
      }
      await sleep(200);
    }
    if (copyCount() !== 1) replacePlain(text);
  }
  const filled = composerText().includes(marker) && copyCount() === 1;

  function base64ToFile(base64, name, type) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name || "product.jpg", { type: type || "image/jpeg" });
  }

  function dataUrlToFile(dataUrl, index) {
    const match = String(dataUrl).match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (!match) return null;
    const type = match[1];
    const ext = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg" }[type] || "jpg";
    return base64ToFile(match[2], `product-${index + 1}.${ext}`, type);
  }

  async function loadFiles() {
    // Primary: data URLs passed like Grok (works in executeScript).
    const fromUrls = [];
    for (let index = 0; index < imageUrls.length; index++) {
      const url = imageUrls[index];
      try {
        if (String(url).startsWith("data:image")) {
          const file = dataUrlToFile(url, index);
          if (file) fromUrls.push(file);
          continue;
        }
        const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) continue;
        const blob = await res.blob();
        if (blob.size < 32 || !blob.type.startsWith("image/")) continue;
        const ext = { "image/webp": "webp", "image/png": "png", "image/avif": "avif" }[blob.type] || "jpg";
        fromUrls.push(new File([blob], `product-${index + 1}.${ext}`, { type: blob.type }));
      } catch {
        /* skip */
      }
    }
    if (fromUrls.length) return fromUrls;

    // Fallback: ask background for packed session images.
    if (imageBagKey && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      try {
        const res = await chrome.runtime.sendMessage({ type: "GET_GPT_WEB_IMAGES", key: imageBagKey });
        const items = res?.items;
        if (Array.isArray(items) && items.length) {
          return items.map((item, index) => base64ToFile(
            item.base64,
            item.name || `product-${index + 1}.jpg`,
            item.type || "image/jpeg",
          )).filter((file) => file?.size > 32);
        }
        note(`GET_GPT_WEB_IMAGES · ${res?.error || "empty"}`);
      } catch (error) {
        note(`GET_GPT_WEB_IMAGES lỗi · ${error.message || error}`);
      }
    }
    return [];
  }

  const files = await loadFiles();
  note(`Load files · urls=${imageUrls.length} got=${files.length}`);

  function composerRoot() {
    const form = composer.closest?.("form");
    if (form) return form;
    for (let el = composer.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.matches?.("main, [role=main]")) break;
      if (el.querySelector?.('input[type=file], button[type=submit], [data-testid=send-button]')) return el;
    }
    return composer.closest?.('[data-type="unified-composer"], #composer-background, [class*="composer"]')
      || composer.parentElement;
  }

  function previewCount(root = composerRoot()) {
    if (!root?.querySelectorAll) return 0;
    const images = deepQuery("img", root).filter((img) => {
      const { rect, hidden } = boxOf(img);
      return !hidden && rect.width >= 24 && rect.height >= 24;
    });
    const chips = deepQuery("button, [role='button']", root).filter((button) => {
      const label = labelOf(button);
      return /remove|xóa|delete|dismiss/.test(label) && /file|ảnh|image|photo|attachment|tệp|media/.test(label);
    });
    const slots = [];
    for (const img of images) {
      const r = img.getBoundingClientRect();
      const hit = slots.some((s) => Math.abs(s.left - r.left) < 12 && Math.abs(s.top - r.top) < 12);
      if (!hit) slots.push({ left: r.left, top: r.top });
    }
    return Math.max(slots.length, chips.length);
  }

  function imageInput() {
    const local = deepQuery("input[type='file']", composerRoot());
    const inputs = local.length ? local : deepQuery("input[type='file']");
    return inputs.find((el) => el.id === "upload-files" || el.id === "file-upload")
      || inputs.find((el) => el.multiple && /image|\*/i.test(el.accept || "*"))
      || inputs.find((el) => /image|\*/i.test(el.accept || ""))
      || inputs[0]
      || null;
  }

  function assignFiles(input, list) {
    if (!input || !list.length) return 0;
    try {
      const transfer = new DataTransfer();
      for (const file of list) transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return input.files?.length || 0;
    } catch {
      return 0;
    }
  }

  function pasteFiles(target, list) {
    if (!target || !list.length) return false;
    try {
      const transfer = new DataTransfer();
      for (const file of list) transfer.items.add(file);
      target.focus?.();
      target.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true, cancelable: true, clipboardData: transfer,
      }));
      return true;
    } catch {
      return false;
    }
  }

  function dropFiles(target, list) {
    if (!target || !list.length || typeof DragEvent !== "function") return false;
    try {
      const transfer = new DataTransfer();
      for (const file of list) transfer.items.add(file);
      const opts = { bubbles: true, cancelable: true, dataTransfer: transfer };
      for (const type of ["dragenter", "dragover", "drop"]) {
        target.dispatchEvent(new DragEvent(type, opts));
      }
      return true;
    } catch {
      return false;
    }
  }

  // Same strategy as Grok: file input first, else paste, wait for thumbnails. Extras OK.
  let input = imageInput();
  note(`File input · ${input ? `found#${input.id || input.accept || "anon"}` : "missing"}`);
  let attached = 0;
  if (files.length) {
    if (input) {
      const n = assignFiles(input, files);
      note(`Assign input.files · ${n}`);
    } else {
      pasteFiles(composer, files);
      note("Paste files vào composer (không thấy input)");
    }
    for (let i = 0; i < 60; i++) {
      attached = previewCount();
      if (attached >= 1) break;
      await sleep(250);
    }
    note(`Preview after input/paste · ${attached}`);
    if (attached < 1) {
      pasteFiles(composer, files);
      pasteFiles(composerRoot(), files);
      dropFiles(composer, files);
      dropFiles(composer.parentElement, files);
      input = imageInput();
      if (input) assignFiles(input, files);
      for (let i = 0; i < 40; i++) {
        attached = Math.max(attached, previewCount(), input?.files?.length || 0);
        if (attached >= 1) break;
        await sleep(250);
      }
      note(`Preview after retry · ${attached}`);
    }
  }

  const wanted = imageBagKey ? files.length : imageUrls.length;
  const result = (sent, error = "") => ({
    ok: sent,
    filled,
    attached,
    productFiles: files.length,
    sent,
    error,
    inputFound: !!input,
    logs,
    allFilesReady: wanted > 0 && files.length === wanted && attached >= 1,
  });
  if (!filled) return result(false, "Chưa điền đủ nội dung. Chưa gửi.");
  if (!files.length) return result(false, "Không tải được ảnh sản phẩm từ Studio. Chưa gửi.");
  if (!imageBagKey && files.length !== imageUrls.length) {
    return result(false, `Chỉ tải được ${files.length}/${imageUrls.length} ảnh sản phẩm. Chưa gửi.`);
  }
  if (attached < 1) {
    return result(false, "Chưa gắn được ảnh vào ô chat. Thử lại hoặc kéo ảnh vào ChatGPT rồi bấm Gửi.");
  }

  function sendButton() {
    const softDisabled = (el) => el.disabled || el.getAttribute?.("aria-disabled") === "true";
    const candidates = deepQuery("button, [role='button']").filter((el) => {
      if (!visible(el)) return false;
      return !/stop|dừng|voice|dictat|microphone|ghi âm|giọng nói/.test(labelOf(el));
    });
    const known = candidates.find((el) => !softDisabled(el) && (
      el.getAttribute?.("data-testid") === "send-button"
      || el.id === "composer-submit-button"
      || el.hasAttribute?.("data-composer-submit")
      || /send-button|composer-submit/i.test(el.getAttribute?.("data-testid") || "")
    ));
    if (known) return known;
    const named = candidates.filter((el) => !softDisabled(el) && /send|gửi/i.test(
      `${el.getAttribute?.("aria-label") || ""} ${el.title || ""} ${el.textContent || ""}`.trim()));
    const form = composer.closest?.("form");
    const match = named.find((el) => composerRoot()?.contains?.(el))
      || (named.length === 1 ? named[0] : null)
      || candidates.find((el) => !softDisabled(el) && form?.contains(el) && el.getAttribute("type") === "submit");
    if (match) return match;
    const box = composer.getBoundingClientRect();
    const near = candidates.filter((el) => {
      if (softDisabled(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top >= box.top - 40
        && r.top <= box.bottom + 140
        && r.left >= box.left - 10
        && Math.abs(r.width - r.height) < 12
        && r.width >= 28 && r.width <= 72
        && (el.querySelector("svg") || /↑|➤|➜/.test(el.textContent || ""));
    });
    const byLabel = near.find((el) => /gửi|send/i.test(el.getAttribute?.("aria-label") || ""));
    if (byLabel) return byLabel;
    // Black circular ↑ button at the right of the composer (ChatGPT Project UI).
    const rightMost = [...near].sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)[0];
    if (rightMost) return rightMost;
    const mic = deepQuery("button, [role='button']").find((el) => visible(el)
      && /dictat|microphone|nhập bằng giọng nói|đọc chính tả|ghi âm|bật mic/.test(labelOf(el)));
    if (mic) {
      const m = mic.getBoundingClientRect();
      const arrows = near.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= m.right - 4 && r.left - m.right < 72 && Math.abs(r.bottom - m.bottom) < 24;
      });
      if (arrows[0]) return arrows[0];
    }
    return null;
  }

  const deadline = Date.now() + 60000;
  let ready = 0;
  let reason = "";
  while (Date.now() < deadline) {
    await sleep(250);
    const root = composerRoot();
    const seen = previewCount(root);
    if (seen >= 1) attached = Math.max(attached, seen);
    const busy = root?.querySelectorAll?.('[data-uploading="true"], [role="progressbar"]') || [];
    const uploading = [...busy].some((el) => visible(el) && el.getAttribute("aria-valuenow") !== "100");
    const send = sendButton();
    reason = attached < 1
      ? "Chưa thấy ảnh trong ô chat"
      : uploading
        ? "Ảnh đang tải"
        : !send
          ? "Chưa tìm thấy nút Gửi"
          : "";
    if (attached >= 1 && !uploading) {
      ready += 1;
      if (ready < 2 && send) continue;
      if (ready < 2 && !send) continue;
    } else {
      ready = 0;
      continue;
    }
    note(`Ready to send · attached=${attached} send=${send ? "yes" : "enter"}`);
    if (automatic && !manual && !(await chrome.storage.local.get("webAuto")).webAuto) {
      return result(false, "Đã tắt tự động.");
    }
    if (findStop() || copyCount() !== 1) {
      return result(false, "Nội dung ChatGPT đã thay đổi. Chưa gửi.");
    }
    const turns = () => deepQuery('[data-message-author-role="user"]');
    const assistants = () => deepQuery('[data-message-author-role="assistant"]');
    const track = (text.match(/Studio-\d+-[0-9a-f-]{8,}/i) || [marker])[0];
    const before = turns().length;
    const assistantsBefore = assistants().length;
    const pathBefore = globalThis.location?.pathname || "";
    const clickSend = (button) => {
      if (!button) return;
      if (button.dispatchEvent && typeof PointerEvent === "function") {
        const rect = button.getBoundingClientRect();
        const point = {
          bubbles: true, cancelable: true, composed: true, pointerType: "mouse", isPrimary: true,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
        };
        for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
          const EventType = type.startsWith("pointer") ? PointerEvent : MouseEvent;
          button.dispatchEvent(new EventType(type, { ...point, buttons: type.endsWith("down") ? 1 : 0 }));
        }
      }
      if (!button.disabled) button.click();
    };
    const pressEnter = () => {
      if (typeof KeyboardEvent !== "function") return;
      composer.focus?.();
      for (const type of ["keydown", "keypress", "keyup"]) {
        composer.dispatchEvent(new KeyboardEvent(type, {
          key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true,
        }));
      }
    };
    const confirmed = (startedAt) => {
      if (findStop()) return true;
      try {
        if (document.querySelector?.('.result-streaming, [aria-busy="true"], [data-is-streaming="true"]')) return true;
      } catch { /* ignore */ }
      const users = turns();
      if (users.some((el) => el.textContent.includes(track) || el.textContent.includes("Studio-"))) return true;
      if (users.length > before) return true;
      if (assistants().length > assistantsBefore) return true;
      const pathNow = globalThis.location?.pathname || "";
      if (/\/c\//.test(pathNow) && pathNow !== pathBefore) return true;
      if (!composerText().trim() && previewCount() === 0 && Date.now() - startedAt > 1500) return true;
      return false;
    };
    clickSend(send);
    pressEnter();
    const startedAt = Date.now();
    for (let i = 0; i < 120; i++) {
      await sleep(250);
      if (confirmed(startedAt)) return result(true);
      if (i === 6 || i === 18 || i === 36) {
        const again = sendButton();
        if (!findStop() && composerText().trim()
          && (!automatic || manual || (await chrome.storage.local.get("webAuto")).webAuto)) {
          clickSend(again);
          pressEnter();
        }
      }
    }
    if (confirmed(startedAt)) return result(true);
    return result(false, "Đã bấm Gửi nhưng chưa xác nhận được tin mới. Kiểm tra ChatGPT trước khi gửi lại.");
  }
  return result(false, reason + ` sau 60 giây (${attached}/${wanted} ảnh).`);
  } catch (error) {
    note(`Crash · ${error?.message || error}`);
    return fail(error?.message || "Lỗi khi điền ChatGPT.", { logs });
  }
}
