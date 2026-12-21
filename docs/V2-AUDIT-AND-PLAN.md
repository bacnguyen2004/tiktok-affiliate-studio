# TikTok Product Fetch v1.0.5 → Affiliate Studio v2.0

Audit theo source thật + kế hoạch Phase 1.  
Ngày: 2026-12-09. Source: `D:\Grok Automation\tiktok-product-fetch\`.

---

## 1. Hiện trạng code (reuse được gì)

| File | Vai trò | Giữ / Sửa |
|------|---------|-----------|
| `manifest.json` | MV3, sidePanel, downloads, TikTok + CDN hosts | **Sửa** — đổi tên, thêm host ChatGPT/Grok, optional `unlimitedStorage` |
| `src/background.js` | Tab open, scrape inject, captcha pending, pack download, log | **Sửa nặng** — status PARTIAL, cache, project save, message API mới |
| `src/content/scrape.js` | Router + DOM scrape, gallery merge max 80 | **Sửa nặng** — gallery=0, junk filter, tách mô tả/hashtag, phân nhóm ảnh |
| `src/sidepanel.html/css/js` | UI 1 tab: link → fetch → result thumbs | **Viết lại UI** — giữ dark theme / pattern message; thêm tabs Sản phẩm / Prompt / Video / Lịch sử |
| `icons/` | Icon hiện tại | Giữ tạm; đổi branding sau |
| `README.md` | Hướng dẫn v1 | Cập nhật sau Phase 1 |

**Không có:** IndexedDB, project manager, image picker, character store, prompt templates, ChatGPT/Grok helpers, batch queue, compliance.

**Master Prompt V5:** chưa có trong repo — user sẽ paste sau.

---

## 2. Bug / gap đã xác nhận trên code

### 2.1 `gallery=0` vẫn báo thành công (P0)

**Log user:** cùng SP `1738220843952669906` → 0 → 0 → 3 → 68 ảnh.

**Nguyên nhân:**

1. `scrape.js` `scrape()` (khoảng L816–837): `ok: true` khi có title/productId dù `galleryCount === 0`.
2. `background.js` `runFetch` (L372–388): luôn `savePack` + log `[product] ok … gallery=N` kể cả N=0.
3. Soft retry chỉ **1 lần / +4s** (`scrapeWithSettle` L135–141) — SPA chưa hydrate → 0 ảnh.
4. Sidepanel cảnh báo warn khi n=0 nhưng vẫn coi fetch “xong”.

**Sửa bắt buộc:**

- Status: `OK` chỉ khi `galleryCount >= 1` (hoặc `>= expectedCoverCount` nếu có); `PARTIAL` khi có meta nhưng 0/ít ảnh; `FAILED` khi không có product.
- Retry: tối đa 3 lần, backoff 4s → 8s → 12s, dừng sớm khi `galleryCount >= max(expectedCoverCount, 4)`.
- Không ghi đè pack ảnh tốt bằng pack 0 ảnh (cache/compare trước khi overwrite).

### 2.2 Tải quá nhiều ảnh rác / trùng nội dung (P0)

**Pack mẫu** `1729872875829692626`:

- `expectedCoverCount: 11` nhưng `galleryCount: 71`, `gallerySource: dom+all`.
- File junk: `product_28.png` (912 B), `product_44.png` (641 B) — badge/logo.
- URL chứa `top_choice_star_shop.png`, banner `1920:300`, crop `300:300` related products.
- Fingerprint URL chưa bắt trùng CDN region khác (`p16-oec-va` vs `p16-oec-sg`) khi hash path khác.

**Sửa:**

- Phân lớp gallery: `cover` (ưu tiên `product_base.images` + counter N/N), `detail` (mô tả SP), `related` (sản phẩm liên quan — mặc định loại khỏi selected).
- Mở rộng `isJunkImageUrl`: badge, star_shop, banner aspect cực rộng/hẹp, resize &lt; ~150px, file size sau download &lt; ~2KB → đánh dấu junk.
- Dedup mạnh hơn: fingerprint theo blob id trong path; tùy chọn perceptual hash sau (Phase 1 heuristic URL trước).
- UI chọn 4–8 ảnh tham chiếu; vẫn lưu `original/` đầy đủ khi export.

### 2.3 Mô tả lẫn hashtag / thiếu tách field (P1)

`description` một chuỗi dài: body + `---` + `#hashtag…`.

