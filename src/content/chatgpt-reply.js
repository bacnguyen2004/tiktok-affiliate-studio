/** Executed in the ChatGPT tab, including after navigation to /c/… */
export async function readChatGptReply(marker) {
// Chrome serializes only this function for executeScript({ func }). Keep helpers inside it.
function deepQuery(selector, root = document) {
  const out = [...root.querySelectorAll(selector)];
  for (const host of root.querySelectorAll("*")) {
    if (host.shadowRoot) out.push(...deepQuery(selector, host.shadowRoot));
  }
  return out;
}

function roleOf(el) {
  const explicit = (
    el.getAttribute?.("data-message-author-role")
    || el.dataset?.messageAuthorRole
    || el.getAttribute?.("data-turn")
    || el.getAttribute?.("data-role")
    || ""
  ).toLowerCase();
  if (explicit) return explicit;
  const testid = el.getAttribute?.("data-testid") || "";
  const style = el.getAttribute?.("data-markdown-text-style") || "";
  if (/assistant/i.test(testid) || style === "assistant-message") return "assistant";
  if (/user/i.test(testid)) return "user";
  return "";
}

function turnNodes() {
  const byRole = deepQuery('[data-message-author-role="user"], [data-message-author-role="assistant"]');
  if (byRole.length) return byRole;
  const byTest = deepQuery('[data-testid="assistant-message"], [data-testid="user-message"], [data-markdown-text-style="assistant-message"]');
  if (byTest.length) return byTest;
  return deepQuery('article[data-testid^="conversation-turn"], [data-testid^="conversation-turn-"], article');
}

function textOf(el) {
  return String(el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim();
}

function markerKeys(marker) {
  const full = String(marker || "").trim();
  const keys = [];
  if (full) keys.push(full);
  const studio = full.match(/Studio-\d+(?:-[0-9a-f-]{8,})?/i);
  if (studio) keys.push(studio[0]);
  const product = full.match(/Studio-(\d+)/i);
  if (product) keys.push(`Studio-${product[1]}`);
  return [...new Set(keys.filter(Boolean))];
}

function includesMarker(text, marker) {
  const body = String(text || "");
  return markerKeys(marker).some((key) => body.includes(key));
}

function extractAnswerText(answer) {
  const blocks = [
    ...answer.querySelectorAll?.(
      ".markdown, .prose, [class*='markdown'], [class*='prose'], [data-markdown-text-style], [data-testid='assistant-message']",
    ) || [],
  ];
  const sources = blocks.length ? blocks : [answer];
  return sources.map((el) => {
    const pre = el.querySelector?.("pre code") || el.querySelector?.("pre:only-child code");
    if (pre && (pre.textContent || "").length > 400) return pre.textContent;
    const copy = el.cloneNode(true);
    copy.querySelectorAll?.("button, svg, [aria-hidden='true'], script, style, nav").forEach((node) => node.remove());
    copy.querySelectorAll?.("p, br, div, li, h1, h2, h3, h4, h5, h6, pre, tr").forEach((node) => node.after("\n"));
    return copy.textContent || "";
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function hasAnswerText(text) {
  return String(text || "").trim().length >= 400;
}

function isStreaming(turn) {
  const visible = (el) => el.getClientRects().length > 0;
  if (turn?.querySelector?.('.result-streaming, [aria-busy="true"], [data-is-streaming="true"]')) return true;
  return deepQuery("button").some((el) =>
    visible(el) && (
      el.dataset.testid === "stop-button"
      || /^(stop generating|stop streaming|dừng tạo|dừng phản hồi|stop)$/i.test(
        (el.getAttribute?.("aria-label") || el.textContent || "").trim())
    ));
}

function isCopyButton(el) {
  if (!el) return false;
  const testid = el.dataset?.testid || el.getAttribute?.("data-testid") || "";
  const label = `${el.getAttribute?.("aria-label") || ""} ${el.getAttribute?.("title") || ""} ${el.textContent || ""}`.trim();
  // ChatGPT VI uses aria-label="Sao chép" on the icon button under the reply.
  return /copy-turn|copy-response|copy-button|copy-turn-action|good-response/i.test(testid)
    || /\bsao chép\b|\bcopy(\s+response|\s+message)?\b/i.test(label);
}

function findCopyButton(turn) {
  const visible = (el) => el.getClientRects().length > 0;
  const local = [...(turn?.querySelectorAll?.("button") || [])].filter((el) => visible(el) && isCopyButton(el));
  if (local.length) return local.at(-1);
  // Fallback: last visible Sao chép / Copy on the page (usually under the latest reply).
  const all = deepQuery("button").filter((el) => visible(el) && isCopyButton(el));
  return all.at(-1) || null;
}

function hasCopyAction(turn) {
  return !!findCopyButton(turn);
}

async function readClipboardText() {
  try {
    if (navigator.clipboard?.readText) return String(await navigator.clipboard.readText() || "");
  } catch {
    /* permission / focus */
  }
  return "";
}

/** Click ChatGPT «Sao chép» then read clipboard — strongest way to get the finished reply. */
async function copyReplyViaButton(turn) {
  const btn = findCopyButton(turn);
  if (!btn) return "";
  try {
    btn.click();
  } catch {
    return "";
  }
  await new Promise((resolve) => setTimeout(resolve, 350));
  const clip = await readClipboardText();
  if (hasAnswerText(clip)) return clip.trim();
  const cut = clip.search(/^[#* \t]*VIDEO OBJECTIVE|Create (?:a|one) complete\s+\d+-second/im);
  if (cut >= 0) {
    const body = clip.slice(cut).trim();
    if (hasAnswerText(body)) return body;
  }
  return "";
}

/** Last-resort: scrape whole page text for a Master Prompt block. */
function scrapePageMasterPrompt() {
  const body = String(document.body?.innerText || document.body?.textContent || "");
  const match = body.match(/(?:VIDEO OBJECTIVE\s+Create|Create) (?:a|one) complete\s+\d+-second[\s\S]{600,}/i);
  if (!match) return "";
  let text = match[0].trim();
  // Cut trailing UI chrome if present.
  text = text.split(/\n(?:ChatGPT|Share|Regenerate|Good response|Bad response|Sao chép|Copy)\b/)[0].trim();
  return hasAnswerText(text) ? text : "";
}

/**
 * Read the assistant reply for a Studio request marker.
 * Returns { text }, { waiting }, or { error }.
 * Uses ChatGPT «Sao chép» + clipboard when DOM extract is weak.
 */
  if (!/^https:\/\/(www\.)?chatgpt\.com$/.test(location.origin)) {
    return { error: "Tab đã rời ChatGPT." };
  }

  const turns = turnNodes();
  const users = turns.filter((el) => roleOf(el) === "user" || (!roleOf(el) && includesMarker(textOf(el), marker)));
  const assistants = turns.filter((el) => roleOf(el) === "assistant" || (!roleOf(el) && hasAnswerText(textOf(el))));

  let own = users.find((el) => includesMarker(textOf(el), marker));
  if (!own && users.length) {
    own = [...users].reverse().find((el) => /Studio-\d+/i.test(textOf(el)))
      || (users.length === 1 ? users[0] : null);
  }

  // Prefer the latest assistant Master Prompt on this page (Project often hides marker text).
  const lastAssistant = assistants.at(-1);

  async function finishFrom(el, recovered = false) {
    if (!el) return null;
    if (isStreaming(el)) {
      return { waiting: "stream", length: extractAnswerText(el).length };
    }
    let text = extractAnswerText(el);
    const done = hasCopyAction(el);
    // «Sao chép» visible = reply finished — click it and read clipboard (most reliable).
    if (!hasAnswerText(text)) {
      const clipped = await copyReplyViaButton(el);
      if (clipped) text = clipped;
    }
    if (hasAnswerText(text)) {
      return { text, recovered, length: text.length, done, via: done ? "sao-chep" : "dom" };
    }
    return null;
  }

  if (!own && lastAssistant) {
    const got = await finishFrom(lastAssistant, true);
    if (got) return got;
  }
  if (!own) {
    if (lastAssistant && isStreaming(lastAssistant)) {
      return { waiting: "stream", length: extractAnswerText(lastAssistant).length };
    }
    // Try page-level «Sao chép» even if role selectors missed the turn.
    const clipped = await copyReplyViaButton(document.body);
    if (clipped) return { text: clipped, recovered: true, length: clipped.length, via: "sao-chep" };
    const scraped = scrapePageMasterPrompt();
    if (scraped) return { text: scraped, recovered: true, length: scraped.length };
    if (/\/c\//.test(location.pathname) && assistants.length) {
      const partial = lastAssistant ? extractAnswerText(lastAssistant) : "";
      return { waiting: partial.length > 100 ? "stream" : "answer", length: partial.length };
    }
    return {
      waiting: "request",
      path: location.pathname,
      users: users.length,
      assistants: assistants.length,
      copyBtn: !!findCopyButton(document.body),
    };
  }

  const matchedUsers = users.filter((el) => includesMarker(textOf(el), marker) || el === own);
  if (users.at(-1) !== own && matchedUsers.length > 1) {
    if (lastAssistant) {
      const got = await finishFrom(lastAssistant, true);
      if (got) return got;
    }
    return { error: "Hội thoại đã thay đổi. Đã dừng để tránh gửi nhầm sang Grok." };
  }

  const ownIndex = turns.indexOf(own);
  const replies = turns.slice(ownIndex + 1).filter((el) => roleOf(el) === "assistant" || !roleOf(el));
  const answer = replies.filter((el) => roleOf(el) === "assistant").at(-1)
    || replies.at(-1)
    || lastAssistant;
  if (!answer) return { waiting: "answer" };

  const turn = answer.closest?.('article, [data-testid^="conversation-turn-"]') || answer;
  if (isStreaming(turn) || isStreaming(answer)) {
    const partial = extractAnswerText(answer);
    return { waiting: "stream", length: partial.length };
  }
  if (turn.querySelector?.('[data-testid="regenerate-error-button"], [role="alert"]')) {
    return { error: "ChatGPT báo lỗi. Kiểm tra hội thoại trước khi thử lại." };
  }

  const got = await finishFrom(turn) || await finishFrom(answer);
  if (got) return got;

  const text = extractAnswerText(answer);
  const done = hasCopyAction(turn) || hasCopyAction(answer);
  if (!text) return { waiting: "completion" };
  if (hasAnswerText(text)) return { text, length: text.length, done };
  return { waiting: "completion", length: text.length };
}
