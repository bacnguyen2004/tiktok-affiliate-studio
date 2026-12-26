import assert from "node:assert/strict";
import { sealSpeechLines, splitVoice, countSpeech } from "../src/core/sales-voice.js";
import {
  cutNarration,
  assembleLocalPack,
  renderMasterPrompt,
  appearanceSkuLabel,
} from "../src/core/content-engine.js";
import { cleanTitle } from "../src/core/sales-evidence.js";

// Title: drop gift brackets
assert.match(cleanTitle("[Tặng kèm màn] Máy chiếu ILEPO HY320MAX Full HD"), /^Máy chiếu/);
assert.match(cleanTitle("[Combo 2 Cái] Đèn Lồng Điện Xoay 360 Độ"), /^\[Combo 2 Cái\] Đèn Lồng/);
assert.match(cleanTitle("[Hàng mới] [Combo 2 Cái] Đèn lồng"), /^\[Combo 2 Cái\] Đèn lồng/);
assert.equal(appearanceSkuLabel("Mặc định"), "");
assert.equal(appearanceSkuLabel("Sản phẩm gốc"), "");
assert.equal(appearanceSkuLabel("Đen 1080P"), "Đen 1080P");

// Mid-sentence fragment sealed
const sealed = sealSpeechLines([
  "Máy còn nhận diện màn chiếu với tự chỉnh hình",
  "khi đặt hơi lệch, đỡ mất công canh.",
]);
assert.equal(sealed.length, 1);
assert.match(sealed[0], /khi đặt hơi lệch/);

const long = "Máy còn nhận diện màn chiếu với tự chỉnh hình khi đặt hơi lệch, đỡ mất công canh.";
const cuts = cutNarration(
  `Tự lấy nét luôn mà giá chưa tới hai triệu hai trăm ngàn nha. ${long} Màn cũng được tặng kèm, mọi người ngó thử trong giỏ nghen.`,
  15,
);
// JS \b treats the à in “Màn” as a non-word character.
const startsWithConnector = line => /^(?:khi|để|mà)(?![\p{L}\p{M}])/iu.test(line);
assert.ok(startsWithConnector("Mà giá này"));
assert.ok(!startsWithConnector("Màn cũng được tặng kèm"));
assert.ok(!cuts.some(startsWithConnector), `orphan fragment in ${JSON.stringify(cuts)}`);

// splitVoice absolute targeting — full lines stay intact when scene times match
const lines = [
  "Máy chiếu này giá chưa tới hai triệu hai trăm ngàn nha.",
  "Dời máy qua chỗ khác là nó tự lấy nét lại, khỏi xoay ống kính.",
  "Máy còn nhận diện màn chiếu với tự chỉnh hình khi đặt hơi lệch, đỡ mất công canh.",
  "Màn cũng được tặng kèm, mọi người ngó thử trong giỏ nghen.",
];
const scenes = lines.map((dialogue, i) => ({
  start: [0, 3.5, 7.5, 12][i],
  end: [3.5, 7.5, 12, 15][i],
  dialogue,
}));
assert.deepEqual(splitVoice(lines.join(" "), scenes), lines);

const narration = {
  duration: 15,
  durationSec: 15,
  scenes: scenes.map(({ start, end, dialogue }) => ({ start, end, dialogue })),
  voiceScript: lines.join(" "),
  sellingPoint: "tự lấy nét",
  buyerNeed: "xem phim",
  direction: { environment: "A living-room media shelf at dusk.", physicalCare: "Show the finished image without simulating lens spinning." },
  visualIdeas: [{ phrase: "Máy chiếu này giá chưa", visual: "Frame the projector with the movie already in focus." }],
};
const product = {
  title: "[Tặng kèm màn] Máy chiếu ILEPO HY320MAX Full HD 1080P",
  productId: "proj1",
};
const pack = assembleLocalPack(narration, {
  product,
  character: { images: ["data:image/jpeg;base64,MIN"], lock: "Min face lock." },
  price: { selectedSku: "Mặc định", speak: "soft" },
  settings: { duration: 15, format: "hybrid", usePagePrice: true },
});
assert.ok(!/^\[Tặng/i.test(pack.productName), pack.productName);
assert.match(pack.environment, /media|TV nook|entertainment|projector|device/i);
assert.equal(pack.scenes[0].visual, narration.visualIdeas[0].visual);
assert.ok(pack.physicalRules.some((r) => /lens spinning|autofocus/i.test(r)));

const prompt = renderMasterPrompt({
  ...pack,
  selectedSkuName: "Mặc định",
  usePagePrice: true,
  characterLock: "Min face lock.",
}, { duration: 15, format: "hybrid", priceSpeak: "soft", characterLock: "Min face lock." });

assert.doesNotMatch(prompt, /Appearance lock:\s*Mặc định/i);
assert.equal(prompt.match(/Use the product photos only/g)?.length, 1);
assert.doesNotMatch(prompt, /tea already poured/i);
assert.match(prompt, /living-room media|TV nook|entertainment shelf/i);

console.log("prompt heal OK");
console.log("open visual:", pack.scenes[0].visual.slice(0, 100));
console.log("product:", pack.productName);
console.log("env:", pack.environment.slice(0, 80));
