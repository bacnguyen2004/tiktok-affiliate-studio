// Run with playwright-core and Chromium. All sites and media are simulated.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const sample = fs.readFileSync(path.join(root, "docs/samples/cwell-straightener-v7.txt"), "utf8").trim();

async function run() {
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true,
    args: ["--disable-extensions-except=" + root, "--load-extension=" + root,
      "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 10000 });
    await worker.evaluate(data => {
      const real = globalThis.fetch;
      globalThis.fetch = async (url, ...args) => {
        if (String(url).startsWith("https://p16.tiktokcdn.com/")) return real(data);
        if (String(url).startsWith("https:")) throw new Error("Only mocks allowed");
        return real(url, ...args);
      };
    }, "data:image/png;base64," + fs.readFileSync(path.join(root, "icons/48.png")).toString("base64"));
    await context.route("https://**/*", route => route.fulfill({ contentType: "text/html", body:
      '<meta charset="utf-8"><main></main><form style="margin-top:100px"><textarea style="width:400px;height:100px"></textarea>' +
      '<input type="file" accept="image/*" multiple><button type="button" data-testid="send-button">Send</button></form>' }));
    const panel = await context.newPage();
    await panel.goto(worker.url().split("/src/")[0] + "/src/sidepanel.html");
    assert.equal(await panel.locator('#hook-options [aria-pressed="true"]').getAttribute("data-hook"), "auto");
    assert.equal(await panel.locator("#hook-options").evaluate(el => getComputedStyle(el).display), "grid");
    const grok = await context.newPage();
    for (const mode of ["blocked", "success", "persistent", "disabled", "caption", "wrong", "busy", "moved", "manual"]) {
      await grok.goto("https://grok.com/bot/fixture");
      await grok.evaluate(mode => {
        const box = document.querySelector("textarea");
        const main = document.querySelector("main");
        window.stats = { sends: 0, retries: 0, wrong: 0 };
        document.querySelector("button").onclick = () => {
          window.stats.sends++;
          main.innerHTML = '<p data-message-author-role="user"></p><h3>Caption</h3>' +
            '<pre>Test caption</pre><button>Download image</button><button id="wrong">Thử lại</button>';
          main.querySelector("p").textContent = box.value;
          box.value = "";
          document.querySelector("#wrong").onclick = () => window.stats.wrong++;
          if (mode === "caption" || mode === "wrong") return;
          const alert = document.createElement("div");
          alert.innerHTML = mode === "persistent"
            ? "<span>Some files couldn't be displayed</span> <button>Retry</button>"
            : "<span>Một số tệp không thể hiển thị</span> <button><svg width=12 height=12></svg>Thử lại</button>";
          main.append(alert);
          if (mode === "busy") main.insertAdjacentHTML("beforeend", "<div role='progressbar' aria-valuenow='30'></div>");
          const retry = alert.querySelector("button");
          retry.disabled = mode === "disabled";
          retry.onclick = () => {
            window.stats.retries++;
            if (mode === "success" || mode === "manual") {
              alert.remove();
              const video = document.createElement("video");
              video.preload = "none";
              video.src = "https://grok.com/generated_video.mp4";
              main.append(video);
            }
          };
        };
      }, mode);
      const sent = await panel.evaluate(async ({ sample, mode }) => {
        const mgr = await import("./core/project-manager.js");
        const productId = "1730110022202853801";
        const gallery = ["https://p16.tiktokcdn.com/1.png"];
        await chrome.storage.local.set({ grokTargetUrl: "https://grok.com/bot/fixture" });
        await mgr.upsertFromFetch({ productId, title: "Test", gallery, coverImages: gallery, galleryCount: 1 }, null, "OK");
        const p = await mgr.savePrompts(productId, { localDraft: { source: "chatgpt_web", duration: 15, masterPrompt: sample, format: "hands" } });
        const result = await chrome.runtime.sendMessage({ type: "PREPARE_GROK", productId, fetchId: p.fetchId,
          masterPrompt: sample, format: "hands", imageUrls: gallery, automatic: mode !== "manual", manual: true });
        const saved = await mgr.getProject(productId);
        return { sent: result.fill?.sent, error: result.error || result.fill?.error, status: saved.status,
          tabId: result.tabId, watchId: result.watchId };
      }, { sample: mode === "blocked" ? sample.replace(/Dialogue:\s*"[^"]+"/, "Dialogue: “Tui đã dùng rồi.”") : sample, mode });
      if (mode === "blocked") {
        assert.match(sent.error, /đã mua hoặc dùng/);
        assert.equal(await grok.evaluate(() => window.stats.sends), 0);
        continue;
      }
      assert.equal(sent.sent, true, JSON.stringify(sent));
      assert.equal(sent.status, "GROK_PREPARED");
      if (mode === "moved") {
        await grok.evaluate(() => document.querySelector("main").insertAdjacentHTML("beforeend",
          '<p data-message-author-role="user">A different message</p>'));
      }
      if (mode === "manual") {
        await grok.waitForFunction(() => window.stats.retries === 1, null, { timeout: 8000 });
      } else {
        const outcome = await panel.evaluate(async ({ tabId, watchId }) => {
          const { waitForGrokVideoReady } = await import("./core/grok-wait.js");
          const previous = { now: Date.now, timer: window.setTimeout };
          let clock = 0;
          Date.now = () => clock;
          window.setTimeout = (fn, ms) => { clock += ms; queueMicrotask(fn); };
          try {
            const result = await waitForGrokVideoReady({ tabId, watchId, timeoutMs: 120000 });
            return { ...result, clock };
          } finally {
            Date.now = previous.now;
            window.setTimeout = previous.timer;
          }
        }, sent);
        assert.equal(outcome.ok, mode === "success", JSON.stringify(outcome));
        if (["busy", "moved"].includes(mode)) assert.equal(outcome.timedOut, true, JSON.stringify(outcome));
        else if (mode !== "success") assert.equal(outcome.needsReview, true, JSON.stringify(outcome));
        if (mode === "persistent") assert.equal(outcome.clock, 40000);
      }
      const retries = mode === "persistent" ? 2 : ["success", "manual"].includes(mode) ? 1 : 0;
      assert.deepEqual(await grok.evaluate(() => window.stats), { sends: 1, retries, wrong: 0 }, mode);
    }
    console.log("Chromium: Grok display retry, recovery, caption, safe buttons, manual send and saved status passed");
  } finally {
    await context.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
