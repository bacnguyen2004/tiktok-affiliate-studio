# TikTok Affiliate Studio v3.8.38

## Điểm mới ở v3.8.38

Nút **Mở TikTok Shop** trên Step 1. Chưa tự tìm SP.

## Điểm mới ở v3.8.37

Combo: Grok nhận poster + từng cây cùng màu. Loại đơn vẫn 1 thumb. Không gallery.

## Điểm mới ở v3.8.34

Clip 15s luôn 15 giây, thoại 58–66 tiếng, nói hơi nhanh. Mọi loại SP. Bản 30s không đổi.

## Điểm mới ở v3.8.33

Clip 15s: thoại 58–66 tiếng, nói hơi nhanh, chốt hết 15s. Bản 30s không đổi.

## Điểm mới ở v3.8.32

Gửi Grok không còn thay 1 thumb SKU bằng 7 ảnh gallery khi fingerprint không khớp.

## Điểm mới ở v3.8.31

Gửi Grok luôn chat mới (xóa thread 7 ảnh cũ). Banner ghi số ảnh đã đóng gói + version service worker.

## Điểm mới ở v3.8.30

Đưa Grok không còn nhét gallery: đúng 1 thumb ô Kích thước đang chọn.

## Điểm mới ở v3.8.29

Grok chỉ đính đúng 1 ảnh ô Kích thước đang chọn (Combo xám = 1 poster combo).

## Điểm mới ở v3.8.28

Có ảnh ô Kích thước thì Grok luôn chỉ đính thumb phân loại, kể cả khi chưa bấm chọn SKU.

## Điểm mới ở v3.8.27

Grok chỉ đính ảnh ô Kích thước của loại đã chọn. Combo xám: poster combo + dẹt/tròn xám. Không gửi gallery.

## Điểm mới ở v3.8.26

Nút quét lại ảnh phân loại. Lấy thumb ô Kích thước (dẹt/tròn/combo) kể cả ảnh nhỏ.

## Điểm mới ở v3.8.25

Ảnh ô Kích thước theo phân loại: chọn dẹt thì ưu tiên thumb dẹt, bỏ tròn/combo.

## Điểm mới ở v3.8.24

Grok chỉ nhận ảnh `referencePhotos` (đúng SKU). Combo 2 dáng không kèm loại không bán.

## Điểm mới ở v3.8.23

Khóa mặt Min, không copy áo trên ảnh nhân vật — mỗi video một bộ đồ khác.

## Điểm mới ở v3.8.22

Cảnh 2 (15s) cùng nhịp Cảnh 1: đúng SP, Min cầm-khoe, đổi cảnh được.

## Điểm mới ở v3.8.21

Trả Grok về UGC cầm-khoe như clip cũ: người dẫn cầm món nói với máy. Gỡ lệnh đứng cạnh / không cầm.

## Điểm mới ở v3.8.20

Writer chọn một thao tác nhẹ đúng cách dùng món (cầm đèn pin, để chảo). Cấm bấm nút, tháo máy, biến móc treo thành dáng chính.

## Điểm mới ở v3.8.19

Nhớ 2–3 khuôn nói giá gần nhất (`tầm`, `chưa tới`, `gần`, `hơn … xíu`, `loanh quanh`) để video sát nhau không lặp «tầm … thôi á». Writer dùng đúng `variety.priceLine`.

## Điểm mới ở v3.8.18

Gửi writer tách điểm chính và tính năng phụ (móc/dây treo). Hook lấy điểm chính; phụ nhắc một nhịp.

## Điểm mới ở v3.8.17

Câu giá phải nói combo/cặp/bộ khi listing ghi rõ số lượng. `[Combo 2 Cái]` không bị cắt khỏi tên. SKU màu vẫn lấy combo từ tiêu đề.

## Điểm mới ở v3.8.16

Về lại 3.8.9: Grok nhận đủ góc SP thật sau skipPhotos (tối đa 8). Gỡ nhịp đọc đều, combo poster, khóa cảnh sau và cắt 4 ảnh. Ví dụ nhịp thoại là bài khăn tắm.

## Điểm mới ở v3.8.15

Grok nhận tối đa 4 ảnh identity. Lấy SP tối đa 6. Collage trùng cùng bộ chỉ giữ một.

## Điểm mới ở v3.8.14

Writer giữ nguyên layout cả bộ. Không viết stands out / isolate / so hai cỡ. Gỡ 3.8.12 vẫn giữ.

## Điểm mới ở v3.8.13

Gỡ 3.8.12. Chọn ảnh combo giữ như 3.8.11.

## Điểm mới ở v3.8.11

