/**
 * TikTok Affiliate Studio — background service worker
 * Product fetch, project store and ChatGPT/Grok workflows.
 */

import { upsertFromFetch, setSelectedImages, savePrompts, getProject, listProjects, deleteProject, setProjectStatus, ProjectStatus } from "./core/project-manager.js";
import { buildChatGptBundle, parseChatGptJson } from "./core/chatgpt-manual.js";
import { apiSystemPrompt, buildGptWebPrompt, buildGptProjectPayload, chatgptProjectUrl, uniqueImageUrls, DEFAULT_CHATGPT_PROJECT } from "./core/gpt-web.js";
import { webRequest, waitForWebReply } from "./core/web-flow.js";
import { normalizeWebDirection, promptSeconds } from "./core/universal.js";
import { readChatGptReply } from "./content/chatgpt-reply.js";
import { appendStudioLog, readStudioLog, clearStudioLog } from "./core/studio-log.js";
import { sleep, waitTabComplete, openOrReuseTikTokTab, showTab, openExactGrok, openQuietTab, openCleanGrokTab, focusOrOpenUrl, openChatGptTarget } from "./background/tabs.js";
import { bytesToBase64, imageForModel, shrinkImageBlob, packChatGptImages, downloadUrl, downloadText, saveSelectedPack } from "./background/images.js";
import { createGrokHandlers, projectCharacter } from "./background/grok.js";
import { extractCharacterPhotos } from "./core/character-photos.js";
import { buildDirectorPrompts, parseAndNormalizeDirectorResponse } from "./core/director-scenes.js";
import { narrationRisk, readTimelineSpeech } from "./core/sales-voice.js";
import { buildLocalDraft, loadMasterTemplate } from "./core/prompt-engine.js";
import { suggestSelectedImages, resolveProductImageUrls } from "./core/image-filter.js";
import { buildScriptRequest, parseScriptResponse, normalizeModel, safeApiError } from "./core/gpt-script.js";
import {
  buildNarrationRequest,
  buildNarrationExpandRequest,
  prepareNarration,
  assembleLocalPack,
  extractOutputText,
  reviewPack,
  reviewMasterPrompt,
  renderMasterPrompt,
  ensureOnCameraCharacter,
  excludedFromListing,
  resolvePriceMode,
  estimateCost,
  narrationNeedsExpand,
  narrationSyllableCounts,
  preferExpandedNarration,
  appearanceSkuLabel,
  safeApiError as safePackError,
} from "./core/content-engine.js";

import { buildGrokChatText, grokAttachCharacter, grokChatUrl, grokFreshChatUrl, videoChatKind, videoChatLabel, videoChatMatchPatterns, readStoredGrokTarget } from "./core/grok-chat.js";
import { BEST_IMAGE_MODEL, PRODUCT_ANGLE_VIEWS, editProductAngles, editProductStill, fetchImageBlobs, IMAGE_MODEL_FALLBACKS, CHEAP_IMAGE_MODEL_FALLBACKS, CHEAP_IMAGE_QUALITY, selectAngleViews } from "./core/gpt-image.js";
import { fillGrokComposer } from "./content/grok-fill.js";
import { grokWaitFailure, waitForGrokVideoReady, waitIfGrokBusy } from "./core/grok-wait.js";
import { fillChatGptComposer } from "./content/chatgpt-fill.js";
import { listProjectIds, getCharacter, listCharacters, putCharacter, deleteCharacter, getDefaultCharacter } from "./storage/indexed-db.js";
import { normalizeTikTokUrl, productIdFromUrl, buildPhoneMessage } from "./core/telegram.js";
import { createTelegramBridge } from "./core/telegram-bridge.js";
import { createTikTokQueueTab } from "./core/tiktok-queue-tab.js";

const DOWNLOAD_ROOT = "TikTok Products";
const DEFAULT_WAIT_MS = 20000;
const VERSION = chrome.runtime.getManifest().version;

/** @type {{ tabId: number, link: string, pageUrl: string } | null} */
let pending = null;

const BUNDLED_PROMPTS = ["1729872875829692626", "1730110022202853864"];

async function readBundledPrompt(productId) {
  try {
    const url = chrome.runtime.getURL(`templates/saved-prompts/${productId}.md`);
    const res = await fetch(url);
    if (!res.ok) return "";
    return (await res.text()).trim();
  } catch {
    return "";
  }
}

/** Put a pasted master prompt on an existing product project, once. */
async function applyBundledPrompt(project) {
  if (!BUNDLED_PROMPTS.includes(project?.productId) || project.prompts || project.fetchId) return project;
  const text = await readBundledPrompt(project.productId);
  if (!text) return project;
  const stored = await chrome.storage.local.get("bundledPromptsApplied");
  const applied = stored.bundledPromptsApplied || {};
  if (applied[project.productId]) return project;
  const prompts = {
    ...(project.prompts || {}),
    localDraft: {
      variant: 1,
      duration: 30,
      aspect: "9:16",
      masterPrompt: text,
      caption: project.prompts?.localDraft?.caption || project.prompts?.videos?.[0]?.caption || "",
      source: "saved_prompt",
    },
  };
  const status =
    project.status === ProjectStatus.GROK_PREPARED
      ? ProjectStatus.GROK_PREPARED
      : ProjectStatus.PROMPT_READY;
  const saved = await setProjectStatus(project.productId, status, { prompts });
  applied[project.productId] = true;
  await chrome.storage.local.set({ bundledPromptsApplied: applied });
  log(`[prompt] đã gắn master prompt vào ${project.productId}`);
  return saved;
}

async function applyKnownBundledPrompts() {
  for (const id of BUNDLED_PROMPTS) {
    const project = await getProject(id);
    if (!project) continue;
    await applyBundledPrompt(project);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  log(`installed ${VERSION}`);
  applyKnownBundledPrompts().catch((e) => log(e.message));
  telegram.warm().catch((e) => log(`[telegram] ${e.message}`));
});

chrome.runtime.onStartup.addListener(() => {
  telegram.warm().catch((e) => log(`[telegram] ${e.message}`));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  telegram.onAlarm(alarm.name).catch((e) => log(`[telegram] ${e.message}`));
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "telegram-listen") return;
  telegram.ensureListenLoop();
});

applyKnownBundledPrompts().catch((e) => log(e.message));

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch {
    /* setPanelBehavior covers most cases */
  }
});

const pendingReady = chrome.storage.local.get("pendingCaptcha").then(({ pendingCaptcha }) => {
  pending = pendingCaptcha || null;
});

function log(line, level = "info") {
  void appendStudioLog(String(line), level);
  console.log("[tt-studio]", line);
}

async function setPending(value) {
  pending = value;
  if (value) await chrome.storage.local.set({ pendingCaptcha: value });
  else await chrome.storage.local.remove("pendingCaptcha");
}

function normalizeInputLink(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return normalizeTikTokUrl(/^[\w.-]+\.tiktok\.com\//i.test(s) ? `https://${s}` : s);
}

const queueTab = createTikTokQueueTab(chrome);

async function showQueueCaptcha(id) {
  const { queue } = await telegram.state();
  const item = queue.find((row) => row.id === id && row.status === "captcha");
  if (!item || !normalizeTikTokUrl(item.url)) return { ok: false, error: "Mục này không còn chờ captcha." };
  const tab = await queueTab.captchaTab(id, item.url);
  if (tab) {
    await showTab(tab.id);
  } else {
    const opened = await chrome.tabs.create({ url: item.url, active: true });
    await queueTab.parkCaptcha(id, opened.id, item.url, item.url);
  }
  return { ok: true };
}

async function injectAndScrape(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["src/content/scrape.js"],
    world: "ISOLATED",
  });
  const first = results?.[0]?.result;
  if (first && typeof first === "object") return first;
  return { ok: false, error: "inject_failed", security: false, status: "FAILED" };
}

/**
 * Hydration retries: initial wait + up to 3 scrapes with backoff.
 * Stop early when gallery looks healthy.
 */
async function scrapeWithSettle(tabId, waitMs) {
  await sleep(Math.min(Math.max(waitMs, 3000), 45000));

  let best = await injectAndScrape(tabId);
  if (best?.security) return best;

  const backoffs = [4000, 8000, 12000];
  for (let i = 0; i < backoffs.length; i++) {
    if (isHealthyScrape(best)) return best;
    if (best?.security) return best;
    log(`scrape retry ${i + 1}/${backoffs.length} gallery=${best?.product?.galleryCount || 0}`);
    await sleep(backoffs[i]);
    const again = await injectAndScrape(tabId);
    best = pickBetterReply(best, again);
    if (again?.security) return again;
  }
  return best;
}

function isHealthyScrape(reply) {
  if (!reply?.ok || reply.security || reply.partial || reply.status === "PARTIAL") return false;
  const n = reply?.product?.galleryCount || 0;
  const expect = reply?.product?.expectedCoverCount || 0;
  const coverN = (reply?.product?.coverImages || []).length;
  if (n >= Math.max(expect || 0, 4) && n >= 1) return true;
  if (coverN >= 4 && n >= coverN) return true;
  return false;
}

function pickBetterReply(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (b.security) return b;
  if ((a.status === "OK") !== (b.status === "OK")) return b.status === "OK" ? b : a;
  const an = a?.product?.galleryCount || 0;
  const bn = b?.product?.galleryCount || 0;
  if (bn > an) return b;
  if (b.ok && !a.ok && bn >= an) return b;
  if ((b?.product?.title || "").length > (a?.product?.title || "").length && bn >= an) return b;
  return a;
}

function classifyFetchStatus(reply) {
  if (reply?.security) return "CAPTCHA_REQUIRED";
  if (reply?.status === "PARTIAL" || reply?.partial) return "PARTIAL";
  if (reply?.ok && (reply?.product?.galleryCount || 0) >= 1) return "OK";
  if (reply?.product?.title || reply?.product?.productId) return "PARTIAL";
  return "FAILED";
}

