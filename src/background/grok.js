/**
 * Grok / Muse video submission & monitoring pipeline.
 * Fixes:
 * - Respects exact requested image list (never appends stale saved images).
 * - Passes explicit expectedProductCount & expectedCharacterCount to grok-fill.
 * - Fails fast if image packing fails; falls back to inline dataUrls if session storage quota fails.
 * - Persists GROK_PREPARED and grokSubmittedAt reliably without being blocked by updatedAt race.
 */

import { getProject, setProjectStatus, ProjectStatus } from "../core/project-manager.js";
import { getCharacter, getDefaultCharacter } from "../storage/indexed-db.js";
import { buildLocalDraft, loadMasterTemplate } from "../core/prompt-engine.js";
import { pickGrokProductUrls, resolveProductImageUrls } from "../core/image-filter.js";
import { buildGrokChatText, grokAttachCharacter, grokChatUrl, videoChatKind, videoChatLabel, videoChatMatchPatterns, readStoredGrokTarget, GROK_TARGET_KEY, GROK_TARGET_LEGACY_KEYS } from "../core/grok-chat.js";
import { ensureOnCameraCharacter, applyVideoQualityRules } from "../core/content-engine.js";
import { narrationRisk, readTimelineSpeech } from "../core/sales-voice.js";
import { waitForGrokVideoReady, waitIfGrokBusy } from "../core/grok-wait.js";
import { fillGrokComposer } from "../content/grok-fill.js";
import { openCleanGrokTab } from "./tabs.js";
import { packChatGptImages } from "./images.js";
import { isSingleShotPrompt, isHandsOnlyCloseupPrompt } from "../core/split-scenes.js";
import { SINGLE_SHOT_RULE } from "../core/video-quality.js";
import { extractCharacterPhotos } from "../core/character-photos.js";

const characterPhotos = extractCharacterPhotos;

export async function projectCharacter(project) {
  if (project.characterDisabled) return null;
  const picked = project.characterId ? await getCharacter(project.characterId) : null;
  return picked || getDefaultCharacter();
}

