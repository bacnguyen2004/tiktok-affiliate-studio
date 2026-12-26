/** Runs inside the Grok tab. Must not close over imports. */

export async function fillGrokComposer(payload) {
  const automatic = !!payload?.automatic;
  const manual = !!payload?.manual;
  const clearFirst = payload?.clearFirst !== false;
  const text = String(payload?.text || "");
  const imageBagKey = String(payload?.imageBagKey || "");
  const imageUrls = (payload?.imageUrls || []).filter(Boolean).slice(0, 8);
  const characterDataUrls = (payload?.characterDataUrls || []).filter((url) => String(url).startsWith("data:image")).slice(0, 4);
  if (!text) return { ok: false, filled: false, attached: 0, sent: false, error: "Chưa có prompt." };
  if (!imageBagKey && !imageUrls.length && !characterDataUrls.length) {
    return { ok: false, filled: false, attached: 0, sent: false, error: "Chưa có ảnh sản phẩm để gửi Grok." };
  }

  const expectedProductCount = payload?.expectedProductCount != null
    ? Math.max(0, Number(payload.expectedProductCount) || 0)
    : (imageUrls.length || 0);
  const expectedCharacterCount = payload?.expectedCharacterCount != null
    ? Math.max(0, Number(payload.expectedCharacterCount) || 0)
    : characterDataUrls.length;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function waitFor(predicate, { timeoutMs = 4000, intervalMs = 150 } = {}) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = await predicate();
      if (value) return value;
      if (Date.now() >= deadline) return null;
      await sleep(intervalMs);
    }
  }

  function deepQuery(selector, root = document) {
    if (!root?.querySelectorAll) return [];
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

  function findComposer() {
    const nodes = deepQuery("[contenteditable], [role='textbox'], textarea, .ProseMirror, [data-lexical-editor]");
    const unique = [...new Set(nodes)];
    const ranked = unique
      .map((el) => ({ el, ...boxOf(el) }))
      .filter((item) => !item.hidden && item.rect.width >= 80 && item.rect.height >= 8 && item.rect.bottom > 40);
    ranked.sort((a, b) => b.rect.bottom - a.rect.bottom || b.rect.width - a.rect.width);
    return ranked[0]?.el || null;
  }

  function pokeComposer() {
    const heading = deepQuery("h1, h2, p, div").find((el) => (el.innerText || "").trim() === "Chỉ chờ bạn bắt đầu.");
    const y = heading ? heading.getBoundingClientRect().bottom + 48 : window.innerHeight * 0.62;
    const target = document.elementFromPoint(window.innerWidth / 2, Math.min(y, window.innerHeight - 80));
    if (target && target !== document.body && target !== document.documentElement) {
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      target.click();
    }
  }

  let composer = null;
  for (let i = 0; i < 30 && !composer; i += 1) {
    composer = findComposer();
    if (!automatic && !composer && i % 4 === 3) pokeComposer();
    if (!composer) await sleep(400);
  }
  if (!composer) {
    const onMuse = /muse\.ai$/i.test(location.hostname || "");
    const loggedIn = onMuse
      ? !/log in or create an account|mobile number or email/i.test(document.body?.innerText || "")
      : (!!document.querySelector("img[src*='assets.grok.com/users']") || document.body.innerText.includes("Chỉ chờ bạn bắt đầu"));
    const editable = deepQuery("[contenteditable], textarea, [role='textbox']").length;
    const site = onMuse ? "muse.ai" : "grok.com";
    const why = loggedIn
      ? `Trang đã đăng nhập nhưng chưa thấy ô nhập (ô soạn=${editable}). Bấm vào dòng chat rồi thử lại.`
      : `Chưa thấy ô chat. Mở ${site}, đăng nhập, rồi bấm lại.`;
    return { ok: false, filled: false, attached: 0, sent: false, error: why };
  }

  function composerText() {
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) return composer.value || "";
    return composer.innerText || composer.textContent || "";
  }

  function copyCount() {
    const now = composerText().replace(/\s+/g, "");
    const needle = text.slice(0, 120).replace(/\s+/g, "");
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

  function busy() {
    return deepQuery("button, [role='button']").some(button => visible(button) &&
      /stop-button|stop generation|stop generating|stop response|dừng tạo|dừng phản hồi|^\s*(stop|dừng)\s*$/i.test(labelOf(button)));
  }
  const compactText = (value) => String(value || "").replace(/\s+/g, "");
  const stripMentions = (value) => String(value || "").replace(/@[\w.-]+\.(?:jpe?g|png|webp|avif)\b/gi, "");
  function draftOf(el) {
    if (!el) return "";
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value || "";
    return el.innerText || el.textContent || "";
  }
  function countPosted() {
    // Count posted user messages. The unsent composer draft is not a post.
    const key = compactText(text).slice(0, 120);
    if (!key) return 0;
    const users = deepQuery('[data-message-author-role="user"]');
    if (users.length) {
      return users.filter((el) => compactText(stripMentions(el.innerText || el.textContent || "")).includes(key)).length;
    }
    const page = compactText(document.body?.innerText || "");
    const draft = compactText(stripMentions(draftOf(findComposer())));
    let haystack = page;
    if (draft) {
      const at = haystack.lastIndexOf(draft);
      if (at >= 0) haystack = haystack.slice(0, at) + haystack.slice(at + draft.length);
    }
    let count = 0;
    let from = 0;
    for (;;) {
      const at = haystack.indexOf(key, from);
      if (at < 0) return count;
      const prefix = haystack.slice(Math.max(0, at - 120), at);
      if (!/@[\w.-]+\.(?:jpe?g|png|webp|avif)$/i.test(prefix)) count += 1;
      from = at + key.length;
    }
  }
  const postedBefore = automatic ? countPosted() : 0;
  const freshChat = !!payload?.freshChat;

  function visible(el) {
    const { rect, hidden } = boxOf(el);
    return !hidden && rect.width >= 8 && rect.height >= 8;
  }

  function labelOf(el) {
    if (!el) return "";
    const attr = (name) => (typeof el.getAttribute === "function" ? el.getAttribute(name) : "") || "";
    return `${attr("aria-label")} ${attr("data-testid")} ${attr("title")} ${el.title || ""} ${el.textContent || ""}`.toLowerCase();
  }

  async function startFreshChat() {
    if (!freshChat) return true;
    // Custom Grok bots: "New chat" / "Chat mới" leaves /bot/… for home chat.
    // Stay on the bot page; background already opened a clean bot URL.
    if (/^\/bot\//i.test(location.pathname || "")) return true;
    // Grok Projects: "New chat" can leave /project/… for the home chat. Stay inside the project;
    // the background already opened the clean project URL (old ?chat= stripped).
    if (/^\/project\//i.test(location.pathname || "")) return true;
    const currentChat = () => {
      try { return new URL(location.href || location.origin).searchParams.get("chat") || ""; }
      catch { return ""; }
    };
    const oldProjectChat = /^\/project\//i.test(location.pathname || "") ? currentChat() : "";
    // Home already blank ("Chỉ chờ bạn bắt đầu") — don't click around and break the attach control.
    const blankHome = /chỉ chờ bạn bắt đầu|what do you want to know/i.test(document.body?.innerText || "");
    if (blankHome && !previewCount()) return true;
    if (/^\/project\//i.test(location.pathname || "") && !currentChat() && !previewCount()) return true;
    const candidates = deepQuery("button, a, [role='button'], div");
    const btn = candidates.find((el) => visible(el) && /^(?:chat mới|new chat)$/i.test(String(el.innerText || el.textContent || "").trim()))
      || candidates.find((el) => {
      if (!visible(el)) return false;
      const label = labelOf(el);
      return /^(new chat|temporary chat|chat mới|trò chuyện mới|đoạn chat mới)\b/i.test(label.trim())
        || /\b(new chat|temporary chat|chat mới|trò chuyện mới)\b/i.test(label);
    });
    if (!btn) return true;
    try { btn.click(); } catch { return false; }
    await sleep(1200);
    composer = findComposer() || composer;
    return !oldProjectChat || currentChat() !== oldProjectChat;
  }

  function composerRoot() {
    const form = composer.closest?.("form");
    if (form) return form;
    if (automatic) {
      for (let el = composer.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        if (el.matches("main, [role=main]")) break;
        if (el.querySelector('input[type=file], button[type=submit], [data-testid=send-button], button[aria-label*="send" i], button[aria-label*="gửi" i]')) return el;
      }
    }
    return composer.closest?.("[class*='composer']")
      || composer.closest?.("[class*='Composer']")
      || composer.parentElement;
  }

  function nearComposer(rect) {
    const box = composer.getBoundingClientRect();
    // Only the attach strip on the composer — not thumbs in the posted message above.
    return rect.bottom <= box.bottom + 24 && rect.top >= box.top - 110;
  }

  // Attachment strip often sits beside the textbox; walk up until previews/+N are in scope.
  function attachmentScope() {
    let best = composerRoot() || document.body;
    let el = composer;
    for (let i = 0; i < 10 && el && el !== document.body; i += 1, el = el.parentElement) {
      if (el.matches?.("main, [role=main]")) break;
      const hasFile = !!el.querySelector?.('input[type=file]');
      const hasPlus = [...(el.querySelectorAll?.("span, div, button, p") || [])]
        .some((node) => {
          if (!/^\+\d{1,2}$/.test(String(node.textContent || "").replace(/\s+/g, "").trim())) return false;
          return nearComposer(node.getBoundingClientRect());
        });
      const imgs = deepQuery("img", el).filter((img) => {
        const { rect, hidden } = boxOf(img);
        const src = String(img.currentSrc || img.src || "");
        if (/assets\.grok\.com\/users|avatar|profile/i.test(src)) return false;
        return !hidden && rect.width >= 24 && rect.height >= 24 && nearComposer(rect);
      });
      if (hasFile || hasPlus || imgs.length) best = el;
    }
    return best;
  }

  function overflowExtra(root) {
    let maxExtra = 0;
    for (const el of deepQuery("span, div, button, p", root)) {
      if (!visible(el) || !nearComposer(el.getBoundingClientRect())) continue;
      const raw = String(el.textContent || "").replace(/\s+/g, "").trim();
      // Badge like "+12" on the last thumbnail (Grok collapses surplus files).
      const m = raw.match(/^\+(\d{1,2})$/);
      if (m) maxExtra = Math.max(maxExtra, Number(m[1]));
    }
    return maxExtra;
  }

  function previewCount() {
    const root = attachmentScope();
    if (!root?.querySelectorAll) return 0;
    const images = deepQuery("img", root).filter((img) => {
      const { rect, hidden } = boxOf(img);
      const src = String(img.currentSrc || img.src || "");
      if (/assets\.grok\.com\/users|avatar|profile/i.test(src)) return false;
      return !hidden && rect.width >= 24 && rect.height >= 24 && nearComposer(rect);
    });
    const chips = deepQuery("button, [role='button']", root).filter((button) => {
      if (!nearComposer(button.getBoundingClientRect())) return false;
      const label = labelOf(button);
      return /remove|xóa|delete|dismiss|gỡ/.test(label) && /file|ảnh|image|photo|attachment|tệp|media|preview/.test(label);
    });
    const extra = overflowExtra(root);
    // visible thumbs + files hidden behind "+N"
    return Math.max(images.length + extra, chips.length, extra ? extra + 1 : 0);
  }

  function previewImages(root = attachmentScope()) {
    if (!root?.querySelectorAll) return [];
    return deepQuery("img", root).filter((img) => {
      const { rect, hidden } = boxOf(img);
      const src = String(img.currentSrc || img.src || "");
      if (/assets\.grok\.com\/users|avatar|profile/i.test(src)) return false;
      return !hidden && rect.width >= 24 && rect.height >= 24 && nearComposer(rect);
    });
  }

  function wipeFileInputs(root = attachmentScope()) {
    for (const input of deepQuery("input[type='file']", root)) {
      try {
        const empty = new DataTransfer();
        input.files = empty.files;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch { /* ignore */ }
    }
  }

  async function clearComposerAttachments() {
    const root = attachmentScope();
    for (let round = 0; round < 20; round += 1) {
      const removers = [];
      for (const button of deepQuery("button, [role='button']", root)) {
        if (!visible(button)) continue;
        const label = labelOf(button);
        if (/remove|xóa|delete|dismiss|gỡ|^close$|^×$|^✕$|^x$/.test(label.trim())) removers.push(button);
      }
      // Grok often uses a bare X on each thumbnail (no "remove image" label).
      // Hover the chip first so the control mounts, then click small buttons on/near the img.
      if (previewCount() > 0) {
        for (const img of previewImages(root)) {
          try {
            img.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
            img.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          } catch { /* ignore */ }
          const ir = img.getBoundingClientRect();
          let node = img.parentElement;
          for (let up = 0; up < 5 && node && node !== root; up += 1, node = node.parentElement) {
            for (const btn of deepQuery("button, [role='button']", node)) {
              if (!visible(btn) || removers.includes(btn)) continue;
              const br = btn.getBoundingClientRect();
              if (br.width > 44 || br.height > 44 || br.width < 8 || br.height < 8) continue;
              const nearImg = br.left >= ir.left - 12 && br.right <= ir.right + 24
                && br.top >= ir.top - 16 && br.bottom <= ir.bottom + 16;
              if (nearImg) removers.push(btn);
            }
          }
        }
      }
      const unique = [...new Set(removers)];
      if (!unique.length) break;
      for (const btn of unique.slice(0, 16)) {
        try { btn.click(); } catch { /* ignore */ }
      }
      await sleep(160);
      if (!previewCount()) break;
    }
    wipeFileInputs(root);
    await sleep(80);
  }

  const onGrok = /^https:\/\/(www\.)?grok\.com$/i.test(location.origin);
  const onMuse = /^https:\/\/(www\.)?muse\.ai$/i.test(location.origin);
  const site = onMuse ? "Muse" : "Grok";
  if (!onGrok && !onMuse) {
    return { sent: false, error: `${site} chưa mở đúng. Kiểm tra đăng nhập rồi thử lại.` };
  }
  if (busy()) {
    return { sent: false, error: `${site} đang tạo video. Đóng tab này hoặc Chat mới, rồi Đưa Grok lại.` };
  }
  if (automatic && composerText().trim()) {
    return { sent: false, error: `${site} đang có bản nháp sẵn trong ô chat. Đã giữ nguyên, không xóa đè.` };
  }

  if (freshChat) await startFreshChat();
  if (clearFirst) {
    if (previewCount()) await clearComposerAttachments();
    if (composerText().trim()) {
      replacePlain("");
      await waitFor(() => !composerText().trim(), { timeoutMs: 800, intervalMs: 60 });
    }
  }
  function fileFromDataUrl(dataUrl, name) {
    const match = String(dataUrl).match(/^data:([^;,]+)?;base64,([\s\S]+)$/);
    if (!match) return null;
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    if (bytes.length < 32) return null;
    return new File([bytes], name, { type: match[1] || "image/jpeg" });
  }

  async function fetchProductFile(url, index) {
    if (String(url).startsWith("data:image")) {
      const type = String(url).match(/^data:([^;,]+)/)?.[1] || "";
      const ext = { "image/png": "png", "image/webp": "webp", "image/avif": "avif" }[type] || "jpg";
      try { return fileFromDataUrl(url, `product-${index + 1}.${ext}`); }
      catch { return null; }
    }
    const candidates = [url];
    try {
      const large = url
        .replace(/~tplv-([^/:]+)-resize-webp:\d+:\d+/i, "~tplv-$1-resize-webp:1200:1200")
        .replace(/~tplv-([^/:]+)-resize:\d+:\d+/i, "~tplv-$1-resize:1200:1200");
      if (large !== url) candidates.push(large);
    } catch { /* ignore */ }
    for (const candidate of candidates) {
      try {
        const res = await fetch(candidate, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) continue;
        const blob = await res.blob();
        if (blob.size < 32 || !String(blob.type || "").startsWith("image/")) continue;
        const ext = { "image/webp": "webp", "image/png": "png", "image/avif": "avif" }[blob.type] || "jpg";
        return new File([blob], `product-${index + 1}.${ext}`, { type: blob.type });
      } catch {
        /* try next candidate */
      }
    }
    return null;
  }

  function base64ToFile(base64, name, type) {
    try {
      const binary = atob(String(base64 || ""));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      if (bytes.length < 32) return null;
      return new File([bytes], name, { type: type || "image/jpeg" });
    } catch {
      return null;
    }
  }

  async function loadProductFiles() {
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
      } catch { /* fall through */ }
    }
    const downloads = await Promise.all(imageUrls.map((url, index) => fetchProductFile(url, index)));
    return downloads.filter(Boolean);
  }

  const productLoaded = await loadProductFiles();
  const productCap = expectedProductCount > 0 ? expectedProductCount : productLoaded.length;
  const productOnly = productLoaded.slice(0, Math.max(0, productCap));
  const files = [...productOnly];
  const productFiles = productOnly.length;
  let characterFiles = 0;
  for (let i = 0; i < characterDataUrls.length; i += 1) {
    let file;
    try {
      file = fileFromDataUrl(characterDataUrls[i], `character-${i + 1}.jpg`);
    } catch {
      continue;
    }
    if (!file) continue;
    files.push(file);
    characterFiles += 1;
  }

  function imageInput() {
    const local = deepQuery("input[type='file']", attachmentScope());
    const inputs = local.length ? local : deepQuery("input[type='file']");
    return inputs.find((el) => /image|\*/i.test(el.accept || "*")) || inputs[0] || null;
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

  function pasteFiles(target, list) {
    if (!target || !list.length) return false;
    try {
      const transfer = new DataTransfer();
      for (const file of list) transfer.items.add(file);
      target.focus?.();
      target.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      }));
      return true;
    } catch {
      return false;
    }
  }

  async function ensureFileInput() {
    let found = imageInput();
    if (found || !files.length) return found;
    for (let attempt = 0; attempt < 4 && !found; attempt += 1) {
      const opener = deepQuery("button, [role='button'], label").find((el) => {
        if (!visible(el)) return false;
        const label = labelOf(el);
        if (/send|submit|stop|gửi|dừng|feedback|phản hồi|new chat|chat mới/.test(label)) return false;
        return /\+|add photos|add files|attach|upload|paperclip|thêm ảnh|thêm tệp|đính kèm|open file|đính/.test(label)
          || el.getAttribute?.("aria-haspopup") === "menu";
      });
      if (opener) {
        try { opener.click(); } catch { /* ignore */ }
        await sleep(400);
        found = imageInput();
      }
      if (!found) {
        const uploadItem = deepQuery("button, [role='menuitem'], [role='option'], label").find((el) => {
          if (!visible(el)) return false;
          const label = labelOf(el);
          return /upload|photo|image|ảnh|tệp|file|from (device|computer)|máy tính/.test(label);
        });
        if (uploadItem) {
          try { uploadItem.click(); } catch { /* ignore */ }
          await sleep(400);
          found = imageInput();
        }
      }
      if (!found) await sleep(300);
    }
    return found;
  }

  let input = await ensureFileInput();
  // Empty the input first so Grok replaces attachments instead of appending.
  if (input && files.length) wipeFileInputs(attachmentScope());

  let attached = 0;
  if (automatic && files.length) {
    if (input) assignFiles(input, files);
    else pasteFiles(composer, files);
    for (let i = 0; i < 60; i++) {
      composer = findComposer() || composer;
      attached = Math.max(previewCount(), input?.files?.length || 0);
      if (attached >= files.length) break;
      await sleep(250);
    }
  } else if (files.length) {
    attached = Math.max(attached, assignFiles(input, files));
    if (attached < files.length) {
      pasteFiles(composer, files);
      await sleep(200);
    }
    if (attached < files.length) {
      dropFiles(composer, files);
      dropFiles(composer.parentElement, files);
      await sleep(200);
    }
    // Retry file input after drop/paste in case Grok mounts it late.
    if (!input || attached < files.length) {
      input = imageInput();
      attached = Math.max(attached, assignFiles(input, files));
    }
    for (let i = 0; i < 12; i += 1) {
      composer = findComposer() || composer;
      attached = Math.max(attached, previewCount(), input?.files?.length || 0);
      if (attached >= files.length) break;
      await sleep(300);
    }
  }

  // If old thumbs stacked under the new set, clear once and re-assign (same tab, no new window).
  if (files.length && previewCount() > files.length) {
    await clearComposerAttachments();
    wipeFileInputs(attachmentScope());
    input = await ensureFileInput();
    attached = assignFiles(input, files);
    if (attached < files.length) {
      pasteFiles(composer, files);
      dropFiles(composer, files);
    }
    for (let i = 0; i < 12; i += 1) {
      attached = Math.max(previewCount(), input?.files?.length || 0);
      if (attached >= files.length && attached <= files.length + 1) break;
      await sleep(250);
    }
  }

  // Strict readiness: verify expected product & character counts independently of loaded bag size.
  const expectProduct = expectedProductCount > 0 ? expectedProductCount : (imageBagKey ? Math.max(1, productFiles) : imageUrls.length);
  const expectCharacter = expectedCharacterCount;
  const wanted = expectProduct + expectCharacter;
  const filesBuilt = productFiles >= expectProduct && characterFiles >= expectCharacter;
  attached = Math.max(attached, previewCount(), input?.files?.length || 0);
  const allFilesReady = wanted === 0 ? true : (filesBuilt && attached >= wanted && attached > 0);
  // Grok can remount its editor while attaching files. Insert the prompt only after
  // the previews are ready, into the editor that will actually be submitted.
  composer = findComposer() || composer;
  composer.focus();
  composer.click();
  // Some Grok editors put @image.jpg mentions into the text area when files
  // attach. Clear that text; keep image previews. If clear is incomplete, still
  // overwrite with the real prompt below (promptIsInComposer strips @mentions).
  if (composerText().trim()) {
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
      replacePlain("");
    } else {
      const selection = globalThis.getSelection?.();
      if (selection && document.createRange) {
        const range = document.createRange();
        range.selectNodeContents(composer);
        selection.removeAllRanges();
        selection.addRange(range);
        try { document.execCommand("delete", false); } catch { /* continue */ }
      }
    }
    await sleep(120);
    composer = findComposer() || composer;
  }
  const compact = (value) => String(value || "").replace(/\s+/g, "");
  // Ignore @image.png chips Grok injects into the editor when counting/matching prompt text.
  const stripImageMentions = (value) => String(value || "").replace(/@[\w.-]+\.(?:jpe?g|png|webp|avif)\b/gi, "");
  const promptIsInComposer = () => {
    const shown = compact(stripImageMentions(composerText()));
    const expected = compact(text);
    if (!expected) return false;
    return shown === expected || (shown.includes(expected) && copyCount() >= 1);
  };
  const plainInput = composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement;
  let nativeInserted = plainInput;
  if (plainInput) {
    replacePlain(text);
  } else {
    const selection = globalThis.getSelection?.();
    if (selection && document.createRange) {
      const range = document.createRange();
      range.selectNodeContents(composer);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    try { nativeInserted = !!document.execCommand("insertText", false, text); }
    catch { /* no native editor input */ }
    await sleep(250);
    nativeInserted = nativeInserted && promptIsInComposer();
    if (!nativeInserted) {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      composer.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
      await sleep(250);
      // Paste put the prompt in — treat as confirmed (old code left nativeInserted false and blocked send).
      nativeInserted = promptIsInComposer();
    }
  }
  const filled = promptIsInComposer();
  // Soften @mention clear failure: still try to send if prompt matches after strip.
  let sent = false;
  if (filled && allFilesReady) {
    function findSendButton() {
      return deepQuery("button, [role='button']").find((button) => {
        if (!button || !visible(button) || button.disabled) return false;
        if (typeof button.getAttribute === "function" && button.getAttribute("aria-disabled") === "true") return false;
        const label = labelOf(button);
        const testId = typeof button.getAttribute === "function" ? (button.getAttribute("data-testid") || "") : "";
        if (/stop|dừng|feedback|phản hồi/.test(`${label} ${testId}`)) return false;
        const name = (button.ariaLabel || button.title || button.textContent || "").trim();
        return testId === "send-button"
          || /^(send|send message|submit|gửi|gửi tin nhắn)( \(enter\))?$/i.test(name)
          || /\b(send|submit)\b|gửi/.test(label)
          || (composer.closest("form")?.contains(button) && button.getAttribute("type") === "submit" && !name);
      });
    }
    function pressEnter() {
      const box = findComposer();
      if (!box || typeof KeyboardEvent !== "function") return;
      try { box.focus(); } catch { /* ignore */ }
      for (const type of ["keydown", "keypress", "keyup"]) {
        try {
          box.dispatchEvent(new KeyboardEvent(type, {
            key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true,
          }));
        } catch { /* ignore */ }
      }
    }
    function fireSend(button) {
      if (button) {
        try { button.click(); } catch { /* ignore */ }
      }
      pressEnter();
    }
    function composerCleared() {
      const box = findComposer();
      return !box || !compact(stripImageMentions(draftOf(box)));
    }
    function sendConfirmed(pathBefore) {
      const key = compact(text).slice(0, 120);
      const users = deepQuery('[data-message-author-role="user"]');
      if (key && users.some((el) => compact(stripImageMentions(el.innerText || el.textContent || "")).includes(key))) {
        return true;
      }
      if (countPosted() > postedBefore) return true;
      const pathNow = String(globalThis.location?.pathname || "");
      const chatMoved = /\/(?:c|chat|conversation)\//i.test(pathNow) && pathNow !== pathBefore;
      const empty = composerCleared();
      const posted = countPosted();
      if (empty && (posted >= 1 || chatMoved)) return true;
      if (busy() && empty && (posted >= 1 || chatMoved)) return true;
      return false;
    }
    async function dismissLeftoverChips() {
      if (previewCount() > 0) await clearComposerAttachments();
      for (const button of deepQuery("button, [role='button']")) {
        if (!visible(button)) continue;
        const name = String(button.ariaLabel || button.title || button.textContent || "").trim();
        if (!/^(thử lại|retry|try again)$/i.test(name)) continue;
        if (/regenerate|tạo lại|make video/i.test(labelOf(button))) continue;
        try { button.click(); } catch { /* ignore */ }
      }
    }
    let send;
    for (let attempt = 0; attempt < (automatic ? 96 : 12) && !send; attempt++) {
      send = findSendButton();
      if (!send) await sleep(250);
    }
    if (send && promptIsInComposer()) {
      const beforeSend = Math.max(previewCount(), attached);
      if (wanted > 0 && beforeSend < wanted) {
        return {
          sent: false,
          error: `Số ảnh trên Grok là ${beforeSend} (cần ${wanted}). Chưa gửi — kiểm tra thumbnail rồi thử lại.`,
        };
      }
      if (automatic && (busy() || (!manual && !(await chrome.storage.local.get("webAuto")).webAuto))) {
        return { sent: false, error: "Đã dừng hoặc Grok đang trả lời. Chưa gửi." };
      }
      // Persist the watch. A navigation from the home page into the new chat
      // clears this isolated world, and sessionStorage is what the waiter restores.
      if (payload.watchId) {
        const prefix = compact(text).slice(0, 120);
        globalThis.__studioGrokWatch = {
          id: payload.watchId,
          prefix,
          lockedConversationId: "",
          observed: false,
          fileRetries: 0,
          previousButtons: new WeakSet(deepQuery("button, [role='button']")),
          previousVideos: new Set(deepQuery("video").map(v => v.currentSrc || v.src || "").filter(Boolean)),
        };
        try {
          sessionStorage.setItem("__studioGrokWatch", JSON.stringify({
            id: payload.watchId,
            prefix,
            lockedConversationId: "",
            observed: false,
            fileRetries: 0,
          }));
        } catch { /* session storage can be unavailable */ }
      }
      const pathBefore = String(globalThis.location?.pathname || "");
      fireSend(send);
      sent = true;
      if (automatic) {
        sent = false;
        const retries = [8, 20, 40];
        for (let i = 0; i < 80; i++) {
          await sleep(250);
          if (sendConfirmed(pathBefore)) {
            sent = true;
            break;
          }
          if (retries.includes(i) && promptIsInComposer() && !busy()) {
            await dismissLeftoverChips();
            composer = findComposer() || composer;
            fireSend(findSendButton());
          }
        }
        if (!sent && sendConfirmed(pathBefore)) sent = true;
        if (!sent) return { sent: false, error: "Đã bấm gửi nhưng chưa xác nhận được. Kiểm tra Grok trước khi thử lại." };
        if (previewCount() > 0 && composerCleared()) await dismissLeftoverChips();
      }
    }
  }

  return {
    ok: filled,
    filled,
    attached,
    productFiles,
    characterFiles,
    allFilesReady,
    inputFound: !!input,
    wanted,
    sent,
    error: filled ? "" : "Đã thấy ô chat nhưng chữ chưa vào. Bấm vào ô rồi thử lại.",
  };
}
