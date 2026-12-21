# TikTok Affiliate Studio v3.7.1

## Điểm mới ở v3.7.1

- Lời thoại GPT đạo diễn giữ nguyên. Cảnh gửi Grok trở lại một mục tiêu hình mỗi câu (nhân vật cạnh sản phẩm hoặc sản phẩm một mình), không còn lưới góc máy đứng yên.
- Giọng gửi Grok trở lại một giọng nữ miền Nam liền mạch, không đổi khi cắt cảnh.
- Sau khi gửi, Studio tiếp tục chờ khi Grok mở hội thoại mới và báo "Video đã xong" khi video thực sự có trên tab.

Chrome Extension (Manifest V3, không cần bước build) tự động hóa trọn quy trình làm video Affiliate TikTok Shop:
**1. Sản phẩm → 2. Ảnh & Nhân vật → 3. Master Prompt V7 (OpenAI API / ChatGPT Web / Dán tay) → 4. Grok / Muse Video + Hàng đợi Telegram**.

## Điểm mới ở v3.0.0

- **Kiến trúc ES Modules gọn gàng, dễ bảo trì**:
  - Service worker tách thành `src/background.js` + `src/background/{tabs,images,grok}.js`.
  - Side Panel tách từ file đơn 3.566 dòng thành `src/sidepanel.js` + `src/panel/{dom,state,projects,images,prompt,video,telegram,settings}.js`.
- **Giao diện Studio 4 bước hiện đại, hoàn toàn tiếng Việt**:
  - Stepper 4 bước có trạng thái hoàn thành trực tiếp + Checklist kiểm tra trước khi gửi Grok.
  - Banner phân biệt rõ **Thành công / Cảnh báo / Lỗi / Thông tin** (không hiển thị cảnh báo dưới màu xanh).
  - Nhật ký bền vững 500 dòng lưu trong `chrome.storage.local`, có bộ lọc mức độ và xuất nhanh `.JSON` / `.TXT`.
- **Sửa triệt để toàn bộ lỗi lõi đã phát hiện**:
  1. **TikTok scraping (`scrape.js`)**: Chuẩn hóa cả ID dạng số và chuỗi, loại bỏ ID số vượt ngưỡng `Number.MAX_SAFE_INTEGER` để sản phẩm gợi ý không bao giờ ghi đè sản phẩm đang lấy.
  2. **ChatGPT Web (`chatgpt-reply.js`, `web-flow.js`)**: Bắt buộc khớp chính xác mã UUID của yêu cầu hiện tại, chỉ đọc phản hồi nằm giữa lượt gửi của mình và lượt user kế tiếp, tuyệt đối không tự động chấp nhận fallback `recovered: true`.
  3. **Grok / Muse (`grok-fill.js`, `background/grok.js`, `grok-guards.js`)**: Kiểm tra bản nháp và trạng thái bận **trước khi xóa** ô chat; truyền rõ `expectedProductCount` và `expectedCharacterCount`, chặn tự gửi nếu thiếu ảnh; chỉ gửi đúng danh sách ảnh người dùng chọn; lưu trạng thái `GROK_PREPARED` không bị race `updatedAt`.
  4. **Xác nhận Video (`grok-video-ready.js`, `grok-wait.js`)**: Bỏ qua nút `Download image` / tải ảnh; bắt buộc xác nhận có `<video>` hoàn chỉnh (`videoCount > 0`); không bỏ qua điều kiện `sawBusy` sau 90 giây.
  5. **Telegram ghép nối an toàn (`telegram-bridge.js`)**: Không tự động bind cuộc trò chuyện riêng đầu tiên; yêu cầu mã ghép 6 ký tự (`/pair MÃ`), xác nhận trên giao diện, hoặc nhập trực tiếp Chat ID; không tự động gọi `deleteWebhook` khi lưu token (chỉ xóa khi bấm nút **Xóa Webhook**).
  6. **Clipboard Master Prompt V7 (`clipboard-prompt.js`)**: Kiểm tra cấu trúc các mục V7 thật sự thay vì chỉ kiểm tra độ dài ≥ 400 ký tự; hiển thị xem trước khi nội dung chưa khớp chuẩn.
  7. **Bảo mật & tương thích**: Không hardcode bất kỳ API key hay token nào; giữ nguyên schema `chrome.storage.local` và IndexedDB `tt-affiliate-studio` để tương thích ngược với dữ liệu cũ.

## Cài đặt trên Chrome (Load unpacked)

1. Giải nén `TikTok-Affiliate-Studio-v3.0.0.zip` (hoặc trỏ thẳng vào thư mục dự án).
2. Mở `chrome://extensions`, bật **Developer mode (Chế độ dành cho nhà phát triển)**.
3. Bấm **Load unpacked (Tải tiện ích đã giải nén)** và chọn thư mục chứa `manifest.json`.
4. Mở Side Panel, vào tab **Cài đặt** để nhập OpenAI API Key (lưu cục bộ trên máy bạn) và cấu hình URL ChatGPT / Grok.

## Kiểm thử tự động

```bash
npm test
```
