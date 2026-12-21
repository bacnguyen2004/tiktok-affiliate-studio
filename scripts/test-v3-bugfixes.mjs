import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { looksLikeMasterPromptV7, inspectClipboardPrompt } from "../src/core/clipboard-prompt.js";
import { evaluateAttachmentReadiness, checkComposerDraftBeforeClear } from "../src/core/grok-guards.js";
import { readChatGptReply } from "../src/content/chatgpt-reply.js";
import { waitForWebReply } from "../src/core/web-flow.js";
import { inspectGrokVideoStatus } from "../src/content/grok-video-ready.js";
import { waitForGrokVideoReady } from "../src/core/grok-wait.js";
import { createTelegramBridge } from "../src/core/telegram-bridge.js";
import { appendStudioLog, readStudioLog, clearStudioLog, exportStudioLogJson, exportStudioLogText, STUDIO_LOG_MAX } from "../src/core/studio-log.js";

// --- 1. Clipboard Master Prompt V7 validation ---
const randomLongText = "Đây là một đoạn văn bản thông thường dài hơn 400 ký tự nhưng hoàn toàn không phải Master Prompt V7. ".repeat(8);
assert.equal(randomLongText.length >= 400, true);
assert.equal(looksLikeMasterPromptV7(randomLongText), false, "must reject arbitrary >=400-char clipboard text");

const validV7 = [
  "VIDEO OBJECTIVE",
  "Create a complete 30-second vertical 9:16 TikTok Shop affiliate video for the Vietnamese market.",
  "PRODUCT REFERENCE",
  "Keep the photographed 2.5L pot identical across every shot.",
  "CREATIVE DIRECTION",
  "Show natural everyday Vietnamese kitchen cooking.",
  "VIDEO STORY",
  "0–30 seconds showing soup simmering cleanly.",
  "VOICEOVER",
  '"Nồi này nấu lẩu gọn lắm nha, xem trong giỏ liền."',
  "AUDIO AND VOICE PERFORMANCE",
  "One warm Southern Vietnamese female voice.",
  "ESSENTIAL REQUIREMENTS",
  "Keep the original product unchanged and do not add background music or watermarks.",
].join("\n");
assert.equal(looksLikeMasterPromptV7(validV7), true, "must accept genuine Master Prompt V7");
assert.ok(inspectClipboardPrompt(validV7).matchedSections.length >= 4);

// --- 2. ChatGPT strict UUID marker & NO auto-accept recovered ---
function makeTurn(role, text) {
  return {
    dataset: {}, textContent: text, innerText: text,
    getAttribute(name) { return name === "data-message-author-role" ? role : null; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return this; },
    cloneNode() { return { textContent: text, querySelectorAll() { return []; } }; },
  };
}
function runChatGptReader(turns, marker) {
  const document = {
    body: { innerText: turns.map((t) => t.innerText).join("\n") },
    querySelectorAll(sel) {
      if (sel === "*") return [];
      if (sel.includes('data-message-author-role="user"')) return turns;
      return [];
    },
  };
  const fn = vm.runInNewContext(`(${readChatGptReply.toString()})`, {
    document,
    location: { origin: "https://chatgpt.com", pathname: "/c/test" },
    navigator: {},
    setTimeout,
  });
  return fn(marker);
}

// Old product B is in the tab, we ask for product A with UUID marker -> MUST NOT return B's prompt!
const oldReplyRes = await runChatGptReader(
  [makeTurn("user", "Studio-9999999999999-old11111"), makeTurn("assistant", validV7)],
  "Studio-1234567890123-new22222",
);
assert.equal(oldReplyRes.text, undefined, "must never return another product's reply");
assert.equal(oldReplyRes.waiting, "request");

// Same product ID but DIFFERENT UUID -> MUST NOT match older request!
const sameProdDiffUuid = await runChatGptReader(
  [makeTurn("user", "Studio-1234567890123-old11111"), makeTurn("assistant", validV7)],
  "Studio-1234567890123-new22222",
);
assert.equal(sameProdDiffUuid.text, undefined, "must require exact UUID marker");
assert.equal(sameProdDiffUuid.waiting, "request");

// User sent another message after our request -> MUST stop and report error!
const changedConvo = await runChatGptReader(
  [
    makeTurn("user", "Studio-1234567890123-new22222"),
    makeTurn("assistant", validV7),
    makeTurn("user", "Another unrelated question"),
  ],
  "Studio-1234567890123-new22222",
);
assert.ok(changedConvo.error, "must stop when conversation changed after our request");

