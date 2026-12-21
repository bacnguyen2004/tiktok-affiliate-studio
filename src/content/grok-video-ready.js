/** Runs inside a Grok tab. Detects Imagine/video generation status. No imports. */

export function inspectGrokVideoStatus({ watchId = "", retryFile = false } = {}) {
  const deepQuery = (selector, root = document) => {
    if (!root?.querySelectorAll) return [];
    const out = [...root.querySelectorAll(selector)];
    for (const host of root.querySelectorAll("*")) {
      if (host.shadowRoot) out.push(...deepQuery(selector, host.shadowRoot));
    }
    return out;
  };

  const labelOf = (el) => String(
    el?.getAttribute?.("aria-label")
    || el?.title
    || el?.textContent
    || "",
  ).replace(/\s+/g, " ").trim();

  const conversationId = (href) => {
    const value = String(href || "");
    const path = value.match(/\/(?:chat|c|conversation)\/([^/?#]+)/i);
    if (path) return path[1];
    const query = value.match(/[?&](?:chat|conversation)=([^&#]+)/i);
    return query ? decodeURIComponent(query[1]) : "";
  };
  const persistWatch = (item) => {
    if (!item?.id) return;
    try {
      sessionStorage.setItem("__studioGrokWatch", JSON.stringify({
        id: item.id,
        prefix: item.prefix || "",
        lockedConversationId: item.lockedConversationId || "",
        observed: !!item.observed,
        fileRetries: item.fileRetries || 0,
      }));
    } catch { /* private mode or a test sandbox */ }
  };
  const currentWatch = () => {
    const live = globalThis.__studioGrokWatch;
    if (live?.id) return live;
    try {
      const saved = JSON.parse(sessionStorage.getItem("__studioGrokWatch") || "null");
      if (!saved?.id) return null;
      const restored = {
        id: String(saved.id),
        prefix: String(saved.prefix || ""),
        lockedConversationId: String(saved.lockedConversationId || ""),
        observed: !!saved.observed,
        fileRetries: Number(saved.fileRetries) || 0,
        previousButtons: new WeakSet(),
        previousVideos: new Set(),
      };
      globalThis.__studioGrokWatch = restored;
      return restored;
    } catch {
      return null;
    }
  };

  let watch = null;
  if (watchId) {
    if (!/^https:\/\/(?:www\.)?grok\.com$/i.test(String(location?.origin || ""))) {
      return { state: "changed", detail: "Tab Grok đã đổi lượt hoặc tải lại. Chưa xác nhận video." };
    }
    watch = currentWatch();
    if (watch && watch.id !== watchId) {
      return { state: "changed", detail: "Tab Grok đã đổi lượt hoặc tải lại. Chưa xác nhận video." };
    }
    const href = String(location?.href || ((location?.pathname || "") + (location?.search || "")));
    const currentId = conversationId(href);
    if (watch?.lockedConversationId && currentId && watch.lockedConversationId !== currentId) {
      return { state: "changed", detail: "Hội thoại Grok đã thay đổi. Đã dừng theo dõi lượt cũ." };
    }
  }
  const page = String(document.body?.innerText || "");
  const latestUser = watch && deepQuery('[data-message-author-role="user"]').at(-1);
  const promptIn = (value) => !!(watch?.prefix && String(value || "").replace(/\s+/g, "").includes(watch.prefix));
  // A composer on the previous chat is not this send. Lock a conversation only from its user message.
  const hasPrompt = promptIn(latestUser?.innerText) || (!latestUser && promptIn(page));
  if (watch && watch.observed && latestUser && !hasPrompt) {
    return { state: "changed", detail: "Hội thoại Grok đã thay đổi. Đã dừng theo dõi lượt cũ." };
  }
  if (hasPrompt) {
    const href = String(location?.href || ((location?.pathname || "") + (location?.search || "")));
    const currentId = conversationId(href);
    let dirty = !watch.observed;
    watch.observed = true;
    if (currentId && !watch.lockedConversationId && promptIn(latestUser?.innerText)) {
      watch.lockedConversationId = currentId;
      dirty = true;
    }
    if (dirty) persistWatch(watch);
  }
  const afterPrompt = el => !latestUser || !!(latestUser.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  const bodyText = page.slice(-16000);

  // "Generating video..." must win over preview <video> frames during render.
  const generating = /generating\s+video|generat(?:ing|ion)\s+in\s+progress|creating\s+video|đang\s+tạo(?:\s+video)?|rendering\s+video|processing\s+video/i;
  const generatingText = generating.test(bodyText);

  // The submitted prompt contains "70–90% of screen time". Only read a percentage
  // attached to a generation label, a real progress bar or a standalone UI badge.
  const ignored = el => el.closest?.('textarea, [contenteditable="true"], [data-message-author-role="user"], [hidden], [aria-hidden="true"], [role="slider"], video')
    || (typeof el.getClientRects === "function" && !el.getClientRects().length);
  const percent = raw => {
    const match = String(raw || "").trim().match(/^(\d{1,3}(?:[.,]\d+)?)\s*%$/);
    if (!match) return null;
    const value = Number(match[1].replace(",", "."));
    return value <= 100 ? value : null;
  };
  let progress = null;
  for (const el of deepQuery("[role='progressbar'], progress")) {
    if (ignored(el)) continue;
    const native = el.tagName === "PROGRESS";
    const now = el.getAttribute?.("aria-valuenow") ?? (native && el.position !== -1 ? el.value : null);
    const max = Number(el.getAttribute?.("aria-valuemax") ?? (native ? el.max : null) ?? 100);
    const min = Number(el.getAttribute?.("aria-valuemin") ?? 0);
    if (now != null && max > min && Number(now) >= min && Number(now) <= max) {
      const value = Math.floor((Number(now) - min) * 100 / (max - min));
      progress = progress == null ? value : Math.min(progress, value);
    }
  }
  const lines = bodyText.split(/\r?\n/);
  if (progress == null && generatingText) {
    for (const [index, line] of lines.entries()) {
      const label = line.match(generating);
      if (!label) continue;
      const rest = line.slice(label.index + label[0].length).replace(/^[\s.:…(–-]+|[)\s.]+$/g, "");
      progress = percent(rest || lines[index + 1]);
      if (progress != null) break;
    }
  }
  if (progress == null) {
    for (const el of deepQuery("span, div, p, label")) {
      const value = percent(el.textContent);
      if (value == null || ignored(el)) continue;
      if (!generatingText && !el.closest?.('[role="status"], [data-testid*="progress"], [role="progressbar"]')) {
        // Ignore inline spans in a longer message, e.g. a discount or a visibility target.
        if (!lines.some(line => percent(line) === value)) continue;
      }
      progress = value;
      break;
    }
  }

  const buttons = deepQuery("button, [role='button'], a");
  const makeVideo = buttons.find((el) => /^(make video|generate video|tạo video|create video)$/i.test(labelOf(el))
    || /\b(make video|generate video|tạo video)\b/i.test(labelOf(el)));
  const download = buttons.find((el) => {
    const label = labelOf(el);
    const testId = String(el.getAttribute?.("data-testid") || "");
    const combined = `${label} ${testId}`;
    if (/\b(image|photo|picture|ảnh|hình)\b/iu.test(combined)) return false;
    if (!/\b(download|tải xuống|tải về)\b/i.test(combined)) return false;
    if (el.disabled || el.getAttribute?.("aria-disabled") === "true") return false;
    const rect = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
    if (rect && (rect.width < 8 || rect.height < 8)) return false;
    return true;
  });
  const makeDisabled = !!(makeVideo && (
    makeVideo.disabled
    || makeVideo.getAttribute("aria-disabled") === "true"
    || /opacity-50|pointer-events-none|cursor-not-allowed/i.test(makeVideo.className || "")
  ));

  const videos = deepQuery("video").filter((video) => {
    const src = String(video.currentSrc || video.src || "");
    if (watch && (!hasPrompt || !afterPrompt(video) || watch.previousVideos.has(src) ||
        video.closest?.("[hidden], [aria-hidden='true'], [data-message-author-role='user']") ||
        (video.getClientRects && !video.getClientRects().length))) return false;
    return !video.error && !!(src || video.querySelector?.("source"));
  });
  const finishedVideos = videos.filter((video) => {
    const src = String(video.currentSrc || video.src || "");
    const duration = Number(video.duration) || 0;
    if (generatingText) return false;
    if (progress != null && progress < 100) return false;
    return (
      (duration >= 5 && video.readyState >= 2)
      || (video.readyState >= 3 && duration >= 3)
      || /generated_video|\.mp4(\?|$)|assets\.grok\.com\/users\/[^/]+\/generated\//i.test(src)
    );
  });

  if (generatingText || (progress != null && progress < 100) || makeDisabled) {
    return {
      state: "busy",
      detail: progress != null ? `Grok đang tạo video… ${progress}%` : "Grok đang tạo video…",
      makeVideoEnabled: !!(makeVideo && !makeDisabled),
      videoCount: videos.length,
      progress,
      generatingText: !!generatingText,
    };
  }

  // Only the small file-display notice has a safe retry. A response-level
  // Retry/Regenerate can submit another billed generation.
  const fileNotice = /^(?:một số (?:tệp|tập tin) không thể hiển thị|không thể hiển thị một số (?:tệp|tập tin)|some files (?:could not|couldn['’]t|cannot|can['’]t) be displayed)[.!]?$/iu;
  const retryLabel = /^(?:thử lại|retry|try again)$/iu;
  const noticeLine = lines.some(line => fileNotice.test(line.trim().replace(/\s*(?:thử lại|retry|try again)$/iu, "")));
  if (watch && hasPrompt && noticeLine && !finishedVideos.some(v => v.readyState >= 2)) {
    const candidates = buttons.filter(button => {
      if (!button.matches?.("button, [role='button']") || button.matches("a, [type='submit']") ||
          button.closest("form, [data-message-author-role='user'], pre, code, [contenteditable='true']") ||
          !afterPrompt(button) || watch.previousButtons.has(button) || ignored(button) || button.disabled ||
          button.getAttribute("aria-disabled") === "true" || !retryLabel.test(labelOf(button))) return false;
      const style = getComputedStyle(button);
      if (style.visibility !== "visible" || style.pointerEvents === "none" || style.opacity === "0") return false;
      let node = button.parentElement;
      for (let i = 0; i < 5 && node && node !== document.body; i++, node = node.parentElement) {
        const text = String(node.innerText || "").replace(/\s+/g, " ").trim();
        if (text.length > 130) break;
        if (fileNotice.test(text.replace(/\s*(?:thử lại|retry|try again)$/iu, "")) &&
            node.querySelectorAll("button, [role='button'], a").length === 1) return true;
      }
      return false;
    });
    const retried = retryFile && candidates.length === 1 && (watch.fileRetries || 0) < 2;
    if (retried) {
      watch.fileRetries = (watch.fileRetries || 0) + 1;
      persistWatch(watch);
      candidates[0].click();
    }
    return { state: "fileError", retried, detail: "Grok báo một số tệp không thể hiển thị." };
  }
  if (/something went wrong|generation failed|không tạo được|failed to generate/i.test(bodyText)) {
    return { state: "error", detail: "Grok báo lỗi khi tạo video.", makeVideoEnabled: false, videoCount: 0, progress: null };
  }

  // Post-generate: a generic Download button can belong to an image.
  const makeReady = !!(makeVideo && !makeDisabled);
  if (download && finishedVideos.length) {
    return {
      state: "ready",
      detail: `Đã có video trên Grok (${finishedVideos.length}) + nút tải.`,
      makeVideoEnabled: makeReady,
      videoCount: finishedVideos.length,
      progress: progress ?? 100,
      generatingText: false,
    };
  }
  if (progress === 100 && finishedVideos.length) {
    return {
      state: "ready",
      detail: `Video Grok 100% (${finishedVideos.length}).`,
      makeVideoEnabled: makeReady,
      videoCount: finishedVideos.length,
      progress: 100,
      generatingText: false,
    };
  }
  if (finishedVideos.length && (progress == null || progress >= 100)) {
    return {
      state: "ready",
      detail: `Video Grok sẵn sàng phát (${finishedVideos.length}).`,
      makeVideoEnabled: makeReady,
      videoCount: finishedVideos.length,
      progress: progress ?? 100,
      generatingText: false,
    };
  }

  // A caption and a Make video button do not prove that the video is ready.
  const captionOnly = !!hasPrompt && !videos.length && lines.some(line => /^caption\s*:?$/i.test(line.trim()));
  if (makeReady) {
    return {
      state: "idle",
      captionOnly,
      detail: "Grok sẵn sàng tạo video mới (chưa thấy nút tải / file).",
      makeVideoEnabled: true,
      videoCount: finishedVideos.length,
      progress,
      generatingText: false,
      // Hint for waiter: generation UI finished even if asset selectors missed.
      postGenerateIdle: true,
    };
  }

  return {
    state: "idle",
    captionOnly,
    detail: "Chưa thấy video xong / chưa thấy đang tạo.",
    makeVideoEnabled: false,
    videoCount: finishedVideos.length,
    progress,
    generatingText: false,
    postGenerateIdle: false,
  };
}
