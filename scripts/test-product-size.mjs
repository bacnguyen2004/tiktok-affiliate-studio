import assert from "node:assert/strict";
import { detectProductSize, spokenSize, mentionsSize, scanSizeText } from "../src/core/product-size.js";
import { buildNarrationRequest, buildNarrationExpandRequest, reviewPack } from "../src/core/content-engine.js";

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };

const P = "₫89.000";
const one = (name = "Mặc định") => [{ name, price: P, priceSource: "sku" }];
const settings = (extra = {}) => ({ format: "hybrid", duration: 30, priceMode: "auto", usePagePrice: true, ...extra });
const devOf = (req) => req.input.find((m) => m.role === "developer").content;
const packetOf = (req) => JSON.parse(req.input[1].content[0].text);
const build = (product, extra = {}) => buildNarrationRequest({ product, settings: settings(extra), images: [] });

// --- Knife rack: 40cm from title, description, specs, selected SKU ---
const rackTitle = { title: "Giá Đựng Dao Thớt Inox 304 Gắn Tường 40cm Có Khay Hứng Nước", priceDisplay: P, skus: one() };
let s = detectProductSize(rackTitle);
eq(s?.label, "40cm", "title 40cm"); eq(s?.source, "title", "title source"); eq(spokenSize(s), "bốn mươi phân", "spoken 40cm");

s = detectProductSize({ title: "Giá đựng dao thớt gắn tường", descriptionRaw: "Giá đựng dao inox. Kích thước: 40cm. Có khay hứng nước.", skus: one() });
eq(s?.label, "40cm", "description 40cm"); eq(s?.source, "description", "description source");

s = detectProductSize({ title: "Giá đựng dao thớt", specs: "Kích thước: 30x20cm\nChất liệu: Inox", skus: one() });
eq(s?.label, "30x20cm", "specs 30x20cm"); eq(s?.source, "specs", "specs source");
eq(spokenSize(s), "ba mươi nhân hai mươi phân", "spoken 30x20");

s = detectProductSize({ title: "Giá đựng dao thớt", descriptionRaw: "Kích thước 30 x 20 x 15 cm", skus: one() });
eq(s?.label, "30x20x15cm", "3D dims");

const rackSku = { title: "Giá đựng dao thớt gắn tường", priceDisplay: P, skus: [{ name: "Inox 40cm", price: P, priceSource: "sku" }, { name: "Inox 50cm", price: "₫99.000", priceSource: "sku" }] };
s = detectProductSize(rackSku, { skuIndex: 1 });
eq(s?.label, "50cm", "selected SKU wins"); eq(s?.source, "sku", "sku source");
s = detectProductSize(rackSku, { skuName: "Inox 40cm" });
eq(s?.label, "40cm", "selected SKU by name");

// --- Multi-size SKUs ---
const multi = { title: "Giá đựng dao dán tường", priceDisplay: P, skus: ["30cm", "40cm", "50cm"].map((n) => ({ name: n, price: P, priceSource: "sku" })) };
s = detectProductSize(multi);
eq(s?.kind, "range", "multi SKU none picked -> range"); eq(s?.label, "30cm, 40cm, 50cm", "range lists SKU sizes");
eq(spokenSize(s), "từ ba mươi phân tới năm mươi phân", "spoken range");
s = detectProductSize(multi, { skuIndex: 1 });
eq(s?.kind, "single", "picked SKU -> single"); eq(s?.label, "40cm", "picked 40cm");
// Title names one size but SKUs differ and none picked: do not claim only the title size.
s = detectProductSize({ ...multi, title: "Giá đựng dao dán tường 40cm" });
eq(s?.kind, "range", "SKU sizes beat a single title size when none picked");
// Color-only selected SKU falls through to the title.
s = detectProductSize({ title: "Giá đựng dao 40cm", skus: [{ name: "Đen", price: P }, { name: "Trắng", price: P }] }, { skuIndex: 0 });
eq(s?.label, "40cm", "color SKU -> title size");

// --- Capacity ---
s = detectProductSize({ title: "Nồi điện đa năng Gaabor 1,3L chống dính" });
eq(s?.family, "cap", "1,3L capacity"); eq(spokenSize(s), "một phẩy ba lít", "spoken 1.3L");
s = detectProductSize({ title: "Bình giữ nhiệt 500ml inox" });
eq(s?.label, "500ml", "500ml");
s = detectProductSize({ title: "Nồi Lẩu Điện Đa Năng Hình Bí Ngô 2.5L Chống Dính", specs: "Dung tích: 2.5L · Công suất: 800W" });
eq(s?.label, "2.5L", "2.5L"); eq(spokenSize(s), "hai lít rưỡi", "spoken 2.5L");

