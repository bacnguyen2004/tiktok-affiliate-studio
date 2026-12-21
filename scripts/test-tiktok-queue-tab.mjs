import assert from "node:assert/strict";
import { createTikTokQueueTab } from "../src/core/tiktok-queue-tab.js";
import { createTelegramBridge } from "../src/core/telegram-bridge.js";

const url = (n) => "https://www.tiktok.com/view/product/" + (1730110022202853800n + BigInt(n));
function storage(data) {
  return {
    async get(key) { return { [key]: structuredClone(data[key]) }; },
    async set(patch) { Object.assign(data, structuredClone(patch)); },
    async remove(key) { delete data[key]; },
  };
}

function setup(count = 1) {
  const pages = new Map([[1, { id: 1, url: url(0), active: false }]]);
  const created = [], updated = [], removed = [];
  let activated, closed;
  const tabs = {
    onActivated: { addListener(fn) { activated = fn; } },
    onRemoved: { addListener(fn) { closed = fn; } },
    async get(id) {
      if (!pages.has(id)) throw new Error("Tab closed");
      return { ...pages.get(id) };
    },
    async create(options) {
      assert.equal(options.active, false);
      const id = created.length + 2;
      created.push(id);
      pages.set(id, { id, ...options });
      return tabs.get(id);
    },
    async update(id, options) {
      assert.equal(options.active, false);
      const page = await tabs.get(id);
      updated.push(id);
      pages.set(id, { ...page, ...options });
    },
    async remove(id) {
      removed.push(id);
      pages.delete(id);
      closed(id);
    },
  };
  const queue = Array.from({ length: count }, (_, i) => ({
    id: String(i + 1), status: "pending", url: url(i + 1), productId: url(i + 1).split("/").at(-1),
  }));
  globalThis.chrome = {
    tabs,
    storage: {
      local: storage({ telegramQueue: queue, telegramConfig: { enabled: false } }),
      session: storage({ studioTabId: 1, telegramTabId: 1 }),
    },
    alarms: { create() {}, async clear() {} },
  };
  const mock = {
    pages, created, updated, removed, tabs,
    activate(id) { activated({ tabId: id }); },
    restart() { mock.manager = createTikTokQueueTab(chrome); },
    status: "OK",
  };
  mock.restart();
  mock.bridge = createTelegramBridge({
    claimFetch: () => true, releaseFetch() {}, log() {},
    onQueueIdle: () => mock.manager.closeIdle(),
    async runFetch(link, { queueId }) {
      assert.equal(link, url(queueId));
      const id = await mock.manager.open(link);
      if (mock.status === "CAPTCHA_REQUIRED") await mock.manager.parkCaptcha(queueId, id, link, link);
      if (mock.status === "throw") throw new Error("Scrape interrupted");
      if (mock.status === "OK") await mock.manager.markReady(id, link);
      return { status: mock.status, product: { productId: link.split("/").at(-1) } };
    },
  });
  return mock;
}

{
  const m = setup(80);
  for (let n = 1; n <= 80; n++) {
    if (n === 41) m.restart();
    assert.equal((await m.bridge.fetchNext()).fetchStatus, "OK");
    if (n < 80) assert.equal(m.pages.get(2).url, url(n));
  }
  assert.deepEqual(m.created, [2]);
  assert.deepEqual(m.updated, Array(79).fill(2));
  assert.deepEqual(m.removed, [2]);
  assert.equal(m.pages.get(1).url, url(0));
}

for (const status of ["FAILED", "PARTIAL", "throw", "CAPTCHA_REQUIRED"]) {
  const m = setup(2);
  m.status = status;
  assert.equal((await m.bridge.fetchNext()).fetchStatus, status === "throw" ? "FAILED" : status);
  m.status = "OK";
  assert.equal((await m.bridge.fetchNext()).fetchStatus, "OK");
  assert.equal(m.pages.get(2).url, url(1));
  assert.deepEqual(m.updated, []);
  assert.deepEqual(m.removed, [3]);
}
{
  const m = setup(3);
  m.status = "CAPTCHA_REQUIRED";
  await m.bridge.fetchNext();
  await m.bridge.fetchNext();
  m.restart();
  m.status = "OK";
  await m.bridge.fetchNext();
  assert.deepEqual(m.removed, [4]);
  assert.equal((await m.manager.captchaTab("2", url(2))).id, 3);
  assert.equal((await m.manager.captchaTab("1", url(1))).id, 2);
  assert.equal(await m.manager.captchaTab("1", url(2)), null);
  m.pages.get(2).url = url(42);
  assert.equal(await m.manager.captchaTab("1", url(1)), null);
  await m.manager.clearCaptcha("2");
  assert.equal(await m.manager.captchaTab("2", url(2)), null);
  assert.equal(m.pages.get(3).url, url(2));
}

for (const change of ["activated", "active", "pinned", "url", "pendingUrl"]) {
  for (const action of ["reuse", "close"]) {
    const m = setup();
    const id = await m.manager.open(url(1));
    await m.manager.markReady(id, url(1));
    if (change === "activated") m.activate(id);
    else m.pages.get(id)[change] = ["url", "pendingUrl"].includes(change) ? url(42) : true;
    if (action === "reuse") assert.notEqual(await m.manager.open(url(2)), id);
    else await m.manager.closeIdle();
    assert.deepEqual(m.updated, []);
    assert.deepEqual(m.removed, []);
  }
}

{
  const m = setup(2);
  await m.bridge.fetchNext();
  m.status = "FAILED";
  assert.equal((await m.bridge.fetchNext()).fetchStatus, "FAILED");
  m.restart();
  await m.manager.closeIdle();
  assert.equal(m.pages.get(2).url, url(2));
  assert.deepEqual(m.removed, []);
}
{
  const m = setup(2);
  await m.bridge.fetchNext();
  await m.bridge.removeItem("2");
  assert.deepEqual(m.removed, [2]);
}
{
  const m = setup(2);
  await m.bridge.fetchNext();
  m.tabs.update = async (id) => { m.pages.delete(id); throw new Error("Tab closed"); };
  assert.equal((await m.bridge.fetchNext()).fetchStatus, "OK");
  assert.deepEqual(m.removed, [3]);
}
{
  const m = setup();
  m.tabs.remove = async () => { throw new Error("Tab closed"); };
  assert.equal((await m.bridge.fetchNext()).fetchStatus, "OK");
}
console.log("TikTok queue tab checks passed, including 80 links and worker restart");