Studio tự chọn ảnh combo: gửi Grok một ảnh cả bộ đúng số món listing, dù poster có chữ shop. Không cần tick tay. Bỏ lưới so sánh, màu khác, ảnh gấp khi đã có ảnh đứng. Không bịa thêm dụng cụ cho đủ bộ.

## Điểm mới ở v3.8.10

Grok đọc đều từ câu mở tới CTA. Không chậm đầu rồi tăng tốc cuối. Cười im ngắn sau lời mời giỏ được.

## Điểm mới ở v3.8.9

Gửi Grok tự bỏ ảnh lệch dáng bán: lưới so sánh, chỉ hộp, ảnh gấp phẳng khi đã có ảnh đứng. Writer đánh `skipPhotos`. Ảnh thước đo vẫn dùng nếu đó là bếp đứng. Prompt giữ số chân–quai, không đổi kiểu gấp.

## Điểm mới ở v3.8.8

Mọi sản phẩm: một SKU, đúng số bộ phận. Grok không nhân bản món, không thêm quai/nắp/dây rời, không bịa chất lỏng trong đồ rỗng.

## Điểm mới ở v3.8.7

Số giây gửi Grok khớp nhịp đọc thật (~3,9 tiếng/giây). Lời mời giỏ rơi sát cuối clip, không chừa khoảng im.

## Điểm mới ở v3.8.6

Hàng đợi tự gửi Grok và tự xác nhận. Chip ảnh / nút Xóa trên ô chat được bấm giúp, không cần xóa tay. Không dừng ở «Cần duyệt» khi Grok đã nhận tin nhưng ô chat còn chữ rác.

## Điểm mới ở v3.8.5

Grok nhận toàn bộ ảnh sản phẩm đã chọn ở Bước 2. AI chỉ xếp góc rõ lên trước, không còn gửi 1 ảnh. Writer API vẫn dùng tối đa ba góc để mô tả nhận diện.

## Điểm mới ở v3.8.4

Ảnh shop chỉ làm mẫu nhận diện. Studio yêu cầu quay cảnh mới và giữ đúng dáng, bố trí, màu sắc, nhãn thật cùng số bộ phận. Cảnh khó có thể dùng hình toàn sản phẩm để lời thoại giải thích.

Với API và ảnh sản phẩm, AI đề xuất 1–3 ảnh cùng phân loại trong lần viết thoại. Thẻ Video cho xem ảnh tham chiếu trước khi gửi. Nếu chỉ có poster, ưu tiên một ảnh có sản phẩm rõ nhất. ChatGPT Web, ảnh thay đổi sau khi viết hoặc phản hồi thiếu chỉ số hợp lệ sẽ dùng bộ ảnh đã chọn. Studio không tách nền hay xóa chữ trực tiếp trên tệp ảnh.

## Điểm mới ở v3.8.3

Creative Freedom dùng cách dẫn cảnh V6 trong khung V7. Khi tạo prompt mới, mỗi mốc thời gian gắn với một ý thoại và điều cần thấy ở sản phẩm. Grok có thể giữ một góc qua nhiều câu. Người dẫn xuất hiện theo nội dung. Chế độ chỉ tay, chỉ sản phẩm và tách clip vẫn theo lựa chọn của bạn.

Tải lại tiện ích tại `chrome://extensions`, mở lại bảng điều khiển và tạo prompt mới. Nếu đã đặt hướng dẫn riêng trong ChatGPT Project, xem [hướng dẫn cập nhật](docs/PROJECT-INSTRUCTIONS.md).

## Điểm mới ở v3.8.2

- Gửi Grok dùng đúng số giây trong Master Prompt. Video ghi 20 giây không còn bị đổi thành 30 giây lúc gửi.

## Điểm mới ở v3.8.1

- Trang Prompt (Kịch bản bán hàng) cùng kiểu giao diện với các bước còn lại: thẻ sản phẩm, thanh chọn 15s / 30s linh hoạt và Có Min / Chỉ tay, nút viết rõ, phần tùy chỉnh đóng lại.

## Điểm mới ở v3.8.0

- Trang Prompt trở lại Kịch bản bán hàng: viết thoại bằng API hoặc ChatGPT Web, duyệt một bản, rồi dựng một Master Prompt V7 cho cả video.
- GPT không còn chia clip hay gợi ý danh sách góc quay. Thời lượng mặc định là 30 giây linh hoạt (khoảng 23–30 giây nói).
- Gửi Grok dùng đúng prompt đã tạo. Vẫn báo «Video đã xong» khi video xuất hiện trên tab Grok.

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
