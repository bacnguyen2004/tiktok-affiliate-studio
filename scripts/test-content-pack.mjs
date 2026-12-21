import { readFileSync } from "node:fs";
import {
  splitClaims,
  buildNarrationRequest,
  buildDirectorRequest,
  renderMasterPrompt,
  ensureOnCameraCharacter,
  reviewMasterPrompt,
  reviewPack,
  findRepeats,
  productCard,
  resolvePriceMode,
  resolveVideoDuration,
  excludedFromListing,
} from "../src/core/content-engine.js";
import { buildGrokChatText, grokAttachCharacter, grokChatUrl, grokFreshChatUrl } from "../src/core/grok-chat.js";
import { buildAffiliateBrief } from "../src/core/product-parser.js";

const ids = {
  beyou: "1729872875829692626",
  pot: "1730110022202853864",
  chibi: "1731286552659135429",
  knife: "1729872992270650206",
};
const root = "C:/Users/bacng/Downloads/TikTok Products";

function load(id) {
  const product = JSON.parse(readFileSync(`${root}/${id}/product.json`, "utf8"));
  product.productId = String(product.productId || id);
  return product;
}

const products = Object.fromEntries(Object.entries(ids).map(([key, id]) => [key, load(id)]));
let failed = 0;
const longShopCopy = buildAffiliateBrief({
  title: "Bộ Bát Hoa Mặt Trời Gốm Sứ Ceramic",
  description: "BỘ BÁT HOA MẶT TRỜI THỦY TIÊN 7 MÓN " + "Nếu bạn đang tìm một bộ bát đĩa sang trọng cho gia đình. ".repeat(20),
});
check("flattened shop copy never becomes the opening", longShopCopy.angle === "Bộ Bát Hoa Mặt Trời Gốm Sứ Ceramic" && !longShopCopy.points.some((line) => line.length > 180));
const simplusTitle = "SimplusVN Nồi Chiên Không Dầu 5L KQZG022 Sức chứa lớn Nhỏ gọn Cửa kính quan sát Ngăn Châm nước 10 chế độ nấu Bảo hành 1 năm chỉ đổi không sửa";
const simplusBrief = buildAffiliateBrief({ title: simplusTitle, description: "" });
check(
  "title facts become say-lines",
  simplusBrief.points.some((line) => /cửa kính quan sát/i.test(line)) &&
    simplusBrief.points.some((line) => /ngăn châm nước/i.test(line)) &&
    simplusBrief.points.some((line) => /10 chế độ nấu/i.test(line)) &&
    simplusBrief.points.some((line) => /bảo hành 1 năm/i.test(line)) &&
    simplusBrief.points.some((line) => /^5L$/i.test(line)) &&
    simplusBrief.points.some((line) => /nhỏ gọn/i.test(line)) &&
    simplusBrief.angle === "SimplusVN Nồi Chiên Không Dầu"
);
const described = buildAffiliateBrief({
  title: "Nồi 5L cửa kính",
  description: "Nhìn món bên trong mà không mở nắp.",
});
check("a real description point stays ahead of the title", described.points.length === 1 && described.points[0] === "Nhìn món bên trong mà không mở nắp." && described.angle === "Nồi 5L cửa kính");

function check(name, cond) {
  if (!cond) {
    failed += 1;
    console.error("FAIL", name);
  } else {
    console.log("ok", name);
  }
}

for (const [key, product] of Object.entries(products)) {
  const raw = String(product.description || product.descriptionRaw || "");
  const claims = splitClaims(raw);
  console.log(key, String(product.title || "").slice(0, 70));
  console.log("  claims", claims.length, "raw", raw.length);
  check(`${key} has claims`, claims.length >= 1);
  if (raw.length > 240) {
    check(`${key} is not one blob`, claims.length >= 2 && claims.every((line) => line.length < raw.length));
  }
}