**Sửa:** tách `description`, `specs` (nếu parse được), `hashtags[]` trong `product.json` + `description.md`.

### 2.4 Giá trang vs SKU (P1)

Đã có `skus[]` + fallback giá; flash `₫1` đã xử lý một phần. Cần field rõ: `priceDisplay`, `skuPrices[]`, không gộp thành một số khi SKU lệch.

### 2.5 Chỉ `lastProduct` trong chrome.storage (P0 cho Studio)

Không có kho project theo Product ID. SW restart mất `pending` (biến RAM).

**Sửa:** IndexedDB `projects` + persist `pending` vào `chrome.storage.local`.

### 2.6 Download path

v1.0.5 `onDeterminingFilename` đã ổn — **giữ**. Mở rộng cấu trúc thư mục export theo đặc tả v2 khi xuất project.

---

## 3. Map đặc tả v2 → hành động

| Module đặc tả | Phase | Hành động trên code hiện tại |
|---------------|-------|------------------------------|
| Product Fetch | 1 | Sửa `scrape.js` + `background.js` (retry, PARTIAL, cache) |
| Image Manager | 1 | Module mới `core/image-filter.js` + UI chọn ảnh |
| Character Manager | 1 | Module mới + IndexedDB; cần user paste Character Lock |
| Prompt Engine V5 | 1 | Template + fill; **chờ user paste Master Prompt V5** |
| Hook Generator | 1 | `templates/hooks.json` + engine đơn giản |
| Caption / Cover | 1 | Parse từ JSON import + template local |
| ChatGPT Manual | 1 | Chuẩn bị clipboard/bundle; paste JSON import — **không** scrape ChatGPT Web |
| Grok Assistant | 1 | Mở/focus tab Grok; copy prompt; export folder ảnh — upload tay nếu API/DOM không ổn định |
| Project Manager | 1 (tối thiểu) | CRUD project theo productId + status machine |
| Batch Queue | 2 | Sau khi 1-link flow ổn |
| Compliance Checker | 2 | Checklist + Product ID binding |
| Video Library | 2–3 | Sau khi có file video gắn project |
| OpenAI API | 3 | Optional provider |

---

## 4. Kiến trúc mục tiêu (không rewrite scraper)

```
tiktok-product-fetch/          # giữ path load unpacked; đổi name trong manifest
├── manifest.json              # name: TikTok Affiliate Studio, v2.0.0
├── background/
│   ├── service-worker.js      # tách từ background.js
│   └── queue-manager.js       # Phase 2; stub tối thiểu Phase 1
├── content/
│   └── scrape.js              # giữ + harden
├── core/
│   ├── product-parser.js      # tách field từ scrape product
│   ├── image-filter.js
│   ├── image-dedup.js
│   ├── prompt-engine.js
│   ├── hook-engine.js
│   └── project-manager.js
├── templates/
│   ├── master-v5.json         # chờ nội dung user
│   ├── hooks.json
│   └── categories/…
├── providers/
│   ├── local-template.js
│   └── chatgpt-manual.js      # bundle export + JSON import
├── storage/
│   ├── indexed-db.js
│   └── settings.js
├── sidepanel/
│   ├── index.html
│   ├── app.js
│   └── styles.css
└── docs/
```

Phase 1 có thể **incremental trong folder hiện tại** (thêm `src/core/…`, mở rộng sidepanel) để tránh break load unpacked; refactor path lớn ở cuối Phase 1.

---

## 5. Phase 1 — workflow phải chạy được

