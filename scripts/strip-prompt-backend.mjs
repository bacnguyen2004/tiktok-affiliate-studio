import { readFileSync, writeFileSync } from "node:fs";

const path = "src/background.js";
let text = readFileSync(path, "utf8");
const start = text.indexOf("async function generatePack(msg) {");
const end = text.indexOf("function characterPhotos(character) {");
if (start < 0 || end < 0 || end < start) throw new Error(`range ${start} ${end}`);
const stub = `async function generatePack() {
  return { ok: false, error: "Phần tạo prompt đã gỡ." };
}

async function previewNarration() {
  return { ok: false, error: "Phần tạo prompt đã gỡ." };
}

`;
text = text.slice(0, start) + stub + text.slice(end);

const produceStart = text.indexOf("async function produceForTelegram({ productId, fresh = false, webAuto, onProgress } = {}) {");
const produceEnd = text.indexOf("function claimFetch() {");
if (produceStart < 0 || produceEnd < 0) throw new Error(`produce ${produceStart} ${produceEnd}`);
text = text.slice(0, produceStart) + `async function produceForTelegram() {
  return { ok: false, stopQueue: false, message: "Phần tạo prompt đã gỡ. Làm lại trang prompt trước khi chạy bước này." };
}

` + text.slice(produceEnd);

const draftStart = text.indexOf("    (await (async () => {\n      const character = await projectCharacter(project);");
const draftEnd = text.indexOf("    })());", draftStart);
if (draftStart < 0 || draftEnd < 0) throw new Error(`draft ${draftStart} ${draftEnd}`);
text = text.slice(0, draftStart) + "null;" + text.slice(draftEnd + "    })());".length);

if (text.includes("async function generatePackLocked")) throw new Error("generator still present");
writeFileSync(path, text);
console.log("backend entry removed");