function directionFor(options) {
  const duration = resolveVideoDuration(options.settings?.duration);
  return buildDirectorRequest(options, { duration, scenes: [{ start: 0, end: duration, dialogue: "Xem trong giỏ nha." }] });
}
const body = directionFor({
  model: "gpt-6.2-sol",
  product: products.beyou,
  images: [{ url: "https://example.com/ref.webp" }, { dataUrl: "data:image/jpeg;base64,AAAA" }],
  character: { name: "Mai", lock: "FACELOCK_UNIQUE_TOKEN", images: ["data:image/jpeg;base64,BBBB"] },
  settings: { format: "pov", duration: 30, hook: "auto" },
  history: [],
});
const parts = body.input[1].content;
const images = parts.filter((part) => part.type === "input_image");
check("pov request has product images", images.length === 2);
check("pov request drops the character image", images.every((part) => !String(part.image_url).includes("BBBB")));
check("image part is input_image low", images[0].type === "input_image" && images[0].detail === "low" && images[0].image_url);
check("strict json schema", body.text.format.type === "json_schema" && body.text.format.strict === true);
check("model id", body.model === "gpt-6.2-sol");
const developer = body.input[0].content;
check("director respects final narration", developer.includes("lockedLines is final") && developer.includes("Do not paraphrase"));
check("director keeps real motion across cuts", developer.includes("realistic motion") && developer.includes("across cuts"));
const beyouPrice = JSON.parse(parts[0].text).price;
check("beyou price is unverified so auto speaks none", beyouPrice.speak === "none" && beyouPrice.verified === false);
check("schema keeps product evidence separate", body.text.format.schema.required.includes("seenInImages") && body.text.format.schema.required.includes("unverifiedClaims"));
const scriptBody = buildNarrationRequest({product: products.beyou});
const scriptSchema = scriptBody.text.format.schema;
check("writer returns selling fields and one backup opening", scriptSchema.required.join(",") === "buyerNeed,sellingPoint,scripts,alternateOpenings" && scriptSchema.properties.alternateOpenings.required.join(",") === "direct");
check("schema pairs each visual to the locked line", body.text.format.schema.properties.shots.properties.shot_1.required.join(",") === "visual,spoken");
check("one script stays separate from the visuals", scriptSchema.properties.scripts.required.join(",") === "direct" && !body.text.format.schema.properties.scripts);
check("shared prompt sections are not requested from the model", !body.text.format.schema.required.includes("characterLock") && !body.text.format.schema.required.includes("cameraNotes"));
check("strict schema requires exactly its defined fields", JSON.stringify([...body.text.format.schema.required].sort()) === JSON.stringify(Object.keys(body.text.format.schema.properties).sort()));
check("duration is fixed locally", !body.text.format.schema.properties.durationSec && JSON.parse(parts[0].text).lockedLines[0].end === 30);
check("developer uses the character without fixed screen time", body.input[0].content.includes("do not impose a screen-time percentage"));
check("product is visible immediately", developer.includes("chosen item large from frame one"));
check("developer embeds product focus and caption rules", developer.includes("The product is the subject of every shot") && developer.includes("2 or 3 short Southern Vietnamese lines"));
check("developer requires deep product visual analysis", developer.includes("Deep product visual analysis") && developer.includes("productIdentityLock must be product-specific"));
check("developer leaves audio to the fixed template", body.input[0].content.includes("fixed AUDIO template"));
check("developer prompt is concise", body.input[0].content.length < 4500);
const customBody = directionFor({
  model: "gpt-6.2-sol",
  product: products.beyou,
  images: [{ url: "https://example.com/ref.webp" }],
  settings: { format: "auto", duration: 30 },
  history: [],
  systemPrompt: "### CREATIVE DIRECTION\nWrite seven narration segments.",
});
check("panel system prompt drives generation", customBody.input[0].content.startsWith("### CREATIVE DIRECTION") && customBody.input[0].content.includes("APP OUTPUT") && customBody.input[0].content.includes("lockedLines is final"));
check("default channel follows the product rather than a forced season", JSON.parse(parts[0].text).channelNiche === "general");
check("developer permits one distinct concept", body.input[0].content.includes("one distinctive, filmable idea"));
check("no mandatory five-hook review", !reviewPack({ productName: products.pot.title, format: "product", duration: 10, hook: "Nồi vừa nấu vừa hấp", scenes: [{ start: 0, end: 10, visual: "Pot on a kitchen table", dialogue: "Nồi vừa nấu vừa hấp nè." }], seenInImages: ["pot"] }, products.pot, []).some((note) => /5 hook|5 câu mở/.test(note.note)));

const autoBody = directionFor({
  model: "gpt-6.2-sol",
  product: products.pot,
  images: Array.from({ length: 6 }, (_, index) => ({ url: `https://example.com/p${index}.webp` })),
  character: { name: "Min", lock: "FACELOCK_UNIQUE_TOKEN", images: ["data:image/jpeg;base64,MINFACE"] },
  settings: { format: "auto", priceMode: "auto", duration: "auto", pace: "balanced", continuityLock: true },
});
const autoImages = autoBody.input[1].content.filter((part) => part.type === "input_image");
const autoPrice = JSON.parse(autoBody.input[1].content[0].text).price;
check("auto sends 6 product images and an optional character reference", autoImages.length === 7 && autoImages.some((part) => String(part.image_url).includes("MINFACE")));
const autoSettings = JSON.parse(autoBody.input[1].content[0].text);
check(
  "director packet omits fixed caption and image-count fields",
  autoSettings.captionRule === undefined &&
    autoSettings.productFocus === undefined &&
    autoSettings.selectedImageCount === undefined &&
    autoSettings.photoCount === undefined &&
    !!autoSettings.skuLock
);
check("auto requests one 30-second generation", autoSettings.durationRequested === 30 && !autoSettings.singleGenerationMaxSec);
check("duration is only 15 or 30", resolveVideoDuration("auto", 10) === 30 && resolveVideoDuration(15, 30) === 15 && resolveVideoDuration(30, 15) === 30 && resolveVideoDuration(20, 20) === 30);
check("verified pot auto may name the real price", autoPrice.verified === true && autoPrice.speak === "faithful");

const potExact = JSON.parse(buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: products.pot,
  images: [{ url: "https://example.com/pot.webp" }],
  settings: { format: "product", priceMode: "exact_price" },
}).input[1].content[0].text).price;
check("verified pot can speak the exact price when asked", potExact.speak === "exact");

const potNone = JSON.parse(buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: products.pot,
  images: [{ url: "https://example.com/pot.webp" }],
  settings: { format: "product", priceMode: "no_price" },
}).input[1].content[0].text).price;
check("no_price stays silent even when the sku matches", potNone.speak === "none" && potNone.verified === true);

const beyouExact = resolvePriceMode(products.beyou, "exact_price");
check("unverified sku blocks an exact price", beyouExact.speak === "none" && beyouExact.mode === "no_price");

