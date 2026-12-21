// Offline extension test. Run with playwright-core and its Chromium installed.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");
const productId = "1730110022202853801";
const link = "https://www.tiktok.com/view/product/" + productId;
const prompt = require("node:fs").readFileSync(path.join(__dirname, "../docs/samples/cwell-straightener-v7.txt"), "utf8").trim();

function fixture(isGpt, mode) {
  const page = document.querySelector("main");
  const form = document.querySelector("form");
  const box = document.querySelector("textarea");
  const button = document.querySelector("button");
  const input = document.querySelector("input");
  window.sends = [];
  window.batches = [];
  const toolbar = document.createElement("div");
  if (isGpt && mode === "manual") {
    const wrap = document.createElement("div");
    form.before(wrap);
    wrap.append(form, toolbar);
    toolbar.innerHTML = '<button aria-label="Đọc chính tả" style="height:36px">Mic</button>';
    toolbar.append(button);
    button.style.cssText = "width:36px;height:36px;background:#2865bc;border-radius:50%";
    button.textContent = "↑";
    window.clicks = 0;
  }
  box.addEventListener("paste", e => {
    if (e.clipboardData.files.length) window.batches.push("paste");
  });
  input.onchange = () => {
    const files = [...input.files];
    window.batches.push(files.length);
    input.value = "";
    if (isGpt && mode === "manual") {
      button.removeAttribute("data-testid");
    }
    if (isGpt && mode === "excess") files.push(...files);
    setTimeout(() => {
      for (const file of files) {
        const img = document.createElement("img");
        img.width = img.height = 44;
        img.src = URL.createObjectURL(file);
        if (isGpt && mode === "manual") toolbar.parentElement.append(img);
        else form.append(img);
      }
      setTimeout(() => { button.disabled = false; }, isGpt && mode === "manual" ? 3200 : 0);
    }, 420);
  };
  const submit = () => {
    window.sends.push({ text: box.value, count: document.images.length });
    const own = document.createElement("div");
    own.dataset.messageAuthorRole = "user";
    own.textContent = box.value;
    page.append(own);
    box.value = "";
    form.querySelectorAll("img").forEach(el => el.remove());
    if (!isGpt) return;
    history.pushState({}, "", "/c/fixture");
    const article = document.createElement("article");
    article.innerHTML = '<div data-message-author-role="assistant"><div class="markdown"></div></div><button data-testid="copy-turn-action-button">Copy</button>';
    const answer = article.querySelector(".markdown");
    answer.innerText = "Đang viết…";
    page.append(article);
    const stop = document.createElement("button");
    stop.dataset.testid = "stop-button";
    stop.textContent = "Stop";
    page.append(stop);
    if (mode === "other") page.append(own.cloneNode(true));
    setTimeout(() => {
      answer.replaceChildren();
      for (const line of window.reply.split("\n")) {
        const p = document.createElement(/^\d\./.test(line) ? "h3" : "p");
        p.textContent = line;
        answer.append(p);
      }
      stop.remove();
    }, mode === "success" ? 3500 : 200);
  };
  if (isGpt && mode === "manual") {
    button.onclick = () => { window.clicks++; };
    box.onkeydown = e => { if (e.key === "Enter") submit(); };
  } else button.onclick = submit;
}