// --- Other formats ---
eq(detectProductSize({ title: "Chảo chống dính phi 24cm" })?.label, "đường kính 24cm", "phi 24cm");
eq(detectProductSize({ title: "Thảm lau chân 1.2m" })?.label, "1.2m", "1.2m");
eq(detectProductSize({ title: "Ga giường cotton 1m6x2m" })?.label, "1m6x2m", "bedding 1m6x2m");
eq(spokenSize(detectProductSize({ title: "Ga giường cotton 1m6x2m" })), "một mét sáu nhân hai mét", "spoken bedding");
eq(detectProductSize({ title: "Kệ nhà tắm 500mm" })?.label, "500mm", "500mm");
eq(detectProductSize({ title: "Kệ treo tường dài 40cm rộng 15cm" })?.kind, "single", "two axes = one size");
eq(detectProductSize({ title: "Áo thun cotton", skus: [{ name: "Đen / Size L", price: P }, { name: "Đen / Size M", price: P }] }, { skuIndex: 0 })?.label, "size L", "apparel size on selected SKU");

// --- Non-dimension specs ignored ---
for (const title of [
  "Đèn pin sạc 1500W siêu sáng",
  "Ấm siêu tốc 220V",
  "Quạt mini 50Hz",
  "[Combo 2 Cái] Đèn Lồng Điện Xoay 360 Độ Trang Trí Lễ Tết",
  "Sạc dự phòng 10000mAh",
  "Nồi chiên không dầu giá 65k",
  "Kệ bếp ₫370.500",
  "Khăn tắm cotton mềm mại combo 2 cái",
  "Bộ 3 hộp đựng thực phẩm",
]) eq(detectProductSize({ title }), null, "not a size: " + title);
eq(detectProductSize({ title: "Khăn tắm", specs: "Trọng lượng: 300g · Công suất: 1500W" }), null, "weight/power specs ignored");

// --- Writer instructions + packet ---
let req = build(rackTitle);
let dev = devOf(req);
ok(/KÍCH THƯỚC — BẮT BUỘC/.test(dev), "developer instructions carry required size rule");
ok(dev.includes("40cm") && dev.includes("bốn mươi phân"), "rule names the verified size");
ok(/HOOK GIÁ — BẮT BUỘC/.test(dev), "price hook rule still present");
ok(dev.indexOf("HOOK GIÁ — BẮT BUỘC") < dev.indexOf("KÍCH THƯỚC — BẮT BUỘC"), "size rule follows price hook");
let pk = packetOf(req);
eq(pk.product.size?.verified, true, "packet size verified"); eq(pk.product.size?.label, "40cm", "packet size label");
let ex = buildNarrationExpandRequest({ writer: req, shortScripts: {} });
ok(/KÍCH THƯỚC — BẮT BUỘC/.test(devOf(ex)) && devOf(ex).includes("40cm"), "expand request carries size rule");
ok(/HOOK GIÁ — BẮT BUỘC/.test(devOf(ex)), "expand keeps price hook");

req = build(multi);
dev = devOf(req);
ok(/KÍCH THƯỚC — BẮT BUỘC/.test(dev) && /KHÔNG nói như thể chỉ có một kích cỡ/.test(dev), "range rule in instructions");
eq(packetOf(req).product.size?.kind, "range", "packet range");

req = build({ title: "[Combo 2 Cái] Đèn Lồng Điện Xoay 360 Độ Trang Trí Lễ Tết", priceDisplay: "₫370.500", skus: one() });
dev = devOf(req);
ok(!/KÍCH THƯỚC — BẮT BUỘC/.test(dev), "no required size when listing has none");
ok(/KHÔNG tự bịa hay đoán kích thước/.test(dev), "forbid inventing size");
ok(/LƯU Ý SỐ LƯỢNG: giá này là của combo 2 cái/.test(dev), "combo rule preserved");
eq(packetOf(req).product.size?.verified, false, "packet says no verified size");
ex = buildNarrationExpandRequest({ writer: req, shortScripts: {} });
ok(/KHÔNG tự bịa hay đoán kích thước/.test(devOf(ex)), "expand forbids inventing size");