const multiSku = {
  productId: "1731092765535340950",
  title: "Bộ Bát Hoa Mặt Trời",
  priceDisplay: "₫99.000",
  skus: [
    { id: "7", name: "Bộ 7 món", price: "₫99.000", priceSource: "sku" },
    { id: "15", name: "Bộ 15 món", price: "₫199.000", priceSource: "sku" },
  ],
};
const teapot = {
  title: "Ấm Thủy Tinh Pha Trà Chịu Nhiệt 900ml ( KHÔNG KÈM ĐẾ , BẾP ĐUN )",
  priceDisplay: "₫83.999",
  priceOriginal: "₫199.000",
  skus: [
    { name: "Ấm Thủy Tinh", price: "₫83.999", priceSource: "sku" },
    { name: "Kèm bếp", price: "₫259.000", priceSource: "sku" },
  ],
};
check("listing exclusion keeps the stove out of the box", excludedFromListing(teapot).join("|").toLowerCase() === "đế|bếp đun");
const pagePick = resolvePriceMode(teapot, "exact_price", { usePagePrice: true, confirmedSkuPrice: "₫83.999" });
check("page price is the spoken price", pagePick.speak === "exact" && pagePick.shown === "₫83.999" && pagePick.selectedSku === "Ấm Thủy Tinh");
check("verified price is not forced into the hook", !/first spoken scene|near the opening/i.test(buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: teapot,
  images: [{ url: "https://example.com/pot.webp" }],
  settings: { format: "product", priceMode: "exact_price", duration: 15, usePagePrice: true, confirmedSkuPrice: "₫83.999" },
}).input[1].content[0].text));
const simplusPack = JSON.parse(buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: {
    title: simplusTitle,
    description: "",
    seller: "Simplus Vietnam",
    priceDisplay: "₫1.057.000",
    priceOriginal: "₫2.339.000",
    sold: "3.1K đã bán",
    skus: [{ name: "Nồi 5L", price: "₫1.057.000", priceSource: "sku" }],
  },
  images: [{ url: "https://example.com/fryer.webp" }],
  settings: { format: "product", priceMode: "exact_price", duration: 15, usePagePrice: true, confirmedSkuPrice: "₫1.057.000" },
}).input[1].content[0].text);
check(
  "simplus writer gets one verified price, seller, sales and no combo",
  simplusPack.price.shown === "₫1.057.000" && simplusPack.product.combo === false &&
    simplusPack.product.shop === "Simplus Vietnam" && simplusPack.product.salesLine === "hơn ba ngàn lượt bán" &&
    simplusPack.product.voiceLines.some((line) => /cửa kính/i.test(line)) &&
    !/2\.339\.000|100k|100\.000/.test(JSON.stringify(simplusPack))
);
const comboPack = JSON.parse(buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: {
    title: "Combo 20 Bao Lì Xì",
    seller: "BEYOU",
    priceDisplay: "₫34.999",
    skus: [{ name: "Combo 20", price: "₫34.999", priceSource: "sku" }],
  },
  images: [{ url: "https://example.com/li-xi.webp" }],
  settings: { format: "product", priceMode: "exact_price", duration: 15, usePagePrice: true, confirmedSkuPrice: "₫34.999" },
}).input[1].content[0].text);
check("a page that says combo may use the combo opening", comboPack.product.combo === true && comboPack.product.shop === "BEYOU");
const calledCombo = reviewPack({
  productName: "Nồi Simplus",
  duration: 15,
  scenes: [{ start: 0, end: 15, dialogue: "Chỉ với một triệu không trăm năm mươi bảy ngàn chúng ta đã có thể mua combo nồi chiên." }],
}, { title: "Nồi Chiên Không Dầu 5L", priceDisplay: "₫1.057.000" }, []);
check("a single product called combo is flagged", calledCombo.some((note) => note.item === "Hook" && /combo/.test(note.note)));
const thin = reviewPack({
  productName: "Simplus",
  duration: 15,
  durationSec: 15,
  usePagePrice: true,
  priceModeRequested: "exact_price",
  confirmedSkuPrice: "₫1.057.000",
  caption: "Một triệu không trăm năm mươi bảy ngàn, coi bản kính lớn này nha!",
  scenes: [
    { start: 0, end: 5, dialogue: "Một triệu không trăm năm mươi bảy ngàn, coi bản kính lớn này nha!" },
    { start: 5, end: 9, dialogue: "Nồi Simplus năm lít, bữa nướng gà, bữa làm khoai." },
    { start: 9, end: 15, dialogue: "Liếc qua kính là thấy món bên trong. Chọn bản mới trong giỏ nha!" },
  ],
}, { title: "Nồi Simplus", priceDisplay: "₫1.057.000", skus: [] }, []);
check("short 15s narration is flagged", thin.some((note) => note.item === "Lời thoại" && /thấp hơn khung/.test(note.note)));
check("choosing another version is rejected", thin.some((note) => note.item === "SKU" && note.status === "fail"));
check("caption copied from speech is flagged", thin.some((note) => note.item === "Caption"));
check(
  "caption asks for a post instead of a slogan",
  /2 or 3 short Southern Vietnamese lines/.test(autoBody.input[0].content) &&
    !/First line is a buyer problem/.test(autoBody.input[0].content) &&
    autoSettings.captionRule === undefined
);
const flatCaption = reviewPack({
  productName: "Nồi chiên",
  duration: 15,
  scenes: [{ start: 0, end: 15, dialogue: "Cửa kính nhìn thấy món bên trong, mười chế độ nấu, ngăn châm nước." }],
  caption: "Bạn đang tìm nồi chiên không dầu tiện lợi nên mua ngay.",
}, { title: "Nồi Chiên Không Dầu 5L", priceDisplay: "₫1.057.000" }, []);
check("a slogan caption is flagged", flatCaption.some((note) => note.item === "Caption" && /quảng cáo chung|tên sản phẩm/.test(note.note)));
const simplusWriter = buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: {
    title: simplusTitle,
    description: "",
    seller: "Simplus Vietnam",
    priceDisplay: "₫1.057.000",
    priceOriginal: "₫2.339.000",
    sold: "3.1K đã bán",
    skus: [{ name: "Nồi 5L", price: "₫1.057.000", priceSource: "sku" }],
  },
  settings: { format: "product", priceMode: "exact_price", duration: 15, usePagePrice: true, confirmedSkuPrice: "₫1.057.000" },
}).input[0].content;
check("writer uses slim commercial dialogue brief", /TikTok Shop Affiliate Creator Việt Nam/.test(simplusWriter) && /phiên bản sáng tạo độc lập|liền mạch/i.test(simplusWriter) && !/lockedLines|camera|cảnh quay|1\. Chưa tới năm chục/i.test(simplusWriter));
check("writer packet keeps SKU lock without fixed rules", !!simplusPack.skuLock && simplusPack.sellerBrief === undefined && simplusPack.rhythmExamplesOnly === undefined);
check("writer asks for one script only", /scripts\.direct/i.test(simplusWriter) && !/scripts\.conversation|scripts\.benefit/i.test(simplusWriter));
const listingVoice = reviewPack({
  productName: "Bao lì xì",
  duration: 15,
  scenes: [
    { start: 0, end: 4, dialogue: "Tết này đi chúc mấy nhà?" },
    { start: 4, end: 9, dialogue: "Trang ghi một trăm bao, giao ngẫu nhiên mười mẫu." },
    { start: 9, end: 15, dialogue: "Mấy mẫu minh họa nè, nền đỏ, chữ vàng." },
  ],
}, {
  title: "Combo 100 bao lì xì",
  priceDisplay: "₫34.999",
  skus: [
    { name: "6 mẫu", price: "₫34.999", priceSource: "sku" },
    { name: "10 mẫu", price: "₫49.999", priceSource: "sku" },
  ],
}, []);
check("listing speech and photo description are flagged", listingVoice.some((note) => /trang ghi/.test(note.note)) && listingVoice.some((note) => /ảnh minh họa/.test(note.note)));
const shortTimeline = reviewPack({
  productName: "Simplus",
  duration: 30,
  scenes: [{ start: 0, end: 15, dialogue: "Nồi này nhìn món bên trong được, khỏi mở nắp hoài." }],
}, { title: "Nồi Simplus", priceDisplay: "₫1.057.000" }, []);
check("a 30s request cannot stop at 15s", shortTimeline.some((note) => note.item === "Timeline" && note.status === "fail" && /30/.test(note.note)));
const locked = renderMasterPrompt({
  productName: "Ấm thủy tinh",
  duration: 15,
  format: "pov",
  notIncluded: ["đế", "bếp đun"],
  scenes: [{ start: 0, end: 15, dialogue: "Hộp chỉ có ấm, không kèm đế, không kèm bếp đun. Giá 83.999." }],
}, { priceSpeak: "exact" });
check("master prompt bans the missing base and stove", /Not in the box: đế, bếp đun/.test(locked) && /Showing đế, bếp đun as items included/.test(locked));
check("multi-SKU exact needs a selected variant", resolvePriceMode(multiSku, "exact_price").speak === "none");
const sevenPiece = resolvePriceMode(multiSku, "exact_price", { skuIndex: 0 });
check("selected 7-piece SKU permits its own exact price", sevenPiece.speak === "exact" && sevenPiece.shown === "₫99.000" && sevenPiece.selectedSku === "Bộ 7 món");
const legacyMulti = { ...multiSku, skus: multiSku.skus.map(({ priceSource, ...sku }) => sku) };
check("legacy SKU price requires manual confirmation", resolvePriceMode(legacyMulti, "exact_price", { skuIndex: 0 }).speak === "none");
check("confirmed legacy SKU price is usable", resolvePriceMode(legacyMulti, "exact_price", { skuIndex: 0, confirmedSkuPrice: "₫99.000" }).speak === "exact");
const selectedRequest = buildNarrationRequest({
  model: "gpt-6.2-sol",
  product: multiSku,
  images: [{ url: "https://example.com/bowl.webp" }],
  settings: { format: "hybrid", priceMode: "exact_price", skuIndex: 0 },
});
const selectedInput = JSON.parse(selectedRequest.input[1].content[0].text);
check("model sees only the chosen price instruction", selectedInput.selectedSku === "Bộ 7 món" && selectedInput.price.speak === "exact" && selectedInput.price.shown === "₫99.000");
check("creative brief sells one narration", /scripts\.direct/i.test(selectedRequest.input[0].content) && !/scripts\.conversation/i.test(selectedRequest.input[0].content) && /motivated cuts, meaningful close-ups/.test(developer));
check("creative brief has no fixed 15 percent price rule", !/15 percent|1\.15/.test(selectedRequest.input[0].content));
const selectedPrompt = renderMasterPrompt({
  productName: multiSku.title,
  format: "product",
  selectedSkuName: "Bộ 7 món",
  selectedSkuPrice: "₫99.000",
  priceSpeak: "exact",
  scenes: [{ start: 0, end: 30, visual: "the selected 7-piece bowl set", dialogue: "Bộ bát này nhìn đẹp ghê." }],
});
check("Grok prompt locks the chosen variant and exact price", selectedPrompt.includes("Selected SKU: Bộ 7 món") && selectedPrompt.includes("If the dialogue states a price, say ₫99.000 only."));
const selectedReview = reviewPack({
  productName: multiSku.title,
  format: "product",
  priceModeRequested: "exact_price",
  selectedSkuIndex: 0,
  hook: "Bộ 7 món giá ₫99.000 nè!",
  scenes: [{ start: 0, end: 30, visual: "the selected 7-piece bowl set", dialogue: "Bộ 7 món giá ₫99.000 nè!" }],
}, multiSku, []);
check("other SKU price does not invalidate the selected SKU", !selectedReview.some((note) => note.item === "SKU" || (note.item === "Giá" && note.status === "fail")));
const missingSpokenPrice = reviewPack({
  productName: multiSku.title,
  format: "product",
  priceModeRequested: "exact_price",
  selectedSkuIndex: 0,
  hook: "Bộ 7 món giá ₫99.000 nè!",
  scenes: [{ start: 0, end: 30, visual: "the selected 7-piece bowl set", dialogue: "Bộ 7 món này xinh ghê!" }],
}, multiSku, []);
check("omitting a verified price is allowed", !missingSpokenPrice.some((note) => note.item === "Giá" && note.status === "fail"));