1. Dán link TikTok Shop  
2. Fetch ổn định (retry / PARTIAL / không ok khi 0 ảnh)  
3. Xem thư viện ảnh → chọn / auto-đề xuất 4–8 ảnh  
4. Chọn nhân vật mặc định (sau khi user cung cấp Character Lock)  
5. Tạo bundle ChatGPT (product meta + selected images paths/URLs + instruction schema JSON)  
6. Import JSON ChatGPT → điền prompt / caption / cover / timeline  
7. Nút Grok: copy Master Prompt + mở thư mục `selected/` + focus grok.com  
8. Lưu project theo Product ID (IndexedDB + optional export Downloads)

**Không làm trong Phase 1:** batch nhiều link, API OpenAI, auto-upload Grok (trừ khi prototype ổn), thống kê, compliance đầy đủ.

---

## 6. Thứ tự implement đề xuất

| Bước | Việc | File chính | Done khi |
|------|------|------------|----------|
| 1.1 | Fix status PARTIAL + không ok khi gallery=0 | `scrape.js`, `background.js`, `sidepanel.js` | Log không còn `ok … gallery=0` |
| 1.2 | Retry hydrate 3 lần + không overwrite pack tốt bằng pack rỗng | `background.js` | Cùng link: lần sau ≥ ảnh lần trước nếu hydration tốt hơn |
| 1.3 | Image filter + nhóm cover/detail/related + junk | `scrape.js` hoặc `core/image-filter.js` | Pack mẫu BEYOU: selected ≤ 8, cover ≈ 11 gốc tách riêng |
| 1.4 | Tách description / hashtags / specs | `scrape.js` / `product-parser.js` | `product.json` có `hashtags[]` |
| 1.5 | IndexedDB project + migrate `lastProduct` | `storage/indexed-db.js`, `project-manager.js` | Mở lại sidepanel thấy project cũ |
| 1.6 | UI Image Manager (chọn, reorder, export selected) | sidepanel | Chọn 6 ảnh → export `…/images/selected/` |
| 1.7 | Character Manager skeleton | storage + UI | CRUD 1 nhân vật (ảnh ref + lock text) |
| 1.8 | Prompt Engine sau khi user paste V5 | `templates/master-v5.json`, `prompt-engine.js` | Fill PRODUCT IDENTITY + CHARACTER từ project |
| 1.9 | ChatGPT bundle + JSON import | `providers/chatgpt-manual.js` | 1 lần paste → đủ field video variant |
| 1.10 | Grok assist (copy + open + folder) | background + sidepanel | 1 click copy prompt + focus Grok |
| 1.11 | CHANGELOG, README, version 2.0.0 | docs | Load unpacked chạy end-to-end 1 SP |

---

## 7. Trạng thái project (máy trạng thái tối thiểu Phase 1)

```
NEW → FETCHING → PRODUCT_READY | PARTIAL | CAPTCHA_REQUIRED | FAILED
PRODUCT_READY → IMAGES_SELECTED → PROMPT_READY → GROK_PREPARED
(+ PAUSED khi captcha / user dừng)
```

---

## 8. Kiểm thử bắt buộc trước khi gọi Phase 1 xong

- Link từng cho `gallery=0` rồi `gallery=68` (`1738220843952669906` nếu còn).  
- SP BEYOU `1729872875829692626`: cover vs selected.  
- Captcha: Continue sau giải tay.  
- JSON import sai format → không xóa project; hiện lỗi + textarea sửa tay.  
- Reload extension: project + selected images còn.  
- Không hardcode API key / session token.

---

## 9. Blocker chờ user

1. **Paste Master Prompt V5** (đủ 8 mục).  
2. **Paste Character Lock** + bộ ảnh nhân vật (hoặc đường dẫn).  
3. Xác nhận: giữ thư mục `Downloads/TikTok Products/` hay đổi sang `TikTok-Affiliate-Studio/` / cấu trúc nested `images/original|selected`.

---

## 10. Ước lượng phạm vi Phase 1

- ~6 file sửa nặng + ~8–12 file mới.  
- Không rewrite scrape từ đầu.  
- Semi-automatic: ChatGPT + Grok Web thủ công có hỗ trợ clipboard/folder.
