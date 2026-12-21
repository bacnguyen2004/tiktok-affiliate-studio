import { inspectGrokVideoStatus } from "../content/grok-video-ready.js";

const WAIT_MS = 12 * 60 * 1000;
const FILE_RETRIES = 2;
const RETRY_INTERVAL_MS = 20000;
const RESPONSE_GRACE_MS = 90000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll Grok tab until video is ready (or timeout). Used so queue does not send the next SP while Grok is busy. */
export async function waitForGrokVideoReady({
  tabId,
  watchId = "",
  timeoutMs = WAIT_MS,
  beforeSend = false,
  log = () => {},
  onProgress,
  requireBusy = true,
} = {}) {
  if (!tabId) return { ok: false, error: "Không thấy tab Grok để chờ video." };

  const started = Date.now();
  let sawBusy = false;
  let busyEndedAt = 0;
  let doneStreak = 0;
  let lastDetail = "";
  let attempts = 0;
  let retryAt = 0;
  let fileErrorSince = null;
  let idleSince = null;
  const review = error => ({ ok: false, needsReview: true, error, tabId });
  while (Date.now() - started < timeoutMs) {
    try {
      await chrome.tabs.get(tabId);
    } catch {
      return { ok: false, error: "Tab Grok đã đóng khi đang chờ video." };
    }
    let status;
    try {
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId },
        func: inspectGrokVideoStatus,
        args: [{
          watchId: beforeSend ? "" : watchId,
          retryFile: !beforeSend && !!watchId && attempts < FILE_RETRIES && Date.now() >= retryAt,
        }],
      });
      if (!frame?.result?.state) throw new Error("Không đọc được tab Grok.");
      status = frame.result;
    } catch (error) {
      if (beforeSend) return { ok: false, error: "Không kiểm tra được tab Grok trước khi gửi.", tabId };
      status = { state: "idle", detail: error.message || "Không đọc được tab Grok." };
    }

    const stillBusy = status.state === "busy"
      || !!status.generatingText
      || (status.progress != null && status.progress < 100);
    if (beforeSend && !sawBusy && !stillBusy) return { ok: true, skipped: true, status };
    if (status.state === "changed") return review(status.detail);
    const now = Date.now();
    if (status.state === "fileError" && !beforeSend && !stillBusy) {
      fileErrorSince ??= now;
      if (status.retried) {
        attempts++;
        retryAt = now + RETRY_INTERVAL_MS;
        status.detail = `Grok không hiển thị được tệp. Đã bấm Thử lại ${attempts}/${FILE_RETRIES}, đang chờ video…`;
      } else if (attempts >= FILE_RETRIES && now >= retryAt) {
        return review("Grok vẫn không hiển thị được tệp sau 2 lần Thử lại.");
      } else if (now - fileErrorSince >= RESPONSE_GRACE_MS && now >= retryAt) {
        return review("Grok không hiển thị được tệp và chưa xác nhận được nút Thử lại.");
      }
    } else {
      fileErrorSince = null;
    }
    if (!beforeSend && !stillBusy && status.state === "idle" && (status.captionOnly || attempts)) {
      idleSince ??= now;
      status.detail = attempts ? "Đã thử tải lại tệp, đang chờ video Grok…" : "Grok đã trả caption, đang chờ video…";
      if (now - idleSince >= RESPONSE_GRACE_MS) {
        return review(attempts ? "Đã thử tải lại tệp nhưng chưa thấy video Grok." : "Grok chỉ trả caption, chưa thấy video sau 90 giây.");
      }
    } else {
      idleSince = null;
    }
    if (stillBusy) {
      sawBusy = true;
      busyEndedAt = 0;
      doneStreak = 0;
    } else if (sawBusy && !busyEndedAt) {
      busyEndedAt = Date.now();
    }
    if (status.state === "error") {
      if (attempts) return review(status.detail || "Grok báo lỗi sau khi thử tải lại tệp.");
      return { ok: false, error: status.detail || "Grok báo lỗi khi tạo video.", status };
    }

    // Idle may free a tab before a send, but never confirms a submitted video.
    const elapsed = Date.now() - started;
    const settledAfterBusy = sawBusy && busyEndedAt && (Date.now() - busyEndedAt) >= 6000;
    if (beforeSend && settledAfterBusy && status.state === "idle" && !stillBusy) {
      return { ok: true, tabId, status };
    }
    const hasConfirmedVideo = status.videoCount == null ? true : Number(status.videoCount) > 0;
    const doneHit = !stillBusy && status.state === "ready" && hasConfirmedVideo &&
      (!requireBusy || sawBusy || attempts > 0);

    if (doneHit) {
      doneStreak += 1;
      if (doneStreak >= 2) {
        return {
          ok: true,
          detail: status.detail || "Video Grok đã sẵn sàng.",
          status,
          tabId,
        };
      }
    } else {
      doneStreak = 0;
    }

    const detail = status.detail || status.state;
    if (detail && detail !== lastDetail) {
      lastDetail = detail;
      try { await onProgress?.(detail); } catch { /* ignore */ }
      log(`[grok-wait] ${detail}`);
    }
    await sleep(4000);
  }
  return {
    ok: false,
    timedOut: true,
    needsReview: true,
    error: "Hết thời gian chờ video Grok." + (lastDetail ? " Lần kiểm tra cuối ghi nhận “" + lastDetail.slice(0, 100) + "”." : ""),
    tabId,
  };
}

// Check every matching tab, including an active render beside an idle background chat.
// Re-check the set after waiting because another render may have started meanwhile.
export async function waitIfGrokBusy({ listTabs, timeoutMs = WAIT_MS, onProgress, log }) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const tabs = await listTabs();
    let waited = false;
    for (const tab of tabs) {
      if (!tab.id) continue;
      const result = await waitForGrokVideoReady({
        tabId: tab.id, beforeSend: true, timeoutMs: deadline - Date.now(), onProgress, log,
      });
      if (!result.ok) return result;
      if (!result.skipped) {
        waited = true;
        break;
      }
    }
    if (!waited) return { ok: true, tabs };
  }
}

export function grokWaitFailure(wait, { sent, title, queued = true }) {
  const continueQueue = wait.timedOut === true || wait.needsReview === true;
  const summary = sent
    ? "Đã gửi prompt. Chưa xác nhận video Grok xong."
    : "Đã lưu prompt nhưng chưa gửi. Chưa xác nhận Grok sẵn sàng.";
  const detail = wait.error || "Kiểm tra tab Grok.";
  const lines = [`⏳ ${summary}`, title, detail];
  if (queued && continueQueue) {
    lines.push("Đã đánh dấu Cần kiểm tra. Hàng đợi tiếp tục, bot không tự gửi lại mục này.");
  } else if (queued) {
    lines.push("Kiểm tra tab Grok rồi bấm Gỡ tạm dừng để chạy tiếp.");
  } else {
    lines.push("Kiểm tra tab Grok trước khi thử lại.");
  }
  return {
    ok: false,
    stopQueue: !continueQueue,
    note: `${summary} ${detail}`,
    message: lines.filter(Boolean).join("\n"),
  };
}