const empty = directionFor({
  model: "gpt-6.2-sol",
  product: products.chibi,
  images: [],
  character: null,
  settings: { format: "product" },
});
check(
  "no images means the caller must stop",
  empty.input[1].content.filter((part) => part.type === "input_image").length === 0
);

const presenter = directionFor({
  model: "",
  product: products.pot,
  images: [{ url: "https://example.com/pot.webp" }],
  character: { name: "Mai", lock: "FACELOCK_UNIQUE_TOKEN", images: ["data:image/jpeg;base64,BBBB"] },
  settings: { format: "presenter", duration: 15 },
});
check("empty model falls back to gpt-6.2-sol", presenter.model === "gpt-6.2-sol");
check(
  "presenter request includes the character image",
  presenter.input[1].content.some((part) => part.type === "input_image" && String(part.image_url).includes("BBBB"))
);
const hybrid = directionFor({
  model: "gpt-6.2-sol",
  product: products.pot,
  images: [{ url: "https://example.com/pot.webp" }],
  character: { name: "Min", images: ["data:image/jpeg;base64,MINFACE"] },
  settings: { format: "hybrid" },
});
check(
  "hybrid request includes the character image",
  hybrid.input[1].content.some((part) => part.type === "input_image" && String(part.image_url).includes("MINFACE"))
);

