import assert from "node:assert/strict";
import {
  buildPhoneMessage,
  captionForPhone,
  classifyIncoming,
  extractTikTokLinks,
  fetchStatusNote,
  helpText,
  linkKey,
  productIdFromUrl,
  statusReport,
  summarizeEnqueue,
} from "../src/core/telegram.js";

const id = "1730110022202853864";
const productUrl = `https://www.tiktok.com/view/product/${id}`;

const fromShare = extractTikTokLinks(`Xem sản phẩm này ${productUrl}. nhé`);
assert.equal(fromShare.length, 1);
assert.equal(fromShare[0].productId, id);
assert.equal(fromShare[0].key, `id:${id}`);

const shortLink = extractTikTokLinks("https://vt.tiktok.com/ZS123abc/");
assert.equal(shortLink.length, 1);
assert.equal(shortLink[0].productId, "");
assert.equal(shortLink[0].key, "url:vt.tiktok.com/zs123abc");

const shop = extractTikTokLinks(`https://shop.tiktok.com/view/product/${id}?region=VN`);
assert.equal(shop[0].productId, id);
assert.equal(linkKey(shop[0].url), linkKey(productUrl));

const bare = extractTikTokLinks(id);
assert.equal(bare[0].url, productUrl);

const query = productIdFromUrl("https://www.tiktok.com/shop?product_id=1730110022202853864");
assert.equal(query, id);

const ignored = extractTikTokLinks("https://example.com/view/product/1730110022202853864 giá 189000");
assert.equal(ignored.length, 0);

const twice = extractTikTokLinks(`${productUrl} ${productUrl}`);
assert.equal(twice.length, 1);

const known = new Set([id]);
assert.equal(classifyIncoming({ url: productUrl, key: `id:${id}`, productId: id }, [], known), "again");
const waiting = [{ id: "d", key: `id:${id}`, productId: id, status: "pending" }];
assert.equal(classifyIncoming({ url: productUrl, key: `id:${id}`, productId: id }, waiting, known), "duplicate_queue");

const pending = [{ id: "a", key: "url:vt.tiktok.com/zs123abc", productId: "", status: "pending" }];
assert.equal(
  classifyIncoming(shortLink[0], pending, new Set()),
  "duplicate_queue"
);

const failed = [{ id: "b", key: `id:${id}`, productId: id, status: "failed" }];
assert.equal(classifyIncoming({ url: productUrl, key: `id:${id}`, productId: id }, failed, new Set()), "retry");

const readyGone = [{ id: "c", key: `id:${id}`, productId: id, status: "ready" }];
assert.equal(classifyIncoming({ url: productUrl, key: `id:${id}`, productId: id }, readyGone, new Set()), "retry");
assert.equal(classifyIncoming({ url: productUrl, key: `id:${id}`, productId: id }, readyGone, known), "again");

const summary = summarizeEnqueue(
  [{ action: "queued" }, { action: "duplicate_queue" }, { action: "retry" }, { action: "again" }],
  4,
  { autoFetch: true, autoProduce: true },
);
assert.match(summary, /Đã xếp 3 link/);
assert.match(summary, /1 sản phẩm đã có/);
assert.match(summary, /Bỏ 1 link trùng/);
assert.match(summary, /4 chờ lấy/);
assert.match(summary, /lấy SP → prompt → đưa Grok/);
assert.match(helpText(), /prompt \+ đưa Grok/i);
assert.match(helpText(), /\/status/);
assert.doesNotMatch(helpText(), /caption/i);
assert.match(
  fetchStatusNote({ url: productUrl }, { status: "OK", product: { title: "Nồi", priceDisplay: "₫1", skus: [{}] } }, { willProduce: true }),
  /Tiếp: viết prompt → đưa Grok/,
);
assert.doesNotMatch(
  fetchStatusNote({ url: productUrl }, { status: "OK", product: { title: "Nồi" } }, { willProduce: true }),
  /Mở Affiliate Studio để tạo prompt/,
);
assert.match(statusReport({
  queue: [{ status: "pending", url: productUrl, title: "Nồi" }],
  autoFetch: true,
  autoProduce: true,
  botUsername: "shop_bot",
}), /@shop_bot|Tiếp theo sẽ lấy|Prompt \+ Grok: bật/);

const phone = buildPhoneMessage({
  headline: "Đã lấy sản phẩm",
  title: "Nồi bí",
  caption: "Nồi này nấu lẩu.",
  pageUrl: productUrl,
  price: "₫189.000",
  skus: [{ name: "Tròn", price: "₫189.000" }],
  hashtags: ["#noi"],
});
assert.doesNotMatch(phone, /Nồi này nấu lẩu/);
assert.doesNotMatch(phone, /#noi|Tròn/);
assert.match(phone, /Đã lấy sản phẩm/);
assert.match(phone, /Nồi bí/);
assert.match(phone, /<b>₫189\.000<\/b>/);
assert.match(phone, new RegExp(`href="${productUrl}"`));
assert.equal(captionForPhone("Nồi này nấu lẩu.", ["#noi", "#bep"]), "Nồi này nấu lẩu.\n#noi #bep");
assert.equal(captionForPhone("Nồi này nấu lẩu.\n#noi", ["#noi"]), "Nồi này nấu lẩu.\n#noi");
const escaped = buildPhoneMessage({ title: "A & B <C>", price: "₫1" });
assert.match(escaped, /A &amp; B &lt;C&gt;/);
assert.doesNotMatch(escaped, /<C>/);

console.log("telegram tests ok");