// selected SKU through settings.skuIndex
req = buildNarrationRequest({ product: { ...multi, priceDisplay: P }, settings: { duration: 30, priceMode: "auto", skuIndex: 2 }, images: [] });
eq(packetOf(req).product.size?.label, "50cm", "settings skuIndex selects size");

// --- Review ---
const packOf = (dialogue, extra = {}) => ({
  scenes: [{ start: 0, end: 15, dialogue }],
  voiceScript: dialogue, requestedDuration: 30, usePagePrice: true, ...extra,
});
const sizeNotes = (pack, product) => reviewPack(pack, product, []).filter((n) => n.item === "Kích thước");
const missing = "Giá chưa tới chín mươi ngàn mà có giá đựng dao inox gắn tường gọn lắm. Để dao thớt khô ráo mà bếp nhìn gọn hẳn. Bấm giỏ hàng góc trái nha.";
let notes = sizeNotes(packOf(missing), rackTitle);
eq(notes.length, 1, "review warns when size missing");
eq(notes[0].status, "warn", "size note is a warning, not a fail");
ok(/40cm/.test(notes[0].note) && /thiếu kích thước/.test(notes[0].note), "warning names the size and the violation");
for (const said of [
  "Giá chưa tới chín mươi ngàn mà có giá đựng dao inox gắn tường gọn lắm. Bản dài bốn mươi phân để bếp gọn hẳn. Bấm giỏ hàng góc trái nha.",
  "Giá chưa tới chín mươi ngàn mà có giá đựng dao inox gắn tường gọn lắm. Bản 40cm để bếp gọn hẳn. Bấm giỏ hàng góc trái nha.",
  "Giá chưa tới chín mươi ngàn mà có giá đựng dao inox gắn tường gọn lắm. Bản dài 40 cm để bếp gọn hẳn. Bấm giỏ hàng góc trái nha.",
]) eq(sizeNotes(packOf(said), rackTitle).length, 0, "quiet when size spoken: " + said);
eq(sizeNotes(packOf("Giá chưa tới hai trăm hai mươi ngàn mà có nồi điện Gaabor xinh lắm. Lòng nồi một phẩy ba lít nấu vừa hai người. Bấm giỏ hàng góc trái nha."), { title: "Nồi điện đa năng Gaabor 1,3L" }).length, 0, "quiet for spoken capacity");
eq(sizeNotes(packOf("Nồi lẩu này chưa tới hai trăm ngàn á. Lòng nồi hai lít rưỡi nấu lẩu thoải mái. Bấm giỏ hàng góc trái nha."), { title: "Nồi lẩu điện 2.5L" }).length, 0, "quiet for hai lít rưỡi");
eq(sizeNotes(packOf("Tấm ga này chưa tới ba trăm ngàn á. Cỡ một mét sáu nhân hai mét trải vừa giường. Bấm giỏ hàng góc trái nha."), { title: "Ga giường 1m6x2m" }).length, 0, "quiet for bedding size");
eq(sizeNotes(packOf(missing), { title: "Khăn tắm cotton mềm mại", priceDisplay: P, skus: one() }).length, 0, "quiet when listing has no size");
eq(sizeNotes(packOf("Giá chưa tới chín mươi ngàn mà có giá đựng dao gọn lắm. Có đủ bản từ ba mươi tới năm mươi phân tha hồ chọn. Bấm giỏ hàng góc trái nha."), multi).length, 0, "quiet when range spoken");
eq(sizeNotes(packOf(missing), multi).length, 1, "warn when range listing size missing");
ok(!reviewPack(packOf(missing), rackTitle, []).some((n) => n.item === "Kích thước" && n.status === "fail"), "size never fails review");

// --- mentionsSize basics ---
for (const t of ["bốn mươi phân", "hai lít rưỡi", "ba mươi xăng", "một mét hai", "ngang ba mươi cao hai mươi phân", "size L", "500ml"]) ok(mentionsSize(t), "mentions size: " + t);
for (const t of ["giá gần bốn trăm á", "combo 2 cái", "xoay 360 độ", "chưa tới hai trăm hai mươi ngàn", "cả combo hai cái"]) ok(!mentionsSize(t), "not a size mention: " + t);
ok(scanSizeText("1500W 220V 360 độ 10000mAh").length === 0, "scan ignores electrical specs");

console.log("Product size rule passed: " + checks + " checks");