function promptFor(product, format) {
  return renderMasterPrompt(
    {
      productName: product.title,
      format,
      usesPresenter: false,
      factsFromPage: splitClaims(product.description || "").slice(0, 3),
      seenInImages: ["ảnh đã chọn"],
      unverifiedClaims: [],
      scenes: [{ start: 0, end: 4, visual: "sản phẩm", dialogue: "Xem sản phẩm trong giỏ." }],
      hook: "Mở bằng sản phẩm",
      concept: `Concept ${product.productId}`,
      environment: "bàn thật",
      physicalRules: ["đúng ảnh"],
      cameraNotes: "cận",
      voiceScript: "Xem sản phẩm trong giỏ.",
      outfit: "áo dài đỏ",
    },
    { duration: 30, characterLock: "FACELOCK_UNIQUE_TOKEN" }
  );
}

const rendered = Object.fromEntries(
  Object.entries(products).map(([key, product]) => [key, promptFor(product, key === "beyou" ? "pov" : "product")])
);
for (const [key, text] of Object.entries(rendered)) {
  check(
    `${key} has 8 sections`,
    [1, 2, 3, 4, 5, 6, 7, 8].every((n) => text.includes(`### ${n}.`))
  );
  check(`${key} has no character lock`, !text.includes("FACELOCK_UNIQUE_TOKEN") && !text.includes("áo dài"));
}
check("knife prompt does not contain the pot id", !rendered.knife.includes(products.pot.productId));
check("chibi prompt does not contain BEYOU", !rendered.chibi.includes("BEYOU"));
check("pot prompt does not contain the knife id", !rendered.pot.includes(products.knife.productId));

const priced = reviewPack(
  {
    productName: products.beyou.title,
    format: "product",
    usesPresenter: false,
    hook: "Chỉ còn ₫34.999",
    voiceScript: "",
    scenes: [],
    seenInImages: ["bao"],
  },
  products.beyou,
  []
);
check("a spoken price fails review", priced.some((note) => note.item === "Giá" && note.status === "fail"));

const skuNotes = reviewPack(
  {
    productName: products.beyou.title,
    format: "pov",
    usesPresenter: false,
    hook: "Bao đỏ đây",
    voiceScript: "Xem giỏ bên dưới.",
    scenes: [{ start: 0, end: 4, visual: "bao", dialogue: "Bao đỏ đây." }],
    seenInImages: ["bao đỏ"],
  },
  products.beyou,
  []
);
const card = productCard(products.beyou);
console.log("  beyou shown", card.priceShown, "sku", card.skus.map((sku) => sku.price).join(" | "));
if (card.skus.some((sku) => sku.price && sku.price !== card.priceShown)) {
  check("sku price mismatch warns", skuNotes.some((note) => note.item === "SKU"));
}
check("watched video is still required", skuNotes.some((note) => note.item === "Video thật" && note.status === "warn"));

function fiveHooks() {
  return [1, 2, 3, 4, 5].map((score) => ({ line: `Hook ${score}`, strategy: "utility", score, note: "dùng được" }));
}

const softOk = reviewPack(
  {
    productName: products.pot.title,
    format: "pov",
    usesPresenter: false,
    hook: "Tầm hơn một trăm nghìn mà có nồi vừa nấu vừa hấp luôn nè!",
    voiceScript: "Một chiếc nồi vừa nấu lẩu vừa hấp đồ ăn, tiện quá trời.",
    scenes: [{ start: 0, end: 4, visual: "nồi trên bàn", dialogue: "Tầm hơn một trăm nghìn mà có nồi vừa nấu vừa hấp luôn nè!" }],
    seenInImages: ["nồi bí ngô"],
    hookCandidates: fiveHooks(),
    priceSpoken: "soft",
    priceModeRequested: "auto",
  },
  products.pot,
  []
);
check("a truthful lower threshold is not rejected by a fixed percentage", !softOk.some((note) => note.item === "Giá" && note.status === "fail"));
check("a vague lower price anchor gets creative feedback", softOk.some((note) => note.item === "Hook" && note.note.includes("hơn")));

const truthfulCeiling = reviewPack({
  productName: products.pot.title,
  format: "hybrid",
  hook: "Chưa tới hai trăm nghìn mà có nồi lẩu kèm xửng hấp nè!",
  scenes: [{ start: 0, end: 4, visual: "pot and steamer", dialogue: "Chưa tới hai trăm nghìn mà có nồi lẩu kèm xửng hấp nè!" }],
  seenInImages: ["nồi", "xửng"],
  hookCandidates: fiveHooks(),
  priceModeRequested: "exact_price",
}, products.pot, []);
check("truthful price ceiling is accepted for the verified SKU", !truthfulCeiling.some((note) => note.item === "Giá" && note.status === "fail"));
const priceTooLate = reviewPack({
  productName: products.pot.title,
  format: "hybrid",
  hookStrategy: "quantity_price",
  hook: "Nồi bí ngô này nhìn xinh nè!",
  scenes: [
    { start: 0, end: 4, visual: "pot", dialogue: "Nồi bí ngô này nhìn xinh nè!" },
    { start: 4, end: 9, visual: "steamer", dialogue: "Chưa tới hai trăm nghìn mà có xửng hấp luôn." },
  ],
  seenInImages: ["nồi", "xửng"],
  hookCandidates: fiveHooks(),
  priceModeRequested: "exact_price",
}, products.pot, []);
check("quantity-and-price opening warns when price appears only later", priceTooLate.some((note) => note.item === "Hook" && note.note.includes("cảnh đầu")));
const falseCeiling = reviewPack({
  productName: products.pot.title,
  format: "hybrid",
  hook: "Chưa tới một trăm tám mươi nghìn thôi!",
  scenes: [{ start: 0, end: 4, visual: "pot and steamer", dialogue: "Chưa tới một trăm tám mươi nghìn thôi!" }],
  seenInImages: ["nồi"],
  hookCandidates: fiveHooks(),
  priceModeRequested: "exact_price",
}, products.pot, []);
check("false price ceiling fails", falseCeiling.some((note) => note.item === "Giá" && note.status === "fail"));

