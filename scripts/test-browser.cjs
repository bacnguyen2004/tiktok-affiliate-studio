// Optional Chromium integration test. Run with playwright-core and Chromium installed.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { chromium } = require("playwright-core");

async function run() {
  const root = path.resolve(__dirname, "..");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "affiliate-studio-test-"));
  const destination = path.join(profile, "downloads");
  fs.mkdirSync(destination);
  fs.mkdirSync(path.join(profile, "Default"));
  fs.writeFileSync(path.join(profile, "Default", "Preferences"), JSON.stringify({
    download: { default_directory: destination, prompt_for_download: false },
  }));
  const context = await chromium.launchPersistentContext(profile, {
    downloadsPath: destination,
    channel: "chromium", headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
    viewport: { width: 390, height: 800 },
    offline: true,
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 10000 });
    const base = worker.url().split("/src/")[0];
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(6000);
    await page.goto(base + "/src/sidepanel.html");
    await page.waitForFunction(() => document.querySelector(".version-pill").textContent === "v" + chrome.runtime.getManifest().version);
    const id = "1730110022202853801";
    const info = await page.evaluate(async (productId) => {
      const store = await import("./storage/indexed-db.js");
      const projects = await import("./core/project-manager.js");
      await Promise.all(["first", "second"].map((id) => store.putCharacter({ id, name: id, isDefault: true })));
      const defaults = (await store.listCharacters()).filter((row) => row.isDefault).length;
      const gallery = ["https://p16.tiktokcdn.com/item01.jpg", "https://p16.tiktokcdn.com/item02.jpg"];
      const product = { productId, title: "Kiểm tra sản phẩm", priceDisplay: "₫99.000", gallery, galleryCount: gallery.length, coverImages: gallery };
      const saved = await projects.upsertFromFetch(product, null, "OK");
      await projects.savePrompts(productId, { localDraft: { masterPrompt: "demo" }, history: [{ hook: "demo" }] });
      const partial = await projects.upsertFromFetch({ productId, title: "Thiếu ảnh", gallery: [], galleryCount: 0 }, null, "PARTIAL");
      const next = await projects.upsertFromFetch({ ...product, title: "Bản mới" }, null, "OK");
      const list = await chrome.runtime.sendMessage({ type: "LIST_PROJECTS" });
      const invalid = await chrome.runtime.sendMessage({ type: "FETCH_PRODUCT", link: "https://example.org/" });
      const keys = await store.listProjectIds();
      return { defaults, partial, next, saved, list, invalid, keys };
    }, id);
    assert.equal(info.defaults, 1);
    assert.equal(info.partial.prompts.localDraft.masterPrompt, "demo");
    assert.equal(info.partial.fetchId, info.saved.fetchId);
    assert.notEqual(info.next.fetchId, info.saved.fetchId);
    assert.equal(info.next.prompts.localDraft, undefined);
    assert.equal(info.next.prompts.history.length, 1);
    assert.deepEqual(info.keys, [id]);
    assert.equal(info.invalid.status, "FAILED");
    assert.equal(info.list.projects[0].selectedCount, 2);
    assert.equal(info.list.projects[0].product, undefined);
    for (const tab of ["images", "prompt", "video", "queue", "history"]) {
      await page.click(`[data-tab="${tab}"]`);
      assert.equal(await page.isVisible(`#panel-${tab}`), true);
    }
    await page.click("#btn-refresh-projects");
    await page.click("#project-list .title");
    await page.waitForFunction(() => document.querySelector("#result-title").textContent.includes("Bản mới"));
    await page.click('[data-tab="images"]');
    await page.click(".img-card");
    assert.equal(await page.locator(".img-card.selected").count(), 1);
    await page.click("#btn-suggest");
    assert.equal(await page.locator(".img-card.selected").count(), 2);
    const session = await context.newCDPSession(page);
    await session.send("Browser.setDownloadBehavior", { behavior: "default" });
    const download = await page.evaluate(async (productId) => {
      return chrome.runtime.sendMessage({ type: "DOWNLOAD_SELECTED", productId,
        urls: ["data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2Q=="] });
    }, id);
    assert.equal(download.ok, true, JSON.stringify(download));
    const folder = path.join(destination, "TikTok Products", id);
    for (const file of ["product.json", "description.md", "images/selected/ref_01.jpg"]) {
      assert.ok(fs.statSync(path.join(folder, file)).size > 0);
    }
    // Verify edits in all three editors, including persistence after a reload.
    await page.evaluate(async (productId) => {
      const { savePrompts } = await import("./core/project-manager.js");
      const { renderMasterPrompt } = await import("./core/content-engine.js");
      const pack = {
        productName: "Bản mới", variantId: "test-variant", boundProductId: productId,
        duration: 15, format: "product", caption: "Mẫu thử",
        scenes: [
          { start: 0, end: 5, dialogue: "Câu mở cũ.", visual: "Product close-up." },
          { start: 5, end: 15, dialogue: "Câu sau.", visual: "Product on counter." },
        ],
      };
      const masterPrompt = renderMasterPrompt(pack) + "\nCUSTOM_CAMERA_NOTE";
      await savePrompts(productId, { pack, history: [{ variantId: pack.variantId }], localDraft: { masterPrompt } });
    }, id);
    await page.reload();
    await page.click('[data-tab="prompt"]');
    assert.equal(await page.inputValue("#gen-price"), "soft_price");
    assert.match(await page.textContent("#price-preview"), /chưa tới một trăm ngàn/);
    await page.click('[data-sec="15"]');
    assert.match(await page.inputValue("#gpt-web-system"), /15-second/);
    await page.click('[data-result="voice"]');
    await page.fill("#voice-script", "Vừa nấu lẩu vừa hấp được luôn.\nXem mẫu này trong giỏ nha.");
    assert.match(await page.inputValue("#master-prompt"), /Vừa nấu lẩu vừa hấp/);
    assert.doesNotMatch(await page.inputValue("#master-prompt"), /Câu mở cũ/);
    assert.match(await page.textContent("#voice-review"), /52–60/);
    await page.click('[data-result="timeline"]');
    await page.locator("#result-timeline textarea").last().fill("Xem nồi trong giỏ nha.");
    assert.match(await page.inputValue("#voice-script"), /Xem nồi trong giỏ nha/);
    await page.click('[data-result="prompt"]');
    await page.fill("#master-prompt", (await page.inputValue("#master-prompt")).replace("Xem nồi", "Coi nồi"));
    assert.match(await page.inputValue("#voice-script"), /Coi nồi trong giỏ/);
    await page.click('[data-result="caption"]');
    await page.fill("#caption-out", "Caption mới");
    await page.waitForFunction(async (productId) => {
      const { project } = await chrome.runtime.sendMessage({ type: "GET_PROJECT", productId });
      return project.prompts.pack.caption === "Caption mới" &&
        project.prompts.history[0]?.dialogue?.includes("Coi nồi trong giỏ") &&
        project.prompts.localDraft.masterPrompt.includes("CUSTOM_CAMERA_NOTE");
    }, id);
    // Route a synthetic listing locally. No TikTok connection is needed.
    const listingId = "1730110022202853802";
    const listingUrl = "https://www.tiktok.com/view/product/" + listingId;
    const gallery = [1, 2, 3, 4].map((n) => ({ url_list: ["https://p16.tiktokcdn.com/ref" + n + ".jpg"] }));
    const router = {
      recommendations: [{ product_id: id, title: "Other".repeat(150), images: gallery }],
      product_info: { product_id: listingId, title: "Test item", product_base: { images: gallery } },
    };
    await context.route(listingUrl, (route) => route.fulfill({
      contentType: "text/html",
      body: '<title>Test item</title><script id="__MODERN_ROUTER_DATA__" type="application/json">' + JSON.stringify(router) + '</script><body>Test item</body>',
    }));
    const fixture = await context.newPage();
    await fixture.goto(listingUrl);
    assert.equal(await fixture.title(), "Test item");
    await page.bringToFront();
    const scraped = await page.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url });
      const [injected] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, files: ["src/content/scrape.js"], world: "ISOLATED",
      });
      return injected.result;
    }, listingUrl);
    assert.equal(scraped.status, "OK", JSON.stringify(scraped));
    assert.equal(scraped.product.title, "Test item");
    assert.equal(scraped.product.selectedImages.length, 4);
    // Use a fake API within the temporary extension worker. No real request or key.
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ openaiApiKey: "fake", openaiModel: "gpt-6.2-sol" });
      globalThis.testCalls = 0;
      globalThis.fetch = async (url) => {
        if (!String(url).endsWith("/responses")) throw new Error("offline");
        globalThis.testCalls++;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return Response.json({ status: "incomplete", usage: { input_tokens: 10000, output_tokens: 1000 } });
      };
    });
    const results = await page.evaluate(async (productId) => {
      const msg = { type: "GENERATE_PACK", productId, imageUrls: ["data:image/png;base64,YWJj"] };
      return Promise.all([chrome.runtime.sendMessage(msg), chrome.runtime.sendMessage(msg)]);
    }, id);
    assert.equal(await worker.evaluate(() => globalThis.testCalls), 1, JSON.stringify(results));
    assert.ok(results.some((r) => r.error?.includes("Đang tạo")));
    assert.equal(await page.evaluate(async () => (await chrome.storage.local.get("gptSpend")).gptSpend.usd), 0.03);
    await worker.evaluate(() => {
      globalThis.testStages = [];
      globalThis.failDirector = true;
      globalThis.fetch = async (url, options) => {
        if (!String(url).endsWith("/responses")) throw new Error("offline");
        const body = JSON.parse(options.body);
        const content = body.input[1].content;
        const packet = JSON.parse(content[0].text);
        const stage = body.text.format.name;
        globalThis.testStages.push(stage);
        const usage = { input_tokens: 1000, output_tokens: 200 };
        if (stage === "affiliate_narration") {
          globalThis.lastOpening = packet.opening;
          globalThis.lastWriter = body;
          if (content.some(part => part.image_url?.includes("PERSON")) || packet.price.spokenPhrase !== "chưa tới một trăm ngàn") throw new Error("Wrong writer input");
          return Response.json({ usage, output_text: JSON.stringify({
            buyerNeed: "Giá đã gồm xửng chưa?", sellingPoint: "Có nồi kèm xửng.",
            alternateOpenings: {
              direct: "Chỉ ba ngàn đồng cho cả bộ nồi với xửng!",
              conversation: "Mua cả nồi lẫn xửng thì tốn bao nhiêu vậy bà?",
              benefit: "Bộ nồi xửng này giá nhiêu vậy?",
            },
            scripts: {
              direct: "Chỉ với ₫99.000 là có nồi kèm xửng. Xem mẫu này trong giỏ nha.",
              conversation: "Nồi kèm xửng giá bao nhiêu? Chưa tới một trăm ngàn! Xem trong giỏ nha.",
              benefit: "Nấu lẩu bên dưới, hấp tôm bên trên. Chưa tới một trăm ngàn! Coi nồi trong giỏ nha.",
            },
          }) });
        }
        if (stage !== "affiliate_direction" || !content[1]?.image_url || !packet.lockedLines.some((line) => line.dialogue.includes("Chưa tới một trăm ngàn"))) {
          throw new Error("Wrong director input");
        }
        if (globalThis.failDirector) {
          globalThis.failDirector = false;
          return Response.json({ error: { message: "Mock outage" } }, { status: 503 });
        }
        return Response.json({ usage, output_text: JSON.stringify({
          productName: "Bản mới", format: "pov", voiceScript: "Ignored",
          shots: Object.fromEntries(packet.lockedLines.map(({id}, i) =>
            [id, {visual: i === 0 ? "Pot and steamer." : "Close-up of pot.", spoken:"voiceover", dialogue:"Ignored"}])),
        }) });
      };
    });
    const generate = () => page.evaluate((productId) => chrome.runtime.sendMessage({
      type: "GENERATE_PACK", productId, priceMode: "soft_price", usePagePrice: true,
      duration: 15, imageUrls: ["data:image/png;base64,YWJj"],
    }), id);
    const failed = await generate();
    assert.equal(failed.stage, "direction", failed.error);
    assert.match(failed.error, /Mock outage.*30 phút/);
    assert.equal(failed.usage.usd, 0.004);
    const generated = await generate();
    assert.deepEqual(await worker.evaluate(() => globalThis.testStages), ["affiliate_narration", "affiliate_direction", "affiliate_direction"]);
    assert.equal(generated.usage.reused, true);
    assert.equal(generated.usage.usd, 0.004);
    assert.equal(await page.evaluate(async () => (await chrome.storage.local.get("gptSpend")).gptSpend.usd), 0.038);
    assert.equal(generated.ok, true, generated.error);
    assert.match(generated.masterPrompt, /Chưa tới một trăm ngàn là có nồi kèm xửng/);
    assert.doesNotMatch(generated.masterPrompt, /99\.000/);
    assert.equal(generated.project.product.priceDisplay, "₫99.000");
    await page.reload();
    await page.click('[data-tab="prompt"]');
    await page.click("#sales-brief summary");
    assert.match(await page.textContent("#sales-brief-text"), /chưa tới một trăm ngàn/);
    assert.equal(await page.isVisible("#result-look"), true);
    await page.click('[data-result="voice"]');
    assert.equal(await page.isVisible("#voice-script"), true);
    await page.click("#sales-brief summary");
    await page.click("#jump-results");
    assert.equal(await page.locator(".voice-option:visible").count(), 3);
    await page.click('[data-voice="benefit"]');
    assert.match(await page.inputValue("#master-prompt"), /hấp tôm bên trên/);
    assert.match(await page.locator(".scene-dialogue").first().inputValue(), /hấp tôm bên trên/);
    assert.match(await page.locator(".look-dialogue").first().textContent(), /hấp tôm bên trên/);
    assert.deepEqual(await page.locator(".scene-visual").evaluateAll((fields) => fields.map((f) => f.value)), ["Pot and steamer.", "Close-up of pot."]);
    await page.fill("#voice-script", "Hấp rau trên xửng, nấu lẩu bên dưới.\nChưa tới một trăm ngàn. Coi nồi trong giỏ nha.");
    assert.match(await page.textContent('[data-voice="conversation"] .take-preview'), /Nồi kèm xửng giá bao nhiêu/);
    assert.doesNotMatch(await page.textContent('[data-voice="conversation"] .take-preview'), /Xem trong giỏ/);
    await page.click("#compare-all");
    assert.match(await page.textContent('[data-voice="conversation"] .take-preview'), /Xem trong giỏ/);
    await page.click("#compare-all");
    await page.locator(".speech-segment").last().click();
    assert.equal(await page.locator("#result-timeline textarea").last().evaluate((field) => document.activeElement === field), true);
    await page.click('[data-result="voice"]');
    await page.click('[data-voice="conversation"]');
    assert.match(await page.inputValue("#master-prompt"), /Nồi kèm xửng giá bao nhiêu/);
    await page.fill("#voice-script", "Nồi này bao nhiêu ta?\nChưa tới một trăm ngàn. Coi trong giỏ nha.");
    await page.click('[data-voice="direct"]');
    assert.doesNotMatch(await page.inputValue("#master-prompt"), /Nồi này bao nhiêu ta/);
    await page.click('[data-voice="conversation"]');
    assert.match(await page.inputValue("#master-prompt"), /Nồi này bao nhiêu ta/);
    await page.waitForFunction(async (productId) => {
      const { project } = await chrome.runtime.sendMessage({ type: "GET_PROJECT", productId });
      return project.prompts.pack.voiceChoice === "conversation" && project.prompts.localDraft.masterPrompt.includes("Nồi này bao nhiêu ta")
        && project.prompts.pack.voiceOptions.benefit[0].startsWith("Hấp rau");
    }, id);
    assert.equal(await page.isVisible("#voice-style"), true);
    assert.equal(await page.isVisible("#prompt-channel-web"), true);
    assert.equal(await page.isVisible("#btn-gpt-to-grok"), true);
    assert.equal(await page.isVisible("#prompt-channel-api"), false);
    await page.click("#web-advanced-fold summary");
    assert.equal(await page.isVisible("#gpt-web-system"), true);
    await page.selectOption("#gen-price", "no_price");
    assert.equal(await page.isDisabled('[data-hook="price"]'), true);
    await page.selectOption("#gen-price", "soft_price");
    await page.click('[data-hook="question"]');
    assert.match(await page.textContent("#hook-hint"), /câu hỏi/);
    await page.fill("#voice-style", "Bán như đang trả lời khách");
    await page.click("#api-inspector summary");
    const callsBefore = await worker.evaluate(() => globalThis.testStages.length);
    await page.click("#preview-writer");
    await page.waitForSelector("#inspect-json");
    const previewData = JSON.parse(await page.inputValue("#inspect-json"));
    assert.equal(previewData.style, "Bán như đang trả lời khách");
    assert.match(previewData.opening, /câu hỏi/);
    await page.selectOption("#inspect-part", "instructions");
    assert.match(await page.inputValue("#inspect-json"), /benefit/);
    await page.selectOption("#inspect-part", "schema");
    assert.equal(JSON.parse(await page.inputValue("#inspect-json")).schema.properties.scripts.properties.direct.type,"string");
    await page.selectOption("#inspect-part", "body");
    const previewBody = JSON.parse(await page.inputValue("#inspect-json"));
    assert.equal(await worker.evaluate(() => globalThis.testStages.length), callsBefore);
    await page.click("#btn-generate-pack");
    await page.waitForFunction(() => !document.querySelector("#btn-generate-pack").disabled);
    assert.match(await worker.evaluate(() => globalThis.lastOpening), /câu hỏi/);
    assert.equal(await page.getAttribute('[data-voice="conversation"]', "aria-pressed"), "true");
    await page.click('[data-result="analysis"]');
    assert.match(await page.innerText("#voice-ranking"), /Bản 2 \(mặc định\)/);
    const actualWriter = await worker.evaluate(() => globalThis.lastWriter);
    assert.ok(actualWriter.input[1].content.length > 1);
    actualWriter.input[1].content.slice(1).forEach((part, i) => { part.image_url = "[Ảnh " + (i+1) + "]"; });
    assert.deepEqual(previewBody, actualWriter);
    await page.click("#last-writer");
    assert.deepEqual(JSON.parse(await page.inputValue("#inspect-json")), actualWriter);
    await page.click("#last-director");
    const director = await page.inputValue("#inspect-json");
    assert.match(director, /affiliate_direction/);
    assert.match(director, /\[Ảnh 1\]/);
    assert.doesNotMatch(director, /Bearer |Authorization|data:image|tiktokcdn|openaiApiKey/);
    await page.click("#api-inspector summary");
    const summary = await page.textContent("#gen-usage");
    assert.match(summary, /Viết thoại ~\$0\.0040.*Dựng cảnh ~\$0\.0040.*Tổng lần này ~\$0\.0080/);
    assert.equal(await page.evaluate(async () => (await chrome.storage.local.get("voiceStyle")).voiceStyle), "Bán như đang trả lời khách");
    const beforeReview = await worker.evaluate(() => globalThis.testStages.length);
    await page.click("#btn-write-only");
    await page.waitForSelector("#voice-draft");
    assert.equal(await page.textContent("#script-result-title"),"Kết quả lần tạo trước");
    await page.click('#draft-options [data-choice="conversation"]');
    const originalDraft = await page.inputValue("#draft-text");
    const changedBody = originalDraft.replace("Xem trong giỏ nha.", "Coi bộ nồi trong giỏ nha.");
    await page.fill("#draft-text",changedBody);
    const otherHook = await page.textContent("#draft-alt");
    assert.ok(otherHook);
    await page.click("#draft-swap");
    assert.equal(await page.inputValue("#draft-text"), otherHook + changedBody.slice(changedBody.indexOf("?")+1));
    await page.click("#draft-swap");
    assert.equal(await page.inputValue("#draft-text"), changedBody);
    await page.click('#draft-options [data-choice="direct"]');
    assert.equal(await page.isVisible("#draft-swap"),false);
    assert.equal(await page.locator("#draft-options button").count(),3);
    assert.deepEqual(await worker.evaluate(n => globalThis.testStages.slice(n), beforeReview), ["affiliate_narration"]);
    await page.fill("#draft-text", "Giá chỉ ba ngàn đồng. Xem trong giỏ nha.");
    await page.click("#draft-approve");
    await page.waitForFunction(() => !document.querySelector("#draft-approve").disabled);
    assert.match(await page.innerText("#draft-status"),/không đúng/);
    await page.click("#draft-reset");
    await page.click('[data-sec="30"]');
    await page.click("#draft-approve");
    await page.waitForFunction(() => !document.querySelector("#draft-approve").disabled);
    assert.match(await page.innerText("#draft-status"), /dữ liệu đã thay đổi/);
    await page.click('[data-sec="15"]');
    assert.deepEqual(await worker.evaluate(n => globalThis.testStages.slice(n), beforeReview), ["affiliate_narration"]);
    await page.click('#draft-options [data-choice="benefit"]');
    const edited = "Chưa tới một trăm ngàn cho nồi kèm xửng. Nấu canh bên dưới, hấp rau bên trên. Xem mẫu nồi trong giỏ nha.";
    await page.fill("#draft-text", edited);
    await page.click('#draft-options [data-choice="direct"]');
    await page.click('#draft-options [data-choice="benefit"]');
    assert.equal(await page.inputValue("#draft-text"), edited);
    await page.click("#draft-approve");
    await page.waitForSelector("#voice-draft", {state:"hidden"});
    assert.equal(await page.textContent("#script-result-title"),"Kết quả");
    assert.equal((await page.inputValue("#voice-script")).replace(/\n/g," "), edited);
    assert.deepEqual(await worker.evaluate(n => globalThis.testStages.slice(n), beforeReview), ["affiliate_narration","affiliate_direction"]);
    assert.match(await page.inputValue("#master-prompt"),/Nấu canh bên dưới, hấp rau bên trên/);
    assert.match(await page.textContent("#gen-usage"), /Tổng lần này ~\$0\.0080/);
    await page.click("#back-to-setup");
    await page.selectOption("#gen-character-pick", "");
    await page.waitForFunction(async (productId) => {
      const { project } = await chrome.runtime.sendMessage({ type: "GET_PROJECT", productId });
      return project.characterDisabled;
    }, id);
    await page.reload();
    await page.click('[data-tab="prompt"]');
    await page.click('[data-result="voice"]');
    await page.waitForSelector("#voice-script");
    await page.waitForFunction(() => document.querySelector("#gen-character-pick").options.length >= 3);
    assert.equal(await page.inputValue("#gen-character-pick"), "");
    for (const width of [320, 390, 540]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.click("#to-video");
    assert.equal(await page.isVisible("#panel-video"), true);
    assert.equal(await page.isVisible("#btn-prepare-grok"), true);
    assert.equal(await page.isVisible("#grok-target"), false);
    await page.click("#panel-video .video-fold summary");
    assert.equal(await page.isVisible("#grok-target"), true);
    assert.equal(await page.textContent("#video-title"), generated.project.product.title);
    for (const width of [320, 390, 540]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.evaluate(async () => chrome.storage.local.set({ gptSpend: { day: new Date().toISOString().slice(0, 10), usd: 4.999 } }));
    const limited = await generate();
    assert.equal(limited.stage, "direction");
    assert.match(limited.error, /trần \$5/);
    assert.equal(limited.usage.usd, 0.004);
    assert.equal(await worker.evaluate(() => globalThis.testStages.at(-1)), "affiliate_narration");
    assert.deepEqual(errors, []);
    console.log("Chromium extension, IndexedDB, side panel and simulated API checks passed");
  } finally {
    await context.close();
    if (path.dirname(profile) === path.resolve(os.tmpdir()) && /^affiliate-studio-test-[a-zA-Z0-9]{6}$/.test(path.basename(profile))) {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 4 });
    }
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
