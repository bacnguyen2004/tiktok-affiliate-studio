/**
 * Pure guards for Grok / Muse composer safety:
 * 1. Check for an existing draft or busy state BEFORE clearing the composer.
 * 2. Strictly verify expected product & character image counts against built and attached files.
 */

export function checkComposerDraftBeforeClear({ automatic = false, busy = false, composerText = "", site = "Grok" } = {}) {
  if (!automatic) return { ok: true, error: "" };
  if (busy) {
    return { ok: false, error: `${site} đang trả lời. Đợi xong rồi Đưa Grok lại.` };
  }
  if (String(composerText || "").trim()) {
    return { ok: false, error: `${site} đang có bản nháp sẵn trong ô chat. Đã giữ nguyên, không xóa đè.` };
  }
  return { ok: true, error: "" };
}

export function evaluateAttachmentReadiness({
  expectedProduct = 0,
  expectedCharacter = 0,
  builtProduct = 0,
  builtCharacter = 0,
  attachedCount = 0,
} = {}) {
  const expProd = Math.max(0, Number(expectedProduct) || 0);
  const expChar = Math.max(0, Number(expectedCharacter) || 0);
  const gotProd = Math.max(0, Number(builtProduct) || 0);
  const gotChar = Math.max(0, Number(builtCharacter) || 0);
  const attached = Math.max(0, Number(attachedCount) || 0);
  const expectedTotal = expProd + expChar;

  if (expectedTotal === 0) {
    return {
      ready: true,
      expectedTotal: 0,
      attached,
      missingProduct: 0,
      missingCharacter: 0,
      error: "",
    };
  }

  const missingProduct = Math.max(0, expProd - gotProd);
  const missingCharacter = Math.max(0, expChar - gotChar);
  const filesBuilt = gotProd >= expProd && gotChar >= expChar;
  const ready = filesBuilt && attached >= expectedTotal;

  let error = "";
  if (!ready) {
    if (missingProduct > 0 || missingCharacter > 0) {
      error = `Thiếu ảnh khi chuẩn bị gửi Grok (SP: ${gotProd}/${expProd}, NV: ${gotChar}/${expChar}). Đã chặn tự gửi.`;
    } else if (attached < expectedTotal) {
      error = `Grok mới gắn được ${attached}/${expectedTotal} ảnh (SP: ${expProd}, NV: ${expChar}). Đã chặn tự gửi để tránh tạo video thiếu ảnh.`;
    }
  }

  return {
    ready,
    expectedTotal,
    attached,
    missingProduct,
    missingCharacter,
    error,
  };
}
