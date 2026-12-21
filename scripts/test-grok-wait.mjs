import assert from "node:assert/strict";
import { grokWaitFailure, waitForGrokVideoReady, waitIfGrokBusy } from "../src/core/grok-wait.js";

const tabs = [{ id: 1, active: false }, { id: 2, active: true }];
const listTabs = async () => tabs;
const busy = { state: "busy", progress: 47, detail: "Grok đang tạo video… 47%" };
const ready = { state: "ready", progress: 100 };
const idle = { state: "idle" };
let now = 1000;
let inspect;
const original = { now: Date.now, setTimeout, chrome: globalThis.chrome };
Date.now = () => now;
globalThis.setTimeout = (fn, ms) => { now += ms; queueMicrotask(fn); };
globalThis.chrome = {
  tabs: { async get(id) { return tabs.find(tab => tab.id === id); } },
  scripting: {
    async executeScript({ target, args }) { return [{ result: inspect(target.tabId, args[0]) }]; },
  },
};

try {
  inspect = () => busy;
  const start = now;
  const after = await waitForGrokVideoReady({ tabId: 2 });
  assert.equal(now - start, 12 * 60 * 1000);
  assert.equal(after.timedOut, true);
  assert.match(after.error, /47%/);
  const sent = grokWaitFailure(after, { sent: true, title: "Cân" });
  assert.equal(sent.stopQueue, false);
  assert.equal(sent.ok, false);
  assert.match(sent.message, /Đã gửi prompt/);

  inspect = id => id === 1 ? idle : busy;
  const before = await waitIfGrokBusy({ listTabs });
  assert.equal(before.timedOut, true);
  assert.equal(before.tabId, 2);
  const unsent = grokWaitFailure(before, { sent: false, title: "Đèn" });
  assert.equal(unsent.stopQueue, false);
  assert.match(unsent.message, /chưa gửi/);

  const reads = [];
  let ongoing = true;
  inspect = id => {
    reads.push(id);
    if (id === 1) return idle;
    if (!ongoing) return ready;
    ongoing = false;
    return busy;
  };
  assert.equal((await waitIfGrokBusy({ listTabs })).ok, true);
  assert.deepEqual(reads, [1, 2, 2, 2, 1, 2]);
  inspect = () => ({ state: "idle", progress: 80 });
  assert.equal((await waitIfGrokBusy({ listTabs, timeoutMs: 8000 })).timedOut, true);
  inspect = () => { throw new Error("unreadable"); };
  const failed = await waitIfGrokBusy({ listTabs });
  assert.equal(failed.ok, false);
  assert.equal(grokWaitFailure(failed, { sent: false }).stopQueue, true);
  inspect = () => ({ state: "error", detail: "Grok báo lỗi." });
  const error = await waitForGrokVideoReady({ tabId: 2 });
  assert.equal(grokWaitFailure(error, { sent: true }).stopQueue, true);
  assert.equal((await waitIfGrokBusy({ listTabs: async () => [] })).ok, true);

  const clicks = [];
  inspect = (_tab, args) => {
    if (args.retryFile) clicks.push(now);
    return { state: "fileError", retried: args.retryFile, detail: "Lỗi hiển thị tệp" };
  };
  assert.equal((await waitIfGrokBusy({ listTabs })).ok, true);
  assert.equal(clicks.length, 0, "preflight never clicks Retry in an unrelated tab");
  const failedAt = now;
  const displayFailure = await waitForGrokVideoReady({ tabId: 2, watchId: "new" });
  assert.equal(displayFailure.needsReview, true);
  assert.deepEqual(clicks, [failedAt, failedAt + 20000]);
  assert.equal(now - failedAt, 40000);
  assert.equal(grokWaitFailure(displayFailure, { sent: true }).stopQueue, false);

  const sequence = [{ state: "fileError", retried: true }, busy, busy, ready, ready];
  inspect = () => sequence.shift();
  assert.equal((await waitForGrokVideoReady({ tabId: 2, watchId: "new" })).ok, true);
  let first = true;
  inspect = () => {
    if (first) { first = false; return busy; }
    return { ...idle, makeVideoEnabled: true, postGenerateIdle: true, captionOnly: true };
  };
  const caption = await waitForGrokVideoReady({ tabId: 2, watchId: "new" });
  assert.equal(caption.needsReview, true);
  assert.match(caption.error, /caption/);
} finally {
  Date.now = original.now;
  globalThis.setTimeout = original.setTimeout;
  globalThis.chrome = original.chrome;
}
console.log("Grok waits, active render detection and timeout handling passed");
