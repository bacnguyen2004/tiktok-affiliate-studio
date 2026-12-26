// Price hook restored: sentence 1 opens with the verified price (single item and combo), once, never repeated at the end.
import assert from "node:assert/strict";
import {
  buildNarrationRequest, buildNarrationExpandRequest, prepareNarration, assembleLocalPack, reviewPack,
} from "../src/core/content-engine.js";
import { writerInstructions } from "../src/core/sales-voice.js";

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const packet = (req) => JSON.parse(req.input[1].content[0].text);
const dev = (req) => req.input.find((m) => m.role === "developer").content;

const lantern = {
  title: "[Combo 2 Cái] Đèn Lồng Điện Xoay 360 Độ Trang Trí Lễ Tết",
  descriptionRaw: "Đèn lồng điện xoay 360 độ, đổi nhiều màu, trang trí lễ tết.",
  priceDisplay: "₫370.500",
};
const flashlight = {
  title: "Đèn pin cầm tay siêu sáng có đèn hông",
  descriptionRaw: "Đèn pin cầm tay, đèn chính chiếu xa, đèn hông chiếu rộng, có báo pin.",
  priceDisplay: "₫65.000",
};

// 1. Default "Tự chọn" + verified price => price hook in sentence 1, for 15s and 30s, write and expand.
for (const product of [flashlight, lantern]) {
  for (const duration of [15, 30]) {
    for (const priceMode of ["auto", "soft_price"]) {
      const settings = { duration, priceMode, usePagePrice: true, hook: "auto" };
      const req = buildNarrationRequest({ product, settings, history: [] });
      const p = packet(req);
      const tag = product === lantern ? "combo" : "single";
      ok(p.priceHookRequired === true, tag + " auto priceHookRequired " + duration + " " + priceMode);
      ok(/cụm giá được phép vào câu đầu/.test(p.opening), tag + " opening asks price in sentence 1");
      ok(/HOOK GIÁ/.test(p.price.rule), tag + " price.rule is a price hook rule");
      ok(!/cuối phần giữa hoặc trước câu mời giỏ|nếu không thì nhắc sau|đừng mở bằng giá/.test(p.price.rule), tag + " price.rule no longer puts price late");
      const d = dev(req);
      const hookBlock = d.slice(d.indexOf("HOOK GIÁ — BẮT BUỘC")).split("\n\n")[0];
      ok(/HOOK GIÁ — BẮT BUỘC/.test(d) && /CÂU ĐẦU TIÊN/.test(d), tag + " developer instructions carry the price hook");
      ok(/KHÔNG nhắc lại giá ở cuối bài/.test(d), tag + " developer instructions forbid repeating the price at the end");
      const line = p.variety.priceLine;
      ok(line && d.includes("«" + line + "»"), tag + " developer hook names the chosen spoken price");
      if (product === lantern) {
        ok(/combo 2 cái/.test(hookBlock), "combo quantity required inside the price hook");
        ok(/combo 2 cái/.test(p.price.comboRule || ""), "combo rule kept in packet");
      } else {
        ok(!/combo/.test(hookBlock), "single item hook does not invent a combo");
      }
      const ex = buildNarrationExpandRequest({ writer: req, shortScripts: {} });
      ok(/HOOK GIÁ — BẮT BUỘC/.test(dev(ex)), tag + " expand request keeps the price hook");
      if (product === lantern) ok(/LƯU Ý SỐ LƯỢNG/.test(dev(ex)), "expand keeps combo rule");
    }
  }
}

// Varied price phrasing is kept (rotation across molds), not locked to "tầm … thôi á".
{
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const p = packet(buildNarrationRequest({ product: flashlight, settings: { duration: 30, priceMode: "auto", usePagePrice: true }, history: [] }));
    seen.add(p.variety.priceLine.replace(/\s*(một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|trăm|mươi|lăm|ngàn|rưỡi|mấy|xíu|chút)+\s*/g, " ").trim());
  }
  ok(seen.size >= 3, "spoken price molds still vary: " + [...seen].join(" | "));
}

// "Nhấn giá" also gets the hook in developer instructions and no late-price wording.
{
  const req = buildNarrationRequest({ product: lantern, settings: { duration: 30, priceMode: "auto", usePagePrice: true, hook: "price" }, history: [] });
  ok(packet(req).priceHookRequired === true && /HOOK GIÁ — BẮT BUỘC/.test(dev(req)), "Nhấn giá keeps price hook");
  ok(!/cuối phần giữa hoặc trước câu mời giỏ/.test(packet(req).price.rule), "Nhấn giá no longer told to put price late");
}

// 2. Fallback: no price / price disabled / unverified => normal hook, no price hook, no invented price.
for (const [label, product, settings] of [
  ["no_price", flashlight, { duration: 30, priceMode: "no_price", usePagePrice: true, hook: "auto" }],
  ["placeholder price", { ...flashlight, priceDisplay: "₫1" }, { duration: 30, priceMode: "auto", usePagePrice: true, hook: "auto" }],
  ["missing price", { ...flashlight, priceDisplay: "" }, { duration: 30, priceMode: "auto", usePagePrice: true, hook: "auto" }],
]) {
  const req = buildNarrationRequest({ product, settings, history: [] });
  const p = packet(req);
  ok(p.priceHookRequired === false, label + ": no price hook");
  ok(!/HOOK GIÁ/.test(dev(req)), label + ": developer instructions have no price hook");
  ok(!/HOOK GIÁ/.test(p.price.rule), label + ": price rule has no price hook");
}
// Explicit "Hỏi đáp" / "Lợi ích" keep their own opening.
for (const hook of ["question", "benefit"]) {
  const req = buildNarrationRequest({ product: flashlight, settings: { duration: 30, priceMode: "auto", usePagePrice: true, hook }, history: [] });
  ok(packet(req).priceHookRequired === false && !/HOOK GIÁ — BẮT BUỘC/.test(dev(req)), hook + " keeps chosen opening");
}
ok(/không nhắc lại giá ở cuối bài/.test(writerInstructions(30)), "writer rules say price hook, no repeat at end");