async function run() {
  const { validateWebReply } = await import("../src/core/web-flow.js");
  assert.equal(validateWebReply(prompt, 15), prompt);
  assert.throws(() => validateWebReply(prompt, 30));
  assert.throws(() => validateWebReply(prompt.split("8. CONTENT")[0], 15));
  const root = path.resolve(__dirname, "..");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true,
    args: ["--disable-extensions-except=" + root, "--load-extension=" + root,
      "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
    viewport: { width: 390, height: 800 },
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    const url = worker.url().split("/src/")[0] + "/src/sidepanel.html";
    const png = require("node:fs").readFileSync(path.join(root, "icons/48.png"));
    await worker.evaluate(data => {
      const realFetch = globalThis.fetch;
      globalThis.apiCalls = 0;
      globalThis.fetch = async (input, ...args) => {
        if (String(input).startsWith("https://p16.tiktokcdn.com/")) return realFetch(data);
        if (String(input).startsWith("https://api.openai.com")) globalThis.apiCalls++;
        if (String(input).startsWith("https://api.telegram.org")) return Response.json({ ok: true, result: [] });
        return realFetch(input, ...args);
      };
      const timer = globalThis.setTimeout;
      // Attach Playwright's offline routes before the first navigation initiated by Chrome.
      const createTab = chrome.tabs.create.bind(chrome.tabs);
      chrome.tabs.create = async ({url, ...options}) => {
        const tab = await createTab({ ...options, url: "about:blank" });
        await new Promise(resolve => timer(resolve, 300));
        return chrome.tabs.update(tab.id, { url });
      };
      globalThis.setTimeout = (fn, ms, ...args) => timer(fn, [20000, 8000].includes(ms) ? 200 : ms, ...args);
    }, "data:image/png;base64," + png.toString("base64"));
    let mode = "success";
    await context.route("https://**/*", route => {
      const host = new URL(route.request().url()).hostname;
      if (host === "p16.tiktokcdn.com") return route.fulfill({ contentType: "image/png", headers: {"access-control-allow-origin": "*"}, body: png });
      if (host === "www.tiktok.com" && mode === "captcha") return route.fulfill({ contentType: "text/html", body: "<title>Security Check</title>" });
      if (host === "www.tiktok.com") return route.fulfill({ contentType: "text/html", body:
        '<meta charset="utf-8"><h1>Chảo mẫu thử</h1>' + (mode === "manual" ? [1,2,3,4,5,6] : [1,2,3,4]).map(n => '<img src="https://p16.tiktokcdn.com/shop/item0' + n + '.png">').join("") });
      if (!["chatgpt.com", "grok.com"].includes(host)) return route.abort();
      const reply = mode === "short" ? prompt.split("ESSENTIAL REQUIREMENTS")[0] : mode === "queue" ? prompt.replace("15-second", "30-second") : prompt;
      return route.fulfill({ contentType: "text/html", body:
        '<meta charset="utf-8"><main></main><form><textarea id="prompt-textarea"></textarea><input type="file" multiple accept="image/*"><button type="button" disabled data-testid="send-button">Send</button></form>' +
        '<script>window.reply=' + JSON.stringify(reply) + ';(' + fixture.toString() + ')(' + (host === "chatgpt.com") + ',' + JSON.stringify(mode) + ')</script>' });
    });
    const panel = await context.newPage();
    const errors = [];
    panel.on("pageerror", e => errors.push(e.message));
    await panel.goto(url);
    await panel.waitForFunction(() => document.querySelector("#chatgpt-project-url").value);
    assert.equal(await panel.isChecked("#web-auto"), false);
    await panel.evaluate(() => chrome.storage.local.set({ videoDuration: 15, grokTargetUrl: "https://grok.com/bot/fixture" }));
    await panel.click('label:has(#web-auto) strong');
    await panel.waitForSelector("#web-auto-hint");
    await panel.fill("#link", link);
    await panel.click("#btn-fetch");
    await panel.waitForFunction(() => !document.querySelector("#btn-fetch").disabled, null, { timeout: 50000 });
    const status = await panel.innerText("#status");
    if (!status.includes("Đã gửi vào chat Grok")) console.log(context.pages().map(p => p.url()), await panel.innerText("#log"));
    assert.match(status, /Đã gửi vào chat Grok/, status);
    const gpt = context.pages().find(p => p.url().startsWith("https://chatgpt.com"));
    const grok = context.pages().find(p => p.url().startsWith("https://grok.com"));
    const requests = await gpt.evaluate(() => window.sends);
    assert.equal(requests.length, 1);
    assert.match(requests[0].text, /Chảo mẫu thử/);
    assert.match(requests[0].text, /Master Prompt V7[\s\S]*15-second/);
    assert.equal(requests[0].count, 4);
    assert.deepEqual(await grok.evaluate(() => window.sends), [{ text: prompt, count: 4 }]);
    await panel.click('[data-tab="video"]');
    assert.match(await panel.innerText("#btn-prepare-grok"), /Gửi lại/);
    await panel.click("#view-web-prompt");
    assert.equal(await panel.inputValue("#master-prompt"), prompt);
    await panel.click('[data-tab="product"]');
    const fetchProduct = () => panel.evaluate(link => chrome.runtime.sendMessage({ type: "FETCH_PRODUCT", link }), link);
    for (mode of ["short", "other", "draft"]) {
      if (mode === "draft") await grok.fill("textarea", "Giữ bản nháp");
      const result = await fetchProduct();
      assert.equal(result.webWarning, true, result.message);
      assert.match(result.message, { short: /9 mục/, other: /Hội thoại/, draft: /bản nháp/ }[mode]);
      assert.equal(await grok.evaluate(() => window.sends.length), 1);
      if (mode === "draft") {
        assert.equal(result.project.prompts.localDraft.masterPrompt, prompt);
        assert.equal(result.project.status, "PROMPT_READY");
        assert.equal(await grok.inputValue("textarea"), "Giữ bản nháp");
      } else assert.equal(result.project.prompts, null);
    }
    await grok.fill("textarea", "");
    mode = "captcha";
    await panel.evaluate(async ({productId, link, photo}) => {
      const store = await import("./storage/indexed-db.js");
      await store.putCharacter({ id: "presenter", name: "Min", isDefault: true, referenceImages: [photo] });
      await chrome.storage.local.set({
        videoDuration: 30, chatgptProjectUrl: "",
        telegramConfig: { enabled: true, autoFetch: false, autoProduce: true },
        telegramQueue: [{ id: "fixture", productId, url: link, status: "pending" }],
      });
    }, {productId, link, photo: "data:image/png;base64," + png.toString("base64")});
    const paused = await panel.evaluate(() => chrome.runtime.sendMessage({ type: "TELEGRAM_FETCH_NEXT" }));
    assert.equal(paused.fetchStatus, "CAPTCHA_REQUIRED");
    assert.equal(await grok.evaluate(() => window.sends.length), 1);
    const pending = await panel.evaluate(() => chrome.runtime.sendMessage({ type: "GET_PENDING" }));
    mode = "queue";
    await panel.evaluate(id => chrome.tabs.reload(id), pending.pending.tabId);
    const resumed = await panel.evaluate(() => chrome.runtime.sendMessage({ type: "FETCH_CONTINUE" }));
    assert.equal(resumed.produced, true, resumed.message);
    assert.equal(resumed.project.status, "GROK_PREPARED", resumed.message);
    const next = await grok.evaluate(() => window.sends);
    assert.equal(next.length, 2);
    assert.deepEqual(next[1], { text: prompt.replace("15-second", "30-second"), count: 5 });
    const queue = await panel.evaluate(() => chrome.runtime.sendMessage({type: "TELEGRAM_STATE"}));
    assert.equal(queue.queue[0].note, "Đã gửi Grok");
    mode = "manual";
    await panel.evaluate(() => chrome.storage.local.set({ webAuto: false, chatgptProjectUrl: "https://chatgpt.com/g/g-p-fixture/project" }));
    const manual = await fetchProduct();
    assert.equal(manual.project.prompts, null);
    await panel.reload();
    await panel.waitForFunction(() => document.querySelector("#result-title").textContent.includes("Chảo"));
    await panel.click('[data-tab="prompt"]');
    const clickPanel = async selector => {
      const opened = context.waitForEvent("page");
      await panel.click(selector);
      const tab = await opened;
      await panel.waitForFunction(() => !document.querySelector("#btn-gpt-web").disabled, null, { timeout: 65000 });
      return tab;
    };
    assert.equal(await panel.isVisible("#btn-gpt-to-grok"), true);
    const single = await clickPanel("#btn-gpt-web");
    assert.deepEqual(await single.evaluate(() => window.batches), [6]);
    assert.equal(await single.evaluate(() => window.clicks), 1);
    assert.deepEqual(await single.evaluate(() => window.sends.map(s => s.count)), [6]);
    assert.equal(await grok.evaluate(() => window.sends.length), 2);
    mode = "excess";
    const excess = await clickPanel("#btn-gpt-web");
    assert.equal(await excess.evaluate(() => window.sends.length), 0);
    assert.match(await panel.innerText("#status"), /12\/6/);
    mode = "queue";
    await panel.evaluate(() => chrome.storage.local.set({ webAuto: true }));
    const chained = await clickPanel("#btn-gpt-to-grok");
    assert.deepEqual(await chained.evaluate(() => window.batches), [6]);
    assert.deepEqual(await chained.evaluate(() => window.sends.map(s => s.count)), [6]);
    assert.equal(await grok.evaluate(() => window.sends.length), 3, await panel.innerText("#status"));
    assert.equal(await grok.evaluate(() => window.sends.at(-1).count), 7);
    assert.equal(await worker.evaluate(() => globalThis.apiCalls), 0);
    assert.deepEqual(errors, []);
    console.log("Web flow passed: TikTok, GPT streaming, attachments, Grok, malformed, mixed turns, draft, Telegram captcha resume, presenter, opt-out, manual 6, reject 12, panel to Grok, no API");
  } finally {
    await context.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