// waitForWebReply must NEVER auto-accept recovered: true
const oldChrome = globalThis.chrome;
try {
  let tick = 0;
  globalThis.chrome = {
    tabs: { get: async () => ({ status: "complete", url: "https://chatgpt.com/c/test" }) },
    scripting: { executeScript: async () => [{ result: { text: validV7, recovered: true, done: true } }] },
  };
  await assert.rejects(
    waitForWebReply({
      tabId: 1,
      marker: "Studio-1234567890123-new22222",
      duration: 30,
      sleep: async (ms) => { tick += ms; },
      now: () => tick,
      checkEnabled: async () => {},
    }),
    /Không khớp đúng mã yêu cầu/,
  );
} finally {
  globalThis.chrome = oldChrome;
}

// --- 3. Grok expected vs attached image guard & pre-clear draft guard ---
const zeroAttached = evaluateAttachmentReadiness({
  expectedProduct: 2,
  expectedCharacter: 1,
  builtProduct: 0,
  builtCharacter: 1,
  attachedCount: 0,
});
assert.equal(zeroAttached.ready, false, "must block send when 0 product images built/attached");
assert.match(zeroAttached.error, /Thiếu ảnh/);

const partialAttached = evaluateAttachmentReadiness({
  expectedProduct: 2,
  expectedCharacter: 0,
  builtProduct: 2,
  builtCharacter: 0,
  attachedCount: 1,
});
assert.equal(partialAttached.ready, false, "must block send when UI only shows 1/2 images");

const allReady = evaluateAttachmentReadiness({
  expectedProduct: 2,
  expectedCharacter: 1,
  builtProduct: 2,
  builtCharacter: 1,
  attachedCount: 3,
});
assert.equal(allReady.ready, true);

const draftGuard = checkComposerDraftBeforeClear({
  automatic: true,
  busy: false,
  composerText: "Bản nháp người dùng đang gõ dở",
  site: "Grok",
});
assert.equal(draftGuard.ok, false, "must block wiping existing draft before clearing");
assert.match(draftGuard.error, /bản nháp/);

// --- 4. Grok video ready guard (reject Download image & 0 videos after 90s) ---
const imgDownloadOnlyDoc = {
  body: { innerText: "Download image" },
  querySelectorAll(sel) {
    if (sel === "*") return [];
    if (sel.includes("button")) {
      return [{
        getAttribute(a) { return a === "aria-label" ? "Download image" : ""; },
        textContent: "Download image",
        disabled: false,
        getBoundingClientRect: () => ({ width: 40, height: 40 }),
      }];
    }
    return [];
  },
};
const gvrFn = vm.runInNewContext(`(${inspectGrokVideoStatus.toString()})`, {
  document: imgDownloadOnlyDoc,
  location: { origin: "https://grok.com", pathname: "/", search: "" },
  Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
});
const imgStatus = gvrFn({});
assert.notEqual(imgStatus.state, "ready", "Download image button with 0 videos must never report ready");
assert.equal(imgStatus.videoCount, 0);

// waitForGrokVideoReady must NOT report ok=true after 90s if videoCount === 0
{
  let now = 1000;
  const origDateNow = Date.now;
  const origSetTimeout = globalThis.setTimeout;
  const origChrome2 = globalThis.chrome;
  Date.now = () => now;
  globalThis.setTimeout = (fn, ms) => { now += ms; queueMicrotask(fn); };
  globalThis.chrome = {
    tabs: { get: async () => ({ id: 9, active: true }) },
    scripting: { executeScript: async () => [{ result: { state: "ready", videoCount: 0, detail: "no video" } }] },
  };
  try {
    const res = await waitForGrokVideoReady({ tabId: 9, timeoutMs: 120000 });
    assert.equal(res.ok, false, "must never report ok=true when videoCount is 0");
    assert.equal(res.needsReview, true);
  } finally {
    Date.now = origDateNow;
    globalThis.setTimeout = origSetTimeout;
    globalThis.chrome = origChrome2;
  }
}

// --- 5. TikTok scrape.js numeric ID rejection check ---
const scrapeSrc = readFileSync(new URL("../src/content/scrape.js", import.meta.url), "utf8");
assert.match(scrapeSrc, /Number\.isSafeInteger\(id\)/, "scrape.js must guard imprecise numeric IDs");
assert.match(scrapeSrc, /String\(id\)\.trim\(\)/, "scrape.js must normalize numeric and string IDs");

