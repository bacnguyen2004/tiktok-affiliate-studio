import assert from "node:assert/strict";
import { fingerprintUrl, grokReferenceImages, identityImagesForSku, pickGrokProductUrls, preferSkuIdentityImages, productImageFingerprints, resolveProductImageUrls, suggestSelectedImages } from "../src/core/image-filter.js";

const current = "https://p16.tiktokcdn.com/shop/aaaaaaaaaaaaaaaaaaaaaaaa.webp";
const oldProduct = "https://p16.tiktokcdn.com/shop/bbbbbbbbbbbbbbbbbbbbbbbb.webp";
const product = { gallery: [current], coverImages: [current], selectedImages: [oldProduct] };

assert.equal(productImageFingerprints(product).has(fingerprintUrl(oldProduct)), false);
assert.deepEqual(suggestSelectedImages(product), [current]);
assert.deepEqual(resolveProductImageUrls(product, [oldProduct]), [current]);
assert.deepEqual(resolveProductImageUrls(product, [current, oldProduct]), [current]);

const flat = "https://p16.tiktokcdn.com/shop/" + "c".repeat(24) + ".webp";
const round = "https://p16.tiktokcdn.com/shop/" + "d".repeat(24) + ".webp";
const comboThumb = "https://p16.tiktokcdn.com/shop/" + "e".repeat(24) + ".webp";
const xanhCombo = "https://p16.tiktokcdn.com/shop/" + "f".repeat(24) + ".webp";
const xanhFlat = "https://p16.tiktokcdn.com/shop/" + "1".repeat(24) + ".webp";
const xanhRound = "https://p16.tiktokcdn.com/shop/" + "2".repeat(24) + ".webp";
const infographic = "https://p16.tiktokcdn.com/shop/" + "3".repeat(24) + ".webp";

const single = {
  gallery: [current, flat, round],
  coverImages: [current],
  skus: [
    { name: "Chổi loại dẹt xám", image: flat },
    { name: "Chổi loại tròn xám", image: round },
  ],
  selectedImages: [current, flat, round],
};
assert.equal(productImageFingerprints(single).has(fingerprintUrl(flat)), true);
assert.deepEqual(identityImagesForSku(single, 0), [flat]);
assert.deepEqual(identityImagesForSku(single, 1), [round]);
assert.deepEqual(identityImagesForSku(single, ""), []);
assert.deepEqual(identityImagesForSku(single, null), []);
assert.deepEqual(identityImagesForSku(single, "page"), []);
assert.deepEqual(preferSkuIdentityImages(single, single.selectedImages, 0), [flat]);
assert.deepEqual(preferSkuIdentityImages(single, single.selectedImages, 1), [round]);
assert.deepEqual(
  grokReferenceImages({ product: single, selectedSkuIndex: 0, selectedImages: single.selectedImages }),
  [flat],
);
assert.deepEqual(
  grokReferenceImages({ product: single, selectedSkuIndex: "", selectedImages: single.selectedImages }),
  [flat],
);

const combo = {
  gallery: [current, comboThumb, flat, round, xanhCombo, xanhFlat, xanhRound, infographic],
  coverImages: [current],
  skus: [
    { name: "Combo 2 chổi xám", image: comboThumb },
    { name: "Chổi loại dẹt xám", image: flat },
    { name: "Chổi loại tròn xám", image: round },
    { name: "Combo 2 chổi xanh", image: xanhCombo },
    { name: "Chổi loại dẹt xanh", image: xanhFlat },
    { name: "Chổi loại tròn xanh", image: xanhRound },
  ],
  selectedImages: [current, comboThumb, flat, round, infographic],
};
assert.deepEqual(identityImagesForSku(combo, 0), [comboThumb, flat, round]);
assert.deepEqual(identityImagesForSku(combo, 1), [flat]);
assert.deepEqual(identityImagesForSku(combo, 3), [xanhCombo, xanhFlat, xanhRound]);
assert.ok(identityImagesForSku(combo, 0).includes(flat));
assert.ok(identityImagesForSku(combo, 0).includes(round));
assert.ok(!identityImagesForSku(combo, 0).includes(xanhFlat));
assert.ok(!identityImagesForSku(combo, 0).includes(infographic));
assert.deepEqual(
  grokReferenceImages({ product: combo, selectedSkuIndex: 0, selectedImages: combo.selectedImages }),
  [comboThumb, flat, round],
);
assert.deepEqual(
  grokReferenceImages({ product: combo, selectedSkuIndex: "", selectedImages: combo.selectedImages }),
  [comboThumb, flat, round],
);
assert.deepEqual(
  grokReferenceImages({ product: combo, selectedSkuIndex: "", selectedImages: [current, infographic] }),
  [comboThumb, flat, round],
);
assert.deepEqual(
  grokReferenceImages({
    product: combo,
    selectedSkuIndex: 0,
    selectedImages: combo.selectedImages,
    prompts: {
      localDraft: { source: "gpt_writer_local_prompt" },
      pack: {
        boundProductId: "a",
        referenceSource: [...combo.selectedImages],
        direction: { referencePhotos: [5] },
      },
    },
  }),
  [comboThumb, flat, round],
);

assert.deepEqual(
  pickGrokProductUrls({ product: combo, selectedSkuIndex: 0, selectedImages: combo.selectedImages }, combo.selectedImages, 0),
  [comboThumb, flat, round],
);
assert.deepEqual(
  pickGrokProductUrls({ product: combo, selectedSkuIndex: "", selectedImages: combo.selectedImages }, combo.selectedImages),
  [comboThumb, flat, round],
);
assert.equal(
  pickGrokProductUrls({ product: combo, selectedSkuIndex: "", selectedImages: [current, infographic] }, [current, infographic]).length,
  3,
);
assert.deepEqual(resolveProductImageUrls(combo, [comboThumb], 8), [comboThumb]);
assert.deepEqual(
  resolveProductImageUrls(combo, ["https://p16.tiktokcdn.com/shop/" + "9".repeat(24) + ".webp"], 8),
  [],
);

const tiny = "https://p16.tiktokcdn.com/~tplv-foo-resize-webp:80:80/" + "c".repeat(24) + ".webp";
const fromTiny = identityImagesForSku({ skus: [{ name: "Chổi loại dẹt xám", image: tiny }] }, 0);
assert.equal(fromTiny.length, 1);
assert.match(fromTiny[0], /1200:1200/);

console.log("Previous-product image selections cannot enter the current product");
console.log("SKU identity photos: one type thumb, combo = poster + same-color pieces");
