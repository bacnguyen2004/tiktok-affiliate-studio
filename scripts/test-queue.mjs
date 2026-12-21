import assert from "node:assert/strict";
import { createTelegramBridge } from "../src/core/telegram-bridge.js";
import { grokWaitFailure } from "../src/core/grok-wait.js";
import { linkKey, normalizeTikTokUrl, classifyIncoming, queueSummary, statusReport } from "../src/core/telegram.js";
import { suggestSelectedImages } from "../src/core/image-filter.js";

const row = (n, status = "pending") => {
  const productId = String(1730110022202853800n + BigInt(n));
  const url = "https://www.tiktok.com/view/product/" + productId;
  return { id: String(n), productId, url, status, key: linkKey(url) };
};
const ok = (n) => ({ status: "OK", ok: true, product: { productId: row(n).productId, title: "Test" } });
const config = { enabled: true, token: "fake", chatId: 42, offset: 101, autoFetch: false, autoProduce: true };
const deferred = () => Promise.withResolvers();
const storage = {};
let replies, getUpdates, resolveLink;
globalThis.chrome = {
  storage: { local: {
    async get(key) { return { [key]: structuredClone(storage[key]) }; },
    async set(patch) { Object.assign(storage, structuredClone(patch)); },
    async remove(key) { delete storage[key]; },
  } },
  alarms: { create() {}, async clear() {} },
};
globalThis.fetch = async (url, init) => {
  if (url.startsWith("https://vt.tiktok.com/")) return resolveLink();
  const method = url.split("/").at(-1);
  if (method === "getUpdates") return Response.json({ ok: true, result: await getUpdates() });
  if (method === "sendMessage") replies.push(JSON.parse(init.body).text);
  if (method === "getMe") return Response.json({ ok: true, result: { username: "testBot" } });
  assert.ok(["sendMessage", "deleteWebhook"].includes(method));
  return Response.json({ ok: true, result: true });
};
function setup(queue, overrides = {}) {
  let busy = false;
  replies = [];
  Object.assign(storage, { telegramConfig: { ...config }, telegramQueue: queue, telegramHold: "", telegramDraining: false });
  return createTelegramBridge({
    claimFetch() { if (busy) return false; busy = true; return true; },
    releaseFetch() { busy = false; },
    listProjectIds: async () => [],
    runFetch: async () => ok(1),
    log() {},
    ...overrides,
  });
}
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail("Timed out waiting for mock");
}
function inbox(text) {
  const pause = deferred();
  let read = false;
  getUpdates = async () => {
    if (read) return pause.promise;
    read = true;
    return [{ update_id: 101, message: { chat: { id: 42, type: "private" }, text } }];
  };
  return async (bridge) => {
    await bridge.saveSettings({ enabled: false });
    pause.resolve([]);
    await until(() => !storage.telegramConfig.enabled);
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
}
{
  const bridge = setup([row(1, "fetching"), row(2, "producing")]);
  const state = await bridge.state();
  assert.deepEqual(state.queue.map((r) => r.status), ["pending", "review"]);
  assert.match(state.queue[1].note, /Kiểm tra Grok/);
}
{
  const produced = [];
  const bridge = setup([row(1, "partial"), row(2, "captcha")], {
    async onProduce(input) { produced.push(input); return { ok: true, note: "Đã gửi Grok" }; },
  });
  assert.equal((await bridge.fetchNext()).empty, true);
  const opts = { continuePending: true, queueId: "2" };
  await bridge.syncManualFetch(row(2).url, ok(2), opts);
  await bridge.syncManualFetch(row(2).url, ok(2), opts);
  assert.equal(typeof produced[0].onProgress, "function");
  assert.deepEqual(produced.map(({onProgress, ...request}) => request), [{ productId: row(2).productId, fresh: true }]);
  assert.deepEqual(storage.telegramQueue.map((r) => r.status), ["partial", "ready"]);
  assert.equal(storage.telegramQueue[1].note, "Đã gửi Grok");
}
for (const autoFetch of [true, false]) {
  const fetched = [], produced = [], alarms = [];
  chrome.alarms.create = (name) => alarms.push(name);
  const bridge = setup([row(1), row(2), row(3)], {
    async runFetch(url, { queueId, resumeCaptcha }) {
      fetched.push([queueId, resumeCaptcha]);
      if (queueId !== "3" && !resumeCaptcha) return { status: "CAPTCHA_REQUIRED" };
      return ok(queueId);
    },
    async onProduce({ productId }) { produced.push(productId); return { ok: true }; },
  });
  storage.telegramConfig.autoFetch = autoFetch;
  if (autoFetch) await bridge.onAlarm("telegram-next");
  else assert.equal((await bridge.beginDrain()).started, true);
  assert.equal(alarms.shift(), "telegram-next");
  await bridge.onAlarm("telegram-next");
  assert.equal(alarms.shift(), "telegram-next");
  const report = statusReport({ queue: storage.telegramQueue });
  assert.match(report, /Captcha: <b>2<\/b>/);
  assert.ok(report.includes(row(3).url));
  await bridge.onAlarm("telegram-next");
  assert.equal(alarms.length, 0);
  assert.deepEqual(storage.telegramQueue.map(r => r.status), ["captcha", "captcha", "ready"]);
  assert.equal(storage.telegramDraining, false);
  assert.deepEqual(produced, [row(3).productId]);
  const alerts = replies.filter(text => text.includes("Đã bỏ qua sản phẩm gặp captcha"));
  assert.equal(alerts.length, 2);
  assert.ok(alerts.every((text, i) => text.includes(row(i + 1).url) && text.includes("Mở captcha")));
  assert.equal((await bridge.fetchNext()).empty, true);
  assert.deepEqual((await bridge.clearFinished()).queue.map(r => r.id), ["1", "2"]);
  await bridge.fetchOne("2");
  assert.deepEqual(fetched, [["1", false], ["2", false], ["3", false], ["2", true]]);
  assert.deepEqual(produced, [row(3).productId, row(2).productId]);
  assert.deepEqual(storage.telegramQueue.map(r => r.status), ["captcha", "ready"]);
  chrome.alarms.create = () => {};
}
{
  const calls = [];
  const bridge = setup([row(1)], {
    async onProduce(input) { calls.push(input); return { ok: true, note: "Đã gửi Grok" }; },
  });
  const result = await bridge.syncManualFetch(row(1).url, { ...ok(1), webAuto: true });
  assert.equal(result.produced, true);
  assert.deepEqual(calls.map(({onProgress, ...request}) => request), [{ productId: row(1).productId, fresh: true, webAuto: true }]);
  assert.equal(storage.telegramQueue[0].note, "Đã gửi Grok");
}
{
  const gate = deferred();
  const bridge = setup([row(1), row(2)], { runFetch: () => gate.promise });
  const first = bridge.fetchNext();
  await until(() => storage.telegramQueue[0].status === "fetching");
  assert.equal((await bridge.fetchNext()).fetchStatus, "BUSY");
  await Promise.all([bridge.removeItem("1"), bridge.removeItem("2")]);
  gate.resolve(ok(1));
  await first;
  assert.deepEqual(storage.telegramQueue.map((r) => r.id), ["1"]);
  assert.equal(storage.telegramQueue[0].status, "ready");
}
{
  const done = inbox("https://vt.tiktok.com/short/");
  const gate = deferred();
  let resolving = false;
  resolveLink = () => { resolving = true; return gate.promise; };
  const bridge = setup([row(1), row(2)]);
  await bridge.warm();
  await until(() => resolving);
  await bridge.removeItem("2");
  await bridge.fetchOne("1");
  gate.resolve({ url: row(3).url });
  await until(() => storage.telegramConfig.offset === 102);
  assert.deepEqual(storage.telegramQueue.map((r) => r.status), ["ready", "pending"]);
  assert.equal(storage.telegramQueue[1].productId, row(3).productId);
  await done(bridge);
}
{
  const done = inbox(row(81).url);
  const queue = Array.from({ length: 80 }, (_, i) => row(i));
  const bridge = setup(queue);
  await bridge.warm();
  await until(() => storage.telegramConfig.offset === 102);
  assert.deepEqual(storage.telegramQueue, queue);
  assert.ok(replies.some((message) => message.includes("Hàng đợi đầy") && message.includes(row(81).url)));
  await done(bridge);
}
{
  const gate = deferred();
  let started = false;
  getUpdates = () => { started = true; return gate.promise; };
  const bridge = setup([]);
  await bridge.warm();
  await until(() => started);
  await bridge.saveSettings({ token: "replacement", enabled: false });
  gate.resolve([{ update_id: 120, message: { chat: { type: "private", id: 42 }, text: row(5).url } }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(storage.telegramConfig.token, "replacement");
  assert.equal(storage.telegramConfig.enabled, false);
  assert.equal(storage.telegramConfig.chatId, null);
  assert.equal(storage.telegramConfig.offset, 0);
  assert.deepEqual(storage.telegramQueue, []);
}
{
  const bridge = setup([row(1), row(2)], { onProduce: async () => { throw new Error("API offline"); } });
  const result = await bridge.beginDrain();
  assert.equal(result.ok, false);
  assert.equal(storage.telegramHold, "API offline");
  assert.equal(storage.telegramDraining, false);
  assert.equal(storage.telegramQueue[0].status, "review");
  assert.equal(storage.telegramQueue[1].status, "pending");
}
{
  const timeout = { timedOut: true, error: "Hết thời gian chờ video Grok." };
  const calls = [];
  const bridge = setup([row(1), row(2), row(3)], {
    runFetch: async url => ok([1, 2, 3].find(n => row(n).url === url)),
    onProduce: async ({productId}) => {
      calls.push(productId);
      if (productId === row(1).productId) return grokWaitFailure(timeout, { sent: true, title: "Cân" });
      if (productId === row(2).productId) return grokWaitFailure(timeout, { sent: false, title: "Đèn" });
      return { ok: true, videoReady: true, note: "Video Grok xong" };
    },
  });
  assert.equal((await bridge.beginDrain()).ok, true);
  const running = await bridge.state();
  assert.equal(running.hold, "");
  assert.equal(running.pendingCount, 2);
  assert.deepEqual(running.queue.map(item => item.status), ["review", "pending", "pending"]);
  assert.match(queueSummary(running.queue), /Cần kiểm tra: <b>1<\/b>/);
  assert.equal(storage.telegramDraining, true);
  await bridge.onAlarm("telegram-next");
  await bridge.onAlarm("telegram-next");
  assert.deepEqual(calls, [1, 2, 3].map(n => row(n).productId));
  assert.deepEqual((await bridge.state()).queue.map(item => item.status), ["review", "review", "ready"]);
  assert.deepEqual((await bridge.clearFinished()).queue.map(item => item.id), ["1", "2"]);
  const alerts = replies.filter(text => text.includes("Hết thời gian chờ video Grok."));
  assert.equal(alerts.length, 2);
  assert.match(alerts[0], /Đã gửi prompt.*\nCân/);
  assert.match(alerts[1], /chưa gửi.*\nĐèn/);
  assert.ok(alerts.every(text => text.includes("Cần kiểm tra") && !text.includes("Gỡ tạm dừng")));
}
{
  const closed = { error: "Tab Grok đã đóng khi đang chờ video." };
  const bridge = setup([row(1), row(2)], {
    onProduce: async () => grokWaitFailure(closed, { sent: true, title: "Cân" }),
  });
  assert.equal((await bridge.beginDrain()).ok, false);
  assert.match((await bridge.state()).hold, /Tab Grok đã đóng/);
  assert.equal(storage.telegramDraining, false);
  assert.equal(storage.telegramQueue[1].status, "pending");
}
for (const autoFetch of [true, false]) {
  const calls = [], alarms = [];
  const bridge = setup([row(1, "review"), row(2)], {
    runFetch: async (url) => { calls.push(url); return ok(2); },
  });
  chrome.alarms.create = (name) => alarms.push(name);
  storage.telegramConfig.autoFetch = autoFetch;
  storage.telegramHold = "⏳ Chưa xác nhận video Grok xong.\nHết thời gian chờ video Grok. Kiểm tra tab Grok rồi chạy lại hàng đợi.\nCân";
  assert.equal((await bridge.state()).hold, "");
  assert.deepEqual(alarms, autoFetch ? ["telegram-next"] : []);
  await bridge.onAlarm("telegram-next");
  assert.deepEqual(calls, autoFetch ? [row(2).url] : []);
  assert.equal(storage.telegramQueue[0].status, "review");
  chrome.alarms.create = () => {};
}
{
  const old = [
    "Hết thời gian chờ video Grok. Kiểm tra tab Grok rồi chạy lại hàng đợi.",
    "Tab Grok đã đóng khi đang chờ video.",
    "Viết thoại gặp lỗi. Số tiền không đúng.",
    "Trang đã đăng nhập nhưng chưa thấy ô nhập.",
    "Video Grok xong",
  ].map((note, i) => ({ ...row(i + 1, "ready"), note }));
  const bridge = setup([...old, row(6), row(7)]);
  storage.telegramHold = old[0].note;
  const state = await bridge.state();
  assert.deepEqual(state.queue.map(item => item.status), ["review", "review", "review", "review", "ready", "pending", "pending"]);
  assert.equal(state.hold, "");
  assert.deepEqual(replies, []);
}
{
  const bridge = setup([row(1, "review"), row(2)]);
  storage.telegramHold = "Chưa gửi Grok. Kiểm tra giá trước khi gửi.";
  assert.equal((await bridge.state()).hold, storage.telegramHold);
  assert.ok(storage.telegramHold);
}
assert.equal(classifyIncoming(row(1), [row(1, "producing")]), "duplicate_queue");
assert.equal(normalizeTikTokUrl("https://tiktok.com.example.org/path"), "");
assert.equal(normalizeTikTokUrl("http://vt.tiktok.com/short/"), "https://vt.tiktok.com/short/");
{
  const calls = [], alarms = [];
  const bridge = setup([row(1), row(2)], {
    runFetch: async url => ok(url === row(1).url ? 1 : 2),
    onProduce: async ({ productId }) => {
      calls.push(productId);
      return calls.length === 1
        ? grokWaitFailure({ needsReview: true, error: "Tệp lỗi sau 2 lần Thử lại." }, { sent: true, title: "Bình giữ nhiệt" })
        : { ok: true, videoReady: true, note: "Video Grok xong" };
    },
  });
  chrome.alarms.create = name => alarms.push(name);
  storage.telegramConfig.autoFetch = true;
  await bridge.state();
  // Simulate a stale hold written after the service worker has already started.
  storage.telegramHold = "⏳ Chưa xác nhận video Grok xong. Hết thời gian chờ video Grok. Lần kiểm tra cuối ghi nhận…";
  await Promise.all([bridge.state(), bridge.state()]);
  assert.deepEqual(alarms, ["telegram-next"]);
  await bridge.onAlarm(alarms.shift());
  assert.deepEqual(alarms, ["telegram-next"]);
  assert.equal((await bridge.state()).hold, "");
  assert.deepEqual(storage.telegramQueue.map(r => r.status), ["review", "pending"]);
  assert.ok(replies.some(t => t.includes("2 lần Thử lại") && t.includes("Cần kiểm tra") && !t.includes("Gỡ tạm dừng")));
  await bridge.onAlarm(alarms.shift());
  assert.deepEqual(calls, [row(1).productId, row(2).productId]);
  assert.deepEqual(storage.telegramQueue.map(r => r.status), ["review", "ready"]);
  storage.telegramHold = "Tạm dừng do API offline";
  assert.equal((await bridge.state()).hold, storage.telegramHold);
  chrome.alarms.create = () => {};
}
const gallery = ["https://p16.tiktokcdn.com/cover.jpg", "https://p16.tiktokcdn.com/related.jpg"];
assert.deepEqual(suggestSelectedImages({ gallery, relatedImages: [gallery[1]] }), [gallery[0]]);
console.log("Queue concurrency, recovery, capacity, captcha and image checks passed");
