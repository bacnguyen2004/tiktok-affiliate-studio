/**
 * Always-on on chatgpt.com: when user clicks Sao chép / Copy, grab Master Prompt
 * text from DOM (or clipboard) and stash it for Studio side panel.
 */
(function chatgptCaptureHook() {
  if (window.__studioCaptureHook) return;
  window.__studioCaptureHook = true;

  const looksLike = (text) => {
    const body = String(text || "");
    if (body.length < 400) return false;
    if (/Create (?:a|one) complete\s+\d+-second/i.test(body) && body.length >= 600) return true;
    const hits = [
      /PRODUCT IDENTITY LOCK/i,
      /CHARACTER (?:LOCK|IDENTITY|CONSISTENCY)/i,
      /ENVIRONMENT|CINEMATOGRAPHY|VISUAL STYLE|CREATIVE CONCEPT/i,
      /VIDEO TIMELINE|DETAILED VIDEO TIMELINE|TIMELINE/i,
      /PHYSICAL REALISM|VERIFIED PRODUCT/i,
      /CAMERA AND EDITING|VOICE AND AUDIO|AUDIO/i,
      /CONTENT COMPLIANCE|APPROVED PRICE|NEGATIVE PROMPT|FINAL OUTPUT/i,
    ].filter((re) => re.test(body)).length;
    return hits >= 3;
  };

  const clean = (raw) => {
    let text = String(raw || "").trim();
    const cut = text.search(/^[#* \t]*VIDEO OBJECTIVE|Create (?:a|one) complete\s+\d+-second/im);
    if (cut > 0) text = text.slice(cut).trim();
    text = text.split(/\n(?:ChatGPT|Share|Regenerate|Good response|Bad response|Sao chép|Copy)\b/)[0].trim();
    return text;
  };

  const extractFromNode = (start) => {
    if (!start) return "";
    let node = start instanceof Element ? start : start.parentElement;
    for (let i = 0; i < 14 && node; i += 1) {
      const role = (node.getAttribute?.("data-message-author-role") || "").toLowerCase();
      const testid = node.getAttribute?.("data-testid") || "";
      const style = node.getAttribute?.("data-markdown-text-style") || "";
      const hit = role === "assistant"
        || /assistant-message|conversation-turn|agent-turn/i.test(testid)
        || style === "assistant-message"
        || node.matches?.('[data-testid="assistant-message"], [data-markdown-text-style="assistant-message"]');
      if (hit) {
        const blocks = [
          ...(node.querySelectorAll?.(".markdown, .prose, [class*='markdown'], [class*='prose'], [data-markdown-text-style]") || []),
        ];
        const sources = blocks.length ? blocks : [node];
        const text = sources.map((el) => {
          const copy = el.cloneNode(true);
          copy.querySelectorAll?.("button, svg, [aria-hidden='true'], script, style, nav").forEach((n) => n.remove());
          copy.querySelectorAll?.("p, br, div, li, h1, h2, h3, h4, h5, h6, pre, tr").forEach((n) => n.after("\n"));
          return copy.textContent || "";
        }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
        if (text.length >= 400) return clean(text);
      }
      node = node.parentElement;
    }
    return "";
  };

  const scrapePage = () => {
    const body = String(document.body?.innerText || document.body?.textContent || "");
    const match = body.match(/(?:VIDEO OBJECTIVE\s+Create|Create) (?:a|one) complete\s+\d+-second[\s\S]{600,}/i)
      || body.match(/(?:CHARACTER CONSISTENCY|PRODUCT IDENTITY LOCK)[\s\S]{800,}/i);
    if (!match) return "";
    return clean(match[0]);
  };

  const isCopyButton = (el) => {
    if (!el || el.tagName !== "BUTTON") return false;
    const label = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""} ${el.textContent || ""}`.trim();
    const testid = el.dataset?.testid || el.getAttribute("data-testid") || "";
    return /copy-turn|copy-response|copy-button|copy-turn-action/i.test(testid)
      || /\bsao chép\b|\bcopy(\s+response|\s+message)?\b/i.test(label);
  };

  const savePending = async (text, via) => {
    const prompt = clean(text);
    if (!looksLike(prompt)) return false;
    try {
      await chrome.storage.session.set({
        pendingMasterPrompt: prompt,
        pendingMasterPromptAt: Date.now(),
        pendingMasterPromptVia: via || "copy",
      });
      chrome.runtime.sendMessage({
        type: "PENDING_MASTER_PROMPT",
        length: prompt.length,
        via: via || "copy",
      }).catch(() => {});
      showToast(`Studio đã nhận prompt (${prompt.length} ký tự). Mở Studio → Lấy prompt / Lưu.`);
      return true;
    } catch {
      return false;
    }
  };

  let toastTimer = 0;
  const showToast = (message) => {
    let el = document.getElementById("studio-capture-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "studio-capture-toast";
      el.setAttribute("role", "status");
      Object.assign(el.style, {
        position: "fixed",
        bottom: "24px",
        right: "24px",
        zIndex: "2147483647",
        maxWidth: "360px",
        padding: "12px 16px",
        borderRadius: "12px",
        background: "#0f766e",
        color: "#fff",
        font: "600 13px/1.4 system-ui,sans-serif",
        boxShadow: "0 8px 24px rgba(0,0,0,.25)",
      });
      document.documentElement.appendChild(el);
    }
    el.textContent = message;
    el.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = "none"; }, 5000);
  };

  const afterCopyClick = async (btn) => {
    await new Promise((r) => setTimeout(r, 280));
    let text = extractFromNode(btn);
    if (!looksLike(text)) {
      try {
        const clip = await navigator.clipboard.readText();
        if (looksLike(clip)) text = clip;
      } catch { /* no permission on page */ }
    }
    if (!looksLike(text)) text = scrapePage();
    if (!looksLike(text)) {
      const assistants = [
        ...document.querySelectorAll('[data-message-author-role="assistant"], [data-testid="assistant-message"], [data-markdown-text-style="assistant-message"]'),
      ];
      const last = assistants.at(-1);
      text = extractFromNode(last) || text;
    }
    await savePending(text, "sao-chep");
  };

  document.addEventListener("click", (event) => {
    const btn = event.target?.closest?.("button");
    if (!isCopyButton(btn)) return;
    afterCopyClick(btn);
  }, true);

  // Also watch for ChatGPT's own «Đã sao chép…» toast — then scrape page.
  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes || []) {
        if (!(node instanceof HTMLElement)) continue;
        const t = `${node.getAttribute?.("role") || ""} ${node.textContent || ""}`;
        if (/đã sao chép|copied to clipboard|copied!/i.test(t) && t.length < 120) {
          setTimeout(async () => {
            let text = scrapePage();
            if (!looksLike(text)) {
              try {
                const clip = await navigator.clipboard.readText();
                if (looksLike(clip)) text = clip;
              } catch { /* */ }
            }
            await savePending(text, "toast");
          }, 200);
        }
      }
    }
  });
  try {
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch { /* */ }
})();