const realPrice = reviewPack(
  {
    productName: products.pot.title,
    format: "hybrid",
    usesPresenter: true,
    hook: "Một chiếc nồi vừa nấu lẩu vừa hấp đồ ăn luôn nè!",
    voiceScript: "",
    scenes: [{ start: 0, end: 4, visual: "nồi trên bàn", dialogue: "Một trăm tám mươi chín nghìn, mẫu này trong giỏ nha." }],
    seenInImages: ["nồi"],
    hookCandidates: fiveHooks(),
    priceSpoken: "exact",
    priceModeRequested: "auto",
  },
  products.pot,
  []
);
check("the real 189 thousand is allowed", !realPrice.some((note) => note.item === "Giá" && note.status === "fail"));
check("a spoken price asks for a recheck", realPrice.some((note) => note.item === "Giá" && note.note.includes("Kiểm tra lại")));

const softDigits = reviewPack(
  {
    productName: products.pot.title,
    format: "pov",
    hook: "Chỉ ₫189.000",
    voiceScript: "",
    scenes: [],
    seenInImages: ["nồi"],
    hookCandidates: fiveHooks(),
    priceModeRequested: "soft_price",
  },
  products.pot,
  []
);
check("the exact 189000 digits are allowed", !softDigits.some((note) => note.item === "Giá" && note.status === "fail"));

const fakeCheap = reviewPack(
  {
    productName: products.pot.title,
    format: "pov",
    hook: "Chỉ tầm mấy k thôi",
    voiceScript: "",
    scenes: [],
    seenInImages: ["nồi"],
    hookCandidates: fiveHooks(),
    priceModeRequested: "auto",
  },
  products.pot,
  []
);
check("mấy k fails even on a verified price", fakeCheap.some((note) => note.item === "Giá" && note.status === "fail"));

const curious = reviewPack(
  {
    productName: products.pot.title,
    format: "pov",
    hook: "Dưới cái nắp bí ngô này có gì ta?",
    voiceScript: "Mở ra xem.",
    scenes: [],
    seenInImages: ["nắp"],
    hookCandidates: fiveHooks(),
    concept: "Giới thiệu nồi",
  },
  products.pot,
  []
);
check("generic curiosity hook warns", curious.some((note) => note.item === "Hook" && note.note.includes("tò mò")));
const staticAndRepetitive = reviewPack({
  productName: products.pot.title,
  format: "hybrid",
  hook: "Nồi này nhìn cưng ghê ha!",
  scenes: [
    { start: 0, end: 4, visual: "stationary pot", action: "no movement", camera: "locked shot", dialogue: "Nồi này nhìn cưng ghê ha!" },
    { start: 4, end: 9, visual: "pot on table", action: "leave the pot stationary", camera: "locked camera", dialogue: "Xửng hấp nhìn xinh nè!" },
  ],
  seenInImages: ["nồi"],
  hookCandidates: fiveHooks(),
}, products.pot, []);
check("repetitive reactions warn", staticAndRepetitive.some((note) => note.item === "Lời thoại"));
check("repeated static shots warn", staticAndRepetitive.some((note) => note.item === "Chuyển động"));
const packing = reviewPack(
  {
    productName: products.beyou.title,
    format: "hybrid",
    hook: "Mang quà đi đám hỏi, để bao tiền mừng chung túi vầy nè.",
    scenes: [{ start: 0, end: 4, visual: "bao đỏ", dialogue: "Mang quà đi đám hỏi, để bao tiền mừng chung túi vầy nè." }],
    seenInImages: ["bao đỏ"],
    hookCandidates: fiveHooks(),
  },
  products.beyou,
  []
);
check("a packing hook does not sell", packing.some((note) => note.item === "Hook" && note.note.includes("thao tác")));
const mixed = reviewMasterPrompt("### 1. PRODUCT IDENTITY LOCK\nShot: màu đỏ nổi bật với họa tiết vàng.\nDialogue: Trời ơi, bao lì xì nhìn sang dữ vậy!");
check("Vietnamese stage directions are flagged", mixed.some((note) => note.item === "Ngôn ngữ"));
const spokenOnly = reviewMasterPrompt("### 1. PRODUCT IDENTITY LOCK\nShot: red envelope with a gold print.\nDialogue: Trời ơi, bao lì xì nhìn sang dữ vậy!");
check("Vietnamese dialogue is allowed", !spokenOnly.some((note) => note.item === "Ngôn ngữ"));

const teardown = reviewPack(
  {
    productName: products.pot.title,
    format: "pov",
    hook: "Nồi này vừa nấu vừa hấp, tiện quá trời.",
    voiceScript: "Để lên bàn là nấu được.",
    scenes: [{ start: 4, end: 9, visual: "tháo nắp rồi lắp lại xửng", dialogue: "Xem giỏ nha." }],
    seenInImages: ["xửng"],
    hookCandidates: fiveHooks(),
    concept: "Tháo nắp, tháo xửng rồi lắp lại",
  },
  products.pot,
  []
);
check("teardown concept warns", teardown.some((note) => note.item === "Concept"));