// --- 6. Telegram safe pairing & NO automatic deleteWebhook on saveSettings ---
{
  const mem = {};
  const fetchCalls = [];
  let deliveredStranger = false;
  const origFetch = globalThis.fetch;
  const origChrome3 = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: {
        get: async (k) => (typeof k === "string" ? { [k]: mem[k] } : { ...mem }),
        set: async (obj) => { Object.assign(mem, obj); },
        remove: async (k) => { delete mem[k]; },
      },
      session: {
        get: async () => ({}),
        set: async () => {},
        remove: async () => {},
      },
    },
    alarms: { create: async () => {}, clear: async () => {} },
  };
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    if (String(url).includes("/getMe")) {
      return { ok: true, json: async () => ({ ok: true, result: { username: "test_studio_bot" } }) };
    }
    if (String(url).includes("/deleteWebhook")) {
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
    if (String(url).includes("/getUpdates")) {
      const isFirst = !deliveredStranger;
      deliveredStranger = true;
      if (!isFirst) await new Promise((r) => setTimeout(r, 80));
      return {
        ok: true,
        json: async () => ({
          ok: true,
          result: isFirst ? [{
            update_id: 1,
            message: {
              chat: { id: 555001, type: "private", first_name: "Stranger" },
              from: { first_name: "Stranger", username: "stranger1" },
              text: "https://www.tiktok.com/view/product/1730110022202853864",
            },
          }] : [],
        }),
      };
    }
    if (String(url).includes("/sendMessage")) {
      return { ok: true, json: async () => ({ ok: true, result: {} }) };
    }
    return { ok: true, json: async () => ({ ok: true, result: [] }) };
  };

  try {
    const bridge = createTelegramBridge({
      log: () => {},
      claimFetch: () => true,
      releaseFetch: () => {},
      runFetch: async () => ({ status: "OK" }),
      listProjectIds: async () => [],
    });

    // Save token with enabled=false -> MUST NOT call deleteWebhook!
    const saved = await bridge.saveSettings({ token: "123456:TESTTOKEN", enabled: false });
    assert.equal(saved.hasToken, true);
    assert.equal(fetchCalls.some((u) => u.includes("/deleteWebhook")), false, "saveSettings must NEVER auto-call deleteWebhook");

    // Enable and poll with an unconfirmed stranger sending a TikTok link -> MUST NOT bind or enqueue!
    await bridge.saveSettings({ enabled: true });
    await new Promise((r) => setTimeout(r, 20));
    const polled = await bridge.poll();
    assert.equal(polled.chatId, null, "must NOT blindly bind first private chat");
    assert.equal(polled.pendingPair?.chatId, "555001", "must record pendingPair for UI confirmation");
    assert.equal(polled.queue.length, 0, "must NOT enqueue links from an unconfirmed chat");

    // Explicit confirmPendingPair binds chatId
    const confirmed = await bridge.confirmPendingPair();
    assert.equal(confirmed.ok, true);
    assert.equal(confirmed.chatId, "555001");

    // Explicit deleteWebhookManual calls deleteWebhook
    const delRes = await bridge.deleteWebhookManual();
    assert.equal(delRes.ok, true);
    assert.equal(fetchCalls.some((u) => u.includes("/deleteWebhook")), true, "explicit deleteWebhookManual must call deleteWebhook");
    await bridge.saveSettings({ enabled: false });
    await new Promise((r) => setTimeout(r, 100));
  } finally {
    globalThis.fetch = origFetch;
    globalThis.chrome = origChrome3;
  }
}

// --- 7. Persistent 500-entry structured log ---
{
  const localMem = {};
  const origChrome4 = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: {
        get: async (k) => ({ [k]: localMem[k] }),
        set: async (obj) => { Object.assign(localMem, obj); },
      },
    },
  };
  try {
    await clearStudioLog();
    for (let i = 0; i < 515; i += 1) {
      await appendStudioLog(`Log line ${i}`, i % 10 === 0 ? "error" : "info");
    }
    const rows = await readStudioLog();
    assert.equal(rows.length, STUDIO_LOG_MAX, "ring buffer must cap at 500 entries");
    assert.equal(rows[0].text, "Log line 15");
    assert.equal(rows[499].text, "Log line 514");
    const parsed = JSON.parse(exportStudioLogJson(rows));
    assert.equal(parsed.count, 500);
    assert.match(exportStudioLogText(rows), /Log line 514/);
  } finally {
    globalThis.chrome = origChrome4;
  }
}