// 3. Review: price-hook scripts pass; late price / missing price / missing combo are flagged.
const review = (product, lines, settings = { format: "hybrid", duration: 30, priceMode: "auto", usePagePrice: true, hook: "auto" }) => {
  const ctx = { product, settings, character: { images: ["face"] }, images: [{ dataUrl: "x" }] };
  const raw = JSON.stringify({
    scripts: { direct: lines.join(" ") }, buyerNeed: "Dùng hằng ngày", sellingPoint: "Tiện",
    sceneGoals: lines.map((l) => ({ phrase: l.split(" ").slice(0, 4).join(" "), visual: "The product is visible.", spoken: "voiceover" })),
    direction: { productLabel: "Món" },
  });
  return reviewPack(assembleLocalPack(prepareNarration(raw, ctx, "direct"), ctx), product, []).map((n) => n.note).join(" | ");
};
const lateHook = /Câu đầu chưa mở bằng giá/;
const repeat = /còn nhắc lại phía sau/;
const noPrice = /Thoại chưa nhắc giá|Thiếu giá/;
const comboMiss = /chưa nhắc số lượng combo/;

const singleHook = [
  "Chưa tới bảy mươi ngàn mà có đèn pin cầm tay vừa soi xa vừa có đèn hông nè anh em!",
  "Mất điện là bật lên, một tay cầm soi, tay kia vẫn rảnh lấy đồ.",
  "Đèn hông bật lên là sáng cả góc phòng luôn.",
  "Nhìn dải báo pin trên thân là biết còn bao nhiêu.",
  "Anh em cần đèn pin để sẵn trong nhà thì bấm giỏ hàng góc trái nha.",
];
const singleLate = [
  "Mất điện mà vừa soi vừa mò đồ vướng tay, anh em có bị vậy không?",
  "Đèn pin này cầm một tay là soi được liền.",
  "Đèn hông bật lên là sáng cả góc phòng luôn.",
  "Nhỏ gọn vậy mà chưa tới bảy mươi ngàn thôi á!",
  "Anh em cần đèn pin để sẵn trong nhà thì bấm giỏ hàng góc trái nha.",
];
const singleNone = singleLate.map((l) => l.replace("Nhỏ gọn vậy mà chưa tới bảy mươi ngàn thôi á!", "Nhỏ gọn bỏ túi mang đi đâu cũng tiện."));
const comboHook = [
  "Cả combo 2 cái đèn lồng tự xoay này mà gần bốn trăm ngàn á các bác!",
  "Bật lên là đèn tự xoay tròn, màu cũng tự đổi luôn.",
  "Treo góc phòng khách là lên không khí Tết liền.",
  "Các bác thích treo Tết thì bấm giỏ hàng góc trái em ghim nha.",
];
const comboNoQty = comboHook.map((l) => l.replace("Cả combo 2 cái đèn lồng", "Cái đèn lồng"));
const comboLate = [
  "Trời ơi, một góc nhà mà lên đèn cái là ra Tết liền các bác!",
  "Đèn tự xoay tròn, màu cũng tự đổi luôn.",
  "Cả combo 2 cái mà giá gần bốn trăm á.",
  "Các bác thích treo Tết thì bấm giỏ hàng góc trái em ghim nha.",
];
const repeated = singleHook.map((l, i) => i === 3 ? "Nhỏ gọn vậy mà chưa tới bảy mươi ngàn thôi á!" : l);

let notes = review(flashlight, singleHook);
ok(!lateHook.test(notes) && !repeat.test(notes), "single price-hook script passes: " + notes);
notes = review(flashlight, singleLate);
ok(lateHook.test(notes), "late price is flagged as missing price hook: " + notes);
notes = review(flashlight, singleNone);
ok(lateHook.test(notes), "missing price is flagged: " + notes);
notes = review(flashlight, repeated);
ok(repeat.test(notes), "price repeated after the hook is flagged: " + notes);
notes = review(lantern, comboHook);
ok(!lateHook.test(notes) && !comboMiss.test(notes) && !repeat.test(notes), "combo price-hook script passes: " + notes);
notes = review(lantern, comboNoQty);
ok(comboMiss.test(notes) && !lateHook.test(notes), "combo hook without quantity is flagged: " + notes);
notes = review(lantern, comboLate);
ok(lateHook.test(notes) && !comboMiss.test(notes), "combo with late price flagged for hook only: " + notes);
notes = review(flashlight, singleNone, { format: "hybrid", duration: 30, priceMode: "no_price", usePagePrice: true, hook: "auto" });
ok(!lateHook.test(notes), "no-price mode does not demand a price hook: " + notes);
notes = review(flashlight, singleLate, { format: "hybrid", duration: 30, priceMode: "auto", usePagePrice: true, hook: "benefit" });
ok(!lateHook.test(notes), "explicit benefit opening does not demand a price hook: " + notes);

console.log("Price hook passed:", checks, "checks");
