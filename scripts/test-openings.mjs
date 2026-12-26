import assert from "node:assert/strict";
import { openingFeedback, swapOpening } from "../src/core/sales-voice.js";
import { buildNarrationRequest, prepareNarration, buildDirectorRequest } from "../src/core/content-engine.js";

const product = {
  title:"Chảo Redchef chống dính gốm đá, dùng được trên mọi loại bếp",
  priceDisplay:"₫207.190",
  skus:["Trắng 20cm","Đen 20cm","Trắng 28cm"].map((name,i)=>({ name, priceSource:"sku", price:i===2?"₫349.900":"₫207.190" })),
  descriptionRaw:"Thiết kế thân cao\nMẫu 28cm có kèm nắp\nDễ vệ sinh bằng khăn ẩm\nDùng được trên bếp từ",
};
const settings = { duration:30, usePagePrice:true, priceMode:"soft_price" };
const context = {product, settings};
const data = ctx => JSON.parse(buildNarrationRequest(ctx).input[1].content[0].text);
assert.doesNotMatch(JSON.stringify(data(context).product.points), /thân cao|kèm nắp/);
assert.match(JSON.stringify(data(context).product.points),/vệ sinh/);
const selected = {product,settings:{...settings,usePagePrice:false,skuIndex:2}};
assert.match(JSON.stringify(data(selected).product.points),/kèm nắp/);
const colors = { ...product, skus: [{name:"Đen 28cm"},{name:"Trắng 28cm"}] };
assert.match(JSON.stringify(data({product:colors,settings}).product.points),/kèm nắp/);

const oldDirect = "Chảo Redchef này có thân cao, chiên xào hay ninh sốt đều tiện nè.";
const oldBenefit = "Nấu xong đỡ mất công cọ chảo, cái đó mới tiện khi mình nấu cơm mỗi ngày nè.";
const oldValue = "Một cái chảo mà sáng đun sữa, trưa nấu mì, chiều ninh sốt cũng được, tiện nhất là khỏi lấy thêm nồi cho mấy món đó.";
const repeat = "Lúc đảo rau, thành chảo cao giúp đồ ăn đỡ văng ra ngoài.";
assert.match(openingFeedback(oldDirect+" "+repeat).notes.join(" "),/Câu hai lặp/);
assert.match(openingFeedback(oldBenefit).notes.join(" "),/lời đệm/);
assert.match(openingFeedback(oldValue).notes.join(" "),/liệt kê/);
assert.match(openingFeedback("Ngại nhất là chiên cá xong còn phải kỳ cọ cái chảo. Lòng phủ gốm đá.").notes.join(" "),/tình huống/);
// Price hook restored: auto with a verified price opens with the price in sentence 1.
assert.equal(data(context).priceHookRequired, true);
assert.equal(data(context).price.spokenPhrase, "chưa tới hai trăm mười ngàn");
assert.equal(data({...context, settings:{...settings, priceMode:"no_price"}}).price.spokenPhrase, "");
assert.ok(data(selected).price.spokenPhrase);
assert.equal(data(selected).priceHookRequired, true);
assert.match(data(context).opening, /cụm giá được phép vào câu đầu/);
assert.equal(data(context).openingMode, "auto");
assert.match(data(context).price.rule, /HOOK GIÁ|Câu đầu chứa đúng/);
assert.doesNotMatch(data(context).price.rule, /Không mở video bằng cụm giá/);
assert.doesNotMatch(JSON.stringify(data(context).opening), /nỗi ngại|8–15 tiếng|Cái hay là/);
const first = "Chiên trứng thì lẹ, cọ chảo mới lâu!";
const body = "Lòng chảo Redchef phủ gốm đá chống dính. Nấu xong đợi chảo nguội, dùng khăn ẩm lau phần dầu còn sót. Xem chảo trong giỏ nha.";
const other = "Cái chảo màu kem này xài được cả bếp từ nè!";
// Swap/alternate tests use benefit + no price so ranking does not force a soft-price open.
const swapCtx = { product, settings: { ...settings, priceMode: "no_price", hook: "benefit" } };
const raw = (original, replacement, extra={}) => JSON.stringify({
  buyerNeed:"Nấu nhanh", sellingPoint:"Lau chùi", scripts:{benefit:original+" "+body, ...extra}, alternateOpenings:{benefit:replacement},
});
const pack = prepareNarration(raw(oldBenefit, first),swapCtx);
assert.equal(pack.voiceScript, first+" "+body);
assert.deepEqual(pack.openingOptions.benefit,[first,oldBenefit]);
const packet = JSON.parse(buildDirectorRequest(swapCtx,pack).input[1].content[0].text);
assert.equal(packet.lockedLines.map(s=>s.dialogue).join(" "),first+" "+body);
assert.doesNotMatch(JSON.stringify(packet),/cái đó mới tiện|alternateOpenings/);
assert.equal(swapOpening(first+"\n  "+body,other),other+"\n  "+body);
assert.equal(swapOpening("Chưa viết xong",other),"Chưa viết xong");
assert.equal(prepareNarration(raw(oldBenefit, first),swapCtx,"benefit").voiceScript, oldBenefit+" "+body);
const withPrice = {...context, settings:{...settings,usePagePrice:false,skuIndex:0,hook:"price"}};
// Bad alternates are checked under price-open so missing/wrong price and question opens stay rejected.
for (const bad of ["Nồi này giảm giá sốc đó nha!", "Chốt đơn ngay đi bà!", "Mở mới. Tự thêm câu nữa!", "Chảo chống dính giá nhiêu vậy?", ""]) {
  const rejected = prepareNarration(raw(first,bad), withPrice);
  assert.equal(rejected.voiceScript,first+" "+body);
  assert.equal(rejected.openingOptions,undefined);
}
const priced = "Chảo gốm đá Redchef chưa tới hai trăm mười ngàn nè!";
assert.equal(prepareNarration(raw(first,priced),withPrice).hook,priced);
assert.equal(prepareNarration(raw(priced,first),withPrice).openingOptions,undefined);
assert.equal(prepareNarration(raw(first,"Giá chỉ ba ngàn đồng thôi!"),withPrice).openingOptions,undefined);
const q = "Ngán nhất khúc rửa chảo sau khi chiên trứng hả bà?";
assert.equal(prepareNarration(raw(first,q),{product,settings:{...settings,hook:"question",priceMode:"no_price"}}).hook,q);
const options = {direct:oldDirect+" "+repeat+" Xem chảo trong giỏ nha.",conversation:oldValue+" Xem trong giỏ nha."};
assert.equal(prepareNarration(raw(oldBenefit, first, options), swapCtx).voiceChoice,"benefit");
console.log("Opening quality, paired replacement, safety, explicit choices and locked speech passed.");