async function runFetch(link, { continuePending = false, waitMs = DEFAULT_WAIT_MS, queueId = "", resumeCaptcha = false } = {}) {
  await pendingReady;
  const input = normalizeInputLink(link);
  const webAuto = (await chrome.storage.local.get("webAuto")).webAuto === true;
  if (!input) {
    return { ok: false, status: "FAILED", error: "Nhập link TikTok hoặc mã sản phẩm hợp lệ." };
  }

  // Telegram captchas are tracked per row. Leave any manual retry untouched.
  const savePending = (value) => {
    if (queueId && pending && !pending.queueId) return;
    return setPending(value);
  };
  const previous = continuePending && normalizeInputLink(pending?.link) === input ? pending : null;
  const oldTab = previous?.tabId ? await chrome.tabs.get(previous.tabId).catch(() => null) : null;
  const previousId = productIdFromUrl(input) || productIdFromUrl(previous?.pageUrl);
  const reusable = oldTab && normalizeTikTokUrl(oldTab.url) &&
    (oldTab.url === previous.pageUrl || (previousId && previousId === productIdFromUrl(oldTab.url)));
  const openTab = queueId ? queueTab.open : openOrReuseTikTokTab;
  const parked = resumeCaptcha && queueId ? await queueTab.captchaTab(queueId, input) : null;
  if (resumeCaptcha && queueId) await queueTab.clearCaptcha(queueId);
  const tabId = parked?.id ?? (reusable ? oldTab.id : await openTab(input));
  const tab = await waitTabComplete(tabId);
  let pageUrl = tab.url || input;
  if (!normalizeTikTokUrl(pageUrl)) return { ok: false, status: "FAILED", error: "Tab đã rời TikTok." };
  log(`fetch ${productIdFromUrl(input) || "TikTok"} tab=${tabId}`);
  const reply = await scrapeWithSettle(tabId, waitMs);
  pageUrl = reply?.pageUrl || pageUrl;
  const fetchStatus = classifyFetchStatus(reply);

  if (fetchStatus === "CAPTCHA_REQUIRED") {
    if (queueId) {
      await queueTab.parkCaptcha(queueId, tabId, input, pageUrl);
      if (pending?.queueId === queueId) await setPending(null);
    } else {
      await showTab(tabId);
      await setPending({ tabId, link: input, pageUrl, queueId, captcha: true });
    }
    log("captcha / security check — waiting for manual solve");
    return {
      ok: false,
      status: "CAPTCHA_REQUIRED",
      needCaptcha: true,
      keepTab: true,
      tabId,
      pageUrl,
      message: queueId
        ? "Đã bỏ qua link gặp captcha. Bấm Mở captcha, giải tay rồi bấm Tiếp tục tại mục này."
        : "Trang Security Check / captcha. Giải tay trên tab TikTok rồi bấm «Tiếp tục lấy sản phẩm».",
    };
  }

  if (fetchStatus === "FAILED") {
    await savePending({ tabId, link: input, pageUrl, queueId });
    return {
      ok: false,
      status: "FAILED",
      needCaptcha: false,
      keepTab: true,
      tabId,
      pageUrl,
      error: reply?.error || "scrape_failed",
      message: "Chưa lấy được dữ liệu SP. Đợi trang load / đăng nhập TikTok rồi bấm Tiếp tục.",
      product: reply?.product || null,
    };
  }

  const product = reply.product;
  const expectedId = productIdFromUrl(input);
  const pageId = productIdFromUrl(pageUrl);
  if (!normalizeTikTokUrl(pageUrl)) return { ok: false, status: "FAILED", error: "Trang sản phẩm không còn trên TikTok." };
  const id = String(product.productId || pageId || expectedId || "");
  if (!/^\d{10,22}$/.test(id) || (expectedId && id !== expectedId) || (pageId && id !== pageId)) {
    return { ok: false, status: "FAILED", error: "Không xác nhận được mã sản phẩm. Kiểm tra link TikTok và thử lại." };
  }
  product.productId = id;
  if (!product.selectedImages?.length) {
    product.selectedImages = suggestSelectedImages(product);
  }

  const project = await upsertFromFetch(product, null, fetchStatus);
  const preserved = fetchStatus === "PARTIAL" && !product.galleryCount && project.product?.galleryCount > 0;
  const pack = project.packFolder
    ? { folder: project.packFolder, files: [], imageCount: 0, selectedCount: project.selectedImages.length, alreadyOnDisk: true }
    : null;
  await savePending(fetchStatus === "PARTIAL" ? { tabId, link: input, pageUrl, queueId } : null);

  await chrome.storage.local.set({
    lastProduct: project.product,
    lastPack: pack,
    lastProjectId: project.productId,
  });

  if (queueId && fetchStatus === "OK") {
    await queueTab.markReady(tabId, pageUrl).catch(() => log("Không lưu được trạng thái tab TikTok."));
  }
  const tag = fetchStatus === "OK" ? "ok" : fetchStatus.toLowerCase();
  log(
    `[product] ${tag} ${product.productId} gallery=${product.galleryCount || 0} selected=${project.selectedImages?.length || 0} (chưa tải file)`
  );

  return {
    ok: fetchStatus === "OK",
    webAuto,
    partial: fetchStatus === "PARTIAL",
    status: fetchStatus,
    needCaptcha: false,
    product: project.product,
    project,
    pack,
    pageUrl,
    message: preserved
      ? "Lần này không lấy được ảnh. Đang hiển thị bản đã lưu trước đó, hãy kiểm tra lại giá và bấm Tiếp tục."
      : fetchStatus === "PARTIAL"
        ? `PARTIAL — có dữ liệu SP nhưng ảnh chưa đủ (${project.product?.galleryCount || 0}). F5 tab TikTok rồi bấm Tiếp tục.`
        : undefined,
  };
}

let packFlight = false;

async function channelHistory() {
  const projects = await listProjects();
  const rows = [];
  for (const project of projects) {
    for (const row of project.prompts?.history || []) rows.push(row);
  }
  return rows.sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))).slice(0, 24);
}

async function generatePack(msg) {
  if (packFlight) return { ok: false, error: "Đang tạo một video. Đợi xong đã." };
  packFlight = true;
  try {
    return await generatePackLocked(msg);
  } finally {
    packFlight = false;
  }
}

