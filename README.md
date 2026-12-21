# TikTok Affiliate Studio 2.7.52

Tiện ích Chrome Manifest V3. Lấy thông tin TikTok Shop, chọn ảnh, giữ nhân vật và gửi Master Prompt đã lưu sang Grok hoặc Muse. Nhận link qua Telegram.

**2.7.52 đã gỡ trang Prompt và toàn bộ phần tạo prompt** (API, ChatGPT Web, bản nháp V7, bot viết thoại). Lấy sản phẩm, ảnh, nhân vật ở Video → Nâng cao, và nút **Đưa vào chat Grok / Muse** vẫn dùng được khi sản phẩm đã có prompt lưu sẵn. Chưa có prompt thì không gửi Grok và bot không tự viết prompt mới.

Các mục phía dưới mô tả trình viết thoại trước khi gỡ. Extension hiện không chạy các bước đó.

**Master Prompt V7** áp dụng cho cả **15s** và **30s linh hoạt**. Chọn sản phẩm, phân loại, nhân vật và thời lượng. Để trống **Bối cảnh và trang phục** để AI thiết kế theo sản phẩm. Các lựa chọn nhập tay được lưu cho lần sau, kể cả Telegram. Tạo lại prompt để dùng V7. Bản đã lưu giữ nguyên nội dung.

Từ **2.7.23**, Studio hướng dẫn AI chọn chuyển động theo từng ý thoại cho mọi loại sản phẩm. Khi thao tác cần đổi trạng thái, lắp ghép hoặc tiếp xúc chính xác, cảnh bắt đầu với kết quả đã có trong ảnh hoặc một chi tiết nhìn thấy rõ. Vẫn có thể cầm, mang và sử dụng sản phẩm tự nhiên. Khi tạo thoại mới, Studio ưu tiên giữ trọn ý trước khi cắt sang đặc điểm tiếp theo.

Xem [mẫu CWELL 15 giây](docs/samples/cwell-straightener-v7.txt) được dựng từ lời thoại và kế hoạch mẫu. Nếu ChatGPT Project đang bắt buộc định dạng cũ, cập nhật [hướng dẫn Project](docs/PROJECT-INSTRUCTIONS.md) hoặc để trống link để dùng ChatGPT thường.

Trong [mẫu ALLTOU 15 giây](docs/samples/alltou-shaver-v7.txt), máy cạo lông nằm cạnh túi đang mở. Khi nhắc khóa du lịch, máy quay tiến gần nút điều khiển. Cảnh cuối vẫn thấy trọn máy.

Ở chế độ **30s linh hoạt**, OpenAI viết một mục tiêu hình ảnh ngắn cho từng ý thoại trong cùng lượt viết. Grok tự chọn góc quay, cách chuyển cảnh, biểu cảm và cử chỉ. Với **Character UGC · Min** có ảnh nhân vật, AI chọn lúc người dẫn xuất hiện theo từng câu, kể cả nhiều cảnh liền nhau. Khi thao tác khó dựng, ưu tiên để người dẫn giải thích bên sản phẩm. Khi cần xem rõ một chi tiết, chỉ quay sản phẩm và giữ cùng giọng đọc. Chọn **Hands-only UGC** nếu muốn quay tay và sản phẩm.

Khi dùng API, xem nhãn **Người dẫn** hoặc **Thuyết minh** và sửa **Mục tiêu hình ảnh** ở tab **Cảnh**. Nếu câu mới không còn khớp với mục tiêu cũ, Studio ưu tiên để người dẫn giải thích khi có ảnh nhân vật và chế độ cho phép. Studio giữ lại hình bạn sửa tay. Hướng dẫn nhắm tới khoảng 70–90% thời lượng thấy rõ sản phẩm, gồm cả đầu và cuối. Studio chưa đo thời lượng xuất hiện trong video thành phẩm.

Với sản phẩm đặt trên sàn hoặc treo trên tường, AI có thể giữ sản phẩm đứng yên và dùng hành động của nhân vật, phụ kiện đi kèm hoặc kết quả sử dụng để minh họa từng câu thoại. Xem [mẫu cân điện tử](docs/samples/smart-scale-stable-v7.txt) và [mẫu decor Tết](docs/samples/tet-han-hoan-stable-v7.txt). Khi dùng API, mỗi bản thoại có mục tiêu riêng. Nếu bạn sửa mất cụm thoại gắn với mục tiêu đó, Studio chuyển sang mục tiêu chung và giữ nguyên nội dung bạn đã sửa tay.