// --- 8. Giọng @linatran121 bản an toàn TikTok Shop (mặc định v3.1.0) ---
{
  const { buildNarrationRequest, voiceStyleExamples } = await import("../src/core/content-engine.js");
  const sv = await import("../src/core/sales-voice.js");
  const req = buildNarrationRequest({ product: { title: "Nồi lẩu điện đa năng 2.5L", descriptionRaw: "Dung tích 2.5L" }, settings: { duration: 30 } });
  const sys = req.input[0].content;
  const data = JSON.parse(req.input[1].content[0].text);
  assert.match(sys, /@linatran121/);
  assert.match(sys, /xưng «em»/);
  assert.match(sys, /«các bác»/);
  assert.match(sys, /«anh em»/);
  assert.match(sys, /«các anh»/);
  assert.match(sys, /hook khoảng 3 giây/);
  assert.match(sys, /Các bác khoan lướt nhé/);
  assert.match(sys, /120–150 tiếng/);
  assert.match(sys, /nguyên một bộ/);
  assert.match(sys, /cho nên là/);
  assert.match(sys, /giỏ hàng bên góc trái/);
  assert.match(sys, /không dựng đếm ngược giá giả/);
  assert.match(sys, /kẻo hết/);
  assert.match(sys, /xả kho/);
  assert.match(sys, /miễn ship/);
  assert.deepEqual(data.variety, { speaker: "em", address: "các bác" });
  const tool = buildNarrationRequest({ product: { title: "Bộ sạc pin AA 4 ngăn" }, settings: { duration: 30 } });
  assert.equal(JSON.parse(tool.input[1].content[0].text).variety.address, "anh em");
  const mens = buildNarrationRequest({ product: { title: "Áo khoác nam chống nắng" }, settings: { duration: 30 } });
  assert.equal(JSON.parse(mens.input[1].content[0].text).variety.address, "các anh");

  const defaults = voiceStyleExamples("");
  assert.ok(defaults.length >= 3, "default style examples present");
  assert.ok(defaults.some((line) => /khoan lướt|nhất định phải xem ngay|Giá mà biết sớm hơn/.test(line)));
  assert.ok(defaults.every((line) => /giỏ hàng/.test(line)), "examples end with a TikTok Shop cart pointer");
  assert.ok(defaults.every((line) => /(?:^|\s)em(?:\s|[.,!?…]|$)/u.test(line)), "examples use «em»");
  for (const line of defaults) {
    assert.equal(sv.narrationRisk(line), "", "default example must be TikTok-Shop-safe: " + line);
    assert.doesNotMatch(line, /không phải \d|kẻo hết|trợ giá|giá gốc|xả kho|miễn ship|\d+\s*k\b/iu);
  }
  assert.ok(!defaults.some((line) => /Cái chữ vàng ở giữa nhìn nổi ghê ha/.test(line)), "old default examples replaced");

  assert.match(sv.narrationRisk("Giá không phải 500 hay 400, 300k cũng không ạ."), /đếm ngược giá giả/);
  assert.match(sv.narrationRisk("Không phải 200 đâu, 70k cũng không luôn."), /đếm ngược giá giả/);
  assert.match(sv.narrationRisk("Các bác thấy rẻ thì mua luôn kẻo hết nhá."), /khan hiếm/);
  assert.match(sv.narrationRisk("Hết lượt trợ giá là hệ thống tự động trở về giá gốc."), /khan hiếm/);
  assert.match(sv.narrationRisk("Xưởng em đang xả kho không lợi nhuận."), /xả kho/);
  assert.match(sv.narrationRisk("Mua tại video này em còn hỗ trợ miễn ship tận nhà."), /miễn phí vận chuyển/);
  assert.match(sv.narrationRisk("Đ.m, bọn ngoài cửa hàng nó đớp của các bác sâu thật."), /chửi thề|chê/);
  assert.equal(sv.narrationRisk("Cho nên là các bác bấm tay ngay vào giỏ hàng bên góc trái giúp em nha."), "");
  assert.match(sv.withCartLine("Cái khay này chia ngăn sẵn rồi các bác ạ."), /giỏ hàng bên góc trái/);
}

console.log("All v3.0.0 bugfix + v3.1.0 @linatran121 safe voice tests passed!");