async function requestStage(body, apiKey, usage, stage, timeoutMs = 270000) {
  const { gptSpend } = await chrome.storage.local.get("gptSpend");
  const day = new Date().toISOString().slice(0, 10);
  const spent = gptSpend?.day === day ? Number(gptSpend.usd) || 0 : 0;
  if (spent >= 5) throw new Error("Đã chạm trần $5 trong hôm nay.");
  let res;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(error.name === "TimeoutError" ? "Hết thời gian chờ OpenAI trả lời." : "Không gọi được OpenAI. Kiểm tra mạng hoặc key.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 429) throw new Error("OpenAI đang giới hạn tốc độ. Đợi một lát rồi thử lại.");
  if (!res.ok) throw new Error(safePackError(data?.error?.message || `OpenAI ${res.status}`));
  // Incomplete or malformed output may still be billed.
  const cost = estimateCost(body.model, data.usage);
  if (!data.usage) cost.usd = null;
  usage.stages[stage] = cost;
  usage.input += cost.input;
  usage.output += cost.output;
  usage.usd = usage.usd == null || cost.usd == null ? null : usage.usd + cost.usd;
  if (cost.usd != null) {
    await chrome.storage.local.set({ gptSpend: { day, usd: Math.round((spent + cost.usd) * 1e6) / 1e6 } });
  }
  if (data.status === "incomplete") throw new Error("GPT trả câu trả lời bị cắt. Thử lại.");
  return { text: extractOutputText(data), model: data.model || body.model };
}

async function generationContext(msg, project, product, model) {
  const requestedFormat = msg.format || "auto";
  const faceless = requestedFormat === "hands" || requestedFormat === "pov" || requestedFormat === "product";
  // v3.1.3: the panel/Telegram may omit msg.character; fall back to the project's assigned/default character.
  let characterSource = msg.character || null;
  if (!characterSource && !project.characterDisabled && !faceless) {
    characterSource = await projectCharacter(project);
  }
  const facePhotos = (project.characterDisabled || faceless ? [] : extractCharacterPhotos(characterSource));
  const format = faceless
    ? requestedFormat
    : (facePhotos.length && requestedFormat !== "presenter" ? "hybrid" : requestedFormat);
  const character = !faceless && (facePhotos.length || requestedFormat === "presenter")
    ? {
        name: characterSource?.name || "",
        lock: characterSource?.lock || characterSource?.characterLock || "",
        images: facePhotos,
      }
    : null;
  const rulesBag = await chrome.storage.local.get(["complianceRules", "complianceVersion", "voiceStyle", "voiceSamples"]);
  const history = await channelHistory();
  const context = {
    model,
    product,
    character,
    settings: {
      format,
      duration: msg.duration || "auto",
      reviewing: !!(msg.reviewFirst || msg.approved),
      pace: msg.pace || "balanced",
      continuityLock: msg.continuityLock !== false,
      hook: msg.hook || "auto",
      priceHookStyle: msg.priceHookStyle,
      priceMode: msg.priceMode || "auto",
      skuIndex: msg.usePagePrice ? "" : msg.skuIndex,
      confirmedSkuPrice: msg.confirmedSkuPrice,
      usePagePrice: !!msg.usePagePrice,
      niche: msg.niche || "general",
      voiceStyle: msg.voiceStyle ?? rulesBag.voiceStyle,
      voiceSamples: msg.voiceSamples ?? rulesBag.voiceSamples,
      writerPhotos: msg.writerPhotos !== false,
      environment: msg.environment || "",
      outfit: msg.outfit || "",
      complianceRules: msg.complianceRules || rulesBag.complianceRules || "",
      complianceVersion: msg.complianceVersion || rulesBag.complianceVersion || "",
    },
    history,
    systemPrompt: apiSystemPrompt(msg.systemPrompt, msg.duration, !!facePhotos.length),
  };
  return context;
}

async function previewNarration(msg) {
  const project = await getProject(msg.productId);
  if (!project?.product || project.fetchId !== msg.fetchId) {
    return { ok: false, error: "Sản phẩm đã thay đổi. Hãy mở lại dự án." };
  }
  const { openaiModel } = await chrome.storage.local.get("openaiModel");
  const product = { ...project.product, productId: project.productId };
  const context = await generationContext(msg, project, product, openaiModel);
  const images = (msg.imageUrls || project.selectedImages || []).slice(0, 6).map(url => ({ url }));
  return { ok: true, writer: directionPreview(buildNarrationRequest({ ...context, images })) };
}

// Return the actual request text to the initiating panel, without HTTP headers or photo bytes.
function directionPreview(body) {
  return {
    ...body,
    input: body.input.map((message) => {
      if (!Array.isArray(message.content)) return message;
      const content = message.content.map((part, index) =>
        part.type === "input_image" ? { ...part, image_url: `[Ảnh ${index}]` } : part);
      return { ...message, content };
    }),
  };
}

/** v3.5.0 GPT Director: one API call plans 2-4 compact scenes. */
async function generateDirectorPack(msg, apiKey, project, product) {
  if (msg.fetchId && msg.fetchId !== project.fetchId) return { ok: false, error: "Sản phẩm đã thay đổi. Mở lại trong Lịch sử." };
  const urls = (msg.imageUrls || project.selectedImages || []).filter(Boolean).slice(0, 6);
  if (!urls.length) return { ok: false, error: "Chọn ít nhất 1 ảnh sản phẩm trước." };
  const warnings = [];
  const cost = { input: 0, output: 0, usd: 0, stages: {} };
  try {
    const storedModel = (await chrome.storage.local.get("openaiModel")).openaiModel;
    const context = await generationContext(msg, project, product, storedModel);
    const hasCharacter = !!context.character?.images?.length;
    const sendImages = msg.sendImages !== false && msg.writerPhotos !== false;
    const images = sendImages ? await Promise.all(urls.map(async (url) => {
      try { return { dataUrl: await imageForModel(url) }; } catch (e) {
        warnings.push("Ảnh không tải được (" + e.message + "). Gửi link gốc.");
        return { url };
      }
    })) : [];
    const model = normalizeModel(msg.model || storedModel);
    const body = buildDirectorPrompts(product, {
      model, images, sendImages, hasCharacter, environment: context.settings?.environment || "",
    });
    if (msg.requestId) chrome.runtime.sendMessage({ type: "GENERATION_PROGRESS", requestId: msg.requestId, stage: "director" }).catch(() => {});
    log("[gpt] director start " + project.productId + " model=" + model + " images=" + images.length);
    const replyText = await requestStage(body, apiKey, cost, "director");
    const plan = parseAndNormalizeDirectorResponse(replyText.text, { productName: product.title || "", hasCharacter });
    if (!plan.ok) throw new Error(plan.error || "GPT không trả kế hoạch cảnh hợp lệ.");
    const masterPrompt = plan.masterSummary;
    const caption = plan.caption || project.prompts?.localDraft?.caption || "";
    const latest = await getProject(project.productId);
    if (!latest || latest.fetchId !== project.fetchId) throw new Error("Sản phẩm đã thay đổi khi tạo nội dung. Hãy mở lại sản phẩm.");
    const prompts = {
      ...(latest.prompts || {}),
      localDraft: {
        ...(latest.prompts?.localDraft || {}),
        variant: 1,
        duration: plan.totalDurationSec,
        masterPrompt,
        caption,
        source: "gpt_director",
      },
    };
    const saved = await setProjectStatus(project.productId, ProjectStatus.PROMPT_READY, {
      prompts,
      directorScenes: plan.scenes,
      directorRationale: plan.rationale,
      directorEnvironment: plan.environment,
      directorMode: "gpt-director",
    });
    log("[gpt] director " + project.productId + " scenes=" + plan.scenes.length + " total=" + plan.totalDurationSec + "s in=" + cost.input + " out=" + cost.output);
    return {
      ok: true,
      project: saved,
      prompt: masterPrompt,
      masterPrompt,
      caption,
      directorScenes: plan.scenes,
      directorRationale: plan.rationale,
      model: replyText.model || model,
      usage: cost,
      warnings,
      productImageCount: images.length,
      imageCount: images.length,
    };
  } catch (error) {
    const message = safePackError(error?.message || error);
    log("[gpt] director failed " + project.productId + ": " + message);
    return { ok: false, error: "GPT đạo diễn gặp lỗi. " + message, stage: "director", usage: cost };
  }
}

async function generatePackLocked(msg) {
  const stored = await chrome.storage.local.get(["openaiApiKey", "openaiModel"]);
  const apiKey = String(stored.openaiApiKey || "").trim();
  if (!apiKey) return { ok: false, error: "Chưa có API key. Mở Nâng cao và dán key." };
  const project = await getProject(msg.productId);
  if (!project?.product) return { ok: false, error: "Chưa có sản phẩm trong dự án." };
  const product = { ...project.product, productId: project.productId };
  if (msg.durationMode === "gpt-director" || msg.directorMode === true) {
    return generateDirectorPack(msg, apiKey, project, product);
  }
  if (msg.priceMode === "exact_price" && !msg.usePagePrice && product.skus?.length > 1 && (msg.skuIndex === "" || msg.skuIndex == null)) {
    return { ok: false, error: "Chọn đúng SKU muốn nói giá trước khi tạo nội dung." };
  }
  const price = resolvePriceMode(product, msg.priceMode || "auto", {
    skuIndex: msg.usePagePrice ? "" : msg.skuIndex,
    confirmedSkuPrice: msg.confirmedSkuPrice,
    usePagePrice: !!msg.usePagePrice,
  });
  if (msg.priceMode === "exact_price" && !price.verified) {
    return { ok: false, error: "Chưa có giá đã xác nhận cho SKU này. Kiểm tra giá trên TikTok và nhập vào ô Giá SKU." };
  }
  if (msg.fetchId && msg.fetchId !== project.fetchId) return { ok: false, error: "Sản phẩm đã thay đổi. Mở lại trong Lịch sử." };
  const urls = (msg.imageUrls || project.selectedImages || []).filter(Boolean).slice(0, 6);
  if (!urls.length) return { ok: false, error: "Chọn ít nhất 1 ảnh sản phẩm trước." };
  log(`[gpt] start ${project.productId} images=${urls.length} duration=${msg.duration || "auto"} format=${msg.format || "auto"}`);
  const warnings = [];
  const cost = { input: 0, output: 0, usd: 0, stages: {} };
  const reviewing = !!(msg.reviewFirst || msg.approved);
  const cacheKey = `${reviewing ? "reviewNarration" : "pendingNarration"}:${project.productId}`;
  let stage = "narration";
  let resumeUntil = 0;
  function progress() {
    if (msg.requestId) chrome.runtime.sendMessage({
      type: "GENERATION_PROGRESS", requestId: msg.requestId, stage, reused: !!cost.reused,
    }).catch(() => {});
  }
  try {
    const context = await generationContext(msg, project, product, stored.openaiModel);
    const { character, history } = context;
    const images = await Promise.all(urls.map(async (url) => {
      try {
        return { dataUrl: await imageForModel(url) };
      } catch (e) {
        warnings.push(`Ảnh không tải được (${e.message}). Gửi link gốc.`);
        return { url };
      }
    }));
    context.images = images;
    const writer = buildNarrationRequest(context);
    const writerPreview = directionPreview(writer);
    // Retry the visual stage within this browser session only for an identical sales brief.
    const fingerprint = JSON.stringify([project.fetchId, writerPreview, price, context.settings.usePagePrice, urls]);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
    const key = Array.from(new Uint8Array(digest)).join("-");
    const pending = (await chrome.storage.session.get(cacheKey))[cacheKey];
    let script;
    if (msg.approved) {
      if (pending?.key !== key || pending.ticket !== msg.approved.ticket || pending.expires <= Date.now()) {
        return { ok: false, error: "Bản duyệt đã hết hạn hoặc dữ liệu đã thay đổi. Kiểm tra lại thiết lập và viết thoại mới.", usage: cost };
      }
      const { choice, text } = msg.approved;
      const draft = pending.script;
      if (!Object.hasOwn(draft.voiceOptions, choice) || !text?.trim() || text.length > 4000) {
        return { ok: false, error: "Hãy chọn một bản thoại và kiểm tra nội dung.", usage: cost };
      }
      const scripts = Object.fromEntries(Object.entries(draft.voiceOptions).map(([k, lines]) => [k, lines.join(" ")]));
      scripts[choice] = text;
      script = prepareNarration(JSON.stringify({
        buyerNeed: draft.buyerNeed, sellingPoint: draft.sellingPoint, scripts, visualIdeas: draft.visualIdeas,
        sceneGoals: draft.sceneGoals, direction: draft.direction,
      }), context, choice);
      cost.reused = true;
      resumeUntil = pending.expires;
    } else if (!reviewing && pending?.key === key && pending.expires > Date.now()) {
      script = pending.script;
      cost.reused = true;
      resumeUntil = pending.expires;
    } else {
      progress();
      const narration = await requestStage(writer, apiKey, cost, stage);
      script = prepareNarration(narration.text, context);
      // One optional pass before review. Never expand approved or cached speech.
      const duration = script.requestedDuration;
      if (narrationNeedsExpand(script, duration, writer)) {
        const counts = narrationSyllableCounts(script);
        log(`[gpt] narration short ${JSON.stringify(counts)} — expand pass`);
        stage = "narration-expand";
        progress();
        const shortScripts = Object.fromEntries(
          Object.entries(script.voiceOptions || {}).map(([key, lines]) => [
            key,
            Array.isArray(lines) ? lines.join(" ") : String(lines || ""),
          ]),
        );
        try {
          const expandReq = buildNarrationExpandRequest({ writer, shortScripts });
          // Keep the optional flexible retry inside the panel's 420s timeout.
          const expanded = await requestStage(expandReq, apiKey, cost, stage, duration === 30 ? 90000 : undefined);
          const next = prepareNarration(expanded.text, context);
          const before = Math.max(0, ...Object.values(counts));
          const after = Math.max(0, ...Object.values(narrationSyllableCounts(next)));
          if (duration === 30 ? preferExpandedNarration(script, next, writer) : after >= before) {
            script = next;
            log(`[gpt] narration expand ${before} → ${after} tiếng`);
          } else {
            warnings.push(`Giữ bản ${before} tiếng vì bản bổ sung chưa tốt hơn.`);
          }
        } catch (expandError) {
          warnings.push(`Không kéo dài được thoại: ${expandError.message || expandError}`);
        }
        stage = "narration";
      }
      const expires = Date.now() + 30 * 60 * 1000;
      try {
        const ticket = crypto.randomUUID();
        await chrome.storage.session.set({ [cacheKey]: { key, script, expires, ticket } });
        resumeUntil = expires;
        if (msg.reviewFirst) {
          return { ok: true, draft: { ticket, script, expires }, requests: { writer: writerPreview }, usage: cost, model: writer.model };
        }
      } catch {
        if (msg.reviewFirst) return { ok: false, error: "Không lưu được bản duyệt trong phiên. Đã dừng trước khi tạo prompt.", usage: cost };
        warnings.push("Không lưu được bản thoại tạm trong phiên này.");
      }
    }
    stage = "prompt";
    progress();
    if ((await getProject(project.productId))?.fetchId !== project.fetchId) {
      resumeUntil = 0;
      throw new Error("Sản phẩm đã thay đổi. Hãy mở lại sản phẩm.");
    }
    const productImageCount = Math.min(images.filter((image) => image.dataUrl || image.url).length, 6);
    if (!productImageCount) throw new Error("Request không có ảnh sản phẩm.");
    const characterImageCount = character?.images?.length || 0;
    const imageCount = productImageCount + characterImageCount;
    // Match the writer's visual ideas to the approved lines without a separate director call.
    const pack = assembleLocalPack(script, { product, character, price, settings: context.settings });
    pack.characterLock = character?.lock || "";
    pack.pace = msg.pace || "balanced";
    pack.continuityLock = msg.continuityLock !== false;
    if ((pack.format === "hybrid" || pack.format === "presenter") && !character?.images?.length) {
      warnings.push("Video chọn nhân vật nhưng thiếu ảnh nhân vật. Chọn lại định dạng hoặc thêm ảnh rồi tạo lại.");
    }
    pack.priceSpeak = price.speak;
    pack.pricePhrase = price.phrase || "";
    pack.priceVerified = price.verified;
    pack.selectedSkuName = appearanceSkuLabel(price.selectedSku) || "";
    pack.selectedSkuPrice = price.shown || "";
    pack.notIncluded = excludedFromListing(product);
    pack.usePagePrice = !!context.settings.usePagePrice;
    if (price.selectedSku) pack.skuSummary = price.selectedSku;
    const notes = reviewPack(pack, product, history);
    for (const note of notes) {
      if (note.item === "Giá" || note.item === "Timeline" || note.item === "Hook" || note.item === "Thời lượng" || note.item === "Lời thoại" || note.item === "Caption" || (note.item === "SKU" && note.status === "fail")) {
        warnings.push(note.note);
      }
    }
    const masterPrompt = renderMasterPrompt({ ...pack, compliance: [] }, {
      duration: pack.duration,
      format: pack.format,
      characterLock: character?.lock || "",
      priceSpeak: price.speak,
      continuityLock: pack.continuityLock,
    });
    const spoken = readTimelineSpeech(masterPrompt);
    if (spoken.length !== pack.scenes.length || spoken.some((line, i) => line !== pack.scenes[i].dialogue)) {
      throw new Error("Lời trong Master Prompt không khớp với bản đã chọn.");
    }
    pack.compliance = [...(pack.compliance || []), ...notes, ...reviewMasterPrompt(masterPrompt)];
    const skuName = String(price.selectedSku || pack.skuSummary || product.skus?.[0]?.name || "").slice(0, 80);
    const variantId = `${project.productId}-${Date.now()}`;
    const scenes = pack.scenes || [];
    const historyRow = {
      productId: project.productId,
      sku: skuName,
      variantId,
      hook: pack.hook,
      concept: pack.concept,
      dialogue: pack.voiceScript,
      caption: pack.caption,
      environment: pack.environment,
      camera: pack.cameraNotes,
      cta: scenes.length ? scenes[scenes.length - 1].dialogue : "",
      format: pack.format,
      at: new Date().toISOString(),
    };
    const prompts = {
      ...(project.prompts || {}),
      pack: {
        ...pack,
        variantId,
        imageCount,
        boundProductId: project.productId,
        sku: skuName,
        duration: pack.duration,
        watched: false,
        publishState: "",
      },
      localDraft: {
        variant: 1,
        duration: pack.duration,
        masterPrompt,
        caption: pack.caption || "",
        source: "gpt_writer_local_prompt",
      },
      history: [...(project.prompts?.history || []), historyRow].slice(-12),
    };
    const latest = await getProject(project.productId);
    if (!latest || latest.fetchId !== project.fetchId) {
      resumeUntil = 0;
      throw new Error("Sản phẩm đã thay đổi khi tạo nội dung. Hãy mở lại sản phẩm.");
    }
    const saved = await setProjectStatus(project.productId, ProjectStatus.PROMPT_READY, { prompts, directorScenes: null, directorRationale: "", directorMode: "" });
    await chrome.storage.session.remove(cacheKey).catch(() => {});
    log(`[gpt] pack ${project.productId} writer-only productImages=${productImageCount} characterImages=${characterImageCount} in=${cost.input} out=${cost.output}`);
    if (!msg.silent) await telegram.notifyPromptReady(saved).catch((e) => log(`[telegram] ${e.message}`));
    return {
      ok: true,
      project: saved,
      pack,
      masterPrompt,
      usage: cost,
      model: writer.model,
      ...(msg.requestId && !msg.silent ? { requests: { writer: writerPreview } } : {}),
      warnings,
      imageCount,
      productImageCount,
      characterImageCount,
    };
  } catch (error) {
    const message = safePackError(error?.message || error);
    log(`[gpt] failed ${project.productId}: ${message}`);
    if (!msg.silent && !reviewing) await telegram.notifyPromptReady(project, message).catch((e) => log(`[telegram] ${e.message}`));
    const label = stage === "narration" ? "Viết thoại" : "Tạo prompt";
    const minutes = Math.ceil((resumeUntil - Date.now()) / 60000);
    const retry = minutes > 0 && !message.includes("trần $5")
      ? ` Tạo lại cùng dữ liệu trong ${minutes} phút tới ở phiên này để dùng lại lời thoại.` : "";
    return { ok: false, error: `${label} gặp lỗi. ${message}${retry}`, stage, usage: cost };
  }
}

const characterPhotos = extractCharacterPhotos;

async function checkWebEnabled() {
  if (!(await chrome.storage.local.get("webAuto")).webAuto) {
    throw new Error("Đã tắt tự động. Kiểm tra các tab trước khi chạy lại.");
  }
}

async function checkWebProject(project) {
  const latest = await getProject(project.productId);
  // Only fetchId = same scrape session. Do NOT compare updatedAt: saving prompt,
  // scrubbing selectedImages, or queue progress bumps updatedAt and falsely aborts
  // long ChatGPT / Grok-video waits with "Sản phẩm đã thay đổi".
  if (!latest || latest.fetchId !== project.fetchId) {
    throw new Error("Sản phẩm đã thay đổi (lấy lại / mở bản khác). Đã dừng để tránh gửi nhầm.");
  }
}

/** panel = click từ tab Prompt hoặc { fromQueue: true } từ bot. Không panel = tự động sau Lấy SP (cần webAuto). */
const { prepareGrok, fillGrokForProject } = createGrokHandlers({ log, checkWebEnabled, checkWebProject });

async function produceOnWeb(project, panel = null) {
  const { productId, product, fetchId } = project;
  const fromQueue = !!panel?.fromQueue;
  const manual = !!panel && !fromQueue;
  const checkEnabled = (manual || fromQueue) ? async () => {} : checkWebEnabled;
  let webImageBagKey = "";
  const progress = async (message, done = false, warning = false) => {
    log("[web] " + productId + " " + message);
    await appendStudioLog(message, warning ? "warn" : done ? "ok" : "info");
    await chrome.storage.session.set({ webProgress: { productId, fetchId, message, done, warning, at: Date.now() } });
    // The queue sends the final result separately.
    if (!done) {
      try { await panel?.onProgress?.(message); } catch { /* ignore */ }
    }
  };
  try {
    await clearStudioLog();
    await appendStudioLog(`Bắt đầu Web · SP ${productId} · ${manual ? "tay" : fromQueue ? "bot" : "auto"}`);
    await checkEnabled();
    if (project.fetchStatus !== "OK" || !product.title?.trim()) throw new Error("Thiếu dữ liệu sản phẩm. Lấy lại trên TikTok.");
    if (!manual && !fromQueue && (project.prompts?.localDraft?.masterPrompt || project.prompts?.pack)) {
      throw new Error("Đã có prompt. Kiểm tra tab Video và Grok trước khi gửi lại.");
    }
    const settings = await chrome.storage.local.get([
      "chatgptProjectUrl", "grokTargetUrl", "grokProjectUrl", "grokUrl", "grokTarget", "videoDuration", "videoStyle", "voiceStyle", "voiceSamples", "gptWebSystemPrompt", "environment", "outfit",
    ]);
    const duration = (panel?.duration ?? settings.videoDuration) === 15 ? 15 : 30;
    settings.grokTargetUrl = readStoredGrokTarget(settings);
    const targetUrl = grokChatUrl(settings.grokTargetUrl);
    const raw = panel?.targetUrl ?? settings.chatgptProjectUrl ?? DEFAULT_CHATGPT_PROJECT;
    const projectUrl = raw ? chatgptProjectUrl(raw) : "https://chatgpt.com/";
    if (!projectUrl || /\/c\//.test(new URL(projectUrl).pathname)) throw new Error("Dùng link GPT Project hoặc để trống để mở chat mới.");
    if (settings.grokTargetUrl && !targetUrl) throw new Error("Kiểm tra link Grok/Muse đã lưu (chỉ grok.com hoặc muse.ai).");
    const urls = resolveProductImageUrls(project.product, panel?.imageUrls ?? project.selectedImages, 6);
    if (!urls.length) throw new Error("Chưa có ảnh sản phẩm để gửi.");
    await progress("Đã lấy sản phẩm. Đang chuẩn bị " + urls.length + " ảnh cho ChatGPT…");
    const packed = await packChatGptImages(urls);
    webImageBagKey = packed.key;
    await appendStudioLog(`Đã đóng gói ${packed.count} ảnh (dataURL như Grok)`);
    // The same image bytes sent to ChatGPT also go to Grok for this product.
    const images = packed.dataUrls;
    const webCharacter = settings.videoStyle === "hands" ? null : await projectCharacter(project);
    settings.characterLock = webCharacter?.characterLock || webCharacter?.lock || "";
    const photos = characterPhotos(webCharacter).slice(0, 4);
    const presenter = photos.length > 0;
    const marker = "Studio-" + productId + "-" + crypto.randomUUID();
    const text = webRequest({ marker, projectUrl, product, duration, imageCount: packed.count, presenter, settings, panel });
    await progress("Đang gửi thông tin và " + packed.count + " ảnh vào ChatGPT Web…");
    const { id: tabId } = await chrome.tabs.create({ url: projectUrl, active: true });
    await waitTabComplete(tabId);
    await sleep(900);
    await checkEnabled();
    await checkWebProject(project);
    let frame;
    try {
      [frame] = await chrome.scripting.executeScript({
        target: { tabId },
        func: fillChatGptComposer,
        args: [{
          text,
          imageUrls: packed.dataUrls,
          imageBagKey: packed.key,
          automatic: true,
          manual: manual || fromQueue,
          clearFirst: true,
          targetUrl: projectUrl,
        }],
      });
    } catch (error) {
      await appendStudioLog(`executeScript lỗi: ${error.message || error}`, "warn");
      throw new Error(error.message || "Không chạy được script trên tab ChatGPT.");
    }
    try { await chrome.storage.session.remove(packed.key); webImageBagKey = ""; } catch { /* retry in finally */ }
    const fill = frame?.result || {};
    for (const line of fill.logs || []) await appendStudioLog(line);
    if (!fill.error && !fill.sent && !fill.filled) {
      await appendStudioLog("Fill trả về rỗng — script có thể đã crash trên tab ChatGPT", "warn");
    }
    await appendStudioLog(
      `Fill ChatGPT · filled=${!!fill.filled} files=${fill.productFiles || 0} attached=${fill.attached || 0} input=${fill.inputFound ? "yes" : "no"} sent=${!!fill.sent}${fill.error ? ` · ${fill.error}` : ""}`,
      fill.sent ? "ok" : "warn",
    );
    const fillError = fill.error || "";
    if (!fill.sent) {
      // ChatGPT đôi khi đã nhận tin nhưng DOM chậm → vẫn thử đọc phản hồi.
      if (!/chưa xác nhận được tin mới/i.test(fillError)) {
        throw new Error(fillError || "Chưa gửi được trên ChatGPT. Kiểm tra ảnh và ô nhập.");
      }
      await progress("Chưa chắc đã gửi. Đang kiểm tra hội thoại ChatGPT…");
    } else {
      await progress("Đã gửi " + (fill.attached || packed.count) + " ảnh. Đang chờ ChatGPT viết prompt " + (duration === 15 ? "15 giây" : "theo lời thoại") + "…");
    }
    const masterPrompt = await waitForWebReply({
      tabId,
      marker,
      duration,
      sleep,
      checkEnabled,
      onProgress: (message) => progress(message),
    });
    await appendStudioLog(`Đã nhận Master Prompt · ${masterPrompt.length} ký tự`, "ok");
    await checkWebProject(project);
    const format = presenter ? "hybrid" : "hands";
    const saved = await setProjectStatus(productId, ProjectStatus.PROMPT_READY, {
      ...(panel ? { selectedImages: urls, product: { ...product, selectedImages: urls } } : {}),
      prompts: {
        ...project.prompts,
        localDraft: { source: "chatgpt_web", requestedDuration: duration, duration: promptSeconds(masterPrompt) || duration, format, masterPrompt, aspect: "9:16", caption: "" },
      },
    });
    await progress("Đã lưu prompt. Đang gửi prompt và ảnh vào Grok…");
    await checkEnabled();
    await checkWebProject(saved);
    const grok = await prepareGrok({
      productId, fetchId, masterPrompt, format, usesPresenter: presenter, characterDataUrls: photos,
      // Only HTTPS source list — prepareGrok re-packs for this product (avoids stale dataURLs).
      sourceImageUrls: packed.sourceUrls,
      imageUrls: packed.sourceUrls,
      targetUrl, automatic: true, manual: manual || fromQueue,
      onProgress: (note) => progress(note),
    });
    if (grok.waitFailure) {
      const failure = grokWaitFailure(grok.waitFailure, { sent: false, title: product.title || productId, queued: fromQueue });
      await progress(failure.message, true, true);
      return failure;
    }
    if (!grok?.fill?.sent) {
      const message = "Đã lưu prompt. " + (grok?.error || grok?.message || "Chưa gửi được Grok. Kiểm tra tab Video.");
      await progress(message, true, true);
      // Không khóa cả hàng đợi: link mới vẫn tự chạy; mục này để Đưa Grok tay.
      return { ok: true, stopQueue: false, warning: true, note: message, message };
    }
    await progress("Đã gửi Grok. Đang chờ video render xong trước khi lấy SP tiếp…");
    const waited = await waitForGrokVideoReady({
      tabId: grok.tabId,
      watchId: grok.watchId,
      log,
      onProgress: (note) => progress(note),
      requireBusy: true,
    });
    if (!waited.ok) {
      const failure = grokWaitFailure(waited, { sent: true, title: product.title || productId, queued: fromQueue });
      await progress(failure.message, true, true);
      return failure;
    }
    const message = [
      "Video Grok đã xong",
      product?.title || productId,
      waited.detail || "",
      "Hàng đợi sẽ lấy SP tiếp.",
    ].filter(Boolean).join("\n");
    await progress(message, true);
    return {
      ok: true,
      videoReady: true,
      note: "Video Grok xong",
      message,
      phone: buildPhoneMessage({
        headline: "Video Grok đã xong",
        title: product?.title || productId,
        price: product?.priceDisplay || product?.price || "",
        pageUrl: product?.pageUrl || "",
        note: "Hàng đợi lấy sản phẩm tiếp.",
      }),
    };
  } catch (error) {
    const message = error.message === "tab_closed" ? "Đã đóng tab đang xử lý." : error.message || "Chưa hoàn thành.";
    await progress(message, true, true);
    // Chỉ khóa hàng đợi với lỗi cứng (captcha/tab đóng/tắt giữa chừng). Lỗi prompt vẫn cho chạy link kế.
    const hardStop = /tab_closed|Đã đóng tab|Đã tắt tự động|CAPTCHA|captcha|Sản phẩm đã thay đổi/i.test(message);
    return { ok: false, stopQueue: hardStop, message, note: message };
  } finally {
    if (webImageBagKey) {
      try { await chrome.storage.session.remove(webImageBagKey); } catch { /* session storage unavailable */ }
    }
  }
}

async function produceForTelegram({ productId, fresh = false, webAuto, onProgress } = {}) {
  const project = await getProject(productId);
  if (!project?.product) return { ok: false, stopQueue: true, message: "Chưa có sản phẩm trong Studio." };
  const stored = await chrome.storage.local.get(["webAuto"]);
  const useWeb = webAuto === true || (webAuto !== false && stored.webAuto === true);
  if (useWeb) {
    return produceOnWeb(project, { fromQueue: true, imageUrls: project.selectedImages, onProgress });
  }
  return produceForTelegramApiLegacy({ productId, fresh, onProgress });
}

async function produceForTelegramApiLegacy({ productId, fresh = false, onProgress } = {}) {
  const project = await getProject(productId);
  if (!project?.product) return { ok: false, stopQueue: true, message: "Chưa có sản phẩm trong Studio." };
  const images = resolveProductImageUrls(project.product, project.selectedImages, 6);
  if (!images.length) {
    return {
      ok: false,
      stopQueue: false,
      needsImages: true,
      message: `Đã lấy sản phẩm nhưng chưa có ảnh để tạo prompt.\n${project.product.title || productId}`,
    };
  }
  const pack = project.prompts?.pack;
  const draft = project.prompts?.localDraft?.masterPrompt;
  const preferences = await chrome.storage.local.get(["videoDuration", "writerPhotos", "videoStyle", "environment", "outfit", "gptWebSystemPrompt"]);
  const duration = preferences.videoDuration === 15 ? 15 : 30;
  let masterPrompt = "";
  let caption = project.prompts?.localDraft?.caption || pack?.caption || "";
  let format = pack?.format || "auto";
  let usesPresenter = pack?.usesPresenter;
  const reusable = !fresh && (pack?.requestedDuration ?? pack?.duration) === duration && draft && pack?.boundProductId === project.productId;
  if (!reusable) {
    const character = preferences.videoStyle === "hands" ? null : await projectCharacter(project);
    const photos = characterPhotos(character).slice(0, 2);
    const pagePrice = String(project.product.priceDisplay || project.product.price || "").trim();
    const created = await generatePack({
      productId: project.productId,
      imageUrls: images,
      format: preferences.videoStyle || "auto",
      writerPhotos: preferences.writerPhotos !== false,
      environment: preferences.environment,
      outfit: preferences.outfit,
      hook: "auto",
      priceMode: "soft_price",
      usePagePrice: !!pagePrice,
      confirmedSkuPrice: pagePrice,
      niche: "general",
      duration,
      pace: "balanced",
      continuityLock: true,
      silent: true,
      systemPrompt: preferences.gptWebSystemPrompt || "",
      character: photos.length
        ? { name: character?.name || "", lock: character?.characterLock || character?.lock || "", images: photos }
        : null,
    });
    if (!created?.ok) {
      const error = created?.error || "Không tạo được prompt.";
      const stop = /API key|trần \$5|giới hạn tốc độ|Đang tạo một video/i.test(error);
      return { ok: false, stopQueue: stop, note: error, message: `Chưa tạo được prompt ${duration === 15 ? "15 giây" : "theo lời thoại"}.\n${error}` };
    }
    masterPrompt = created.masterPrompt;
    caption = created.pack?.caption || caption;
    format = created.pack?.format || "auto";
    usesPresenter = created.pack?.usesPresenter;
  } else {
    masterPrompt = draft;
  }
  const generated = await getProject(project.productId);
  const priceError = generated?.prompts?.pack?.compliance?.find((row) => row.item === "Giá" && row.status === "fail");
  if (priceError) {
    return { ok: false, stopQueue: true, message: `Chưa gửi Grok. ${priceError.note} Mở tab Thoại để sửa giá.` };
  }
  const ping = async (note) => {
    try { await onProgress?.(note); } catch { /* ignore */ }
  };
  await ping("Đang kiểm tra Grok có đang tạo video dở không…");
  const grok = await prepareGrok({
    fetchId: project.fetchId,
    productId: project.productId,
    masterPrompt,
    caption,
    format,
    usesPresenter,
    automatic: true,
    manual: true,
    onProgress: ping,
  });
  if (grok.waitFailure) {
    return grokWaitFailure(grok.waitFailure, { sent: false, title: project.product.title || productId });
  }
  const sent = !!grok?.fill?.sent;
  const detail = grok?.message || grok?.error || "Mở grok.com, đăng nhập, rồi bấm Đưa Grok.";
  if (grok?.blockedNarration) {
    return { ok: false, stopQueue: false, note: detail, message: "Chưa gửi Grok. " + detail };
  }
  const product = project.product;
  const price = product.priceDisplay || product.price || "";
  if (!sent) {
    return {
      ok: false,
      stopQueue: true,
      note: detail,
      message: [
        `Prompt ${promptSeconds(masterPrompt) || duration} giây đã có, nhưng chưa gửi được vào Grok.`,
        detail,
        "Mở tab Video / Grok trên laptop rồi bấm Đưa Grok hoặc Đưa Grok trên hàng đợi.",
      ].join("\n"),
      phone: buildPhoneMessage({
        headline: "Chưa gửi được Grok",
        title: product.title || productId,
        price,
        pageUrl: product.pageUrl || "",
        note: "Mở tab Video trên laptop rồi bấm Đưa Grok.",
      }),
    };
  }
  await ping("Đã gửi Grok. Đang chờ video render xong trước khi lấy SP tiếp…");
  const waited = await waitForGrokVideoReady({
    tabId: grok.tabId,
    watchId: grok.watchId,
    log,
    onProgress: ping,
    requireBusy: true,
  });
  const phone = buildPhoneMessage({
    headline: waited.ok ? "Video Grok đã xong" : "Cần kiểm tra Grok",
    title: product.title || productId,
    price,
    pageUrl: product.pageUrl || "",
    note: waited.ok ? "Hàng đợi lấy sản phẩm tiếp." : "Mở tab Grok trên laptop.",
  });
  if (!waited.ok) {
    return { ...grokWaitFailure(waited, { sent: true, title: product.title || productId }), phone };
  }
  return {
    ok: true,
    stopQueue: false,
    videoReady: true,
    note: "Video Grok xong",
    message: [
      "Video Grok đã xong",
      product.title || productId,
      price,
      waited.detail || "",
      "Hàng đợi sẽ lấy SP tiếp.",
    ].filter(Boolean).join("\n"),
    phone,
  };
}

let fetchBusy = false;

function claimFetch() {
  if (fetchBusy) return false;
  fetchBusy = true;
  return true;
}

function releaseFetch() {
  fetchBusy = false;
}

const telegram = createTelegramBridge({
  log,
  claimFetch,
  releaseFetch,
  runFetch,
  listProjectIds,
  onQueueIdle: queueTab.closeIdle,
  onProduce: (ref) => produceForTelegram(ref),
});

async function fetchFromPanel(link, { continuePending = false, waitMs = DEFAULT_WAIT_MS } = {}) {
  if (!claimFetch()) {
    return { ok: false, status: "BUSY", message: "Đang lấy một sản phẩm khác." };
  }
  try {
    await pendingReady;
    const resume = continuePending ? pending : null;
    if (pending?.captcha && !continuePending) {
      return { ok: false, needCaptcha: true, status: "CAPTCHA_REQUIRED", message: "Hãy giải captcha và bấm Tiếp tục trước khi lấy sản phẩm khác." };
    }
    const target = resume?.link || link;
    const queueId = resume?.queueId || "";
    const fetched = await runFetch(target, { continuePending, waitMs, queueId });
    const result = await telegram.syncManualFetch(target, fetched, { continuePending, queueId });
    if (result.status === "OK" && result.project && result.webAuto && !queueId && !result.produced) {
      const produced = await produceOnWeb(result.project);
      result.message = produced.message;
      result.webWarning = !produced.ok;
    }
    if (!result.stopQueue && !["CAPTCHA_REQUIRED", "BUSY"].includes(result.status)) telegram.kickAuto();
    if (result.status === "OK" && result.project && (queueId || result.webAuto || result.produced)) {
      result.project = await getProject(result.project.productId) || result.project;
    }
    return result;
  } finally {
    releaseFetch();
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return;

  const reply = (p) => {
    Promise.resolve(p)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  };

  if (msg.type === "FETCH_PRODUCT") {
    return reply(fetchFromPanel(msg.link, { waitMs: msg.waitMs || DEFAULT_WAIT_MS }));
  }

  if (msg.type === "FETCH_CONTINUE") {
    return reply(
      fetchFromPanel(msg.link || "", {
        continuePending: true,
        waitMs: msg.waitMs || 8000,
      })
    );
  }

  if (msg.type === "TELEGRAM_STATE") return reply(telegram.state());
  if (msg.type === "TELEGRAM_SAVE") return reply(telegram.saveSettings(msg));
  if (msg.type === "TELEGRAM_POLL") return reply(telegram.poll());
  if (msg.type === "TELEGRAM_OPEN_CAPTCHA") return reply(showQueueCaptcha(msg.id));
  if (msg.type === "TELEGRAM_FETCH_ONE") return reply(telegram.fetchOne(msg.id));
  if (msg.type === "TELEGRAM_FETCH_NEXT") return reply(telegram.fetchNext());
  if (msg.type === "TELEGRAM_DRAIN") return reply(telegram.beginDrain());
  if (msg.type === "TELEGRAM_REMOVE") {
    return reply((async () => {
      await pendingReady;
      const state = await telegram.removeItem(msg.id);
      if (!state.queue.some((row) => row.id === msg.id)) {
        await queueTab.clearCaptcha(msg.id);
        if (pending?.queueId === msg.id) await setPending(null);
      }
      return state;
    })());
  }
  if (msg.type === "TELEGRAM_CLEAR_DONE") return reply(telegram.clearFinished());
  if (msg.type === "TELEGRAM_RESET_CHAT") return reply(telegram.resetChat());
  if (msg.type === "TELEGRAM_DELETE_WEBHOOK") return reply(telegram.deleteWebhookManual());
  if (msg.type === "TELEGRAM_CONFIRM_PAIR") return reply(telegram.confirmPendingPair());
  if (msg.type === "TELEGRAM_REJECT_PAIR") return reply(telegram.rejectPendingPair());
  if (msg.type === "TELEGRAM_REGENERATE_PAIR") return reply(telegram.regeneratePairCode());
  if (msg.type === "TELEGRAM_PRODUCE") return reply(telegram.produceOne(msg.id));

  if (msg.type === "CANCEL_PENDING") {
    return reply((async () => {
      await pendingReady;
      if (fetchBusy) return { ok: false, error: "Đang lấy sản phẩm." };
      if (pending?.queueId) return { ok: false, error: "Vào Hàng đợi để xóa mục đang chờ." };
      await setPending(null);
      return { ok: true };
    })());
  }

  if (msg.type === "GET_PENDING") {
    return reply(pendingReady.then(() => ({ pending })));
  }

  if (msg.type === "GET_LOG") {
    return reply(readStudioLog().then((entries) => ({
      ok: true,
      entries,
      actionLog: entries.map((e) => ({ at: e.ts || e.at, line: e.text, level: e.level || "info" })),
    })));
  }

  if (msg.type === "CLEAR_LOG") {
    return reply(clearStudioLog().then(() => ({ ok: true })));
  }

  if (msg.type === "LIST_PROJECTS") {
    return reply(listProjects().then((projects) => ({
      ok: true,
      projects: projects.map(({ productId, status, product, selectedImages }) => ({
        productId, status, title: product?.title || "", galleryCount: product?.galleryCount || 0,
        selectedCount: selectedImages?.length || 0,
      })),
    })));
  }

  if (msg.type === "GET_PROJECT") {
    return reply(
      getProject(msg.productId).then(async (project) => {
        if (!project) return { ok: true, project: null };
        const saved = await applyBundledPrompt(project);
        return { ok: true, project: saved };
      })
    );
  }

  if (msg.type === "DELETE_PROJECT") {
    return reply(deleteProject(msg.productId).then(() => ({ ok: true })));
  }

  if (msg.type === "SET_SELECTED_IMAGES") {
    return reply((async () => {
      const project = await getProject(msg.productId);
      if (!project?.product) return { ok: false, error: "Chưa có sản phẩm." };
      const urls = resolveProductImageUrls(project.product, msg.urls || [], 8);
      if (!urls.length) {
        return { ok: false, error: "Ảnh đã chọn không thuộc sản phẩm này. Chọn lại trong gallery." };
      }
      const saved = await setSelectedImages(msg.productId, urls);
      await chrome.storage.local.set({ lastProduct: saved.product, lastProjectId: saved.productId });
      return { ok: true, project: saved, scrubbed: urls.length !== (msg.urls || []).length };
    })());
  }

  if (msg.type === "DOWNLOAD_SELECTED") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project?.product) return { ok: false, error: "Chưa có sản phẩm." };
        const urls = resolveProductImageUrls(
          project.product,
          msg.urls || project.selectedImages || [],
          8,
        );
        if (!urls.length) return { ok: false, error: "Chọn ít nhất 1 ảnh đúng sản phẩm này trước khi tải." };
        await setSelectedImages(project.productId, urls);
        const product = { ...project.product, productId: project.productId, selectedImages: urls };
        const pack = await saveSelectedPack(product, urls);
        if (!pack.ok) return pack;
        const saved = await setProjectStatus(project.productId, ProjectStatus.IMAGES_SELECTED, {
          packFolder: pack.folder,
          selectedImages: urls,
        });
        await chrome.storage.local.set({
          lastProduct: saved.product,
          lastPack: pack,
          lastProjectId: project.productId,
        });
        log(`[download] ${project.productId} selected=${pack.imageCount} → ${pack.folder}/images/selected`);
        return { ok: true, project: saved, pack };
      })()
    );
  }

  if (msg.type === "BUILD_CHATGPT_BUNDLE") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project) return { ok: false, error: "project_not_found" };
        const character = await projectCharacter(project);
        const text = buildChatGptBundle(project, character, msg.config);
        return { ok: true, text, selectedImages: project.selectedImages || [] };
      })()
    );
  }

  if (msg.type === "IMPORT_CHATGPT_JSON") {
    return reply(
      (async () => {
        const parsed = parseChatGptJson(msg.raw);
        if (!parsed.ok) return { ok: false, error: parsed.error, rawPreview: parsed.raw };
        const data = parsed.data;
        const productId = String(msg.productId || data.productId || "");
        if (!productId) return { ok: false, error: "missing_product_id" };
        const project = await savePrompts(productId, data, data.analysis || null);
        return { ok: true, project, data };
      })()
    );
  }

  if (msg.type === "BUILD_LOCAL_PROMPT") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project) return { ok: false, error: "project_not_found" };
        const character = await projectCharacter(project);
        const template = await loadMasterTemplate();
        const importedVideo = project.prompts?.videos?.[msg.variantIndex || 0] || null;
        const draft = buildLocalDraft({
          product: project.product,
          character,
          config: msg.config || {},
          importedVideo,
          template,
        });
        await setProjectStatus(project.productId, ProjectStatus.PROMPT_READY, {
          prompts: {
            ...(project.prompts || {}),
            localDraft: draft,
          },
        });
        return { ok: true, draft };
      })()
    );
  }

  if (msg.type === "PREPARE_GROK") return reply(prepareGrok(msg));

  if (msg.type === "GENERATE_CLEAN_REFS") {
    return reply(
      (async () => {
        const stored = await chrome.storage.local.get(["openaiApiKey"]);
        const apiKey = String(stored.openaiApiKey || "").trim();
        if (!apiKey) return { ok: false, error: "Chưa có API key. Mở Cài đặt và dán key OpenAI." };
        const project = msg.productId ? await getProject(msg.productId) : null;
        if (!project?.product) return { ok: false, error: "Chưa có sản phẩm. Lấy sản phẩm trước." };
        const urls = (msg.imageUrls || project.selectedImages || []).filter(Boolean).slice(0, 6);
        if (!urls.length) return { ok: false, error: "Chọn ít nhất 1 ảnh sản phẩm gốc trước." };
        const views = selectAngleViews(Math.min(2, Math.max(1, Number(msg.maxAngles) || 2)));
        const blobs = await fetchImageBlobs(urls, { limit: 6 });
        if (!blobs.length) return { ok: false, error: "Không tải được ảnh SP gốc. Thử lại sau." };
        const quality = ["low", "medium"].includes(msg.quality) ? msg.quality : CHEAP_IMAGE_QUALITY;
        let lastError = "";
        for (const model of CHEAP_IMAGE_MODEL_FALLBACKS) {
          try {
            log("[gpt-image] clean refs model=" + model + " angles=" + views.length + " quality=" + quality);
            const stills = await editProductAngles({ apiKey, images: blobs, views, model, quality });
            const cleanProductImages = stills.map((s) => ({ id: s.id, label: s.label, dataUrl: s.dataUrl, model: s.model || model }));
            const latest = await getProject(project.productId);
            if (!latest?.product || latest.fetchId !== project.fetchId) return { ok: false, error: "Sản phẩm đã thay đổi khi tạo ảnh. Hãy mở lại sản phẩm." };
            const saved = await setProjectStatus(project.productId, latest.status, {
              cleanProductImages,
              useCleanRefsForGrok: latest.useCleanRefsForGrok !== false,
              cleanRefsAt: new Date().toISOString(),
            });
            return {
              ok: true,
              project: saved,
              model: cleanProductImages[0]?.model || model,
              cleanProductImages,
              message: "Đã tạo " + cleanProductImages.length + " ảnh SP sạch bằng " + (cleanProductImages[0]?.model || model) + " (quality " + quality + ").",
            };
          } catch (e) {
            lastError = e.message || String(e);
            log("[gpt-image] clean refs fail " + model + ": " + lastError);
            if (!/model|not found|invalid|does not exist|unsupported|access|verif/i.test(lastError)) break;
          }
        }
        return { ok: false, error: lastError || "GPT Images lỗi." };
      })()
    );
  }

  if (msg.type === "SET_CLEAN_REFS_PREFS") {
    return reply(
      (async () => {
        const project = msg.productId ? await getProject(msg.productId) : null;
        if (!project?.product) return { ok: false, error: "Chưa có sản phẩm." };
        const patch = {};
        if (typeof msg.useCleanRefsForGrok === "boolean") patch.useCleanRefsForGrok = msg.useCleanRefsForGrok;
        if (msg.clear === true) patch.cleanProductImages = [];
        const saved = await setProjectStatus(project.productId, project.status, patch);
        return { ok: true, project: saved };
      })()
    );
  }

  if (msg.type === "GENERATE_PRODUCT_STILL") {
    return reply(
      (async () => {
        const stored = await chrome.storage.local.get(["openaiApiKey"]);
        const apiKey = String(stored.openaiApiKey || "").trim();
        if (!apiKey) return { ok: false, error: "Chưa có API key. Mở Nâng cao và dán key OpenAI." };
        const project = msg.productId ? await getProject(msg.productId) : null;
        const urls = (msg.imageUrls || project?.selectedImages || []).filter(Boolean).slice(0, 6);
        if (!urls.length) return { ok: false, error: "Chọn ảnh sản phẩm gốc trước (tối đa 6)." };
        const angleCount = Math.min(4, Math.max(1, Number(msg.angles) || 4));
        const views = PRODUCT_ANGLE_VIEWS.slice(0, angleCount);
        log(`[gpt-image] angles=${views.length} refs=${urls.length} model=${BEST_IMAGE_MODEL}`);
        const blobs = await fetchImageBlobs(urls, { limit: 6 });
        if (!blobs.length) return { ok: false, error: "Không tải được ảnh SP từ CDN. Thử «Tải ảnh đã chọn» rồi gen lại." };
        const quality = msg.quality === "max" || msg.quality === "xhigh" ? msg.quality : "high";
        let lastError = "";
        for (const model of IMAGE_MODEL_FALLBACKS) {
          try {
            const custom = String(msg.prompt || "").trim();
            const stills = custom
              ? [{ id: "custom", label: "Tuỳ chỉnh", prompt: custom, ...(await editProductStill({ apiKey, images: blobs, prompt: custom, model, quality })) }]
              : await editProductAngles({ apiKey, images: blobs, views, model, quality });
            const folder = `AffiliateStudio/${project?.productId || "still"}`;
            for (const still of stills) {
              try {
                await chrome.downloads.download({
                  url: still.dataUrl,
                  filename: `${folder}/gpt-angle-${still.id}-${Date.now()}.png`,
                  saveAs: false,
                  conflictAction: "uniquify",
                });
              } catch (e) {
                log(`[gpt-image] download skip: ${e.message}`);
              }
            }
            if (project?.productId) {
              const prev = project.prompts || {};
              const rows = stills.map((still) => ({
                at: new Date().toISOString(),
                id: still.id,
                label: still.label,
                model: still.model,
                dataUrl: still.dataUrl,
                prompt: still.prompt,
                refs: blobs.length,
              }));
              await setProjectStatus(project.productId, project.status, {
                prompts: {
                  ...prev,
                  generatedStills: [
                    ...(Array.isArray(prev.generatedStills) ? prev.generatedStills : []),
                    ...rows,
                  ].slice(-12),
                },
              });
            }
            log(`[gpt-image] ok angles=${stills.length} model=${stills[0]?.model} refs=${blobs.length}`);
            return {
              ok: true,
              model: stills[0]?.model || model,
              stills: stills.map((s) => ({ id: s.id, label: s.label, dataUrl: s.dataUrl, model: s.model })),
              dataUrl: stills[0]?.dataUrl || "",
              refs: blobs.length,
              message: `Đã tạo ${stills.length} góc SP (kiểu v2.6.27) bằng ${stills[0]?.model || model} từ ${blobs.length} ảnh gốc.`,
            };
          } catch (e) {
            lastError = e.message || String(e);
            log(`[gpt-image] fail ${model}: ${lastError}`);
            if (!/model|not found|invalid|does not exist|unsupported/i.test(lastError)) break;
          }
        }
        return { ok: false, error: lastError || "GPT Images lỗi." };
      })()
    );
  }

  if (msg.type === "PREVIEW_NARRATION") return reply(previewNarration(msg));

  if (msg.type === "GENERATE_PACK") {
    return reply(generatePack(msg));
  }

  if (msg.type === "SAVE_PACK_DRAFT") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project?.prompts?.pack) return { ok: false, error: "Chưa có bản nội dung." };
        const incoming = msg.pack || {};
        if (incoming.boundProductId && incoming.boundProductId !== project.productId) {
          return { ok: false, error: "Bản nội dung không thuộc sản phẩm đang mở." };
        }
        if (incoming.variantId && incoming.variantId !== project.prompts.pack.variantId) {
          return { ok: false, error: "Đã có bản nội dung mới hơn. Mở lại dự án để chỉnh sửa." };
        }
        const pack = {
          ...project.prompts.pack,
          ...incoming,
          boundProductId: project.productId,
        };
        const masterPrompt = String(msg.masterPrompt || "");
        const history = (project.prompts.history || []).map((row) =>
          row.variantId === pack.variantId
            ? {
                ...row,
                hook: pack.hook,
                concept: pack.concept,
                dialogue: pack.voiceScript,
                caption: pack.caption,
                environment: pack.environment,
                camera: pack.cameraNotes,
                cta: (pack.scenes || []).at(-1)?.dialogue || row.cta,
              }
            : row
        );
        const saved = await setProjectStatus(project.productId, project.status, {
          prompts: {
            ...project.prompts,
            pack,
            history,
            localDraft: {
              ...(project.prompts.localDraft || {}),
              masterPrompt,
              caption: pack.caption || "",
              duration: pack.duration || project.prompts.localDraft?.duration || 15,
              source: "gpt_pack",
            },
          },
        });
        return { ok: true, project: saved };
      })()
    );
  }

  if (msg.type === "MARK_WATCHED") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        const pack = project?.prompts?.pack;
        if (!pack) return { ok: false, error: "Chưa có bản nội dung để xác nhận." };
        if (pack.boundProductId && pack.boundProductId !== project.productId) {
          return { ok: false, error: "Bản nội dung không thuộc sản phẩm đang mở." };
        }
        const compliance = (pack.compliance || []).map((row) =>
          row.item === "Video thật"
            ? { item: "Video thật", status: "pass", note: "Người dùng xác nhận đã xem video render." }
            : row
        );
        const next = { ...pack, watched: true, publishState: "READY_TO_PUBLISH", compliance };
        const saved = await setProjectStatus(project.productId, project.status, {
          prompts: { ...project.prompts, pack: next },
        });
        return { ok: true, project: saved, pack: next };
      })()
    );
  }

  if (msg.type === "COMPOSE_SCRIPT") {
    return reply(
      (async () => {
        const stored = await chrome.storage.local.get(["openaiApiKey", "openaiModel"]);
        const apiKey = String(stored.openaiApiKey || "").trim();
        if (!apiKey) return { ok: false, error: "Chưa có API key. Dán key OpenAI trong tab Prompt." };
        const input = {
          product: msg.product || {},
          productTitle: msg.product?.title || msg.productTitle || "",
          outfit: msg.outfit || "",
          angle: msg.angle || "",
          say: msg.say || [],
          facts: msg.facts || [],
          hashtags: msg.hashtags || [],
          model: normalizeModel(stored.openaiModel),
        };
        let res;
        try {
          res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(buildScriptRequest(input)),
            signal: AbortSignal.timeout(45000),
          });
        } catch (e) {
          log(`[gpt] network ${e.message}`);
          return { ok: false, error: "Không gọi được OpenAI. Kiểm tra mạng hoặc key." };
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          log(`[gpt] http ${res.status}`);
          return { ok: false, error: safeApiError(data?.error?.message || `OpenAI ${res.status}`) };
        }
        const content = data?.choices?.[0]?.message?.content || "";
        const parsed = parseScriptResponse(content, input);
        if (!parsed.ok) {
          log("[gpt] bad json");
          return parsed;
        }
        log(`[gpt] script ok model=${input.model}`);
        return parsed;
      })()
    );
  }

  if (msg.type === "ASSIGN_CHARACTER") {
    return reply(
      (async () => {
        const existing = msg.productId ? await getProject(msg.productId) : null;
        if (!existing) return { ok: false, error: "Chưa có sản phẩm để gắn nhân vật." };
        const project = await setProjectStatus(existing.productId, existing.status, {
          characterId: msg.characterId || null,
          characterDisabled: !msg.characterId,
        });
        return { ok: true, project };
      })()
    );
  }

  if (msg.type === "LIST_CHARACTERS") {
    return reply(listCharacters().then((characters) => ({ ok: true, characters })));
  }

  if (msg.type === "SAVE_CHARACTER") {
    return reply(
      (async () => {
        const character = await putCharacter(msg.character);
        let project = null;
        if (msg.productId) {
          const existing = await getProject(msg.productId);
          if (existing) {
            project = await setProjectStatus(existing.productId, existing.status, {
              characterId: character.id,
              characterDisabled: false,
            });
          }
        }
        return { ok: true, character, project };
      })()
    );
  }

  if (msg.type === "DELETE_CHARACTER") {
    return reply(deleteCharacter(msg.id).then(() => ({ ok: true })));
  }

  if (msg.type === "GET_GPT_WEB_IMAGES") {
    return reply((async () => {
      const key = String(msg.key || "");
      if (!key) return { ok: false, error: "Thiếu key ảnh." };
      const bag = await chrome.storage.session.get(key);
      const items = bag?.[key];
      if (!Array.isArray(items) || !items.length) return { ok: false, error: "Không còn ảnh trong storage." };
      return { ok: true, items };
    })());
  }

  async function saveMasterPromptDraft(project, masterPrompt, duration) {
    let prompt = String(masterPrompt || "").trim();
    const cut = prompt.search(/^[#* \t]*VIDEO OBJECTIVE|Create (?:a|one) complete\s+\d+-second/im);
    if (cut > 0) prompt = prompt.slice(cut).trim();
    if (prompt.length < 400) throw new Error("Câu trả lời ChatGPT quá ngắn. Sao chép toàn bộ rồi thử lại.");
    if (msg.type === "CAPTURE_CHATGPT_PROMPT") prompt = normalizeWebDirection(prompt);
    const settings = await chrome.storage.local.get(["videoStyle"]);
    const format = settings.videoStyle === "hands" ? "hands" : "hybrid";
    await setProjectStatus(project.productId, ProjectStatus.PROMPT_READY, {
      prompts: {
        ...project.prompts,
        localDraft: {
          source: "chatgpt_web",
          requestedDuration: duration,
          duration: promptSeconds(prompt) || duration,
          format,
          masterPrompt: prompt,
          aspect: "9:16",
          caption: "",
        },
      },
      directorScenes: null,
      directorRationale: "",
      directorMode: "",
    });
    await appendStudioLog(`Đã lưu Master Prompt · ${prompt.length} ký tự`, "ok");
    return prompt;
  }

  async function findChatGptTab() {
    const tabs = await chrome.tabs.query({ url: ["https://chatgpt.com/*", "https://www.chatgpt.com/*"] });
    return tabs.find((tab) => /\/c\//.test(tab.url || "") && tab.active)
      || tabs.find((tab) => /\/c\//.test(tab.url || ""))
      || tabs.find((tab) => tab.active)
      || tabs[0]
      || null;
  }

  /** Click ChatGPT «Sao chép» and return assistant text from DOM (clipboard is unreliable across panels). */
  if (msg.type === "CLICK_CHATGPT_COPY") {
    return reply((async () => {
      const tab = await findChatGptTab();
      if (!tab?.id) return { ok: false, error: "Chưa thấy tab ChatGPT. Mở đúng hội thoại đã trả lời." };
      await chrome.tabs.update(tab.id, { active: true });
      await sleep(200);
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          const deepQuery = (selector, root = document) => {
            const out = [...root.querySelectorAll(selector)];
            for (const host of root.querySelectorAll("*")) {
              if (host.shadowRoot) out.push(...deepQuery(selector, host.shadowRoot));
            }
            return out;
          };
          const visible = (el) => el.getClientRects().length > 0;
          const isCopy = (el) => {
            const label = `${el.getAttribute?.("aria-label") || ""} ${el.getAttribute?.("title") || ""} ${el.textContent || ""}`;
            const testid = el.dataset?.testid || el.getAttribute?.("data-testid") || "";
            return /copy-turn|copy-response|copy-button/i.test(testid) || /\bsao chép\b|\bcopy\b/i.test(label);
          };
          const extractTurn = (start) => {
            let node = start;
            for (let i = 0; i < 12 && node; i += 1) {
              const role = (node.getAttribute?.("data-message-author-role") || "").toLowerCase();
              if (role === "assistant" || /conversation-turn|agent-turn/i.test(node.getAttribute?.("data-testid") || "")) {
                const blocks = [...(node.querySelectorAll?.(".markdown, .prose, [class*='markdown'], [class*='prose']") || [])];
                const sources = blocks.length ? blocks : [node];
                const text = sources.map((el) => {
                  const copy = el.cloneNode(true);
                  copy.querySelectorAll?.("button, svg, [aria-hidden='true'], script, style, nav").forEach((n) => n.remove());
                  copy.querySelectorAll?.("p, br, div, li, h1, h2, h3, h4, h5, h6, pre, tr").forEach((n) => n.after("\n"));
                  return copy.textContent || "";
                }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
                if (text.length >= 400) return text;
              }
              node = node.parentElement;
            }
            return "";
          };
          const looksPrompt = (text) => {
            return String(text || "").trim().length >= 400;
          };
          const buttons = deepQuery("button").filter((el) => visible(el) && isCopy(el));
          const btn = buttons.at(-1);
          let text = btn ? extractTurn(btn) : "";
          if (btn) {
            try { btn.click(); } catch { /* ignore */ }
            await new Promise((r) => setTimeout(r, 250));
          }
          if (!looksPrompt(text)) {
            const body = String(document.body?.innerText || "");
            const match = body.match(/(?:VIDEO OBJECTIVE\s+Create|Create) (?:a|one) complete\s+\d+-second[\s\S]{600,}/i);
            if (match) {
              text = match[0].split(/\n(?:ChatGPT|Share|Regenerate|Good response|Bad response|Sao chép|Copy)\b/)[0].trim();
            }
          }
          if (!looksPrompt(text)) {
            const assistants = deepQuery('[data-message-author-role="assistant"]');
            const last = assistants.at(-1);
            if (last) text = extractTurn(last) || text;
          }
          if (!looksPrompt(text) && !btn) {
            return { ok: false, error: "Không thấy nút Sao chép / prompt trên tab ChatGPT." };
          }
          return {
            ok: true,
            clicked: !!btn,
            count: buttons.length,
            text: looksPrompt(text) ? text : "",
            length: text.length,
          };
        },
      });
      const result = frame?.result || {};
      if (!result.ok) return { ok: false, error: result.error || "Không bấm được Sao chép." };
      await appendStudioLog(
        result.text
          ? `Đã lấy prompt từ DOM · ${result.length || result.text.length} ký tự`
          : `Đã bấm Sao chép · DOM chưa đủ · ${result.length || 0} ký tự`,
      );
      return {
        ok: true,
        message: result.text ? "Đã lấy prompt từ tab ChatGPT." : "Đã bấm Sao chép. Dán (Ctrl+V) vào ô Studio nếu clipboard không tự vào.",
        text: result.text || "",
      };
    })());
  }

  if (msg.type === "PENDING_MASTER_PROMPT") {
    return reply((async () => {
      await appendStudioLog(`ChatGPT Sao chép → Studio nhận · ${msg.length || "?"} ký tự (${msg.via || "copy"})`, "ok");
      return { ok: true };
    })());
  }

  if (msg.type === "SAVE_MASTER_PROMPT") {
    return reply((async () => {
      const project = await getProject(msg.productId);
      if (!project?.product) return { ok: false, error: "Chưa có sản phẩm. Lấy sản phẩm trước." };
      const duration = (msg.duration || project.prompts?.localDraft?.duration || 30) === 15 ? 15 : 30;
      const prompt = await saveMasterPromptDraft(project, msg.masterPrompt, duration);
      try {
        await chrome.storage.session.remove(["pendingMasterPrompt", "pendingMasterPromptAt", "pendingMasterPromptVia"]);
      } catch { /* */ }
      return {
        ok: true,
        message: "Đã lưu Master Prompt vào sản phẩm. Qua tab Video để Đưa Grok.",
        masterPrompt: prompt,
      };
    })());
  }

  if (msg.type === "CAPTURE_CHATGPT_PROMPT") {
    return reply((async () => {
      const project = await getProject(msg.productId);
      if (!project?.product) return { ok: false, error: "Chưa có sản phẩm. Lấy sản phẩm trước." };
      const duration = (msg.duration || project.prompts?.localDraft?.duration || 30) === 15 ? 15 : 30;
      // Prefer text already taken from clipboard / DOM by the side panel.
      if (msg.clipboardText && String(msg.clipboardText).length >= 400) {
        const prompt = await saveMasterPromptDraft(project, msg.clipboardText, duration);
        return {
          ok: true,
          message: "Đã lấy Master Prompt từ clipboard/DOM. Qua tab Video để Đưa Grok.",
          masterPrompt: prompt,
          via: "clipboard",
        };
      }
      try {
        const pending = await chrome.storage.session.get(["pendingMasterPrompt"]);
        const text = String(pending?.pendingMasterPrompt || "").trim();
        if (text.length >= 400) {
          const prompt = await saveMasterPromptDraft(project, text, duration);
          await chrome.storage.session.remove(["pendingMasterPrompt", "pendingMasterPromptAt", "pendingMasterPromptVia"]);
          return {
            ok: true,
            message: "Đã lấy Master Prompt đã Sao chép trên ChatGPT. Qua tab Video để Đưa Grok.",
            masterPrompt: prompt,
            via: "pending",
          };
        }
      } catch { /* */ }
      const marker = msg.marker || `Studio-${project.productId}`;
      const preferred = await findChatGptTab();
      if (!preferred?.id) return { ok: false, error: "Chưa thấy tab ChatGPT. Mở đúng hội thoại vừa gửi rồi bấm lại." };
      await chrome.tabs.update(preferred.id, { active: true });
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: preferred.id },
        func: readChatGptReply,
        args: [marker],
      });
      const state = frame?.result;
      if (state?.error) return { ok: false, error: state.error };
      if (state?.waiting) {
        return {
          ok: false,
          needClipboard: true,
          error: state.waiting === "stream"
            ? "ChatGPT vẫn đang viết. Đợi xong, bấm Sao chép trên GPT hoặc bấm lại nút lấy prompt."
            : "Chưa đọc DOM được. Bấm Sao chép trên ChatGPT rồi bấm lại «Lấy prompt từ tab ChatGPT».",
        };
      }
      if (!state?.text) {
        return {
          ok: false,
          needClipboard: true,
          error: "Chưa lấy được text từ DOM. Bấm Sao chép trên ChatGPT (đã hiện «Đã sao chép…») rồi bấm lại nút lấy prompt.",
        };
      }
      const prompt = await saveMasterPromptDraft(project, state.text, duration);
      return {
        ok: true,
        message: "Đã lấy Master Prompt từ tab ChatGPT và lưu vào sản phẩm. Qua tab Video để Đưa Grok.",
        masterPrompt: prompt,
        via: state.via || "dom",
      };
    })());
  }

  if (msg.type === "PREPARE_GPT_WEB") {
    if (!claimFetch()) return reply({ ok: false, error: "Studio đang xử lý sản phẩm. Chờ hoàn tất trước khi gửi tiếp." });
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project) return { ok: false, error: "Chưa có sản phẩm. Lấy sản phẩm trước." };
        if (msg.fetchId && msg.fetchId !== project.fetchId) return { ok: false, error: "Sản phẩm đã thay đổi. Mở lại từ Lịch sử." };
        if (msg.toGrok) return produceOnWeb(project, msg);
        const imageUrls = resolveProductImageUrls(project.product, msg.imageUrls || project.selectedImages, 6);
        if (!imageUrls.length) return { ok: false, error: "Chọn ảnh sản phẩm trước khi mở GPT." };
        const stored = await chrome.storage.local.get(["chatgptProjectUrl", "videoStyle", "voiceStyle", "voiceSamples"]);
        const projectUrl = chatgptProjectUrl(msg.targetUrl ?? stored.chatgptProjectUrl);
        const projectPath = (() => {
          try { return projectUrl && new URL(projectUrl).pathname !== "/"; } catch { return false; }
        })();
        const characterLabel = msg.characterLabel
          || (stored.videoStyle === "hands"
            ? "Chỉ quay sản phẩm và tay, không lộ mặt. Voice-over only."
            : "Giữ đúng người dẫn theo ảnh nhân vật sẽ đính kèm riêng trên Grok.");
        const text = projectPath
          ? buildGptProjectPayload({
            environment: msg.environment, outfit: msg.outfit, systemPrompt: msg.systemPrompt, characterLock: msg.characterLock,
            duration: msg.duration || 30,
            product: project.product,
            imageCount: imageUrls.length,
            priceMode: msg.priceMode || "auto",
            pricePhrase: msg.pricePhrase,
            skuName: msg.skuName || "",
            skuPrice: msg.skuPrice || "",
            usePagePrice: msg.usePagePrice,
            characterLabel,
            voiceStyle: msg.voiceStyle || stored.voiceStyle || "",
            voiceSamples: msg.voiceSamples ?? stored.voiceSamples,
            videoStyle: msg.videoStyle || stored.videoStyle || "",
          })
          : buildGptWebPrompt({
            environment: msg.environment, outfit: msg.outfit, characterLock: msg.characterLock, voiceStyle: msg.voiceStyle ?? stored.voiceStyle,
            voiceSamples: msg.voiceSamples ?? stored.voiceSamples,
            duration: msg.duration || 30,
            product: project.product,
            imageCount: imageUrls.length,
            priceMode: msg.priceMode || "auto",
            pricePhrase: msg.pricePhrase,
            skuName: msg.skuName || "",
            skuPrice: msg.skuPrice || "",
            usePagePrice: msg.usePagePrice,
            systemPrompt: msg.systemPrompt,
            videoStyle: msg.videoStyle || stored.videoStyle,
            characterLabel,
            analysisText: msg.analysisText,
            selectedCount: msg.selectedCount,
          });
        const { id: tabId } = await chrome.tabs.create({ url: projectUrl || "https://chatgpt.com/", active: true });
        await waitTabComplete(tabId);
        await sleep(900);
        await checkWebProject(project);
        let fill = { ok: false, filled: false, attached: 0, productFiles: 0, allFilesReady: false, sent: false, error: "" };
        let packedKey = "";
        try {
          const packed = await packChatGptImages(imageUrls);
          packedKey = packed.key;
          const results = await chrome.scripting.executeScript({
            target: { tabId },
            func: fillChatGptComposer,
            args: [{
              text,
              imageUrls: packed.dataUrls,
              imageBagKey: packed.key,
              automatic: true,
              manual: true,
              clearFirst: true,
            }],
          });
          fill = results?.[0]?.result || fill;
          for (const line of fill.logs || []) await appendStudioLog(line);
        } catch (e) {
          fill = { ok: false, filled: false, attached: 0, productFiles: 0, allFilesReady: false, sent: false, error: e.message };
        } finally {
          if (packedKey) try { await chrome.storage.session.remove(packedKey); } catch { /* ignore */ }
        }
        const got = fill.attached || 0;
        log(`[gpt-web] fill ${project.productId} target=${projectUrl || "home"} filled=${fill.filled} productImages=${got} sent=${fill.sent}`);
        let message = projectUrl
          ? "Mở đúng GPT Project và đăng nhập, rồi bấm lại."
          : "Mở chatgpt.com và đăng nhập, rồi bấm lại.";
        if (fill.sent) message = `Đã gửi ${got} ảnh sang ${projectUrl ? "GPT Project" : "ChatGPT"} và nhờ viết prompt.`;
        else if (fill.error) message = fill.error;
        else if (fill.filled) message = `Đã ghi yêu cầu và ${got} ảnh vào ${projectUrl ? "GPT Project" : "ChatGPT"}. Bấm gửi trên trang.`;
        if (!fill.sent) return { ok: false, fill, error: message };
        return { ok: true, fill, warning: !fill.sent, message, targetUrl: projectUrl || "" };
      })().finally(releaseFetch)
    );
  }

  if (msg.type === "OPEN_CHATGPT") {
    return reply(
      (async () => {
        const stored = await chrome.storage.local.get(["chatgptProjectUrl"]);
        const tabId = await openChatGptTarget(msg.targetUrl || stored.chatgptProjectUrl);
        return { ok: true, tabId };
      })()
    );
  }

  if (msg.type === "GET_VERSION") {
    sendResponse({ version: VERSION });
    return;
  }
});

telegram.warm().catch((e) => log(`[telegram] ${e.message}`));