Studio lọc một số câu dễ gây hiểu nhầm trong lời thoại. Hãy kiểm tra lại video thành phẩm, phân loại, giá và thông tin sản phẩm trước khi đăng. Xem [hướng dẫn TikTok Shop về nội dung gây hiểu lầm](https://seller-vn.tiktok.com/university/essay?knowledge_id=6837791128323842) và [quy định về nội dung tạo bằng AI](https://seller-vn.tiktok.com/university/essay?knowledge_id=6832782790018833&lang=vi-VN).

## Cập nhật trên máy đang dùng

1. Mở `chrome://extensions` trong hồ sơ Chrome đang dùng Studio.
2. Bấm **Tải lại** ở TikTok Affiliate Studio rồi mở lại bảng điều khiển. Kiểm tra phiên bản **v2.7.52**.
3. Khi cài mới, bật **Chế độ dành cho nhà phát triển**, bấm **Tải tiện ích đã giải nén** và chọn thư mục chứa `manifest.json`. Đường dẫn dự án hiện tại là `D:\Grok Automation`.

**Khi ChatGPT đã xong và hiện «Đã sao chép vào bộ nhớ tạm»:** mở Prompt → ChatGPT Web → Ctrl+V vào ô **Dán prompt** → **Lưu prompt đã dán**. Hoặc bấm **Lấy prompt từ tab ChatGPT** (tự lấy DOM/clipboard).

Nên dùng lại thư mục và hồ sơ cũ để tiếp tục dùng lịch sử, nhân vật và cấu hình. Tệp ZIP mã nguồn không chứa dữ liệu người dùng lưu trong Chrome.

## Tự động từ TikTok Shop qua ChatGPT Web đến Grok

1. Đăng nhập TikTok Shop, ChatGPT và Grok trong cùng hồ sơ Chrome. Ở **Prompt → ChatGPT Web**, kiểm tra **Link GPT Project**. Dùng trang chính của Project đã cấu hình theo [hướng dẫn V7](docs/PROJECT-INSTRUCTIONS.md), hoặc xóa link để dùng ChatGPT thường với mẫu hướng dẫn của Studio.
2. Ở **Video → Link chat Grok**, lưu link bot hoặc cuộc trò chuyện muốn nhận prompt. Nếu để trống, Studio ưu tiên tab Grok đang dùng, sau đó đến tab Grok gần nhất, hoặc mở grok.com nếu chưa có tab nào.
3. Ở **Sản phẩm**, bật **Tự động ChatGPT Web → Grok**, dán link TikTok Shop rồi bấm **Lấy SP**. Công tắc mặc định tắt và được lưu cho các lượt sau. Giữ Chrome mở. Nếu TikTok yêu cầu captcha, giải tay rồi bấm **Tiếp tục lấy sản phẩm**.
4. Mỗi lượt có hướng dẫn V7, dữ liệu sản phẩm, lựa chọn thủ công và tối đa 6 ảnh sản phẩm đã loại trùng. Thời lượng theo tab Prompt, mặc định 30 giây. Nếu cần chọn SKU hoặc sửa giá trước, hãy tắt tự động và dùng quy trình thủ công.
5. Studio chờ tối đa 5 phút, kiểm tra đúng lượt chat, thời lượng và 9 mục V7 rồi lưu prompt vào dự án. Grok nhận prompt và chính các ảnh sản phẩm đó. Nếu dùng nhân vật có ảnh tham chiếu, Studio gửi thêm tối đa 4 ảnh nhân vật riêng vào Grok. Khi chọn chỉ quay tay hoặc thiếu ảnh nhân vật, Studio yêu cầu video không lộ mặt.

**Nếu đã lấy sản phẩm và muốn tự chọn ảnh**, bật công tắc sau khi lấy SP, chọn ảnh rồi mở **Prompt → ChatGPT Web → Gửi ChatGPT → Chờ kết quả → Gửi Grok**. Nút **Chỉ gửi sang GPT Project** dừng ở ChatGPT. Cả hai nút đều mở tab riêng, chỉ đính kèm một lần và chờ tối đa 45 giây cho ảnh cùng nút gửi. Nếu tab cũ còn bản nháp 12 ảnh, đừng gửi bản nháp đó.

**Telegram** cũng dùng chế độ Web khi bật công tắc trên. Để tự xử lý từng link, bật **Nhận link**, **Tự lấy sản phẩm** và **Prompt + Grok** trong **Hàng đợi**. Bot gửi ảnh bìa, giá và link, không gửi caption. File video vẫn gửi tay ở tab Video. Khi tắt công tắc Web, các lượt tạo prompt tiếp theo từ Telegram dùng lại API theo cấu hình cũ.

**Khi có lỗi**, kiểm tra thông báo ở Sản phẩm hoặc Hàng đợi và mở đúng tab bị dừng. Không bấm gửi lần nữa nếu Grok đã nhận. Nếu đã có prompt, mở **Lịch sử → chọn sản phẩm → Video** để xem lại. Nếu ô Grok đã có bản nháp, xử lý bản nháp trước khi bấm **Đưa vào chat Grok**. Khi hàng đợi dừng, dùng **Lấy tiếp** sau khi xử lý xong. Chế độ Web không tự chuyển sang API khi gặp lỗi.

## Tạo video thủ công hoặc dùng API

1. **Sản phẩm** — Dán link TikTok hoặc mã sản phẩm. Nếu gặp captcha, giải thủ công và bấm **Tiếp tục lấy sản phẩm**. Nếu tải lại không có ảnh và đã có bản tốt, Studio giữ bản đã lưu và hiện cảnh báo. Kiểm tra lại giá trước khi dùng.
2. **Ảnh** — Chọn ảnh đúng phân loại, ưu tiên ảnh thấy rõ sản phẩm. Mỗi lần tạo dùng tối đa 6 ảnh sản phẩm. **Tải ảnh đã chọn** lưu `product.json`, `description.md` và `images/selected/ref_…` trong `Downloads/TikTok Products/{product_id}/`.
3. **Prompt** — Chọn **15s** hoặc **30s linh hoạt**, phân loại, cách nói giá và nhân vật. Chọn **Không lộ mặt** để tắt ảnh nhân vật cho sản phẩm này, kể cả khi đã có nhân vật mặc định. Nếu đã dựng cảnh có người, tạo lại kịch bản trước khi gửi Grok. Muốn dùng API, nhập khóa và mô hình được tài khoản hỗ trợ trong **Nâng cao**. Nút **Gửi sang ChatGPT Web** dùng giao diện ChatGPT đã đăng nhập và chỉ gửi ảnh sản phẩm.
4. **Thoại** — Với nội dung tạo bằng API, mỗi dòng là một cảnh. Có thể dán cả đoạn để chia theo thời lượng. Đọc lại các chỗ ngắt ở **Cảnh**. Mẫu V7 đồng bộ lời thoại giữa Thoại, Cảnh và Prompt. Khi sửa cấu trúc hoặc dùng prompt tự nhập, kiểm tra trực tiếp nội dung trong **Prompt**.
5. **Kiểm tra** — Xem các cảnh báo về giá, phân loại, lời thoại và thời lượng. Số tiếng là ước lượng dựa trên văn bản. Tốc độ thật còn phụ thuộc giọng đọc.
6. **Video** — Đăng nhập Grok, chọn đúng cuộc trò chuyện và kiểm tra ảnh đính kèm. Trạng thái đã gửi phản ánh thao tác nhấn nút trong chat. Hãy xem video thực tế trước khi đăng. Video hoàn tất vẫn được chọn và gửi về Telegram thủ công.

## Xem và chọn lời thoại

Chọn **Tự chọn** để AI giới thiệu món như đang nói với một khách. AI chọn chi tiết và thứ tự kể theo sản phẩm. Nếu một đặc điểm tự nó đã đủ rõ, câu chuyện có thể dừng ở đó rồi mời khách xem giỏ. Muốn chủ động chọn kiểu mở, dùng **Nhấn giá**, **Hỏi đáp** hoặc **Lợi ích**.

Lời thoại giữ giọng nữ miền Nam, mặc định gọi “các bác” và kết bằng một câu mời xem giỏ. Đổi cách gọi hoặc sắc thái trong **Phong cách lời thoại**. Studio gợi ý rút câu có cả mã mẫu và giá, và nhắc khi phần sau lặp lại ý mở đầu. Các gợi ý giữ nguyên lời đã duyệt.

Trong **Prompt → Cách mở đầu → Mẫu thoại yêu thích**, dán vài câu bạn thích, cách mỗi mẫu bằng một dòng trống. Dùng tối đa 1.800 ký tự. Studio lưu mẫu trên máy và gửi kèm yêu cầu viết thoại cho các sản phẩm tiếp theo, kể cả khi dùng Telegram. Các ví dụ cũng có trong bản sao chép cho ChatGPT. Tránh nhập thông tin riêng tư. Studio che một số cách ghi giá thông dụng và yêu cầu AI chỉ tham khảo cách nói. **Xóa mẫu** để dùng lại các ví dụ minh họa có sẵn. Mẫu chỉ ảnh hưởng lần viết mới.

**15s** gợi ý 52–60 tiếng. **30s linh hoạt** ưu tiên 95–125 tiếng, khoảng 23–30 giây. AI có thể nói ngắn gọn khi món hàng đơn giản hoặc vượt 30 giây nếu còn điều hữu ích. Studio ưu tiên bổ sung ý vào phần giữa, giữ giọng đọc liền mạch khi đổi hình. Câu chỉ hướng dẫn thao tác mặc định, như nhấc ấm để dây nằm lại, không được dùng để kéo dài thoại.

Với **API OpenAI**, nếu bản đầu chưa tới khoảng 23 giây, Studio có thể gọi thêm tối đa một lượt trước khi duyệt. Điều kiện là có ít nhất ba dữ kiện khác nhau sau khi lọc và còn chi tiết có vẻ chưa được nhắc. Studio so sánh theo từ và cụm từ nên có thể bỏ sót cách nói khác của cùng một ý. Bản mới phải dài hơn, có thêm chi tiết ở phần giữa và vượt qua kiểm tra nội dung. Nếu lượt bổ sung lỗi, Studio giữ bản đầu. Phí của lượt này hiện ở **Bổ sung ý** dù Studio chọn bản nào. Bot dùng API cũng áp dụng quy tắc này. ChatGPT Web và bản sao chép thủ công nhận cùng hướng dẫn độ dài trong một yêu cầu.

Ở chế độ linh hoạt, thời lượng có thể ngắn hoặc dài hơn 30 giây. Studio ước tính khoảng 4,1 tiếng mỗi giây, đã tính cả nhịp nói tự nhiên. Ví dụ, 79 tiếng tương ứng khoảng 19 giây. Với ChatGPT Web, Studio đọc số giây từ mục VIDEO OBJECTIVE và đối chiếu với các mốc cảnh. Đây là thời lượng yêu cầu gửi cho Grok. Hãy xem lại video để kiểm tra nhịp đọc và câu cuối.

Với API 15 giây, Studio yêu cầu một câu dự phòng cho từng bản trong cùng lượt viết. Khi bản ngắn, Studio chỉ cân nhắc thêm câu có cụm dữ kiện đầy đủ khớp nguồn, có ý mới và qua kiểm tra lời thoại. Studio cũng có thể rút vế dẫn của lời mời quá dài. Các bước này chạy trước khi duyệt, không sửa lời đã duyệt. Chỉ bản được chọn đi vào prompt V7. Số token có thể tăng.

- Mở **Xem dữ liệu API & prompt viết thoại** và bấm **Xem trước lời nhắc** để đọc dữ liệu đầu vào, System prompt, cấu trúc JSON đầu ra hoặc toàn bộ yêu cầu. Thao tác xem trước chạy trên máy. Sau khi tạo thành công, xem lại yêu cầu thực tế trong cùng lần mở bảng và cùng dự án. Ảnh được thay bằng số thứ tự. Khóa API không nằm trong phần xem này. Nội dung có thể chứa lịch sử kênh và thông tin nhân vật, hãy lưu ý khi chia sẻ.
- Studio đọc mô tả và thông số, lọc câu chào, liên hệ, nội dung lặp và một số lời quảng cáo. Danh sách gửi AI gồm tối đa 20 điểm với tổng độ dài 3.200 ký tự sau khi xếp ưu tiên. Thông tin từ shop chưa được xác minh độc lập. Cảnh báo dữ kiện mâu thuẫn dựa trên các mẫu nhận diện, có thể bỏ sót. Đối chiếu phân loại, giá và ảnh trước khi đăng.

- Trong **Prompt**, mở **Điểm bán và nguồn dữ liệu** để xem tên món, phân loại, chi tiết, cụm giá và số đã bán nếu có. Đây là phần tóm tắt đầu vào. API còn nhận ảnh, dữ liệu sản phẩm, cài đặt và các quy tắc biên tập.
- Trong **Cách mở đầu**, chọn **Tự chọn**, **Nhấn giá**, **Hỏi đáp** hoặc **Lợi ích**. Thiết lập áp dụng khi viết trong bảng điều khiển và trở về tự chọn khi mở lại bảng. Bot Telegram dùng chế độ tự chọn. Giá có thể nằm sau điểm bán. Nếu chưa xác minh được giá hoặc đã chọn bỏ giá, nút **Nhấn giá** sẽ tắt.
- Trong **Phong cách lời thoại**, nhập cách xưng hô, giọng văn hoặc cách mở đầu bạn thích. Ví dụ “Hỏi giá này mua được gì, trả lời ngay bằng món khách nhận được. Chốt nhẹ trong một câu.” Cài đặt này tự lưu và áp dụng cho cả tác vụ API từ Telegram. Giọng đọc trong V7 vẫn là nữ miền Nam.
- **Lượt viết** dùng dữ liệu sản phẩm, giá theo phân loại và lịch sử kênh. Mặc định Studio có thể gửi tối đa 6 ảnh sản phẩm ở độ chi tiết thấp. Tắt **Dùng ảnh sản phẩm khi viết thoại** để chỉ gửi chữ cho API. Grok nhận ảnh tham chiếu khi chuẩn bị video. Nếu có nhiều phân loại, đối chiếu ảnh và giá trước khi tạo.
- **Chỉ viết 1 bản (duyệt tay)** tạo một bản để bạn đọc và sửa trước khi dựng cảnh. Các gợi ý dựa trên dữ liệu và từ khóa, chưa đo hiệu quả chuyển đổi.
- Trong cùng lượt viết, AI có thể đưa thêm một câu mở khi câu này nối được với phần còn lại. Studio so sánh cả đoạn khi đổi câu mở. Khi có phương án phù hợp, bấm **Đổi riêng câu mở** để dùng câu đang xem trước. Bấm lại để đổi về. Thao tác này chạy trên máy và giữ phần thân đã sửa. Khi bạn tự viết lại câu đầu, nút đổi câu sẽ ẩn. **Khôi phục** đặt lại toàn bộ bản đang chọn.
- Giữ bảng mở và bấm **Dựng cảnh với bản đã chọn** trong 30 phút. Trong lúc duyệt, **Kết quả lần tạo trước** vẫn chứa prompt cũ. Studio kiểm tra lại dữ liệu và lời đã sửa, chia câu theo cụm ý rồi phân bổ thời gian khi dựng prompt tại máy. Chỉ bản được duyệt mang theo chỉnh sửa. Đổi sản phẩm, ảnh, mô hình hoặc thiết lập viết thoại có thể làm bản duyệt hết hiệu lực.
- **Viết thoại + prompt Grok** và Telegram dùng bản được ưu tiên. AI trả về định hướng, cảnh và cách đọc trong cùng lượt viết. Với API, cả hai chế độ có thể yêu cầu viết thêm một lần khi thoại quá ngắn. Studio giữ nguyên lời bạn đã duyệt.
- Trong **Kết quả → Phân tích → So sánh lúc tạo thoại**, xem bản mặc định, các ý nhận diện qua từ khóa và cảnh báo cho từng bản được giữ. Đây là thông tin lúc tạo, không thay đổi khi sửa thủ công. Từ khóa có thể bỏ sót cách diễn đạt khác hoặc khớp một phần. Hãy đối chiếu với thông tin shop trước khi đăng.
- **Dựng cảnh** chạy tại máy. Studio ghép hình ảnh và hướng dẫn đọc theo cụm lời thoại. Khi sửa lời ở tab **Thoại** hoặc **Cảnh** trong bản API linh hoạt mới, Studio cập nhật thời lượng và các mốc cảnh tự sinh cùng nhau. Nếu đã sửa trực tiếp mục tiêu hoặc mốc cảnh trong prompt, hãy kiểm tra lại thời lượng thủ công. Các hình bạn sửa tay vẫn được giữ.
- Mỗi lượt có thể phát sinh phí. Bảng hiển thị ước tính cho lần tạo hiện tại. Nếu dựng cảnh lỗi, bấm lại nút dựng cảnh trong phần duyệt hoặc dùng lại chế độ tự động ban đầu trong cùng phiên Chrome trong 30 phút kể từ khi viết thoại. Studio dùng lại bản đã lưu khi dữ liệu vẫn khớp. Bấm **Chỉ viết 1 bản (duyệt tay)** lần nữa sẽ gọi lượt viết mới.
- Bấm **Đến kết quả** để mở bản đã lưu. Trong **Thoại**, xem câu mở, số tiếng và thời lượng ước tính. Bấm số tiếng dưới ô chỉnh sửa để chuyển tới cảnh tương ứng. Các thao tác này chạy tại máy.
- Studio ưu tiên bản phù hợp cách mở đầu đã chọn và ít lỗi giá, phân loại, phụ kiện, nhịp đọc. Các bản trùng nội dung, thiếu lời hoặc có lỗi dữ kiện có thể bị loại. Chuyển qua lại giữa các bản còn lại trong tab **Thoại**. Các chỉnh sửa được giữ riêng. Mỗi lần gửi Grok chỉ dùng bản đang chọn. Telegram tự dùng bản được ưu tiên.
- Bản cũ vẫn mở bình thường. Muốn có ba góc bán hàng, tạo lại nội dung. Nút **Gửi sang ChatGPT Web** dùng ChatGPT Web và vẫn yêu cầu một Master Prompt.
- Với 5,4K lượt bán, có thể nói “hơn năm ngàn lượt bán”. Đây là số bán của trang sản phẩm, không thể suy ra số người mua riêng biệt hoặc mức hài lòng của khách.

## Cách nói giá

Studio và tác vụ tự động từ Telegram ưu tiên **Chưa tới / Tầm**. Mức giá thật vẫn hiển thị trong dữ liệu sản phẩm và tin nhắn đối chiếu. Video dùng cụm giá gần nhất theo các mốc tròn, cao hơn giá thật tối đa 6%. Chỉ dùng “chưa tới” khi giá thật thấp hơn mốc. Tránh đọc giá nếu thiếu bằng chứng, chỉ có khoảng giá hoặc chưa xác định được phân loại.

| Giá bán | Cách đọc gợi ý |
|---|---|
| 34.999đ | Chưa tới ba mươi lăm ngàn |
| 99.000đ | Chưa tới một trăm ngàn |
| 100.000đ | Tầm một trăm ngàn |
| 189.000đ | Chưa tới hai trăm ngàn |

Ví dụ minh họa cho nồi lẩu điện bốn lít giá 189.000đ có kèm xửng hấp, khi các chi tiết này đã được xác minh.

> Chưa tới hai trăm ngàn, vừa nấu lẩu vừa hấp tôm được luôn.  
> Nồi bốn lít, có sẵn xửng hấp đi kèm.  
> Nước lẩu sôi bên dưới, tôm với rau hấp riêng bên trên. Bày lên bàn cũng gọn, khỏi kê thêm một cái nồi nữa.  
> Ưng kiểu hai tầng thì xem trong giỏ nha.

Có thể chọn đọc đúng giá, để AI quyết định hoặc không nói giá. Kiểm tra giá khi đăng vì giá trên TikTok có thể thay đổi. Để áp dụng hướng dẫn mới cho video cũ, hãy tạo lại nội dung.

## Telegram

Trong **Hàng đợi**, lưu token, bật nhận link và nhắn bot từ tài khoản của bạn để liên kết cuộc trò chuyện riêng. Kiểm tra đúng mã chat. Có thể tắt tự lấy sản phẩm hoặc tự tạo prompt. Khi đổi token, hãy liên kết lại chat. Hàng đợi chứa tối đa 80 mục. Nếu đầy mục đang xử lý, bot báo các link cần gửi lại.

Studio lần lượt mở các link trên cùng một tab TikTok chạy nền và tự đóng tab này khi hàng đợi hoàn tất. Tab bị lỗi hoặc thiếu dữ liệu được giữ lại để kiểm tra. Nếu bạn chuyển sang xem tab, ghim tab hoặc chuyển sang trang khác, Studio sẽ dùng tab nền mới cho link sau. Tính năng tự đóng chỉ áp dụng cho tab do hàng đợi tạo.

Khi TikTok yêu cầu captcha, bot gửi link đó về Telegram, giữ tab riêng và tiếp tục các link khác nếu đang bật **Tự lấy sản phẩm** hoặc chạy **Lấy hết**. Mỗi mục captcha được giữ đến khi bạn xử lý hoặc xóa. Vào **Hàng đợi**, bấm **Mở captcha** tại đúng sản phẩm, giải tay rồi bấm **Tiếp tục** trên cùng dòng. Lệnh `/status` cho biết số mục captcha và tiến độ các link khác.

Khi tạo nội dung gặp giới hạn, lỗi giá hoặc chưa gửi được vào Grok, kiểm tra mục bị dừng. Dùng **Đưa Grok** để xử lý lại mục đó và **Lấy tiếp** hoặc **Lấy hết** để chạy hàng chờ. Nếu gián đoạn giữa lúc tạo prompt, kiểm tra cuộc trò chuyện trước khi gửi lại.

**Grok báo “Một số tệp không thể hiển thị”** — Với lượt mới do Studio gửi, tiện ích tự bấm **Thử lại** trong khung lỗi tệp tối đa hai lần, cách nhau ít nhất 20 giây. Nếu sau lần thứ hai 20 giây vẫn còn lỗi, hàng đợi đánh dấu **Cần kiểm tra**, báo Telegram và chuyển sang link tiếp. Studio không gửi lại prompt hay bấm tạo lại video. Tính năng này cũng hoạt động khi gửi từ tab **Video**. Xem tiến trình trong nhật ký. Tải lại tab hoặc đổi cuộc trò chuyện có thể làm gián đoạn theo dõi.

Nếu chỉ thấy caption, chưa tìm được nút thử lại an toàn hoặc vẫn chưa thấy video sau khi cảnh báo biến mất, Studio chờ thêm khoảng 90 giây trước khi chuyển mục sang **Cần kiểm tra**. Khi Grok đang tạo video, Studio tiếp tục chờ trong giới hạn 12 phút của lượt gửi. Nút tải ảnh hoặc nút tạo video hoạt động trở lại chưa đủ để xác nhận hoàn tất.

Sau khi gửi prompt, nếu quá 12 phút vẫn chưa xác nhận được video, Studio báo qua Telegram, đánh dấu **Cần kiểm tra** và tiếp tục hàng đợi. Bot không tự gửi lại prompt cũ. Trước khi gửi sản phẩm tiếp theo, Studio kiểm tra các tab Grok. Nếu video trước vẫn đang tạo, Studio chờ tối đa 12 phút. Nếu vẫn chưa thể gửi, bot giữ prompt mới, báo **chưa gửi** và chuyển sang mục tiếp theo.

Khi cập nhật, Studio tự gỡ trạng thái tạm dừng cũ do hết thời gian chờ Grok. Nếu **Nhận link** và **Tự lấy sản phẩm** đang bật, bot tiếp tục các link đang chờ. Những lỗi khác như đóng tab Grok khi đang chờ hoặc giá chưa hợp lệ vẫn có thể tạm dừng hàng đợi. **Xóa đã xong** giữ các mục **Cần kiểm tra**. Hãy xem lại video trước khi bấm **Đưa Grok** vì thao tác này có thể tạo video trùng.

API có thể phát sinh phí. Studio kiểm tra ngưỡng 5 USD trước từng lượt theo ngày UTC và bảng giá ước tính trong mã nguồn. Lượt đang chạy vẫn có thể vượt ngưỡng. Mô hình chưa có bảng giá hoặc phản hồi thiếu số token không được cộng vào mức ước tính. Kiểm tra chi phí thực tế trong tài khoản API. Khóa API và bot token được lưu ở `chrome.storage.local`. Dự án và ảnh nhân vật nằm trong IndexedDB của hồ sơ Chrome.

## Kiểm thử

Chạy tại thư mục dự án bằng Node.js 24 và PowerShell.

```powershell
Get-ChildItem -Path scripts -Filter 'test-*.mjs' | ForEach-Object {
  node $_.FullName
  if ($LASTEXITCODE -ne 0) { throw $_.Name }
}
```

Nếu đã có `playwright-core` và Chromium tương ứng, chạy `node scripts/test-grok-recovery.cjs` để kiểm tra xử lý lỗi tệp trong hồ sơ tạm. Các bài kiểm thử quy trình Web và giao diện API nằm trong `scripts/test-web-flow.cjs` và `scripts/test-browser.cjs`.
