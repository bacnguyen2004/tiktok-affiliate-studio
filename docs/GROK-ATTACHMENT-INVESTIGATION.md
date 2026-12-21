# Kiểm tra ảnh cũ xuất hiện sau khi reload Grok

## Bằng chứng đã kiểm tra

Người dùng mở chat mới, gõ tay `hi`, rồi reload; tin nhắn xuất hiện `@image.jpg` và ảnh từ sản phẩm trước. Trường hợp này xảy ra mà không bấm **Đưa Grok**. Ảnh gửi bằng Studio cũng có thể hiện đúng trước reload nhưng đổi sau reload. Hai biểu hiện phù hợp với trạng thái được Grok khôi phục khi tải lại, nhưng chưa đủ để xác định lỗi nằm ở bản nháp phía trình duyệt hay bản ghi phía máy chủ Grok.

| Thành phần | Kết quả kiểm tra mã nguồn |
| --- | --- |
| Attachment ID | Studio không tạo, lưu hoặc dùng attachment ID của Grok. Studio chỉ chuyển `File` sang ô tải; ID sau upload do Grok quản lý. Không thể đọc ID thực tế chỉ từ mã extension. |
| Ảnh tạm | `packChatGptImages` tạo khóa `gptWebImages:<thời gian>:<UUID>` riêng cho mỗi lần đóng gói. `GET_GPT_WEB_IMAGES` chỉ trả ảnh khi hàm gửi được truyền đúng khóa đó. Khóa được xóa sau khi hàm gửi kết thúc; bản 2.6.75 bổ sung dọn trên các đường lỗi trước bước gửi. |
| Hàng đợi | `telegramQueue` lưu trạng thái sản phẩm, không lưu attachment ID hoặc FileList. Khi service worker khởi động lại, mục `producing` chuyển thành `ready` kèm nhắc kiểm tra, không tự gửi lại. Lượt `pending` mới có thể chạy theo cấu hình bot nhưng mở tab Grok mới. |
| Ô soạn Grok | `grok-fill.js` chỉ chạy khi background gọi `chrome.scripting.executeScript` trong tác vụ Đưa Grok. Hàm không cài listener hay timer sống qua reload. |
| `chrome.storage.local` | Lưu cấu hình, dự án, hàng đợi và nhật ký; không có khóa attachment ID hoặc hàng đợi upload Grok. |
| `chrome.storage.session` | Giữ bộ ảnh tạm theo UUID, prompt đang chờ và tiến độ. Ảnh tạm không tự phát vào Grok; cần tác vụ đang chạy và đúng UUID. |
| `localStorage` / `sessionStorage` của grok.com | Studio không đọc hoặc ghi các kho này. Trạng thái thực tế của Grok cần được kiểm tra trên tab Grok đang đăng nhập. |
| Content script | `manifest.json` chỉ đăng ký content script thường trực cho ChatGPT. Grok không có content script chạy khi mở chat mới hoặc reload. |

## Kết luận và giới hạn

Theo mã hiện tại, reload Grok hoặc gõ tay `hi` không có đường gọi nào để Studio tự gắn ảnh. Nếu tái hiện vẫn xảy ra khi tắt riêng Affiliate Studio, nguồn khôi phục ảnh chắc chắn ở Grok hoặc một tiện ích khác. Muốn xác định chính xác attachment ID cũ đến từ bản nháp hay phản hồi máy chủ, cần so sánh dữ liệu Network và Storage của **cùng chat trước/sau reload** trong DevTools; phiên làm việc này chưa có kết nối tới tab Chrome nên chưa thu được các ID đó.

Đã sửa lỗi dọn dẹp độc lập trong Studio: khóa ảnh tạm được giải phóng kể cả khi mở tab, kiểm tra điều kiện hoặc tiêm hàm gửi thất bại. Không xóa ảnh Min, cấu hình hay lịch sử sản phẩm.