const softPrompt = renderMasterPrompt(
  {
    productName: products.pot.title,
    format: "pov",
    usesPresenter: false,
    sellingPoint: "Vừa nấu lẩu vừa hấp",
    scenes: [{ start: 0, end: 4, visual: "nồi", dialogue: "Tiện quá trời." }],
    hook: "Tiện quá trời",
    concept: "Chuẩn bị bữa lẩu tại nhà",
  },
  { duration: 30, priceSpeak: "soft", characterLock: "FACELOCK_UNIQUE_TOKEN" }
);
check("master prompt opens with the duration and keeps 8 sections", softPrompt.startsWith("Create one complete 30-second") && softPrompt.includes("in a single generation.") && [1, 2, 3, 4, 5, 6, 7, 8].every((n) => softPrompt.includes(`### ${n}.`)));
const shortPrompt = renderMasterPrompt({
  productName: "Bao lì xì",
  format: "hybrid",
  duration: 15,
  pace: "fast",
  scenes: [
    { start: 0, end: 4, visual: "envelopes on a table", dialogue: "Mẫu lì xì này xinh nè." },
    { start: 4, end: 10, visual: "close-up of the print", dialogue: "Họa tiết nổi rõ trên nền đỏ." },
    { start: 10, end: 15, visual: "full set", dialogue: "Xem đúng mẫu trong giỏ nha." },
  ],
}, { duration: 15, continuityLock: true });
check("a 15-second choice renders one 15-second prompt", shortPrompt.startsWith("Create one complete 15-second") && shortPrompt.includes("in a single generation.") && shortPrompt.includes("edited 15-second vertical") && (shortPrompt.match(/^\*\*\d+–\d+ seconds —/gm) || []).length === 3);
check("prompt stays one video without a continuity add-on", !shortPrompt.includes("CONTINUITY:") && !shortPrompt.includes("connected clips"));
check("short timeline is continuous", !reviewPack({ productName: "Bao lì xì", duration: 15, format: "hybrid", scenes: [{ start: 0, end: 4 }, { start: 4, end: 10 }, { start: 10, end: 15 }] }, { title: "Bao lì xì" }, []).some((note) => note.item === "Timeline"));
check("soft master prompt does not attach a face", !softPrompt.includes("FACELOCK_UNIQUE_TOKEN"));
check("master prompt has no fixed 15 percent price ceiling", !softPrompt.includes("15 percent"));
check("voice script is not copied into the audio section", !softPrompt.includes("Voice script:"));
check("pot prompt does not keep the product id", !softPrompt.includes(products.pot.productId));

const long = reviewPack(
  {
    productName: products.knife.title,
    format: "product",
    hook: "Kệ dao",
    scenes: [
      {
        start: 0,
        end: 2,
        visual: "kệ",
        dialogue: "Câu này dài hơn hai giây rất nhiều vì mình nhồi chữ vào một cảnh ngắn.",
      },
    ],
    seenInImages: ["kệ"],
    voiceScript: "",
  },
  products.knife,
  []
);
check("long line for a short scene warns", long.some((note) => note.item === "Thời lượng"));

const repeat = findRepeats(
  {
    hook: "Dao để lộn xộn trên bàn bếp",
    concept: "Một góc bếp khác",
    voiceScript: "Câu thoại mới hoàn toàn về cách treo.",
    scenes: [{ dialogue: "Xem giỏ bên dưới nha." }],
    environment: "bếp sáng buổi sớm",
    cameraNotes: "cận tay mở ngăn",
    caption: "Kệ dao gọn",
  },
  [
    {
      productId: products.knife.productId,
      variantId: "old-knife",
      hook: "Dao để lộn xộn trên bàn bếp",
      concept: "Concept sân thượng hoàn toàn khác",
      dialogue: "Thoại khác về nồi lẩu điện và xửng hấp.",
      environment: "sân thượng",
      camera: "toàn cảnh",
      caption: "nồi lẩu",
      cta: "Mua ngay hôm nay kẻo hết.",
    },
  ]
);
check("same hook is flagged", repeat.some((line) => line.includes("hook")));

