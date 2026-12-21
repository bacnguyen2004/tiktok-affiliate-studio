import assert from "node:assert/strict";
import { fingerprintUrl, productImageFingerprints, resolveProductImageUrls, suggestSelectedImages } from "../src/core/image-filter.js";

const current = "https://p16.tiktokcdn.com/shop/aaaaaaaaaaaaaaaaaaaaaaaa.webp";
const oldProduct = "https://p16.tiktokcdn.com/shop/bbbbbbbbbbbbbbbbbbbbbbbb.webp";
const product = { gallery: [current], coverImages: [current], selectedImages: [oldProduct] };

assert.equal(productImageFingerprints(product).has(fingerprintUrl(oldProduct)), false);
assert.deepEqual(suggestSelectedImages(product), [current]);
assert.deepEqual(resolveProductImageUrls(product, [oldProduct]), [current]);
assert.deepEqual(resolveProductImageUrls(product, [current, oldProduct]), [current]);
console.log("Previous-product image selections cannot enter the current product");