export function createGrokHandlers({ log, checkWebEnabled, checkWebProject }) {
  let preparingGrok = false;

  async function fillGrokForProject(msg) {
    const project = await getProject(msg.productId);
    if (!project) return { ok: false, error: "project_not_found" };
    if (msg.fetchId && msg.fetchId !== project.fetchId) {
      return { ok: false, error: "Sản phẩm đã thay đổi. Mở lại trong Lịch sử." };
    }
    const pack = project.prompts?.pack || null;
    const draft =
      project.prompts?.localDraft ||
      project.prompts?.videos?.[0] ||
      (await (async () => {
        const character = await projectCharacter(project);
        const template = await loadMasterTemplate();
        const options = await chrome.storage.local.get(["videoDuration", "videoStyle", "environment", "outfit"]);
        return buildLocalDraft({
          product: project.product,
          character,
          config: { duration: options.videoDuration || 30, format: options.videoStyle, environment: options.environment, outfit: options.outfit },
          template,
          importedVideo: project.prompts?.videos?.[0] || null,
        });
      })());
    // v3.2.0: split mode sends one 15s part (Cảnh 1 / Cảnh 2) through promptOverride.
    const override = typeof msg.promptOverride === "string" ? msg.promptOverride.trim() : "";
    const masterPrompt = override || msg.masterPrompt || draft.masterPrompt || draft || "";
    let promptText = typeof masterPrompt === "string" ? masterPrompt : String(masterPrompt);
    const risk = narrationRisk(readTimelineSpeech(promptText).join(" "), project.product);
    if (risk) return { ok: false, error: risk, blockedNarration: true };
    const character = await projectCharacter(project);

    const fromPanel = (project.characterDisabled ? [] : extractCharacterPhotos({ images: msg.characterDataUrls || [] }))
      .slice(0, 4);
    const storedCharacterUrls = characterPhotos(character).slice(0, 4);

    // Fix Bug #2: If caller explicitly specified imageUrls / sourceImageUrls, use ONLY those (never append stale saved images).
    const explicitHttps = [
      ...(msg.sourceImageUrls || []),
      ...((msg.imageUrls || []).filter((url) => typeof url === "string" && /^https?:\/\//.test(url))),
    ].filter(Boolean);
    const preferredHttps = pickGrokProductUrls(
      project,
      explicitHttps,
      msg.skuIndex !== "" && msg.skuIndex != null ? msg.skuIndex : project.selectedSkuIndex,
    );
    const hasSkuThumbs = (project.product?.skus || []).some((s) => s?.image);
    const skuIdentity = hasSkuThumbs ? preferredHttps.slice(0, 4) : preferredHttps;
    const picked = hasSkuThumbs
      ? skuIdentity
      : resolveProductImageUrls(project.product, skuIdentity, 8);
    const sourceImageUrls = (hasSkuThumbs ? skuIdentity : picked).slice(0, hasSkuThumbs ? 4 : 8);
    if (!sourceImageUrls.length) {
      const hasSku = (project.product?.skus || []).some((s) => s?.image);
      return {
        ok: false,
        error: hasSku
          ? "Chọn phân loại (ô Kích thước) rồi Đưa Grok. Không gửi gallery."
          : "Chọn ít nhất 1 ảnh đúng sản phẩm này (trong bộ sưu tập) trước khi đưa Grok.",
      };
    }

    let packed;
    try {
      packed = await packChatGptImages(sourceImageUrls);
    } catch (error) {
      return { ok: false, error: error.message || "Không tải được ảnh sản phẩm để gửi Grok." };
    }
    if (packed.count < sourceImageUrls.length) {
      try { if (packed.storedInSession) await chrome.storage.session.remove(packed.key); } catch { /* ignore */ }
      return {
        ok: false,
        error: `Chỉ tải được ${packed.count}/${sourceImageUrls.length} ảnh sản phẩm đã chọn. Đã chặn gửi để tránh thiếu ảnh.`,
      };
    }
    if (hasSkuThumbs && (packed.count !== sourceImageUrls.length || packed.count > 4)) {
      try { if (packed.storedInSession) await chrome.storage.session.remove(packed.key); } catch { /* ignore */ }
      return {
        ok: false,
        error: `SKU đóng gói ${packed.count} ảnh, cần ${sourceImageUrls.length} thumb phân loại (tối đa 4). Reload extension tại chrome://extensions rồi Đưa Grok lại.`,
      };
    }

    const imageUrls = packed.dataUrls;
    log(`[grok] packed ${packed.count} images for ${project.productId} (session=${packed.storedInSession})`);

    const chatPack = pack
      ? { ...pack, format: msg.format || pack.format, usesPresenter: msg.usesPresenter ?? pack.usesPresenter }
      : { format: msg.format || "auto", usesPresenter: msg.usesPresenter, caption: msg.caption || "" };
    const webDraft = project.prompts?.localDraft?.source === "chatgpt_web";
    const faceless = ["hands", "pov", "product"].includes(chatPack.format);
    // v3.3.0: Cảnh 2 (10s hands-only close-up) is sent with product photos only — never the character face photos.
    const skipCharacterPhotos = msg.skipCharacterPhotos === true || msg.includeCharacterPhotos === false
      || isHandsOnlyCloseupPrompt(promptText);
    const characterDataUrls = faceless || skipCharacterPhotos ? [] : fromPanel.length ? fromPanel : storedCharacterUrls;
    // v3.1.3: repair faceless wording for ChatGPT Web drafts too when a character photo is attached.
    const beforeCharacterRepair = promptText;
    if (characterDataUrls.length) promptText = ensureOnCameraCharacter(promptText);
    // v3.5.0: compact GPT Director prompts are sent exactly as written.
    if (msg.compactDirectorPrompt === true && override) promptText = beforeCharacterRepair;
    const singleShot = msg.singleShot === true || isSingleShotPrompt(promptText);
    // v3.5.0: GPT Director compact prompts are already short and positive — send them verbatim.
    const compactDirector = msg.compactDirectorPrompt === true && !!override;
    if (!compactDirector) promptText = applyVideoQualityRules(promptText);
    if (!compactDirector && singleShot && !isSingleShotPrompt(promptText)) promptText = promptText.replace(/\s+$/, "") + "\n" + SINGLE_SHOT_RULE;
    // v3.8.2: send the duration written in the Master Prompt. A 20s script stays 20s.
    const attachCharacter = !skipCharacterPhotos && (characterDataUrls.length > 0 || grokAttachCharacter({
      format: characterDataUrls.length ? "hybrid" : chatPack.format,
      usesPresenter: chatPack.usesPresenter,
      masterPrompt: promptText,
    }));
    const grokCharacterUrls = attachCharacter ? characterDataUrls : [];
    if (attachCharacter && !characterDataUrls.length) {
      try { if (packed.storedInSession) await chrome.storage.session.remove(packed.key); } catch { /* ignore */ }
      return { ok: false, error: "Video có nhân vật nhưng chưa có ảnh nhân vật. Thêm ảnh nhân vật ở bước 2 (Ảnh)." };
    }
    const chatText = buildGrokChatText({
      masterPrompt: promptText,
      pack: chatPack,
      caption: msg.caption || draft.caption || pack?.caption || "",
      imageCount: imageUrls.length,
      characterCount: grokCharacterUrls.length,
    });

    let fill = { ok: false, filled: false, attached: 0, sent: false, error: "" };
    let grokTabId = 0;
    let watchId = "";
    let siteLabel = "Grok";
    try {
      const savedTarget = msg.automatic
        ? (msg.targetUrl || grokChatUrl(readStoredGrokTarget(await chrome.storage.local.get([GROK_TARGET_KEY, ...GROK_TARGET_LEGACY_KEYS]))))
        : grokChatUrl(readStoredGrokTarget(await chrome.storage.local.get([GROK_TARGET_KEY, ...GROK_TARGET_LEGACY_KEYS])));
      siteLabel = videoChatLabel(savedTarget || "https://grok.com/");
      if (videoChatKind(savedTarget) === "grok") watchId = crypto.randomUUID();
      const listTabs = () => chrome.tabs.query({ url: videoChatMatchPatterns(savedTarget) });
      const prior = msg.automatic
        ? await waitIfGrokBusy({ listTabs, onProgress: msg.onProgress, log })
        : { ok: true, tabs: await listTabs() };
      if (!prior.ok) return { ok: false, waitFailure: prior, error: prior.error };
      grokTabId = await openCleanGrokTab(savedTarget, prior.tabs);
      if (msg.automatic && !msg.manual) {
        await checkWebEnabled();
        await checkWebProject(project);
      } else if (msg.automatic) {
        await checkWebProject(project);
      }
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: grokTabId },
          func: fillGrokComposer,
          args: [{
            text: chatText,
            watchId,
            imageBagKey: packed.storedInSession ? packed.key : "",
            imageUrls: packed.storedInSession ? [] : packed.dataUrls,
            expectedProductCount: sourceImageUrls.length,
            expectedCharacterCount: grokCharacterUrls.length,
            characterDataUrls: grokCharacterUrls,
            automatic: !!msg.automatic,
            manual: !!msg.manual,
            clearFirst: true,
            freshChat: true,
            targetUrl: savedTarget || "",
          }],
        });
        fill = results?.[0]?.result || fill;
      } catch (e) {
        fill = { ok: false, filled: false, attached: 0, sent: false, error: e.message };
      }
    } finally {
      try { if (packed.storedInSession) await chrome.storage.session.remove(packed.key); } catch { /* ignore */ }
    }

    // Fix Bug #3: Re-read latest project and match fetchId only (don't skip GROK_PREPARED due to updatedAt race).
    const latest = await getProject(project.productId);
    if (latest && latest.fetchId === project.fetchId) {
      const ready = webDraft ? fill.sent : fill.filled && fill.allFilesReady;
      // A render may use one clip or a new camera plan. Preserve the approved draft.
      await setProjectStatus(project.productId, ready ? ProjectStatus.GROK_PREPARED : latest.status, {
        grokSubmittedAt: fill.sent ? new Date().toISOString() : (latest.grokSubmittedAt || null),
        grokTabId: grokTabId || latest.grokTabId || 0,
      });
    }

    const studioVer = chrome.runtime.getManifest?.().version || "";
    const productGot = fill.productFiles || 0;
    const characterGot = fill.characterFiles || 0;
    const hadCharacter = fromPanel.length > 0 || storedCharacterUrls.length > 0;
    const imageNote = grokCharacterUrls.length
      ? `${productGot} ảnh sản phẩm và ${characterGot} ảnh nhân vật`
      : hadCharacter && !attachCharacter
        ? `${productGot} ảnh sản phẩm. Không gửi ảnh nhân vật vì video không có mặt người`
        : `${productGot} ảnh sản phẩm. Chưa có ảnh nhân vật đã lưu`;
    const packedNote = hasSkuThumbs
      ? `đóng gói ${sourceImageUrls.length} thumb SKU`
      : `đóng gói ${sourceImageUrls.length} ảnh SP`;
    log(`[grok] fill ${project.productId} filled=${fill.filled} product=${productGot}/${sourceImageUrls.length} char=${characterGot}/${grokCharacterUrls.length} ui=${fill.attached || 0}/${fill.wanted || 0} sent=${fill.sent}${fill.error ? ` error=${fill.error}` : ""}`);
    let message = `Mở ${siteLabel === "Muse" ? "muse.ai" : "grok.com"} và đăng nhập, rồi bấm lại.`;
    if (fill.sent) message = `Đã gửi vào chat ${siteLabel}: ${imageNote} (${packedNote}, v${studioVer}).`;
    else if (fill.error) message = fill.error;
    else if (fill.filled && !fill.allFilesReady) {
      message = `Đã điền prompt nhưng chưa xác nhận đủ ảnh (SP: ${productGot}/${sourceImageUrls.length}, NV: ${characterGot}/${grokCharacterUrls.length}; UI: ${fill.attached || 0}/${fill.wanted || sourceImageUrls.length + grokCharacterUrls.length}). Đã chặn tự gửi — kiểm tra ảnh trên ${siteLabel} rồi gửi.`;
    } else if (fill.filled && (productGot || characterGot)) {
      message = `Đã điền prompt, ${imageNote}. Bấm gửi trên ${siteLabel}.`;
    } else if (fill.filled && grokCharacterUrls.length && !characterGot) {
      message = "Đã điền prompt. Ảnh nhân vật chưa gắn được.";
    } else if (fill.filled) {
      message = `Đã điền prompt vào ô chat ${siteLabel}. Ảnh chưa gắn được nên chưa gửi.`;
    }
    return {
      ok: true,
      warning: !fill.sent && !!fill.error,
      masterPrompt: promptText,
      caption: draft.caption || "",
      imageUrls,
      characterDataUrls: grokCharacterUrls,
      fill,
      tabId: grokTabId,
      watchId,
      message,
    };
  }

  async function prepareGrok(msg) {
    if (preparingGrok) return { ok: false, error: "Đang đưa một sản phẩm khác sang Grok." };
    preparingGrok = true;
    try {
      const result = await fillGrokForProject(msg);
      if (!msg.automatic && result.fill?.sent && result.watchId) {
        const tellPanel = (ok, detail) => {
          chrome.runtime.sendMessage({
            type: ok ? "GROK_VIDEO_READY" : "GROK_VIDEO_STATUS",
            productId: msg.productId,
            ok: !!ok,
            detail: detail || "",
          }).catch(() => {});
        };
        void waitForGrokVideoReady({
          tabId: result.tabId,
          watchId: result.watchId,
          log,
          onProgress: (detail) => tellPanel(false, detail),
        })
          .then(async (wait) => {
            log(`[grok] ${msg.productId} ${wait.ok ? wait.detail : wait.error}`, wait.ok ? "success" : "warn");
            if (wait.ok) {
              await setProjectStatus(msg.productId, ProjectStatus.VIDEO_READY, {
                videoReadyAt: new Date().toISOString(),
              }).catch(() => {});
            }
            tellPanel(wait.ok, wait.ok ? (wait.detail || "Video Grok đã sẵn sàng.") : (wait.error || "Chưa xác nhận video Grok xong."));
          })
          .catch((error) => log(`[grok] ${error.message}`, "error"));
      }
      return result;
    } finally {
      preparingGrok = false;
    }
  }

  return { prepareGrok, fillGrokForProject };
}