const grokText = buildGrokChatText({
  masterPrompt: rendered.pot,
  pack: { format: "pov", usesPresenter: false, voiceScript: "Nồi này có xửng.", caption: "Nồi bí ngô", hashtags: ["#noilau"] },
  caption: "Nồi bí ngô",
  imageCount: 6,
  characterCount: 0,
});
check("grok chat is the master prompt once", grokText === rendered.pot.trim());
check("grok chat leaves the caption out", !grokText.includes("Caption để đăng"));
check("faceless prompt forbids a face", grokText.includes("Do not generate a spokesperson face"));
check("faceless prompt does not attach the character", grokAttachCharacter({ format: "pov", usesPresenter: false, masterPrompt: rendered.pot }) === false);
const withPerson = ensureOnCameraCharacter(rendered.pot);
check(
  "a saved character replaces the faceless lock before Grok",
  withPerson.includes("Use the uploaded female character reference.") &&
    !/Do not generate a spokesperson face|Do not attach a character photo/i.test(withPerson)
);
check("Grok attaches the character after that correction", grokAttachCharacter({ format: "hybrid", masterPrompt: withPerson }) === true);
check("an empty Grok link keeps the current chat", grokChatUrl("  ") === "");
check(
  "a grok bot link is accepted",
  grokChatUrl("https://grok.com/bot/1e056453-a893-452c-a7d6-e93f5b10b2e3") === "https://grok.com/bot/1e056453-a893-452c-a7d6-e93f5b10b2e3"
);
check("a non-grok link is ignored", grokChatUrl("https://example.com/bot/1") === "");
check("a Grok Project opens without its old chat", grokFreshChatUrl("https://grok.com/project/abc?chat=old-product") === "https://grok.com/project/abc");
check("a Grok bot link still opens the bot", grokFreshChatUrl("https://grok.com/bot/abc") === "https://grok.com/bot/abc");
check("presenter prompt attaches the character", grokAttachCharacter({ format: "presenter", usesPresenter: true, masterPrompt: "Use the uploaded character reference." }) === true);
const grokPovFace = buildGrokChatText({
  masterPrompt: rendered.pot,
  pack: { format: "pov", usesPresenter: false },
  imageCount: 6,
  characterCount: 2,
});
check("faceless grok chat does not call the last image a character", !grokPovFace.includes("ảnh cuối là nhân vật"));
const hybridPrompt = renderMasterPrompt(
  {
    productName: products.pot.title,
    format: "hybrid",
    scenes: [{ start: 0, end: 30, visual: "nồi trên bàn", dialogue: "Một chiếc nồi vừa nấu vừa hấp luôn nè.", objective: "hook", action: "đặt nồi xuống", camera: "three-quarter" }],
    hook: "Một chiếc nồi vừa nấu vừa hấp luôn nè",
    concept: "Bữa lẩu tại nhà",
  },
  { duration: 30, priceSpeak: "faithful" }
);
check("hybrid prompt uses the shared character block", hybridPrompt.includes("Use the uploaded female character reference.") && hybridPrompt.includes("without claiming personal experience") && !hybridPrompt.includes("20 to 30 percent"));
check("30-second prompt is one generation", hybridPrompt.includes("in a single generation.") && !hybridPrompt.includes("connected clips"));
const clipNotes = renderMasterPrompt(
  {
    productName: products.pot.title,
    format: "hybrid",
    cameraNotes: "Generate two connected clips at 0-12s and 12-25s. Assemble them after the platform duration limit. Use a close three-quarter shot.",
    scenes: [{ start: 0, end: 30, visual: "pot", dialogue: "Nồi này tiện nè." }],
  },
  { duration: 30 }
);
check("camera section stays shared and ignores clip notes", !clipNotes.includes("connected clips") && !clipNotes.includes("platform duration") && clipNotes.includes("Avoid repetitive zooming, excessive cinematic effects, static slideshows and unnatural transitions."));
check("hybrid prompt does not forbid a face", !hybridPrompt.includes("Do not generate a spokesperson face"));
function audioBlock(prompt) {
  const start = prompt.indexOf("### 7. AUDIO\n");
  const end = prompt.indexOf("\n### 8. CONTENT COMPLIANCE");
  return prompt.slice(start, end);
}
const hybridAudio = audioBlock(hybridPrompt);
check("audio keeps the soft close voice", hybridAudio.includes("One soft, warm Vietnamese woman, close to the mic.") && hybridAudio.includes("Keep this same voice the whole video."));
check("hybrid audio uses presenter lip-sync and product voiceover", hybridAudio.includes("Use natural lip synchronization during presenter scenes and voiceover during product close-ups."));
check("audio prohibitions stay on separate lines", hybridAudio.includes("No background music.\nNo additional dialogue.\nNo exaggerated sound effects."));
check("audio template is not rewritten as a voice lock", !hybridAudio.includes("Voice Lock") && !hybridAudio.includes("No generated subtitles"));
check("faceless audio is voice-over only", audioBlock(softPrompt).includes("Use voice-over only. No lip synchronization.") && !audioBlock(softPrompt).includes("during presenter scenes"));
const kitchenPrompt = renderMasterPrompt(
  {
    productName: products.pot.title,
    format: "presenter",
    environment: "A bright home kitchen beside the stove.",
    scenes: [{ start: 0, end: 30, visual: "pot on the table", dialogue: "Nồi này nấu lẩu tiện lắm.", objective: "show", action: "place the pot", camera: "three-quarter" }],
  },
  { duration: 30 }
);
check("audio reads the timeline and keeps narration flowing", audioBlock(kitchenPrompt).includes("Speak the exact Vietnamese dialogue specified in the video timeline.") && audioBlock(kitchenPrompt).includes("Let narration flow naturally across visual scenes and camera cuts, maintaining rich and nearly continuous dialogue throughout the entire video."));
check("kitchen ambient follows the place", audioBlock(kitchenPrompt).includes("Use subtle realistic kitchen ambient sounds."));
check("presenter audio keeps lip-sync for on-camera lines", audioBlock(kitchenPrompt).includes("Use natural lip synchronization during presenter scenes and voiceover during product close-ups."));
const v5Prompt = renderMasterPrompt({
  productName: "ENODA trash bin",
  format: "hybrid",
  outfit: "a casual white T-shirt and blue jeans",
  physicalRules: ["The bin stays on the floor.", "FORBIDDEN: Foot pedal operation."],
  scenes: [{ start: 0, end: 4, beat: "Attention-grabbing hook", visual: "She turns toward the cream bin.", dialogue: "Thùng rác gì mà dễ thương dữ vậy nè!", spoken: "dialogue" }],
});
check("timeline uses the v5 beat and spoken line", v5Prompt.includes("**0–4 seconds — Attention-grabbing hook**") && v5Prompt.includes("Vietnamese dialogue:\n\n\"Thùng rác gì mà dễ thương dữ vậy nè!\""));
check("physical lock keeps a forbidden list", v5Prompt.includes("STRICTLY FORBIDDEN:") && v5Prompt.includes("- Foot pedal operation."));
check("prompt ends with the v5 delivery line", v5Prompt.trimEnd().endsWith("realistic physical behavior."));
check("saved character prose replaces the short fallback", v5Prompt.includes("Use the uploaded female character reference.") && v5Prompt.includes("She wears a casual white T-shirt and blue jeans."));
const envelopePrompt = renderMasterPrompt({
  productName: "BEYOU envelopes",
  format: "hybrid",
  environment: "A wooden table with red paper envelopes.",
  scenes: [{ start: 0, end: 4, beat: "Attention-grabbing hook", visual: "A red envelope is raised toward the camera.", dialogue: "Tết này muốn lì xì nhìn sang hơn thì xem mẫu này nè!", spoken: "dialogue" }],
});
check("envelope audio uses paper handling sounds", audioBlock(envelopePrompt).includes("Use subtle realistic paper-handling and indoor ambient sounds."));
check("presenter grok chat stays a single prompt", buildGrokChatText({ masterPrompt: hybridPrompt, caption: "caption riêng" }) === hybridPrompt.trim());

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("all checks passed");
