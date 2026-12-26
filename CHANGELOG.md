# Changelog

## 3.8.38 — Mở TikTok Shop web (2026-12-26)

- Bước 1 Auto: nút **Mở TikTok Shop** trên Step 1 mở `https://www.tiktok.com/shop` (tái dùng tab Shop nếu đã mở). Chưa tự tìm hay lấy SP.

## 3.8.37 — Combo gửi đủ form (2026-12-26)

- Loại đơn: 1 thumb ô Kích thước. Combo: poster + từng cây cùng màu (dẹt/tròn xám), không gallery, infographic, loại khác màu.
- Grok đóng gói đúng số thumb identity (1–4), không cắt còn 1 rồi morph form giữa clip.

## 3.8.36 — Bắt buộc nhắc kích thước đã xác minh (2026-12-26)

- Thêm `src/core/product-size.js`: lấy kích thước / số đo / dung tích / size có thật theo thứ tự phân loại đã chọn → tên sản phẩm → thông số → mô tả. Bỏ qua công suất, điện áp, pin, góc xoay, giá và số lượng combo.
- Nhiều phân loại kích cỡ mà chưa chọn: nói khoảng cỡ có thật («từ ba mươi tới năm mươi phân»), không nói như chỉ có một cỡ. Đã chọn phân loại: dùng đúng cỡ đó.
- Có kích thước: khối «KÍCH THƯỚC — BẮT BUỘC» nằm trong chỉ dẫn chính (lượt viết và lượt kéo dài) và `product.size` trong dữ liệu gửi GPT; lồng tự nhiên vào phần giữa, giữ hook giá ở câu đầu. Không có kích thước: dặn không bịa.
- Review cảnh báo (không chặn) «Trang có ghi kích thước (…) nhưng thoại chưa nhắc» khi thoại không nói số đo nào, kể cả số đọc bằng chữ.
- Giữ nguyên hook giá v3.8.35, luật combo, xoay cách nói giá và giọng @linatran121.

## 3.8.35 — Quay lại hook giá ở câu đầu (2026-12-26)

- Mặc định «Tự chọn» (và «Nhấn giá») khi có giá đã xác minh: câu đầu tiên là hook giá kiểu @linatran121, dùng đúng cụm `variety.priceLine` đã xoay («chưa tới», «gần», «hơn … xíu», «loanh quanh»…).
- Luật giá không còn bảo đặt giá «cuối phần giữa hoặc trước câu mời giỏ»; giá chỉ nói một lần ở câu đầu, không nhắc lại cuối bài. Khối «HOOK GIÁ — BẮT BUỘC» nằm trong chỉ dẫn chính, cả lượt viết lẫn lượt kéo dài.
- Combo/cặp/bộ: câu hook giá đầu tiên vẫn bắt buộc nói số lượng (ví dụ «Cả combo 2 cái …»).
- Không có giá xác minh hoặc chọn không nói giá: giữ hook thường, không bịa giá. «Hỏi đáp» / «Lợi ích» giữ cách mở đã chọn.
- Review cảnh báo «Câu đầu chưa mở bằng giá (hook giá)» và khi giá bị nhắc lại phía sau; vẫn báo thiếu số lượng combo.

## 3.8.34 — 15s khóa 15 giây, mọi loại SP (2026-12-24)

- Clip 15s không còn bị rút thành 13s theo số tiếng. Writer mọi SKU: 58–66 tiếng, nói hơi nhanh hết 15s.
- Grok 15s: nói hơi nhanh, chốt 0,5s cuối. Bản 30s không đổi.

## 3.8.33 — Thoại 15s đủ clip (2026-12-24)

- Clip 15s viết 58–66 tiếng, Grok nói hơi nhanh, chốt giỏ 0,5s cuối. Không để hết lời khoảng giây 11.
- Bản 30s không đổi (90–105 tiếng đọc, khung linh hoạt).

## 3.8.32 — Không thay thumb SKU bằng gallery (2026-12-24)

- `resolveProductImageUrls` không còn fallback 7 ảnh `selectedImages` khi đã có list SKU.
- Service worker đóng gói đúng URL panel gửi (1 thumb), không lấy gallery trong IndexedDB.

## 3.8.31 — Chat Grok mới, không nhét ảnh cũ (2026-12-24)

- Tab Grok luôn load chat trống trước khi đính ảnh. Không gửi vào thread đang «Suy nghĩ» với 7 ảnh gallery.
- Có SKU thì đóng gói đúng 1 thumb; banner ghi `đóng gói 1 thumb SKU, v3.8.31`.

## 3.8.30 — Gửi Grok đúng 1 thumb SKU (2026-12-24)

- Đường gửi Grok không còn fallback sang 7 ảnh gallery khi đã có ô Kích thước.
- Panel và background cùng `pickGrokProductUrls`: tối đa 1 ảnh phân loại đang chọn.

## 3.8.29 — Đúng 1 ảnh phân loại đang chọn (2026-12-24)

- Grok chỉ nhận thumb ô Kích thước của loại đang tick. Combo 2 chổi xám = 1 poster combo, không kèm dẹt/tròn/xanh.

## 3.8.28 — Grok tự lấy ảnh ô Kích thước (2026-12-24)

- Không cần bấm lại phân loại: có thumb Kích thước thì Grok bỏ gallery/infographic/ảnh nhân vật.
- Combo xám vẫn là poster combo + dẹt/tròn xám.

## 3.8.27 — Grok chỉ nhận ảnh ô Kích thước (2026-12-24)

- Chọn phân loại thì Grok chỉ đính thumb ô Kích thước. Loại đơn: đúng 1 thumb. Combo xám: poster combo + dẹt/tròn xám, không gallery, infographic, loại xanh.
- Bước 1 và Bước 3 cùng một SKU. Writer cũng nhận đúng bộ ảnh đó.

## 3.8.26 — Quét lại ảnh phân loại (2026-12-24)

- Nút «Quét lại ảnh phân loại» trên trang SP.
- Scrape thumb Kích thước: không bỏ chip nhỏ, khớp dẹt/tròn/combo từ JSON + DOM.

## 3.8.25 — Ảnh ô Kích thước theo phân loại (2026-12-24)

- Lấy thumb từng SKU từ JSON/ô Kích thước (dẹt / tròn / combo).
- Chọn phân loại thì ưu tiên ảnh đúng loại, bỏ thumb loại khác.
- Trang SP: bấm phân loại hiện ngay ảnh thumb để kiểm tra tool lấy đúng.

## 3.8.24 — Chỉ gửi ảnh đúng SKU sang Grok (2026-12-24)

- Writer đã chọn `referencePhotos` thì Grok chỉ nhận đúng các tấm đó, không kèm ảnh loại khác (combo tròn/dẹt).
- skipPhotos nhận tới 8 tấm. Hint bước Grok: cầm-khoe, một dáng SP.

## 3.8.23 — Đổi trang phục từng vid (2026-12-22)

- Khóa mặt Min; không copy áo trên ảnh nhân vật. Từng video một bộ đồ thường ngày khác.
- Ô Trang phục nhân vật nếu điền thì vẫn dùng đúng bộ đó.

## 3.8.22 — Cảnh 2 cùng nhịp Cảnh 1 (2026-12-22)

- Cảnh 2 (15s) là take UGC mới: đúng SP như ảnh, đổi cảnh được, Min cầm-khoe nếu món cầm tay.
- Không khóa phòng/form. Không bắt Grok merge hai clip.

## 3.8.21 — Trả Grok về UGC cầm-khoe (2026-12-22)

- Clip mẫu `export_1797939519005.mp4` là Grok cầm món tự nhiên trước khi chồng luật «đứng cạnh / không cầm».
- Grok lại được cầm/khoe khi size và dáng món cho phép. Writer vẫn chọn thao tác nhẹ theo SKU (3.8.20).
- Không dựng kịch 3 nhịp USB. Không để món cầm tay đứng bàn hoặc treo móc làm dáng chính.

## 3.8.20 — Thao tác nhẹ theo từng món (2026-12-22)

- Writer tự chọn một thao tác nhẹ đúng cách dùng SKU (cầm đèn pin, để chảo, khoe khăn). Cầm/grip được vào `sceneGoals.visual`.
- Vẫn cấm bấm nút, tháo máy, nâng bằng dây/quai, và biến móc treo thành dáng chính cả video.

## 3.8.19 — Xoay khuôn nói giá giữa các video sát nhau (2026-12-22)

- Nhớ 2–3 khuôn giá gần nhất từ thoại đã lưu (`tầm` gồm khoảng/chỉ độ/mới có tầm, `chưa tới`, `gần`, `hơn … xíu`, `loanh quanh`) và chọn `variety.priceLine` ngoài các khuôn đó.
- Writer phải dùng đúng cụm đã chọn; không chép khuôn «tầm … thôi á» từ bài khăn tắm sang SKU khác.

## 3.8.18 — Điểm chính / tính năng phụ lúc gửi writer (2026-12-22)

- Packet API tách `mainPoints` (lý do mua) và `sidePoints` (móc/dây treo, túi, nam châm đáy). Writer mở bài và giữa bài từ điểm chính; tính năng phụ nhắc tối đa một nhịp.

## 3.8.17 — Câu giá phải nói combo/cặp/bộ (2026-12-22)

- Giữ tag shop kiểu `[Combo 2 Cái]` trong tên gửi writer (không còn bị cắt như quà tặng).
- SKU chỉ là màu vẫn lấy số lượng combo từ tiêu đề. Luật giá bắt buộc gắn «cả combo 2 cái …» vào đúng câu giá, không nói như giá 1 món.

## 3.8.16 — Về lại 3.8.9 (2026-12-22)

- Khôi phục nguyên bản 3.8.9 vì vid lúc đó ổn nhất: skipPhotos (lưới so sánh, infographic, chỉ hộp, variant khác, ảnh gấp khi đã có ảnh đứng), Grok nhận đủ góc SP thật còn lại (tối đa 8), không giữ combo poster, không khóa cảnh sau, không cấm stands out, không cắt còn 4 ảnh.
- Gỡ nhịp đọc đều 3.8.10. Prompt lại chốt lời mời giỏ vào 0,5 giây cuối.
- Ví dụ nhịp thoại vàng đổi sang bài khăn tắm đã gửi; không chép bộ năm cái hay giá chín mươi ngàn sang SKU khác.

## 3.8.15 — Grok tối đa 4 ảnh identity (2026-12-22)

- Lấy SP tối đa 6 ảnh. Gửi Grok tối đa 4, ưu tiên ảnh cả bộ. Bỏ collage trùng cùng một set. SP Tết không còn đẩy 8 poster giống nhau.

## 3.8.14 — Writer không dựng dao đứng / so cỡ (2026-12-22)

- Writer không viết “stands out”, isolate, hay VIDEO OBJECTIVE so hai cỡ dao. Mọi beat giữ nguyên layout cả bộ. Không khóa cảnh sau kiểu 3.8.12.

## 3.8.13 — Giữ như 3.8.11 (2026-12-22)

- Gỡ khóa cảnh sau của 3.8.12. Chọn ảnh combo và prompt giữ như 3.8.11.

## 3.8.11 — Tự giữ ảnh cả bộ (2026-12-22)

- Writer tự chọn ảnh combo/set: ảnh thấy đủ số món trong listing được xếp lên trước và gửi Grok, dù có chữ shop hay “mua N tặng N”. Không cần tick tay.
- Chỉ bỏ lưới so sánh món khác, infographic che SP, hộp không hàng, màu/mẫu khác, ảnh gấp khi đã có ảnh đứng. Prompt cấm bịa thêm dụng cụ cho đủ bộ.

## 3.8.10 — Nhịp đọc đều (2026-12-22)

- Prompt Grok: một nhịp nói từ câu đầu tới lời mời giỏ. Không giữ cảnh mở lâu rồi đọc gấp phần sau.
- Timestamp chỉ cắt hình, không đổi tốc độ nói. Cười im ngắn sau CTA được.

## 3.8.9 — Tự bỏ poster shop khi gửi Grok (2026-12-22)

- Writer đánh `skipPhotos` (lưới so sánh, infographic, chỉ hộp, variant khác, ảnh chỉ thấy lúc gấp khi đã có ảnh đứng). Đưa Grok bỏ các ảnh đó, vẫn gửi đủ góc SP thật.
- Ưu tiên ảnh đứng/mở làm nhận diện, kể cả ảnh có thước đo. Prompt giữ outline, số chân, quai, nắp; không đổi kiểu gấp.

## 3.8.8 — Một SKU, đúng số bộ phận (2026-12-22)

- Lock hình cho mọi sản phẩm: một đơn vị (hoặc đúng số bộ trong listing), không nhân bản để lộ góc khác, không thêm/tháo/nhân quai–nắp–dây–chân–nút. Đồ rỗng không bịa dầu, nước, thức ăn.
- Prompt cũ lúc gửi Grok được nâng lock này. Writer chỉ mô tả một cấu hình đã gắn.

## 3.8.7 — Bỏ khoảng im cuối video (2026-12-22)

- Ước nhịp Grok 3,9 tiếng/giây (trước 3,6) để số giây trong prompt khớp lúc đọc xong, không chừa 2–3 giây im sau CTA.
- Prompt yêu cầu lời mời giỏ rơi vào 0,5 giây cuối; không giữ nụ cười câm sau thoại.

## 3.8.6 — Tự xác nhận gửi Grok, không cần bấm Xóa (2026-12-22)

- Hàng đợi tự bấm Gửi lại, tự gỡ chip ảnh / nút Xóa trên ô chat Grok, và nhận tin đã gửi khi ô còn @ảnh hoặc chữ rác.
- Không còn dừng ở «Cần duyệt» chỉ vì Studio chưa thấy ô chat trống ngay sau khi bấm gửi.

## 3.8.5 — Gửi đủ ảnh đã chọn sang Grok (2026-12-22)

- Bước 4 gửi toàn bộ ảnh sản phẩm đã chọn, không còn cắt còn 1–3 ảnh AI đề xuất. Góc rõ xếp trước khi có chỉ số hợp lệ.
- Thẻ Video ghi số ảnh sẽ gửi. Writer API vẫn chọn tối đa ba góc để mô tả nhận diện.

## 3.8.4 — Ảnh shop làm tham chiếu (2026-12-22)

- Dựng cảnh mới từ đầu, giữ đúng sản phẩm và số bộ phận. Bỏ bố cục poster, huy hiệu, chữ quảng cáo và hình sản phẩm lặp trên hộp.
- Khi viết bằng API có ảnh, yêu cầu chọn tối đa ba góc rõ của cùng phân loại trong lần viết hiện có. Bảng Video hiển thị ảnh sẽ gửi. Đổi bộ ảnh sẽ bỏ lựa chọn tự động cũ.
- Ưu tiên góc thấy trọn sản phẩm. Giảm cảnh thao tác nắp, quai, nút, màn hình và cảnh quay quá sát bảng điều khiển.

## 3.8.3 — Creative Freedom (2026-12-22)

- Dùng hướng dựng hình V6 cho cả 15 giây và 30 giây linh hoạt, giữ cấu trúc 9 mục V7. Mỗi ý thoại có mục tiêu hình ảnh. Grok tự chọn góc quay, cử chỉ và nhịp chuyển cảnh.
- Không áp số góc quay hoặc vị trí người dẫn khi gửi prompt mới. Chế độ tách clip vẫn giữ một cú máy cho mỗi phần.
- Phân biệt kích thước đọc bằng lời như “cỡ ba mươi nhân sáu mươi xen ti mét” với giá tiền.

## 3.8.2 — Gửi đúng số giây đã ghi (2026-12-22)

- Nhãn «20 giây · một video» và dòng «Create a complete 20-second…» trong Master Prompt được gửi nguyên văn sang Grok.
- Bỏ bước kéo prompt 16–29 giây lên 30 giây lúc bấm gửi. Lời thoại và mốc cảnh không đổi.
- Viết thoại không còn báo sai giá khi lời dùng mốc miệng đúng SKU («trăm rưỡi», «khoảng trăm tư», «chỉ độ…», «nhỉnh… một xíu») hoặc khi «mấy chục cái» chỉ là số lượng.

## 3.8.1 — Giao diện trang Kịch bản bán hàng (2026-12-22)

- Trang Prompt dùng cùng thẻ, nút và ô nhập với bước 1, 2 và 4.
- Thời lượng và phong cách nằm ngay trên nút viết. Giá, nhân vật, cách mở đầu, giọng và API nằm trong «Tùy chỉnh kịch bản & API», đóng mặc định.
- Nút viết giữ câu «Viết thoại + prompt Grok». Thời lượng hiện trên thanh chọn, không nhồi vào nhãn nút.
- Cách viết thoại và Master Prompt V7 không đổi.

## 3.8.0 — Khôi phục trang Kịch bản bán hàng và backend viết một video (2026-12-22)

- Trả lại toàn bộ trang Prompt đã xóa: Kịch bản bán hàng, giá/SKU, 15 giây hoặc 30 giây linh hoạt, Character UGC / Hands-only, cách mở đầu, API OpenAI và ChatGPT Web, duyệt thoại, rồi kết quả (thoại, ngoại hình, cảnh, Master Prompt, caption).
- Nút «Viết thoại + prompt Grok» gọi lại backend cũ: GPT chỉ viết lời thoại, Studio dựng một Master Prompt V7 cho cả video. Không còn GPT đạo diễn chia clip và góc quay.
- Bản 30 giây linh hoạt vẫn ưu tiên khoảng 95–125 tiếng (khoảng 23–30 giây). Không cắt thoại thành các clip 8 giây.
- Bước 4 gửi nguyên văn Master Prompt đã tạo (VIDEO OBJECTIVE hoặc Product Showcase) sang Grok, không viết lại thành lưới cảnh.
- Giữ nhận diện video Grok đã xong từ bản 3.7.1.

## 3.7.2 — Viết trọn lời thoại trước, rồi mới chia clip theo nhịp câu (2026-12-22)

- GPT đạo diễn làm theo thứ tự: (1) viết trọn lời thoại bán hàng tiếng Việt trước (fullVoiceover, thường ~85–125 âm tiết, không cắt ngắn để vừa 2 clip); (2) chia lời thoại đã hoàn chỉnh tại ranh giới câu thành số clip Grok mà lời thoại cần (thường 3–4, tối đa 5; mỗi clip ~24–38 âm tiết); (3) dựng góc quay cho từng clip theo đúng luật cảnh sản phẩm của bản 00:01.
- Bỏ bảng chọn thời lượng/số clip trước ("~15s: 2 clip", "~20s", "~24s", "~30s") và quy định 2–4 clip. Giới hạn số clip tối đa nâng từ 4 lên 5, nên kế hoạch 5 clip không còn bị gộp.
- normalizeDirectorPlan giữ fullVoiceover (hoặc ghép từ lời thoại từng clip nếu GPT không trả). Nếu GPT không trả clip hoặc các clip làm mất một phần fullVoiceover thì tự chia fullVoiceover theo câu. Số giây mỗi clip vẫn tính theo âm tiết lời thoại của clip đó.
- Bước 3: dòng gợi ý đổi thành "GPT viết trọn lời thoại bán hàng trước, rồi tự chia clip và góc quay theo đúng nhịp câu."
- Giữ nguyên luật cảnh/sản phẩm/nhận diện video Grok của bản 00:01, luật thoại @linatran121 và tự nâng model lên gpt-6.2-sol của v3.7.1.

## 3.7.1 — Trả cảnh và giọng về kiểu cũ, nhận đúng video Grok đã xong (2026-12-21)

- Giữ nguyên lời thoại tiếng Việt của bản GPT đạo diễn. Prompt gửi Grok không còn lưới 7 góc máy đứng yên ("Hard cut", "front three-quarter", "Item stationary"). Mỗi clip còn một mục tiêu hình: Dialogue là nhân vật nói cạnh sản phẩm, Voiceover là sản phẩm một mình trong khi cùng giọng nói tiếp.
- Giọng trở lại câu miền Nam liền mạch: một giọng nữ miền Nam nói gần, đọc đúng các câu đã viết, giọng không đổi khi cắt cảnh, chỉ lip sync khi thấy miệng, không nhạc nền.
- Dự án mới lưu đúng góc GPT đã chọn, không ghi đè bằng lưới góc cố định. Dự án đã lưu theo lưới cũ được viết lại prompt khi mở Bước 3 hoặc Bước 4, lời thoại giữ nguyên.
- Nhận video Grok đã xong không dừng khi Grok chuyển từ trang chủ sang hội thoại mới. Theo dõi được lưu qua lần tải trang, chỉ dừng khi đổi lượt gửi hoặc sang một hội thoại khác. Side Panel đổi trạng thái thành "Video đã xong" khi thấy video, và hiện "Đang tạo video" trong lúc chờ.
- Thoại chuẩn giọng @linatran121 (Linh Ăn Vặt, bản an toàn TikTok Shop): GPT đạo diễn được thêm luật cấm đọc thông số kiểu tờ rơi ("công suất một ngàn rưỡi oát", "xem chiếc ấm hai lít rưỡi này với em nha"), dịch thông số sang cảm giác dùng thật, kèm ví dụ SAI vs ĐÚNG. Phần cảnh/góc máy/sản phẩm giữ nguyên.
- Model: thêm src/core/openai-model.js. Nếu model đã lưu còn là mặc định cũ gpt-5.4-mini (hoặc trống/gpt-4o-mini) thì tự nâng lên gpt-6.2-sol đúng một lần (cờ migratedModelTo62Sol); sau đó lựa chọn thủ công trong Cài đặt được giữ nguyên.

## 3.7.0 — GPT đạo diễn nhiều góc quay: tách clip Grok và góc quay (2026-12-21)

- Bước 3: bỏ hẳn ô chọn "Thời lượng" (6 chế độ) và "Định dạng cảnh". GPT tự đạo diễn là quy trình duy nhất: tự chọn thời lượng (~15–30s), 2–4 clip Grok (~7–10s mỗi clip) và 3–8 góc quay (thường 2 góc mỗi clip, 3–5s mỗi góc). Trong "Tùy chọn nâng cao" chỉ còn "Cách nói giá" và "Bối cảnh". Lựa chọn chế độ cũ đã lưu được tự chuyển về GPT đạo diễn.
- Tách "clip Grok cần tạo" và "góc quay người xem thấy": mỗi clip trong JSON đạo diễn có mảng `shots` ({ timeRange, subject, actionVi, angleEn }). Nếu GPT bỏ trống shots thì tự tạo 2 nhịp; dự án cũ (v3.5/v3.6) cũng được bổ sung 2 góc để hiển thị.
- Nhịp thoại nhanh kiểu TikTok Affiliate ~3,8–4,2 âm tiết/giây: số giây mỗi clip = âm tiết / 3,9 + 0,4s, giới hạn 6–12s (`computeClipDurationSeconds`). GPT được hướng dẫn: 15s → 3–4 góc, 55–65 âm tiết; 20s → 4–5 góc, 75–85; 24s → 3 clip × 8s, 5–6 góc, 85–100; 30s → 6–8 góc, 105–125.
- Hook đánh vào nhu cầu/vấn đề (không mở bằng câu khen chung chung như "vừa xinh vừa tiện"); nhân vật chỉ chiếm ~20–30% thời lượng (hook + CTA), sản phẩm ~70–80%; một giọng nữ miền Nam (@linatran121) xuyên suốt.
- Prompt Grok mỗi clip (~80–130 từ, ngắn gọn, tích cực) mô tả 2 góc quay kèm một cú cắt cảnh rõ ràng ("Hard cut at 4s."). Clip không có cảnh nhân vật sẽ đặt `includeCharacterPhotos: false` (chỉ gửi ảnh sản phẩm).
- Thẻ "Lời thoại tiếng Việt": nhãn tổng kiểu "3 clip Grok · 6 góc quay · ~24s · 92 âm tiết (~3.8 âm tiết/s)"; mỗi clip hiện số giây, nhãn Nhân vật / Cận SP, 2 góc quay kèm mốc thời gian + mô tả tiếng Việt, lời thoại và số âm tiết.
- Bước 4: nút gửi ghi rõ từng clip, ví dụ "Gửi Clip 1 (8s · 2 góc · Nhân vật) → Grok", gửi prompt 2 góc nguyên văn (`compactDirectorPrompt: true`).

## 3.6.2 — Bỏ phần tạo ảnh SP sạch ở Bước 2 (2026-12-21)

- Gỡ hoàn toàn thẻ "Ảnh SP sạch gửi Grok (Tiết kiệm)" ở Bước 2 (nút "Tạo 2 ảnh SP sạch (OpenAI)", "Xóa ảnh sạch", công tắc "Ưu tiên gửi ảnh sạch", trạng thái và ảnh thu nhỏ). Bước 2 trở lại như v3.5.0: chỉ chọn ảnh sản phẩm gốc và nhân vật.
- Gỡ xử lý tạo ảnh sạch ở nền (GENERATE_CLEAN_REFS, SET_CLEAN_REFS_PREFS) và các hằng CHEAP_IMAGE_* trong gpt-image.js.
- Gửi Grok trở lại dùng đúng danh sách ảnh sản phẩm đã chọn như v3.5.0 (không ưu tiên ảnh sạch, không giới hạn 2 ảnh gốc). Xóa src/core/grok-refs.js và dòng tóm tắt ảnh ở Bước 4.
- Xóa kiểm thử scripts/test-clean-refs.mjs.
- Giữ nguyên toàn bộ tính năng v3.5.0 (GPT Director 2–4 cảnh, auto-duration, Prompt 2 tầng, xem trước lời thoại tiếng Việt, link Project Grok tùy chỉnh, gpt-6.2-sol mặc định, văn phong @linatran121).
- Ảnh sạch đã lưu trước đây trong dự án (cleanProductImages) không còn được dùng.


## 3.6.1 — Đổi model ảnh sạch sang gpt-image-2.5-sunburst (2026-12-21)

- OpenAI đã ngừng gpt-image-1, gpt-image-1-mini và gpt-image-1.5. Ảnh SP sạch ở Bước 2 giờ dùng mặc định gpt-image-2.5-sunburst với quality "low", vẫn tạo 2 góc (Chính diện + Góc 3/4).
- Thứ tự dự phòng cho ảnh sạch: gpt-image-2.5-sunburst, gpt-image-2.6-sunburst, gpt-image-2.
- Danh sách dự phòng ảnh cũ (IMAGE_MODEL_FALLBACKS) thay gpt-image-1.5 bằng gpt-image-2.
- Dòng mô tả ở Bước 2 và trạng thái đang tạo ghi gpt-image-2.5-sunburst (low).


## 3.6.0 — Ảnh SP sạch gửi Grok bằng model ảnh rẻ nhất (2026-12-21)

- **Mới: thẻ "Ảnh SP sạch gửi Grok (Tiết kiệm)" ở Bước 2 (Ảnh)**, ngay dưới lưới ảnh sản phẩm.
  - Nút "Tạo 2 ảnh SP sạch (OpenAI)" tạo 2 ảnh studio nền sạch: Chính diện và Góc 3/4, dùng các ảnh sản phẩm đang chọn làm tham chiếu. Model mặc định là gpt-image-1-mini với quality "low" để tốn ít chi phí nhất; nếu model không dùng được thì lần lượt thử gpt-image-1.5, gpt-image-1, gpt-image-2.5-sunburst.
  - Nút "Xóa ảnh sạch", công tắc "Ưu tiên gửi ảnh sạch" (bật sẵn), dòng trạng thái và ảnh thu nhỏ kèm nhãn góc.
  - Ảnh sạch được lưu vào dự án (cleanProductImages, useCleanRefsForGrok) nên vẫn còn sau khi tải lại.
  - Prompt tạo ảnh cấm rõ hộp đóng gói, hộp carton, dây điện cuộn/lỏng/lủng lẳng, phễu hay phụ kiện không liên quan, sticker/banner khuyến mãi của shop; giữ đúng thân, màu, nắp, tay cầm và đế sạch của sản phẩm.
- **Ưu tiên ảnh khi gửi Grok**: nếu có ảnh sạch và công tắc đang bật, Grok chỉ nhận 1–2 ảnh SP sạch thay cho ảnh listing gốc. Nếu chưa có ảnh sạch, các chế độ đạo diễn/tách cảnh chỉ gửi tối đa 2 ảnh SP gốc đầu tiên thay vì 4–6 ảnh. Cảnh cận SP vẫn không gửi ảnh nhân vật. Ảnh sạch không ghi đè danh sách ảnh đã chọn của dự án.
- **Bước 4** có dòng tóm tắt ảnh sẽ gửi, ví dụ "Đang dùng: 2 ảnh SP sạch (OpenAI) + ảnh nhân vật" hoặc "Đang dùng: 2 ảnh SP gốc (nên tạo ảnh sạch ở Bước 2)", và dải ảnh xem trước hiện đúng các ảnh sẽ gửi.
- **Kiểm thử**: thêm scripts/test-clean-refs.mjs.


## 3.5.0 — GPT API Director Mode: GPT tự đạo diễn 2–4 cảnh với prompt Grok ngắn, tích cực (2026-12-21)

- **Mới: chế độ "GPT tự đạo diễn — Linh hoạt 2–4 cảnh (Khuyên dùng)"** (gpt-director), nằm đầu danh sách thời lượng ở Bước 3.
  - Khi bấm Tạo Prompt, OpenAI API (model đã cấu hình, mặc định gpt-6.2-sol) đóng vai đạo diễn video affiliate TikTok Shop: tự chọn 2, 3 hoặc 4 cảnh theo tính năng thật của sản phẩm, xen kẽ cảnh nhân vật và cảnh cận sản phẩm, giọng an toàn kiểu @linatran121 ("em" / "các bác" / "anh em"), có hook tự nhiên, bằng chứng sản phẩm thật và lời mời giỏ hàng ấm áp. Không đọc mã SKU/model, không đếm ngược hay khan hiếm giả, không hứa freeship chưa xác minh.
  - GPT trả JSON (rationale, caption, environment, scenes). File mới src/core/director-scenes.js đọc được cả JSON thô lẫn khối JSON có hàng rào markdown, sửa dấu phẩy thừa, đưa số cảnh về 2–4, tính âm tiết và số giây từng cảnh (6–15 giây), và đánh dấu cảnh cận SP không gửi ảnh nhân vật.
  - Mỗi cảnh thành một prompt Grok ngắn, chỉ mô tả tích cực (không còn danh sách luật phủ định dài): dòng thời lượng 9:16 một cú máy, bối cảnh chung + hình ảnh cảnh, một câu giữ liên tục từ Cảnh 1 (từ cảnh 2), và dòng âm thanh giọng nữ miền Nam với đúng lời thoại.
  - Dự án cũ đã có Master Prompt V7 mà chưa tạo lại: chế độ này tự suy ra 2–3 cảnh ngắn từ Master Prompt để giao diện và nút gửi vẫn dùng được ngay.
  - directorScenes và directorRationale được lưu vào dự án nên vẫn còn sau khi tải lại. Tạo lại bằng V7 hoặc lấy prompt từ ChatGPT Web sẽ xoá kế hoạch đạo diễn cũ.
- **Giao diện**:
  - Khung "Lời thoại tiếng Việt" hiện huy hiệu dạng "GPT đạo diễn 3 cảnh · … âm tiết · Tổng ~…s (…s + …s)", một dòng lý do của GPT nếu có, và 2–4 khối cảnh kèm nhãn "Nhân vật" hoặc "Cận SP · chỉ gửi ảnh SP", số giây, số âm tiết và lời thoại.
  - Ngăn kỹ thuật thu gọn hiện prompt Grok ngắn của từng cảnh, kèm số từ và nút sao chép.
  - Bước 4 có thanh grok-director-scene-bar với 2–4 nút, ví dụ "Gửi Cảnh 1 (9s · Mở hook) → Grok". Mỗi nút gửi prompt ngắn của cảnh đó nguyên văn (compactDirectorPrompt: true), không bị thêm luật chất lượng, sửa nhân vật hay kéo thời lượng; cảnh cận SP chỉ gửi ảnh sản phẩm.
- **Kiểm thử**: thêm scripts/test-director-scenes.mjs (kèm scripts/fixtures/kettle30.txt).


## 3.4.0 — Tự tính số giây từng cảnh theo lời thoại + tab Prompt gọn 2 tầng (2026-12-21)

- **Mới: chế độ `Tự tính giây theo thoại — 3 cảnh (Khuyên dùng)`** (`auto-split3`), nằm đầu danh sách thời lượng và là mặc định khi chưa từng chọn chế độ nào. Khi tạo prompt, backend vẫn nhận 30 giây làm mục tiêu.
  - `computeSceneDurationSeconds(syllables)` = `min(15, max(6, ceil(syllables / 3.6 + 1.5)))`: tính theo nhịp đọc thực tế của Grok (khoảng 3,6 tiếng/giây), cộng 1,5 giây thở, giới hạn trong 6–15 giây.
  - `splitPromptIntoThreeScenes(prompt, { autoDuration: true })` tính số giây riêng cho từng cảnh. Mỗi cảnh ghi `DURATION: <N> seconds`, `SINGLE CONTINUOUS <N>-SECOND SHOT (Part X of 3 …)`, và mốc thời gian được tính lại về 0–N giây theo số tiếng. Kết quả trả về `sceneDurations`, `totalDurationSec` và `sceneMeta[i].durationSec`.
  - Ở chế độ tự tính, một cảnh chỉ hiện cảnh báo màu vàng khi trên 48 âm tiết (ngay cả 15 giây cũng khó đọc kịp). Cảnh 2 vẫn chỉ có tay và không gửi ảnh nhân vật; các luật chống lỗi, giữ liên tục, không chỉ tay và không đứng hình vẫn giữ nguyên.
  - Khung "Lời thoại tiếng Việt" ở chế độ này hiện tổng thời lượng, ví dụ `115 âm tiết · Tổng ~38s (9s + 14s + 15s)`, và số giây của từng cảnh trong tiêu đề khối.
  - Ở Bước 4, nhãn 3 nút gửi hiện số giây của từng cảnh, ví dụ `Gửi Cảnh 1 (9s · Hook) → Grok`. Khi gửi, cảnh giữ đúng `DURATION: <N> seconds`, không bị kéo lên 30 giây và không bị thêm luật 3–4 cảnh.
  - Các chế độ `30-split3`, `30-split`, `30`, `15` vẫn hoạt động như trước.
- **Tab Prompt gọn 2 tầng**:
  - Tầng 1 luôn hiện: thẻ tạo prompt (chọn thời lượng/chế độ; Định dạng cảnh, Cách nói giá và Bối cảnh nằm trong mục `Tùy chọn nâng cao` thu gọn) cùng hai nút tạo prompt, rồi đến thẻ `Lời thoại tiếng Việt`.
  - Tầng 2 là ngăn `Xem / chỉnh prompt kỹ thuật (Tiếng Anh & từng cảnh)` (`details-technical-prompt`), đóng sẵn. Ngăn này chứa Master Prompt tiếng Anh, các nút lấy/dán/sao chép và prompt chi tiết từng cảnh.
  - Caption và hai nút Lưu Prompt / Tiếp sang Bước 4 vẫn hiện bên dưới ngăn, để không phải mở ngăn mới lưu được.
- **Kiểm thử**: mở rộng `scripts/test-split-scenes.mjs`.

## 3.3.1 — Hiện lời thoại tiếng Việt ở mục Prompt để kiểm tra nhanh (2026-12-21)

- **Mới: khung "Lời thoại tiếng Việt (Check nhanh)"** ngay phía trên ô Master Prompt ở Bước 3, để xem lời thoại mà không phải cuộn qua phần hướng dẫn hình ảnh bằng tiếng Anh.
  - Tiêu đề có huy hiệu tóm tắt dạng `<tổng> âm tiết · ~<giây ước tính>s / <thời lượng>s`. Huy hiệu màu xanh khi lời thoại nằm trong thời lượng, màu vàng khi quá dài. Thời gian ước tính tính theo nhịp đọc thực tế của Grok (khoảng 3,6 tiếng/giây, tính cả mã model, số và đơn vị).
  - Nút **Sao chép thoại** sao chép phần lời thoại tiếng Việt.
  - Khung tự cập nhật khi prompt được tạo, được tải từ dự án cũ, được sửa tay, hoặc khi đổi thời lượng/chế độ tách cảnh:
    - `30-split3`: 3 khối `Cảnh 1 · 10s · Mở hook`, `Cảnh 2 · 10s · Cận SP`, `Cảnh 3 · 10s · Chốt CTA`, mỗi khối có số âm tiết (màu vàng khi trên 38) và đúng lời thoại của cảnh đó.
    - `30-split`: 2 khối `Cảnh 1 · 15s`, `Cảnh 2 · 15s`, mỗi khối có số âm tiết (màu vàng khi trên 58).
    - `30` hoặc `15`: toàn bộ lời thoại kèm mốc thời gian từng cảnh.
    - Khi chưa có prompt: hiện dòng `Chưa có lời thoại — bấm Tạo Prompt ở trên để xem.`
- **Hàm dùng chung** `extractVoiceoverPreview(promptText, mode)` trong `src/core/split-scenes.js` tách lời thoại; giao diện chỉ hiển thị kết quả bằng textContent nên nội dung prompt không thể chèn HTML.
- **Kiểm thử**: thêm kiểm tra cho khung xem lời thoại vào `scripts/test-split-scenes.mjs`; `scripts/test-ui-integrity.mjs` kiểm tra các ID mới có đúng một lần và không có ID trùng.

## 3.3.0 — Chế độ 30 giây tách 3 cảnh × 10s cho video bán hàng (2026-12-21)

- **Mới: `splitPromptIntoThreeScenes()`** trong `src/core/split-scenes.js` (chế độ 2 cảnh × 15s vẫn giữ nguyên). Hàm tách Master Prompt V7 30 giây thành 3 prompt Grok độc lập, mỗi prompt 10 giây, mỗi cảnh là một cú máy liên tục:
  - **Cảnh 1 — Nhân vật mở hook**: trung cảnh cố định, nhân vật đứng cạnh sản phẩm đang đặt yên trên bàn. Không cắt cảnh chen, không bàn tay rời, không chuyển cảnh cận, không bóng mờ chồng hình, không nhấc đế hay dây điện.
  - **Cảnh 2 — Cận cảnh sản phẩm, chỉ có tay**: cận cảnh trong đúng căn bếp/bàn và ánh sáng như Cảnh 1, không có mặt hay đầu nhân vật. Mục CHARACTER được thay bằng `Hands-only product demonstration. No face, no head, and no presenter body on camera. Natural voice-over only.`, mọi lời thoại chuyển thành Voiceover. Metadata `includeCharacterPhotos: false`.
  - **Cảnh 3 — Nhân vật chốt CTA**: trung cảnh cố định, có ghi chú giữ nguyên nhân vật, trang phục, phòng, ánh sáng và sản phẩm như Cảnh 1; không chỉ tay, không nhấc đế/dây điện, chuyển động nhẹ tới khung hình cuối.
  - Chia lời thoại theo số tiếng đọc thực tế, mục tiêu khoảng 30–36 tiếng mỗi cảnh, cảnh báo khi trên 38 tiếng. Nếu chia theo cảnh nguyên bị lệch, điểm chia được dời tới dấu phẩy hoặc cuối câu gần nhất. Toàn bộ lời thoại được giữ nguyên thứ tự. Mốc thời gian mỗi cảnh được tính lại về 0–10 giây theo số tiếng. Các câu nói về cắt cảnh hay chuyển cảnh mờ được bỏ hoặc viết lại.
- **Gửi Grok** (`src/background/grok.js`): nhận `skipCharacterPhotos: true` / `includeCharacterPhotos: false`. Prompt cận cảnh Cảnh 2 cũng tự được nhận diện, nên chỉ gửi ảnh sản phẩm. Prompt 10 giây một cú máy không bị thêm luật 3–4 cảnh, không bị thêm luật 15 giây và không bị kéo lên 30 giây. Cảnh 2 không bị thêm lại các luật yêu cầu nhân vật lên hình.
- **Giao diện**:
  - Bước 3 có thêm lựa chọn `30 giây — Tách 3 cảnh × 10s (Bán hàng tốt nhất)` ở đầu danh sách. Khi tạo prompt vẫn gửi 30 giây cho backend. Lựa chọn tách cảnh được ghi nhớ.
  - Mục tách cảnh ở Bước 3 hiện 3 thẻ khi chọn 3 × 10s, mỗi thẻ có nhãn vai trò, số tiếng (màu vàng khi trên 38 tiếng với 10s, trên 58 tiếng với 15s), ô xem prompt và nút sao chép. Khi chọn 2 × 15s, mục này hiện 2 thẻ như trước.
  - Bước 4 hiện 3 nút `Gửi Cảnh 1 (10s · Hook) → Grok`, `Gửi Cảnh 2 (10s · Cận SP) → Grok`, `Gửi Cảnh 3 (10s · CTA) → Grok` khi chọn 3 × 10s. Các nút xếp dọc ở khung hẹp và xếp 3 cột từ 400px.
- Giữ nguyên các model `gpt-6.2-sol` (mặc định) và `gpt-6.2-astra` đã thêm ở commit trước.
- **Kiểm thử**: mở rộng `scripts/test-split-scenes.mjs`.

## 3.2.0 — Chế độ 30 giây tách 2 cảnh × 15s (2026-12-21)

- **Mới: `src/core/split-scenes.js`** — `splitPromptIntoTwoScenes()` tách bất kỳ Master Prompt V7 30 giây nào (API, ChatGPT Web hoặc đã lưu) thành 2 prompt Grok độc lập, mỗi prompt 15 giây:
  - Đọc các cảnh trong VIDEO STORY và chia theo số tiếng đọc thực tế (tính cả mã model, số, đơn vị). Nếu chia theo cảnh nguyên mà một phần quá dài (> ~55 tiếng), điểm chia được dời tới dấu phẩy gần nhất để hai phần cân nhau.
  - Mỗi phần là prompt 15 giây hoàn chỉnh (`Create a complete 15-second vertical 9:16...`), mốc thời gian cảnh được tính lại về 0–15 giây theo độ dài lời thoại.
  - Luật nhiều cảnh `Use 3 to 4 clean shots...` được thay bằng: `SINGLE CONTINUOUS 15-SECOND SHOT — ONE steady camera angle only. ZERO internal scene cuts, ZERO transitions, ZERO crossfades, ZERO dissolves, ZERO ghost overlays.`
  - Cảnh 2 có ghi chú: `Part 2 of 2 — keep the EXACT same room, tabletop, lighting, presenter face/outfit, and exact product model as Part 1.`
  - Giữ nguyên PRODUCT REFERENCE, CHARACTER, ENVIRONMENT, AUDIO và các luật chống biến dạng, chống tự bay, không chỉ tay, không đứng hình cuối.
- **Gửi Grok** (`src/background/grok.js`): nhận thêm `promptOverride`, `singleShot`, `scenePart`. Prompt một cú máy 15 giây không bị thêm luật 3–4 cảnh và không bị kéo lên 30 giây (`applyVideoQualityRules`, `fitGrokDuration`/`enforceGrokDuration`). Ảnh sản phẩm và ảnh nhân vật vẫn gửi như cũ.
- **Giao diện**:
  - Bước 3 có thêm lựa chọn thời lượng `30 giây — Tách 2 cảnh × 15s (Đẹp nhất cho Grok)`; khi tạo prompt vẫn gửi 30 giây cho backend.
  - Dưới ô Master Prompt có mục `Tách 2 cảnh × 15s (= 30s)` hiện Cảnh 1 / Cảnh 2 kèm số tiếng đọc và nút Sao chép. Mục này tự cập nhật khi prompt thay đổi hoặc được tải, nên dự án 30 giây cũ cũng có ngay 2 cảnh.
  - Bước 4 có hai nút `Gửi Cảnh 1 (15s) → Grok` và `Gửi Cảnh 2 (15s) → Grok`.
- **Kiểm thử**: thêm `scripts/test-split-scenes.mjs`.

## 3.1.5 — Sửa video bị rút ngắn làm Grok đọc không kịp lời mời giỏ (2026-12-21)

- **Nguyên nhân**: với lựa chọn 30 giây, thời lượng video được tính bằng số từ ÷ 4,1 (ví dụ 106 từ → 26 giây). Grok thực tế đọc tiếng Việt chỉ khoảng 3,6–3,7 tiếng/giây, và mã model, số, đơn vị được đọc thành nhiều tiếng (GD-ST20 ≈ 6, 1500W ≈ 5, 2,5 ≈ 3). Vì vậy kịch bản ~114 tiếng cần hơn 30 giây nhưng bị ép vào 26 giây, Grok bị cắt giữa câu và mất lời mời giỏ.
- **Khi gửi Grok** (`src/core/grok-timing.js`, gọi trong `src/background/grok.js`): nếu prompt đang ghi 16–29 giây và ước lượng thời gian Grok cần đọc (tiếng đọc thực tế ÷ 3,6 + khoảng nghỉ + 2 giây cuối) từ 25 giây trở lên, prompt được đưa về **30 giây** và mọi mốc thời gian cảnh được giãn theo tỷ lệ. Lời thoại giữ nguyên. Kịch bản ngắn (ước lượng dưới 25 giây) và lựa chọn 15 giây giữ nguyên thời lượng. Prompt lưu trong panel không đổi, nên các kiểm thử thời lượng linh hoạt vẫn giữ nguyên.
- **Đếm tiếng đọc thực tế**: `spokenSyllables()` đọc số thành chữ, thêm "phẩy" cho số thập phân, đọc đơn vị (W, ml, lít…) và đánh vần mã model có chữ và số hoặc có gạch nối.
- **Hướng dẫn người viết**: thêm ghi chú nhịp đọc của Grok vào hướng dẫn viết (API, ChatGPT Web, thủ công): video 30 giây khoảng 90–105 tiếng đọc thực tế để đọc xong lời mời giỏ khoảng giây 27–28; video 15 giây khoảng 45–52 tiếng để xong khoảng giây 13–14. Không đọc mã model chữ-số như GD-ST20, XJ-900 nếu không thật sự cần; gọi tự nhiên là "chiếc ấm này", "bộ cốc này".
- **Kiểm thử**: mở rộng `scripts/test-character-and-video-quality.mjs` với đúng kịch bản ấm GD-ST20 của người dùng.

## 3.1.4 — Chống các lỗi hình Grok: nhép miệng lệch, bóng mờ chuyển cảnh, đổi bối cảnh/sản phẩm, ngón tay méo, đứng hình (2026-12-21)

- **Cảnh quay**: luật nhiều cảnh đổi từ "4 to 7" sang **3–4 cảnh sạch** trong cùng phòng, ánh sáng, mặt/trang phục người dẫn và đúng mẫu sản phẩm; chỉ dùng **cắt tức thì**, không crossfade, dissolve, fade, bóng mờ hay chồng hình. Prompt cũ lưu từ v3.1.3 được tự nâng cấp câu này khi gửi Grok.
- **Người dẫn tự nhiên, không ép nhép miệng**: thêm luật ưu tiên hành động im lặng tự nhiên (mỉm cười nhẹ, gật đầu, cầm/đỡ sản phẩm trong khi voiceover đọc) thay cho cảnh cận mặt nói nhép miệng, tránh cười cứng và miệng mấp máy lệch tiếng.
- **Bàn tay**: giữ tay thả lỏng với cách cầm tự nhiên; không chỉ bằng ngón trỏ về phía camera hay góc màn hình.
- **Chi tiết nhỏ**: tránh cận cảnh thước đo, số mực nước, dây điện lủng lẳng; khóa đúng mẫu, dáng, màu, bề mặt sản phẩm và không đổi nền giữa các cảnh.
- **Chuyển động đến khung cuối**: giữ chuyển động nhẹ tự nhiên đến khung hình cuối, không đứng hình khi voiceover còn đọc.
- **Thời lượng**: ô Thời lượng giữ nguyên 30 giây và 15 giây; nhãn "15 giây (Ổn định nhất cho Grok)" kèm dòng gợi ý rằng video 30 giây dễ đổi bối cảnh/sản phẩm sau khoảng 15 giây hoặc đứng hình ở cuối. Mặc định vẫn là 30 giây.
- **Kiểm thử**: mở rộng `scripts/test-character-and-video-quality.mjs` cho các luật v3.1.4.

## 3.1.3 — Sửa video Grok mất nhân vật + nâng chất lượng hình (2026-12-21)

- **Sửa lỗi mất nhân vật**: bản v3 lưu ảnh nhân vật ở trường `images`, còn background/prompt nháp lại chỉ đọc `referenceImages` (tên trường của bản 2.7.x). Vì vậy ChatGPT Web và hàng đợi Telegram coi như không có nhân vật, prompt thành "Hands-only" hoặc "No person and no hands". Thêm helper chung `extractCharacterPhotos()` (`src/core/character-photos.js`) đọc cả hai trường (chuỗi hoặc `{ dataUrl }`, bỏ trùng), dùng ở background, Grok, prompt nháp, bundle ChatGPT thủ công và panel. Khi lưu nhân vật, `images` và `referenceImages` được ghi giống nhau.
- **OpenAI API từ panel**: nút tạo prompt không gửi nhân vật, nên prompt luôn không có người dẫn. Nay `generationContext` tự lấy nhân vật đã gán/mặc định của dự án (tôn trọng "tắt nhân vật"), và panel gửi kèm nhân vật khi tạo prompt API / ChatGPT Web.
- **Sửa prompt trước khi gửi Grok**: khi có ảnh nhân vật được đính kèm, `ensureOnCameraCharacter` đổi cả "No person and no hands. Voice-over only." và "Hands-only UGC / No face" sang người dẫn theo ảnh nhân vật (cảnh mở đầu và cảnh chốt thành Dialogue, người dẫn đứng cạnh sản phẩm). Áp dụng cho cả prompt do ChatGPT Web viết. Nếu người dùng chủ động chọn định dạng chỉ tay / sản phẩm thì vẫn không gửi ảnh nhân vật.
- **Checklist tab Video**: ghi rõ ảnh nhân vật đã sẵn sàng và sẽ được đính kèm sang Grok, hoặc cảnh báo khi định dạng cảnh đang chọn không gửi nhân vật. Dải ảnh gửi Grok hiện cả ảnh nhân vật cũ lẫn mới.
- **Chất lượng hình V7**: thêm luật nhiều cảnh quay ("Use 4 to 7 distinct camera shots with clean editorial cuts and varied framing across beats; never hold one continuous slow zoom for the entire video."), luật hiện diện người dẫn/bàn tay, luật vật không tự di chuyển (không tự bay, tự tách, tự trượt; mọi thao tác do người hoặc tay thực hiện, nếu không thì quay trạng thái hoàn tất) và luật cấm in/méo thông số, chữ, logo lên thân sản phẩm. Câu "Use a single view" được viết lại để không bị hiểu là một cú zoom liền mạch. Các luật này cũng được thêm vào prompt ngay trước khi gửi Grok (kể cả prompt ChatGPT Web), không lặp.
- **Kiểm thử**: thêm `scripts/test-character-and-video-quality.mjs`.

## 3.1.2 — Đặt link Grok / Project Grok để gửi prompt vào project (2026-12-21)

- **Ô Link Grok / Project Grok ở Bước 4 (Video)**: ô nhập + nút **Lưu** / **Mặc định**, badge cho biết đang dùng **Project Grok**, **Bot Grok**, **Muse** hay **Mặc định: grok.com**, kèm dòng cho biết prompt sẽ được gửi vào đâu. Dán link Project Grok (grok.com/project/…) ngay tại Bước 4.
- **Cài đặt**: ô "URL Grok / Muse" đổi tên thành **Link Grok / Project Grok (hoặc Muse)**; hai ô luôn đồng bộ (kể cả khi lưu từ nơi khác).
- **Kiểm tra link**: nhận grok.com (project, imagine, /c/…, bot, trang gốc), x.com/i/grok… và muse.ai; link sai hoặc không phải Grok bị từ chối với thông báo tiếng Việt và không ghi đè link đã lưu. Link project copy từ hội thoại cũ (có ?chat=…) được làm sạch về đúng project. Để trống = grok.com mặc định.
- **Lưu trữ**: vẫn dùng khóa grokTargetUrl như bản 2.7.x; nếu chỉ có khóa cũ grokProjectUrl / grokUrl / grokTarget thì vẫn đọc được.
- **Chọn tab Grok**: khi đã đặt link Project (hoặc bot) riêng, chỉ dùng lại tab đang mở đúng project đó (kể cả ?chat=); không chiếm tab /imagine hay project khác — nếu chưa có tab đúng thì mở tab mới tại đúng link project. Không đặt link riêng thì giữ cách dùng lại tab Grok như trước.
- **Trang Project Grok**: khi điền prompt trong /project/…, không bấm "Chat mới / New chat" nữa để không bị nhảy ra khỏi project (giống cách đã làm với /bot/…).
- Nút **Mở tab Grok** mở đúng link project đã lưu.
- **Sửa lỗi nghiêm trọng từ v3.0.0**: service worker (src/background.js) không khởi động được vì các import sai chỗ — chatgptProjectUrl (tabs.js), uniqueImageUrls (background/images.js), characterPhotos, narrationRisk, readTimelineSpeech (background/grok.js). Vì vậy mọi nút gọi background (Lấy SP, tạo prompt, Đưa Grok, Telegram) đều lỗi. Đã trỏ về đúng module / định nghĩa lại helper.
- Thêm quyền host https://x.com/i/grok*.
- **Kiểm thử**: thêm scripts/test-grok-url.mjs (chuẩn hóa/kiểm tra link, đọc khóa cũ, khớp tab project, mở tab với chrome.tabs giả lập, guard trang project, UI, nạp được module background/sidepanel).

## 3.1.1 — Làm lại giao diện Side Panel gọn, hiện đại (2026-12-21)

- **Thanh điều hướng thống nhất**: gộp thanh 4 bước và 2 nút Telegram / Cài đặt (trước nằm dạng pill nhỏ trên header, dễ bị xuống dòng thành "Cài / đặt") thành một thanh tab 6 mục: Sản phẩm, Ảnh, Prompt, Video, Telegram, Cài đặt — giống bố cục quen thuộc của bản 2.7.x. Các bước đã xong hiện dấu ✓ xanh; tab đang mở được tô hồng TikTok.
- **Header**: thêm logo, tên gọn "Affiliate Studio", phụ đề một dòng và pill phiên bản; bỏ tình trạng phụ đề bị ngắt dòng ở panel hẹp.
- **Card & tiêu đề**: tiêu đề card không còn bị ép xuống dòng (ví dụ "Master Prompt V7", "Cấu hình Telegram Bot"); hàng nút công cụ tự xuống dòng và canh phải. Ô chọn dự án chuyển xuống một hàng riêng, rộng hết card, kèm nút Xóa ở góc.
- **Điều khiển**: select có mũi tên riêng theo theme tối, checkbox kiểu mới, ô chọn file, focus ring, thanh cuộn mảnh; nút chính chuyển sang màu hồng TikTok đồng bộ với bản trước v3.
- **Tab Ảnh / Video**: trạng thái trống của lưới ảnh và dải ảnh gửi Grok hiển thị thành khung trống căn giữa thay vì chữ lệch một cột.
- **Telegram**: các toggle hiển thị dạng ô chọn đều nhau; trạng thái hàng đợi được dịch sang tiếng Việt (Chờ xử lý, Sẵn sàng, Cần Captcha…).
- **Cài đặt**: ô chọn Model OpenAI rộng hết hàng để không bị cắt chữ.
- **Khác**: thêm favicon (hết lỗi 404 favicon.ico); giữ nguyên toàn bộ 128 ID và binding.
- **Kiểm thử Windows**: scripts/run-all-tests.mjs và scripts/test-ui-integrity.mjs dùng fileURLToPath thay cho new URL(...).pathname, chạy được trên cả Windows lẫn Linux.

## 3.1.0 — Giọng @linatran121 bản an toàn TikTok Shop làm mặc định (2026-12-21)

- **Xưng hô**: người nói xưng «em», gọi người xem «các bác»; «anh em» cho dụng cụ, đồ nghề, đồ ô tô/xe máy, phụ kiện công nghệ; «các anh» cho đồ nam. Người dùng vẫn ghi đè được bằng ô style.
- **Hook 3 giây**: ưu tiên kiểu giữ chân («Các bác khoan lướt nhé…»), gọi đúng nhu cầu («Nhà bác nào hay… thì nhất định phải xem ngay…»), tiếc vì biết muộn («Giá mà biết sớm hơn thì…»); không mở bằng câu đọc thông số khô; chỉ nhắc giá khi giá đã xác minh/khóa.
- **Nhịp chốt đơn**: «nguyên một bộ / nguyên chiếc / nguyên tuýp», từ nối «mà», «cho nên là», «với lại», đuôi câu «nha», «nhá», «nhé», «luôn», «đấy ạ»; đan tính năng vào tình huống dùng hằng ngày. Bản 30 giây ưu tiên khoảng 120–150 tiếng khi còn dữ kiện.
- **CTA**: chỉ giỏ hàng TikTok Shop trực tiếp, ví dụ «Cho nên là các bác bấm tay ngay vào giỏ hàng bên góc trái giúp em nha». Câu giỏ tự thêm khi thiếu cũng theo mẫu này và đúng xưng hô.
- **An toàn**: thêm kiểm tra chặn đếm ngược giá giả («không phải 500, 400…»), khan hiếm/thúc ép («kẻo hết», «hết trợ giá», «về giá gốc»), «xả kho / giá tại kho / giá xưởng», hứa miễn ship, chửi thề và chê người bán khác — áp dụng khi duyệt lời thoại và khi gửi Grok.
- **Mẫu giọng mặc định**: thay `DEFAULT_STYLE_EXAMPLES` bằng 4 đoạn kiểu @linatran121 đã làm sạch, chỉ để tham khảo nhịp nói.
- Áp dụng cho OpenAI API, ChatGPT Web, bản thủ công và bot Telegram vì dùng chung `voiceWritingGuide`.

## 3.0.0 — Tái cấu trúc mô-đun & Sửa triệt để lỗi lõi (2026-12-21)

- **Tái cấu trúc kiến trúc**:
  - Tách `src/background.js` thành các mô-đun `src/background/tabs.js`, `src/background/images.js`, `src/background/grok.js`.
  - Tách `src/sidepanel.js` (3.566 dòng) thành 8 mô-đun rõ ràng trong `src/panel/` (`dom.js`, `state.js`, `projects.js`, `images.js`, `prompt.js`, `video.js`, `telegram.js`, `settings.js`).
  - Thiết kế lại `sidepanel.html` + `sidepanel.css` theo quy trình 4 bước (Sản phẩm → Ảnh → Prompt → Grok Video) + tab Telegram & Cài đặt; loại bỏ hoàn toàn các ID chết và lỗi `showTab is not defined`.
- **Khôi phục trọn luồng đầu-cuối**:
  - Giữ toàn bộ cải tiến thoại/prompt V7 từ 2.7.46–2.7.51, loại bỏ bản cắt dở `strip-prompt-*.mjs` và các stub lỗi.
- **Sửa lỗi độ tin cậy**:
  - `scrape.js`: lọc đúng mã sản phẩm dạng số & chuỗi, tránh thẻ gợi ý ghi đè sản phẩm chính.
  - `chatgpt-reply.js` & `web-flow.js`: khớp chính xác mã UUID yêu cầu, chặn hoàn toàn auto-accept `recovered: true`.
  - `grok-fill.js`, `grok-guards.js`, `background/grok.js`: kiểm tra bản nháp trước khi xóa, chốt danh sách ảnh gửi, bắt buộc đủ `expectedProductCount` + `expectedCharacterCount`, lưu `GROK_PREPARED` ổn định.
  - `grok-video-ready.js` & `grok-wait.js`: không nhận nhầm nút `Download image`, yêu cầu `videoCount > 0`, không tự báo xong sau 90 giây khi chưa có video.
  - `telegram-bridge.js`: ghép nối an toàn bằng mã `/pair` hoặc xác nhận UI, không tự động gọi `deleteWebhook` khi lưu token.
  - `clipboard-prompt.js`: xác thực cấu trúc Master Prompt V7 khi dán clipboard.
  - `studio-log.js`: nhật ký bền vững 500 dòng trong `chrome.storage.local`, hỗ trợ xuất `.JSON` / `.TXT`.
- **Kiểm thử**: Thêm `package.json` (`npm test`), `test-ui-integrity.mjs`, `test-v3-bugfixes.mjs`, và fixture nội bộ cho `test-content-pack.mjs` (30/30 test suites pass).

## 2.7.45 — Thêm nội dung cho video 30s linh hoạt

- Ưu tiên 95–125 tiếng, khoảng 23–30 giây, trên API, ChatGPT Web, bản sao chép thủ công và bot. Thời lượng thực tế vẫn theo lời thoại.
- Nếu bản đầu dưới 20 giây và còn đủ dữ kiện, API có thể viết bổ sung một lần trước khi duyệt. So sánh phần giữa, cách mở, giá và chất lượng của cả bài. Nếu bản mới không đạt hoặc lượt bổ sung lỗi, giữ bản đầu.
- Hiện khoảng độ dài gợi ý và phí viết bổ sung. Giữ chế độ 15s và lời đã duyệt.

## 2.7.44 — Viết như đang tư vấn cho một khách

- AI viết lời trước, sau đó mới tóm tắt điều khách quan tâm và chia cảnh. Bỏ khuôn bốn nhịp và các câu mẫu gắn với sản phẩm cụ thể trong phần mở bằng giá.
- Bỏ điểm thưởng cho các từ như “khỏi”, “đỡ”, “tiện” và cho kiểu mở bằng câu hỏi hay giá khi để tự chọn. Giữ lựa chọn thủ công, kiểm tra giá và phân loại. API 15 giây cũng dùng dữ kiện đã lọc từ mô tả và thông số.
- Thêm **Mẫu thoại yêu thích** dùng chung cho API, ChatGPT Web, bản sao chép thủ công và bot. Tự lưu trên máy. Xóa mẫu để trở về các ví dụ có sẵn.
- Nhận diện hướng dẫn Web mặc định cũ, giữ phần người dùng viết thêm. Giữ cách tính thời lượng và giọng đọc liên tục của bản 2.7.43.

## 2.7.43 — Giữ lời thoại liền mạch qua các cảnh

- Ở chế độ 30s linh hoạt, Studio dùng lại tốc độ ước tính 4,1 tiếng mỗi giây của bản 2.7.41. Dấu câu và lần chuyển cảnh không cộng thêm thời lượng. Vẫn có thể vượt 30 giây.
- Dùng một chỉ dẫn giọng đọc xuyên suốt cho Grok. Nối lời khi đổi hình, giữ cùng giọng giữa cảnh có người dẫn và cảnh thuyết minh.
- Ưu tiên cách gọi tự nhiên, đưa thông số có ích vào sớm, tránh lặp nhu cầu và suy diễn vị trí phụ kiện. Giữ nguyên lời đã duyệt và chế độ 15s.
- Nhận diện mẫu ChatGPT Web đã lưu từ bản 2.7.42 để thay hướng dẫn cũ khi tạo prompt mới. Giữ các tùy chỉnh riêng bên ngoài mẫu.

## 2.7.42 — Viết thoại theo lý do mua và tính thời lượng theo nhịp đọc

- Đổi chế độ 30s thành 30s linh hoạt cho API, ChatGPT Web và bot. Video có thể ngắn hoặc dài hơn 30 giây. Bỏ yêu cầu đạt 110–115 tiếng và lượt gọi API chỉ để kéo dài bài ở chế độ này.
- Tập trung vào một lý do mua, trả lời sớm câu hỏi mở đầu và nối chi tiết sản phẩm với lợi ích. Với API linh hoạt, dùng điểm bán đã lọc theo phân loại và gợi ý sửa khi nhiều câu liền chỉ liệt kê hoặc có nhịp quá đều.
- Giữ một giọng nữ miền Nam, hướng dẫn cách nhấn và nghỉ theo từng câu. Giữ cách chọn cảnh người dẫn của 2.7.41 và khung 15 giây riêng.
- Tính thời lượng ước tính theo lời và dấu ngắt. Khi sửa thoại ở bản API linh hoạt mới, các mốc tự sinh được cập nhật cùng nhau. Giữ mốc đã sửa tay trong prompt.

## 2.7.41 — Chọn lúc người dẫn xuất hiện theo lời thoại

- Với Character UGC 30 giây có ảnh nhân vật, AI chọn cảnh có người dẫn theo từng câu, kể cả nhiều cảnh giữa liên tiếp. Áp dụng cho API và ChatGPT Web.
- Ưu tiên để người dẫn giải thích bên sản phẩm khi thao tác dễ lỗi. Dùng cùng giọng thuyết minh khi quay riêng chi tiết.
- Tab Cảnh của bản tạo bằng API có nhãn Người dẫn hoặc Thuyết minh. Giữ nguyên chế độ Hands-only và cách tạo video 15 giây.

## 2.7.40 — Chọn cách mở theo điểm bán

- Ở chế độ Tự chọn, AI cân nhắc giá, tính năng, giá trị nhận được, khoản chi có thể tránh hoặc điểm bán nổi bật. Chỉ bày tỏ sự bực bội khi có lý do phù hợp.
- Tách câu nói giá khỏi phần giải thích dài. Gợi ý rút gọn câu có cả mã mẫu và giá, bỏ cảm thán gượng và tránh lặp lại ý mở đầu.
- Giữ các cách mở chọn tay, lời thoại đã duyệt và cách dựng cảnh của 2.7.39. Áp dụng cho API và ChatGPT Web ở cả hai thời lượng.

## 2.7.39 — Mục tiêu hình ảnh cho video 30 giây

- OpenAI viết thoại và một mục tiêu hình ảnh ngắn cho từng ý trong cùng lượt. Grok chọn góc máy, chuyển cảnh, biểu cảm và cử chỉ.
- Với Character UGC có ảnh nhân vật, người dẫn nói ở cảnh mở và cảnh chốt. Các cảnh giữa tập trung vào sản phẩm, dùng cùng giọng đọc.
- Tab Cảnh cho phép sửa mục tiêu. Studio ghép theo cụm thoại để tránh lệch hình khi đổi câu mở hoặc thêm lời mời giỏ. Hướng dẫn trên ChatGPT Web cũng áp dụng cách chia này.
- Giữ luồng tạo cảnh 15 giây và các bản đã lưu.

## 2.7.38 — Thử bỏ API tạo cảnh

- API chỉ viết thoại và hướng dẫn ngắn. Không còn bắt model viết từng cảnh. Grok tự dựng hình theo từng câu.

## 2.7.36 — Không chặn vì số đo

- «2.5L» giữ nguyên 2.5L, không còn bị cắt thành «5L». «1500W», «một ngàn năm trăm w», số đã bán và số đánh giá không còn bị coi là giá.
- Prompt 30 giây không bị hủy vì dung tích, công suất hay lượt bán. Giá nói lệch với SKU thì vẫn chặn.

## 2.7.35 — Không quay bên trong bình

- Với mọi sản phẩm, cảnh bỏ chi tiết khó quay: bên trong, cơ cấu, lõi lọc, lưỡi, van, món phải tháo ra. Rót, cầm, lau, đặt xuống vẫn được. Lời vẫn nói được chi tiết đó.

## 2.7.34 — Tự thêm câu mời giỏ

- Model hay dừng ở câu kết quả dù đã được dặn. Nếu câu cuối chưa mời giỏ, Studio tự thêm một câu ngắn, gọi đúng cách xưng trong bài.

## 2.7.33 — Một giọng cho cả video

- Dialogue và Voiceover là cùng một người. Prompt cấm thêm giọng kể thứ hai khi cắt sang cận sản phẩm.

## 2.7.32 — Bỏ cảnh báo độ dài giả

- 102 tiếng không còn bị coi là thiếu cho video 30 giây. Ô thoại hiện số giây theo lời đọc.
- Câu đã có việc dùng không bị gắn «liệt kê khô». Mảnh thoại dưới 10 tiếng được ghép lại với câu trước, khỏi thành một cảnh cụt.

## 2.7.31 — Câu cuối mời mua ở giỏ

- Sau câu kết quả thêm một câu ngắn rủ mua ở giỏ. Cách nói đổi mỗi video, gọi «các bác» trong câu. Không dùng «mua ngay» hay «chốt đơn».

## 2.7.30 — Video theo độ dài thoại

- Mốc thời gian và câu «N-second» lấy theo tốc độ đọc tự nhiên, khoảng 4 tiếng một giây. Bản 26 giây hay 33 giây đều giữ nguyên, không kéo cho đủ 30 giây.

## 2.7.29 — Một chất giọng trong prompt

- Phần CHARACTER chỉ giữ mặt, trang phục và cử chỉ. Câu kiểu «young Southern voice» hay «flash of annoyance» bị bỏ, để khỏi đè giọng dịu ở phần audio.

## 2.7.28 — Thoại 30 giây hướng 110–115 tiếng

- Mục tiêu đọc của bản 30 giây là 110–115 tiếng, đếm theo khoảng trắng. Bản 15 giây vẫn 52–60. Thiếu điểm bán thì không bịa cho đủ số.

## 2.7.27 — Giọng gần carina

- Phần audio của prompt Grok mô tả giọng nữ dịu, ấm, gần mic, không sáng và không đều. grok.com không chọn được tên giọng carina, nên đây là cách gần nhất.

## 2.7.26 — Tạo được bản 30 giây

- Lời 30 giây vẫn bốn nhịp, khung đọc 88–115 tiếng. Không bắt model viết thêm cho đủ 125 tiếng rồi bị cắt JSON.
- Mỗi câu thoại một ý cảnh, tối đa sáu ý. Model gpt-6 viết ở mức suy luận thấp và có trần token, nên câu trả lời kịp về trước khi hết giờ.

## 2.7.25 — Giọng bán hàng theo tình huống

- Mặc định gọi “các bác”, mở bằng khoản tốn kém hoặc chuyện bất tiện phù hợp với món. Ưu tiên cách mở và xưng hô đã chọn.
- Kết bằng lợi ích. Nếu bản 15 giây còn ngắn, Studio có thể thêm chi tiết đã đối chiếu với thông tin sản phẩm trước câu kết.
- Nhận diện mẫu Web cũ để tránh lặp hướng dẫn mời xem giỏ. Giữ phần tùy chỉnh của người dùng.

## 2.7.24 — Thoại bốn nhịp, nói như đang bực hộ

- Thoại đi đúng dạng: đau vì bị đớp tiền, tên món và cái tiện, tự xử lý tại nhà, hạ bằng kết quả. Xưng hô nằm trong câu và được nhắc lại.
- Bỏ câu mời giỏ cuối video. Có giá trang thì nói một cụm mềm trong câu tiền, không tách thành câu riêng.
- Không bịa xuất xứ, độ cứng hay công dụng không có trên trang.

## 2.7.23 — Chia cảnh theo ý thoại và giảm thao tác khó

- Giữ câu hoàn chỉnh khi câu kế mở bằng “Còn”, “Và” hoặc từ nối tương tự. Tính lại mốc cảnh theo độ dài từng câu khi tạo thoại mới.
- Áp dụng cho mọi nhóm sản phẩm trên API và ChatGPT Web. Studio phân loại theo thao tác từng cảnh. Với API, cảnh cần đổi trạng thái hoặc thao tác chính xác chỉ dùng mô tả kết quả đã xác minh, bỏ phần hành động và cảnh phụ.
- Rà thêm mô tả tiếng Anh do AI tạo để giảm thao tác dễ gây lỗi. Giữ cử chỉ tự nhiên, lời thoại và giá. Tạo prompt mới để áp dụng.

## 2.7.22 — Bot Telegram gọn, không gửi caption

- Tin trên điện thoại là thẻ ngắn: tên, giá, link, ảnh bìa hoặc video. Không gửi caption, hashtag hay giá từng phân loại.
- /status, /help và các báo bước (đang lấy, prompt xong, video xong) dùng chữ đậm và link bấm được. Dưới ô nhập có nút Hàng đợi và Hướng dẫn.
- Thẻ «Gửi về điện thoại» hiện đúng phần sẽ gửi.

## 2.7.20 — Bỏ xưng hô dán cuối câu và giá «loanh quanh»

- Xưng hô phải nằm trong câu («Mọi người để…»), không viết «…, mọi người.» cuối mỗi câu.
- Bỏ các kiểu giá nghe giả: loanh quanh, sát, chưa đầy, rơi vào tầm, nằm khoảng, dao động gần, gần chưa tới. Giữ chưa tới, gần, khoảng, tầm, dưới, cỡ và «giá + cụm».

## 2.7.19 — Giá sản phẩm gốc không bị chặn

- Chọn Sản phẩm gốc thì nói giá đang hiện trên trang. Không chặn vì phân loại lệch giá, một loại lệch trang, hay loại không có giá. Không đọc giá từng loại.
- Giá rác (1₫) và giá dạng khoảng (₫7.999 - ₫79.000) vẫn không nói.

## 2.7.18 — Sản phẩm gốc vẫn nói giá mềm

- «Chưa tới / Tầm» + Sản phẩm gốc nói được cụm giá đang hiện dù các phân loại lệch bậc. Vẫn chặn khi chỉ một loại mà giá lệch trang, hoặc nhiều loại nhưng không có giá nào.

## 2.7.17 — Luôn nhắc giá kiểu mềm

- Khi được phép nói giá, một bản thoại luôn có đúng một cụm giá mềm. Mỗi lần random một kiểu: chưa tới, chưa đến, gần, khoảng, tầm, cỡ, dưới, sát, loanh quanh, và các kiểu ghép.
- Cụm bám mốc trần đã kiểm, không đọc số lẻ. Mở nhấn giá thì đặt ở câu đầu; kiểu mở khác thì đặt ở câu giữa.

## 2.7.16 — API viết một bản thoại

- Schema writer chỉ còn `scripts.direct`, một câu mở dự phòng và một `extraDetail`. Không còn bắt model viết bản 2 và bản 3.
- Xưng hô và CTA vẫn random cho bản duy nhất. Nút «Chỉ viết 1 bản».

## 2.7.15 — Random xưng hô và CTA

- Mỗi lần viết, ba bản nhận ngẫu nhiên một xưng hô (mọi người / anh chị / các bác) và một CTA mềm khác nhau. Câu cuối chép đúng CTA đã chọn.
- Khi mở đầu là Tự chọn, mỗi bản còn được gán ngẫu nhiên nhấn giá / hỏi đáp / lợi ích. Nút mở cố định vẫn giữ nguyên.

## 2.7.14 — Writer nhận mô tả điểm mạnh

- Packet viết thoại gửi thêm `product.description` (tới 4500 ký tự) và `product.specs` (tới 1500) cùng points/voiceLines/ảnh.
- Prompt bảo API đọc điểm mạnh shop mô tả trước rồi mới viết thoại dựa trên đó.

## 2.7.13 — Thoại ưu tiên lý do bán

- Writer lấy trục là bán hàng: mỗi câu đẩy lý do xem/chọn món từ điểm bán listing. Tiện dùng chỉ để làm rõ điểm bán.
- Tự đọc lại: nếu nghe như kể chuyện bày bàn / hướng dẫn dùng mà quên lý do chọn món thì viết lại.

## 2.7.12 — Prompt viết thoại theo hướng hay

- Writer hướng dẫn API nói như creator đang live: mở bằng điểm nhìn thấy / giúp chọn mẫu, phần giữa nối dữ kiện thành câu trọn ý, tự đọc lại cho mượt.
- Bớt chồng lệnh «cấm / không bắt» về phong cách; giữ ràng buộc an toàn sàn và dữ kiện phân loại.

## 2.7.11 — Bỏ ép chủ đề 3 bản thoại

- Writer không còn gán sẵn chủ đề cho từng bản (điểm khác biệt / hỏi–đáp / tình huống dùng). Ba bản chỉ khác cách mở và cách diễn đạt, cùng bám dữ kiện phân loại.
- Bỏ gợi ý «mỗi bản một nhu cầu» và các kịch bản bịa theo loại hàng trong phần giữa. UI đổi nhãn thành Bản 1 / Bản 2 / Bản 3.

## 2.7.10 — Lời thoại 15 giây

- Ưu tiên 52–60 tiếng, chọn 2–3 chi tiết có căn cứ và chốt trong 5–10 tiếng. Phát hiện thêm trường hợp câu trả lời lặp câu hỏi và phần giữa lặp ý.
- API có thể bổ sung một câu dự phòng từ cùng lượt viết khi khớp dữ kiện, cải thiện điểm và giữ tối đa 5 cảnh cho bản được bổ sung. Giữ nguyên lời duyệt tay và định dạng Grok V7.
- Bỏ giá mềm khi giá trang khớp nhiều phân loại nhưng các phân loại còn lại khác giá hoặc chưa có giá. Chọn đúng phân loại để nói giá của mẫu đó.

## 2.7.9 — Lời thoại theo nhu cầu người xem

- Mặc định tự chọn cách mở. API viết ba góc khác nhau và ưu tiên bản nói rõ điểm hữu ích của món. Người dùng vẫn có thể chọn nhấn giá, hỏi đáp hoặc lợi ích.
- Dùng thông tin đã lọc từ mô tả và phân loại. Bỏ giá khi thiếu giá của mẫu đã chọn hoặc giá trang không khớp mẫu nào trong số nhiều phân loại.
- Lọc một số lời chứng thực giả, cam kết quá mức và lời dẫn ra ngoài nền tảng. Kiểm tra lại lời thoại V7 trước khi gửi. Giữ định dạng Grok và số lượt gọi như cũ.

## 2.7.8 — Tự thử tải lại tệp Grok

- Khi Grok báo một số tệp không thể hiển thị, Studio thử lại tối đa hai lần trong khung lỗi của lượt vừa gửi. Mỗi lần cách nhau ít nhất 20 giây. Không tự gửi lại prompt.
- Nếu vẫn lỗi hoặc chỉ có caption sau thời gian chờ, bot báo Telegram, giữ mục ở **Cần kiểm tra** rồi xử lý link tiếp theo. Nút tải ảnh và trạng thái rảnh không còn được coi là video hoàn tất.
- Lưu ảnh và trạng thái đã gửi trong cùng lần ghi để giữ cảnh báo gửi lại khi mở lịch sử. Tự gỡ trạng thái dừng cũ do hết giờ chờ Grok kể cả khi nó xuất hiện sau lúc khởi động.

## 2.7.7 — Tiếp tục hàng đợi khi hết thời gian chờ Grok

- Sau 12 phút, bot đánh dấu **Cần kiểm tra**, báo Telegram và chuyển sang link tiếp theo. Thông báo phân biệt prompt đã gửi với prompt chưa gửi do Grok còn bận.
- Kiểm tra các tab Grok trước khi gửi tự động qua API hoặc ChatGPT Web. Bot không tự gửi lại các mục đã đánh dấu.
- Tự gỡ trạng thái tạm dừng cũ do hết thời gian chờ Grok. Giữ nguyên các lý do tạm dừng khác.

## 2.7.6 — Bỏ qua từng link gặp captcha trên TikTok

- Bot gửi link gặp captcha qua Telegram và tiếp tục xử lý các sản phẩm khác trong chế độ tự động hoặc Lấy hết.
- Giữ riêng từng tab captcha ở nền. Dùng **Mở captcha** và **Tiếp tục** tại đúng dòng trong Hàng đợi để xử lý thủ công.
- Lệnh `/status` hiển thị số mục captcha cùng sản phẩm đang chạy hoặc chờ lấy.

## 2.7.5 — Tab TikTok của hàng đợi

- Dùng lại một tab nền cho các link liên tiếp và tự đóng khi hàng đợi hoàn tất.
- Giữ trang gặp captcha, lỗi lấy sản phẩm hoặc thiếu dữ liệu để kiểm tra. Giữ cả tab bạn đã chuyển sang xem, ghim hoặc chuyển sang trang khác.
- Giữ nguyên quy trình lấy sản phẩm thủ công và cách tạo prompt.

## 2.7.4 — Theo dõi video Grok và hàng đợi Telegram

- Bỏ qua tỷ lệ hiển thị sản phẩm trong prompt và thanh trượt phát video khi đọc tiến độ Grok.
- Gắn nhãn **Cần kiểm tra** khi tạo prompt gặp lỗi hoặc chưa xác nhận được video. Khôi phục nhãn cho các mục cũ có ghi chú lỗi đã nhận diện.
- Giữ các mục này khi xóa hàng đã xong. Chạy tiếp từ link đang chờ và giữ nguyên cách tạo prompt 2.7.3.

## 2.7.3 — Cảnh giữa theo lời thoại

- Phát triển từ 2.7.1. Giữ mục tiêu hiển thị sản phẩm 70–90% và cho phép sản phẩm đứng yên.
- AI đề xuất hành động hoặc chi tiết riêng cho từng ý. Studio ghép mục tiêu với bản thoại đã chọn trong cùng lượt viết API.
- Loại bỏ chỉ dẫn về ba bản quay và tỷ lệ hiển thị thừa trong phần camera. Giữ nguyên câu thoại, giá và cảnh sửa tay.

## 2.7.1 — Sản phẩm và hình ảnh minh họa trong V7

- Yêu cầu AI rà soát độ rõ của sản phẩm ở cảnh mở, cảnh kết và từng đoạn thoại ngay trong lượt viết. Ưu tiên điểm bán đã xác nhận và tránh dùng hành động của đạo cụ để diễn giải tính năng.
- Tính thời lượng cảnh phụ theo mốc thoại sau khi chọn bản. Giữ nguyên cảnh sửa tay.
- Thêm [mẫu ALLTOU 15 giây](docs/samples/alltou-shaver-v7.txt).

## 2.7.0 — Master Prompt V7

- Dùng chung chín mục cho video 15 và 30 giây trên API, ChatGPT Web, Project và Telegram.
- AI đề xuất bối cảnh, nhân vật, từng cảnh, cách đọc và âm thanh ngay trong lượt viết. Bỏ cách chọn bối cảnh theo từ khóa ngành hàng.
- Có thể nhập bối cảnh và trang phục riêng. Để trống để AI tự chọn.
- Giữ bản nháp cũ và lời thoại đã duyệt. Xem [mẫu CWELL](docs/samples/cwell-straightener-v7.txt).

## 2.6.102 — Tab Video: Sao chép prompt

- Thêm nút **Sao chép prompt** cạnh **Đưa vào chat Grok / Muse**.
- Copy Master Prompt từ ô Prompt hoặc bản đã lưu của sản phẩm.

## 2.6.101 — Giữ trang Grok Bot khi Đưa Grok

- Nguyên nhân: mở đúng `grok.com/bot/…` rồi `startFreshChat` bấm **Chat mới / New chat** → nhảy về chat thường.
- Trên `/bot/…`: không bấm New chat; ở lại bot. `grokFreshChatUrl` giữ bot và xóa `?chat=` để hội thoại SP cũ không dính.
- Dán link bot vào **Link chat Grok / Muse**, Reload extension, thử lại Đưa Grok.

## 2.6.100 — Máy uốn/tóc: vanity + cấm demo (video đỡ loạn)

- `máy uốn / uốn tóc / sấy / duỗi…` → nền **beauty_vanity**.
- Beauty tools: **không** finished-use (tránh Grok uốn tóc / đổi đầu → méo SP).
- Cảnh nói size/đầu uốn/trục → **detail close-up** barrel/controls.
- FORBIDDEN: wrapping/clamping hair, live curling, swapping barrels/heads, inventing attachments.

## 2.6.99 — Prompt máy chiếu / Showcase: mở gọn, không cắt câu, hết lock trùng

- Câu mở hook giá: **một ý** (không nhồi tự lấy nét + giá dài); editor cảnh báo nếu nhồi.
- `sealSpeechLines` + `cutNarration` / `splitVoice`: không cắt giữa câu («…hình» / «khi đặt…»).
- Identity lock: hết nhân đôi sole-authority; bỏ `Appearance lock: Mặc định`; tên SP bỏ `[Tặng kèm…]`.
- Nền `living_av` cho máy chiếu/TV/loa; visual mở cấm lens spinning / autofocus animation / UI chiếu bịa.
- Bỏ ví dụ trà/khay generic trên finished-use khi không phải đồ bếp.

## 2.6.98 — Gửi prompt + ảnh sang Muse (muse.ai)

- Ô **Link chat Grok / Muse** nhận `muse.ai` (vd. `https://muse.ai/thread/new`) ngoài `grok.com`.
- Nút **Đưa vào chat Grok / Muse** mở tab Muse (hoặc Grok), điền Master Prompt + ảnh đã chọn.
- Cần đăng nhập Muse trong cùng hồ sơ Chrome. Nếu UI Muse khác nhiều, kéo ảnh thủ công rồi gửi.

## 2.6.96 — Hook giá tự nhiên hơn, bớt thoại loãng

- Đọc số: «linh» thay «lẻ» (một trăm linh năm ngàn).
- Cấm hook ngáo «Có chưa tới…»; spokenPhraseLock + priceHookGuide nêu câu mở ổn.
- Phần giữa: bớt cảnh đời thường dài; không đọc mã model khó đọc.

## 2.6.95 — Giá trang 1₫ vẫn lấy soft price từ SKU

- `vndAmount` bỏ giá &lt; 1000₫ (placeholder TikTok). Soft price: nếu trang 1₫ → lấy giá SKU thấp nhất hợp lệ để tạo «chưa tới…».
- UI báo rõ khi giá trang ảo và khi đang dùng giá SKU thay thế. Hook giá hoạt động lại nếu listing có SKU giá thật.

## 2.6.94 — Hook giá lại vào Writer API

- Mặc định UI/JS: **Nhấn giá**; luôn gửi `priceHookStyle` (catalog xoay kiểu giá).
- Packet thêm `priceHookRequired` + `spokenPhraseLock` khi soft/exact có cụm giá — câu đầu bắt buộc có giá.
- Sửa lệch HTML «Nhấn giá» vs JS gửi `hook: auto`.

## 2.6.93 — Cảnh Master Prompt: Product Showcase UGC

- `assembleLocalPack`: ưu tiên hero/cận cảnh/góc đẹp + camera nhẹ; thoại về cách dùng → cắt sang **trạng thái kết quả** (không diễn toàn bộ thao tác).
- Cấm thao tác nhiều bước (mở hộp, rót, gắp, tháo lắp…). Min chỉ cầm/mỉm cười/cử chỉ đơn giản.
- `physicalRules` + `CAMERA AND EDITING` + STYLE khóa độ chính xác SP hơn độ phức tạp hành động. Thoại/hook/CTA không đổi.

## 2.6.92 — Về lại phần giữa kiểu 2.6.90

- User chọn giữ bản linh hoạt: nêu thẳng thông số/thành phần/cách dùng được; không bắt mọi câu thành lợi ích.
- Vẫn cấm câu máy móc; vẫn có description/composition + expand đủ tiếng.

## 2.6.91 — Khôi phục rule như 2.6.89 (đã lùi theo yêu cầu)

## 2.6.90 — Phần giữa linh hoạt hơn

## 2.6.89 — Mô tả + thành phần vào thoại; expand nếu thiếu tiếng

- Packet luôn gửi `descriptionExcerpt` + `compositionLines` (thành phần / hương vị / cách pha / số túi…).
- Nếu cả 3 bản &lt; ~85% sàn tiếng → **một lần expand** cùng generate (dùng mô tả/thành phần kéo dài phần giữa).
- GPT Web cũng luôn kèm mô tả shop cho phần giữa.

## 2.6.88 — Ép đủ ~100 tiếng (30s) khi còn dữ liệu

- Packet `target.mustReachMin` + `lengthRule`: mỗi bản phải đạt min–max khi có points/mô tả; ~60 tiếng = FAIL trong instruction.
- Ranking phạt nặng bản &lt; 75% sàn; editor báo rõ thiếu bao nhiêu tiếng.
- sellerBrief bỏ ngữ điệu «được dừng sớm».

## 2.6.87 — Đừng dừng ~50 tiếng khi còn điểm bán

- 30s: có points/mô tả thì phần giữa phải kéo bản gần `target.min` (100) bằng lợi ích có căn cứ — không dừng sớm vì rule «hết dữ kiện thì dừng».
- Câu mở ≤16 tiếng; bớt kể màu hộp/bao bì; trà không chỉ «ba mươi túi».
- Editor nhắc rõ khi quá ngắn + giữa mỏng.

## 2.6.86 — Phần giữa: đủ dữ liệu + phân tích nội bộ

- `salesEvidence`: nếu points = 0 mà còn mô tả → fallback tách điểm bán; caution khi vẫn trống.
- Packet Writer thêm `descriptionExcerpt` / `specsExcerpt` / `dataCheck` khi điểm bán ít — không để GPT chỉ dựa tên+ảnh.
- `MIDDLE_CONTENT_RULE`: phân tích nội bộ trước khi viết; mỗi câu có nhiệm vụ bán; cấm câu máy móc; 3 bản khác góc; tự rà trước trả kết quả (cùng 1 request, không API thêm).
- UI fact-count cảnh báo khi 0 điểm nhưng có mô tả. Hook/xưng hô/CTA giữ nguyên.

## 2.6.85 — Phần giữa thoại bám listing/SKU

- `MIDDLE_CONTENT_RULE`: đọc đủ tên–mô tả–SKU; chọn điểm bán mạnh; diễn lại thành lời bán (ví dụ minh họa); không suy từ ảnh, không «nhìn trong hình», không bịa tính năng.
- Hook giá / xưng hô / CTA / thời lượng / Master Prompt V5 giữ nguyên. Editor nhắc khi phần giữa khô hoặc nhắc ảnh.

## 2.6.84 — Đa dạng câu kết (CTA)

- `CTA_RULE`: tránh lặp «Ưng thì coi trong giỏ nha»; ví dụ tham khảo + khuyến khích tự sáng tạo; CTA ngắn, mềm, không thúc ép.
- Ba bản thoại nên có câu kết khác nhau. Editor nhắc khi CTA cứng hoặc đúng mẫu cũ. Hook / xưng hô / rule giá giữ nguyên.

## 2.6.83 — Xưng hô chung trong lời thoại

- Writer / sellerBrief / GPT Project: ưu tiên «mọi người», «các bác», «anh chị», «cả nhà», «cô bác»…; hạn chế «mấy chị/em», «các nàng», «mấy bà».
- Xuyên suốt thoại, không bắt buộc tự xưng, không lặp gọi người xem quá nhiều; được sáng tạo thêm cách gọi chung giọng nữ miền Nam.
- Giữ nguyên logic hook / priceHookStyle và rule bán hàng hiện tại. Editor gợi ý khi phát hiện xưng hô hẹp.

## 2.6.82 — Nhiều kiểu hook giá

- Dưới **Nhấn giá**: Xoay kiểu giá + 10 kiểu (trực tiếp, bất ngờ, +thiết kế, +công dụng, +đối tượng, +nhu cầu, +tò mò, +giá trị, giới thiệu tự nhiên, +bộ).
- Writer nhận `priceHookGuide` / `priceHookStyle`; hàng đợi dùng style đã lưu (mặc định xoay).

## 2.6.81 — Nhận diện video xong khi Grok hết Generating

- Sau khi đã thấy Generating: hết Generating + Make video bật lại (≥6s, 3 lần poll) → coi **xong** (kể cả không thấy nút Download).
- Vẫn không báo xong khi còn `Generating video…` / % &lt; 100.

## 2.6.80 — Không báo video xong khi Grok còn Generating

- Đang hiện `Generating video…` / % &lt; 100 → luôn **busy**, kể cả có preview `<video>`.
- Chỉ **ready** khi hết Generating + (Download hoặc video hoàn chỉnh); cần 2 lần poll liên tiếp.
- Không còn coi «Make video bật lại» là xong.

## 2.6.79 — Bớt dừng nhầm «Sản phẩm đã thay đổi»

- `checkWebProject` chỉ so `fetchId` (cùng lần lấy SP). Không còn soi `updatedAt` — lưu prompt/ảnh giữa chừng không làm bot báo dừng khi đang chờ ChatGPT/Grok.

## 2.6.78 — Bot báo khi video Grok xong

- Khi phát hiện video sẵn sàng: Telegram nhận tin `✅ Video Grok đã xong` + tên SP (không tải/upload file).
- Hàng đợi vẫn chờ xong rồi mới lấy SP tiếp.

## 2.6.77 — Hàng đợi chờ video Grok xong

- Thêm `inspectGrokVideoStatus` / `waitForGrokVideoReady`: đọc tab Grok (đang tạo %, `<video>`, nút Download / Make video).
- Telegram / Web / API produce: trước khi Đưa Grok kiểm tra Grok có đang bận; sau khi gửi **chờ video xong** mới cho SP tiếp (timeout ~12 phút, hết giờ thì tạm dừng hàng đợi).
- Ghi chú hàng đợi + ping Telegram thưa khi đang chờ render.

## 2.6.76 — Nền Min đa dạng theo loại SP

- `assembleLocalPack`: hybrid/Min lấy ENVIRONMENT từ pool theo loại SP (bếp ấm/tối, Tết, vanity, căn hộ, bàn review…) + outfit xoay nhẹ; Hands-only vẫn nền xám cố định.
- Master Prompt: trong một video giữ set; giữa các video được đổi nền/trang phục/ánh sáng, mặt Min khóa theo ảnh ref.
- GPT Web system + gói Project nhắc đa dạng ENVIRONMENT; gợi ý UI Character UGC cập nhật.

## 2.6.75 — Một tab Grok + dọn ảnh tạm

- **Không mở tab mới mỗi lần** (tiết kiệm RAM): tái dùng tab grok.com; chỉ về chat trống khi đang ở hội thoại cũ (`/c/` hoặc `?chat=`).
- `freshChat` + nếu thumbnail thừa thì xóa rồi gắn lại một lần trên cùng tab.
- Mỗi bộ ảnh ChatGPT/Grok dùng khóa `chrome.storage.session` UUID riêng; dọn trong `finally`. Chi tiết: `docs/GROK-ATTACHMENT-INVESTIGATION.md`.

## 2.6.74 — Chat Grok trống mỗi lần + bỏ chặn gửi sai

- Từng mở tab mới mỗi Đưa Grok (đổi ở 2.6.75 → tái dùng 1 tab).
- Paste vào ô soạn cũng được tính đã nhận prompt; không còn chặn «chỉ hiện chữ / chưa xác nhận».
- Khớp prompt bỏ qua thẻ `@image.png`; tìm nút Gửi rộng hơn.

## 2.6.73 — Lùi Đưa Grok về kiểu trước sửa tab/ảnh

- `openExactGrok` / `openQuietTab`: exact URL hoặc tạo tab mới; quiet ưu tiên tab Grok inactive (không navigate tab đang mở).
- `grok-fill`: bỏ chặn cứng leftover / exact `previewCount`; sẵn sàng khi `attached >= wanted`; vẫn clear nhẹ + gắn qua file input / paste / drop.
- Giữ `imageBagKey` session cho ảnh (không nhét dataURL lớn vào args).

## 2.6.72 — Chặn ảnh cũ chồng (+N) trên Grok

- Đếm đúng badge `+12` / `+N` trên dải thumbnail (kể cả khi chỉ thấy vài ảnh).
- Xóa preview cũ mạnh hơn (nút X gần ảnh + xóa FileList) trước khi gắn bộ mới.
- Không gửi nếu còn ảnh thừa hoặc tổng preview ≠ số ảnh cần (tránh lúc gửi thấy 6, reload ra 12).

## 2.6.71 — Khôi phục Đưa Grok ổn định (như trước)

- Reuse tab Grok (`openExactGrok` / `openQuietTab`), không reload phá ô tải.
- Ảnh qua `imageBagKey` session (như ChatGPT), không nhét dataURL lớn vào script args.
- Vẫn lọc gallery đúng SP; xóa preview nháp nhẹ trước khi gắn.

## 2.6.70 — Đóng gói ảnh Grok từ gallery sạch

- Đưa Grok: lọc URL theo gallery → pack dataURL trong background → gắn (không tin selectedImages/dataURL cũ).
- Lưu ảnh đã chọn cũng scrub; ghi lại selection sạch sau mỗi lần Đưa Grok.
- Một tab Grok, luôn về chat trống (không nhân bản tab).

## 2.6.69 — Chặn ảnh của sản phẩm trước

- Ảnh đã chọn chỉ được coi là thuộc sản phẩm khi có trong gallery/ảnh bìa/ảnh chi tiết của sản phẩm hiện tại.
- Không lưu lựa chọn chứa ảnh của sản phẩm khác; dự án cũ có ảnh lẫn sẽ tự lọc khi chuẩn bị GPT/Grok.
- Xóa thẻ `@image.jpg` trong phần chữ sau khi gắn ảnh, chỉ giữ ảnh đính kèm riêng; dừng nếu thao tác đó làm mất ảnh.

## 2.6.68 — Phát hiện ảnh Grok bị gom dưới +N

- Đếm cả ảnh nằm sau nhãn `+N`; dừng nếu còn ảnh đính kèm của lượt trước hoặc tổng ảnh vượt số cần gửi.
- Link Grok trỏ vào cuộc trò chuyện cũ sẽ mở chat trống; link bot vẫn được giữ.
- Hiện trực tiếp lý do dừng trên Studio và ghi số ảnh Grok nhìn thấy vào nhật ký.

## 2.6.67 — Gửi đúng prompt và ảnh sang Grok

- Mỗi lượt mở tab Grok mới theo link đã lưu; dừng nếu còn ảnh hoặc bản nháp cũ.
- Dùng đúng bộ ảnh đã gửi ChatGPT cho Grok, không tải lại ảnh từ danh sách sản phẩm.
- Gắn ảnh trước rồi mới điền prompt vào ô soạn hiện tại.
- Với ô soạn rich text, chỉ tự bấm Gửi khi thao tác chèn chữ của trình duyệt đã đưa đủ prompt vào ô.
- Chỉ báo đã gửi khi tin nhắn mới trên Grok chứa phần mở đầu Master Prompt; phản hồi Grok cho tin “Hi” không còn được tính là thành công.

## 2.6.66 — Sửa Đưa Grok (0/6 ảnh, không thấy ô tải)

- Giữ URL ảnh listing gốc (không rewrite size → 404).
- Chat mới: chỉ rời thread cũ về `grok.com/`, đợi hydrate; không reload `?studio=`.
- Mở nút đính kèm chắc hơn; không click bừa icon SVG khi xóa preview.

## 2.6.65 — Đưa Grok luôn mở chat trống

- Mỗi lần Đưa Grok: mở/reload `grok.com/` (chat mới), xóa draft + preview ảnh cũ.
- Ưu tiên ảnh đã lưu trên đúng project; bỏ selection lẫn từ SP trước.

## 2.6.64 — Grok không lẫn ảnh sản phẩm khác

- `resolveProductImageUrls`: chỉ gửi ảnh thuộc gallery/SP hiện tại (lọc selection lẫn SP cũ).
- Trước khi gắn ảnh: xóa preview/file còn trong ô chat Grok.

## 2.6.63 — Style thoại UGC tự nhiên trong rule API

- `writerInstructions`: hook giá + nè/nha; phần giữa nói cảm giác (không liệt kê khô); lưu ý «không kèm» nhắc nhẹ một lần; CTA «Ưng thì coi trong giỏ nha».
- `voiceFeedback` gợi ý khi giữa còn khô / CTA cứng / lặp disclaimer.

## 2.6.62 — Tùy chọn 15s / 30s cho API + bot

- Nút **15s | 30s** trên Prompt áp dụng cả tạo tay (API) và hàng đợi Telegram.
- Bot không còn cứng 30s; đọc `videoDuration` đã lưu.

## 2.6.61 — Khôi phục API OpenAI làm mặc định

- Tab Prompt có lại **API OpenAI | ChatGPT Web**.
- Mặc định API; ô khóa + model trên Prompt (đồng bộ Nâng cao).
- Telegram: tắt «Tự động ChatGPT Web» → API `generatePack` 30s → Grok.
- Bật Web switch → bot/Lấy SP vẫn chạy ChatGPT Web.

## 2.6.60 — Dùng trực tiếp câu trả lời đã hoàn tất của GPT Project

- Luồng tự động không chặn câu trả lời vì số mục, tiêu đề hoặc mẫu Master Prompt.
- Vẫn chờ câu trả lời ngừng thay đổi và đọc đúng lượt ChatGPT trước khi lưu và gửi Grok.
- Nút lưu prompt đã sao chép hoặc dán tay cũng không yêu cầu mẫu tiêu đề cố định.

## 2.6.59 — Nhận prompt GPT Project 13 mục

- Nhận đúng cấu trúc Master Prompt V5 13 mục mà GPT Project đang trả, gồm caption ở mục 12 và kiểm tra cuối ở mục 13.
- Báo rõ khi thiếu phần kết thay vì báo chung rằng ChatGPT chưa trả đủ.

## 2.6.58 — Chờ ChatGPT hoàn tất trước khi nhận prompt

- Chỉ kiểm tra prompt sau khi nội dung ngừng thay đổi; nếu còn thiếu, tiếp tục đọc thay vì dừng ngay.
- Nhận Master Prompt V5 của GPT Project có 10 mục và phần kiểm tra cuối.
- Bỏ cách chấp nhận prompt dài nhưng chưa đủ mục.

## 2.6.57 — Sao chép trên GPT tự gửi vào Studio

- Content script trên chatgpt.com: bấm **Sao chép** (hoặc toast «Đã sao chép…») → tự lưu `pendingMasterPrompt`.
- Toast xanh trên tab GPT: «Studio đã nhận prompt…».
- Nút **Lấy prompt** đọc bản pending trước clipboard/DOM.
- Nhận thêm selector UI Codex (`assistant-message`, `data-markdown-text-style`).

## 2.6.56 — Dán prompt chắc chắn + lấy DOM khi Sao chép

- Ô **Dán prompt** + **Lưu prompt đã dán**: Sao chép trên GPT → Ctrl+V → Lưu (không phụ thuộc clipboard API).
- Nút «Lấy prompt từ tab ChatGPT» lấy text từ DOM cạnh nút Sao chép, rồi mới thử clipboard.
- Chấp nhận mẫu Project (CHARACTER CONSISTENCY / DETAILED TIMELINE) khi lưu.

## 2.6.55 — Lấy prompt bằng nút «Sao chép» của ChatGPT

- Nhận nút `aria-label="Sao chép"` (UI tiếng Việt) là dấu hiệu GPT đã xong.
- Bấm Sao chép → đọc clipboard → lưu Master Prompt (cách chắc nhất).
- Cần quyền `clipboardRead`.

## 2.6.54 — Không bỏ lỡ prompt khi không thấy marker

- Nếu tab đã vào `/c/…` vẫn tiếp tục chờ dù không thấy mã `Studio-…`.
- Quét cả trang tìm `Create one complete…` trước khi báo lỗi.
- Nút **Lấy prompt từ tab ChatGPT** vẫn dùng khi GPT đã xong.

## 2.6.53 — Nhận mẫu prompt Project (CHARACTER CONSISTENCY / DETAILED TIMELINE)

- `looksLikeMasterPrompt` nhận thêm heading kiểu Project: CHARACTER CONSISTENCY, DETAILED VIDEO TIMELINE, VERIFIED PRODUCT, APPROVED PRICE.

## 2.6.52 — Nhận Master Prompt khi ChatGPT đã viết xong

- Không còn bỏ lỡ prompt vì chờ nút Copy / text trùng 2 lần.
- Nhận prompt Project dài (≥1000 ký tự) ngay khi hết streaming.
- Nhật ký hiện `Đang đọc ChatGPT · stream/completion · N ký tự`.

## 2.6.51 — Xóa hết chat rồi gửi; ảnh kiểu Grok

- Trước khi điền: New chat (nếu có tin cũ) + xóa sạch ô nhập.
- Truyền ảnh bằng dataURL như Grok (không phụ thuộc storage trong inject).
- Log rõ nếu script crash; `files=0` trước đây do không đọc được storage.

## 2.6.50 — Xóa bản nháp ChatGPT rồi gửi lại

- Lỗi `ChatGPT đang có bản nháp. Đã giữ nguyên` khiến không gắn ảnh / không gửi.
- Studio xóa chữ cũ trong ô chat rồi điền + gắn ảnh lại (không nhầm icon UI thành bản nháp).
- Ghi rõ vào Nhật ký chạy.

## 2.6.49 — Đưa Nhật ký chạy lên đầu khối Web

- Ô **Nhật ký chạy** nằm ngay dưới 4 bước ChatGPT Web → Grok (không phải kéo xuống dưới nút).

## 2.6.48 — Nhật ký chạy + sửa expected=0 làm hỏng gửi ảnh

- Thêm ô **Nhật ký chạy** trên tab Prompt → ChatGPT Web (xem từng bước gắn ảnh / gửi).
- Bug: dùng `imageBagKey` khiến `expected=0` → Studio hủy gửi dù đã có file.
- Gắn ảnh theo kiểu Grok: `input.files` trước, rồi paste, chờ thumbnail.

## 2.6.47 — Sửa gốc: ảnh không vào ChatGPT

- Không còn nhét ảnh base64 lớn vào `executeScript` (hay bị mất im).
- Background nén ảnh → `chrome.storage.session` → tab ChatGPT đọc ra File rồi gắn.
- Không bấm nút «+» (tránh hộp thoại chọn file Windows).
- Gắn bằng file input / paste / drop; thừa ảnh vẫn gửi.

## 2.6.46 — Có ảnh trong ô chat là bấm Gửi

- Thấy thumbnail trong ô ChatGPT là gửi; thừa ảnh cũng gửi.
- Không còn dừng vì đếm 18/6.
- Tìm nút Gửi (vòng tròn ↑) chắc hơn; không có nút thì gửi bằng Enter.

## 2.6.45 — Không dừng nhầm vì «thừa ảnh»

- Đếm đúng chip ảnh đính kèm (không tính icon UI / ảnh chồng).
- Đủ 6 ảnh là gửi; không dừng vì đếm 18/6.
- Không paste/drop thêm lần nữa nếu đã gắn đủ (tránh nhân đôi ảnh).

## 2.6.44 — Gắn ảnh + bấm Gửi trên ChatGPT chắc hơn

- Gắn ảnh bằng file input, paste và kéo-thả; mở menu đính kèm nếu cần.
- Nhận thumbnail Project rõ hơn; chỉ bấm Gửi khi đã thấy đủ ảnh.
- Tìm nút Gửi rộng hơn và luôn thử Enter kèm click.

## 2.6.43 — Đọc prompt ChatGPT Project chắc hơn

- `readChatGptReply` đọc cả shadow DOM, khớp marker `Studio-{productId}`, và nhận Master Prompt Project (không chỉ đúng 8 mục cũ).
- Chờ xác nhận tin gửi lâu hơn (90 giây).
- Thêm nút **Lấy prompt từ tab ChatGPT** để cứu lượt đã trả lời nhưng Studio báo chưa thấy tin.

## 2.6.42 — Xác nhận gửi ChatGPT chắc hơn

- Sau khi bấm Gửi, chờ lâu hơn và nhận nhiều tín hiệu: tin user, streaming, `/c/…`, composer trống.
- Nếu báo «chưa xác nhận được tin mới» nhưng ChatGPT đã nhận, Studio vẫn thử đọc phản hồi trên cùng tab.

## 2.6.41 — Web-only + bot tự chạy link

- Ẩn kênh API OpenAI trên tab Prompt; Studio dùng ChatGPT Web / GPT Project.
- Hàng đợi Telegram luôn tạo prompt bằng ChatGPT Web → Grok.
- Grok gắn ảnh lỗi (`ô tải nhận 0`) không còn khóa cả hàng đợi; link mới vẫn tự chạy.
- Thêm nút **Gỡ tạm dừng · chạy tiếp hàng đợi**. Mặc định bật tự động Web khi chưa có cấu hình.

## 2.6.40 — Nút Web chạy tay khi tắt tự động

- **Gửi ChatGPT → Chờ kết quả → Gửi Grok** không còn yêu cầu bật «Tự động ChatGPT Web → Grok».
- Công tắc tự động chỉ còn cho Lấy SP / hàng đợi. Bấm tay vẫn gửi được dù đã có prompt API cũ.

## 2.6.39 — Tách rõ API / ChatGPT Web trên tab Prompt

- Thêm chọn kênh **API OpenAI** hoặc **ChatGPT Web** ngay trên tab Prompt.
- Kênh Web hiện sẵn 4 bước (gửi → chờ → lưu → Grok), ô trạng thái, dữ liệu sẽ gửi, và nút **Gửi ChatGPT → Chờ kết quả → Gửi Grok**.
- Không còn nhét Web trong fold System prompt. Bật tự động ở tab Sản phẩm cũng chuyển sang kênh Web.

## 2.6.38 — GPT Project gửi gói sản phẩm ngắn

- Khi có link GPT Project, Studio chỉ gửi dữ liệu động: tên, SKU, giá, đặc điểm, thời lượng, phong cách, giọng, cách nói giá + ảnh.
- Không gửi lại System Prompt / Master Prompt V5 / yêu cầu JSON hay `scripts.*`. Quy tắc cố định nằm trong Project.
- Mỗi sản phẩm vẫn mở chat mới. Ảnh trùng URL bị loại. Chưa xác minh giá đúng SKU thì ghi «Không nói giá».
- Luồng API OpenAI giữ nguyên làm phương án dự phòng.

## 2.6.37 — Nút gửi trong GPT Project

- Nhận diện thanh công cụ có nút ↑ cạnh micro và ảnh nằm ngoài biểu mẫu. Kiểm tra phản hồi sau khi bấm.
- Nếu sau 3 giây bản nháp vẫn nguyên, nút còn sẵn sàng và chưa có tin mới, thử Enter một lần. Hiển thị kết quả ngay cạnh nút trong tab Prompt.

## 2.6.36 — Gửi tin trên ChatGPT Web

- Khôi phục cách tải và đính kèm ảnh của 2.6.34 cho nút chỉ gửi GPT. Đợi ảnh hiện trước khi dùng cách dán dự phòng.
- Tìm nút Gửi cả ngoài khung nhập, chờ nút khả dụng rồi bấm một lần. Kiểm tra tin mới trước khi báo thành công.

## 2.6.35 — Sửa lỗi đính kèm ảnh hai lần

- Chỉ đưa ảnh vào ChatGPT một lần, kể cả khi trang xóa danh sách tệp sau khi nhận. Chờ đủ ảnh hiển thị và nút gửi sẵn sàng. Dừng nếu thừa ảnh.
- Tab Prompt có nút riêng để chạy tới Grok với ảnh đang chọn khi bật tự động. Nút chỉ gửi GPT mở tab mới và giữ nguyên bản nháp cũ.

## 2.6.34 — Tự động ChatGPT Web → Grok

- Thêm công tắc ở tab Sản phẩm cho link trực tiếp và hàng đợi Telegram. Mặc định tắt.
- Dùng phiên đăng nhập web, kiểm tra đúng phản hồi và đủ 8 mục V5 rồi lưu trước khi gửi prompt kèm ảnh vào Grok.
- Tạm dừng khi thiếu ảnh, sai phản hồi hoặc Grok đang có bản nháp. Không tự gửi lại khi chưa xác nhận kết quả.
- Bổ sung kiểm thử Chromium với trang mô phỏng trong `scripts/test-web-flow.cjs`.

## 2.6.33 — Link GPT Project

- Ô **Link GPT Project** trong ChatGPT Web (lưu `chatgptProjectUrl`).
- Mặc định: Project TikTok Affiliate Studio của bạn (`…/g/g-p-6b14c5b4…`).
- «Gửi sang GPT Project» / Mở ChatGPT mở đúng link đó rồi điền text + ảnh.

## 2.6.32 — Tạm tắt tạo ảnh GPT

- Ẩn nút gen ảnh GPT trên tab Ảnh (Images API / sheet / 4 góc).
- Pipeline: ảnh listing → viết thoại → Đưa Grok. Code gen ảnh giữ lại để bật lại sau.

## 2.6.31 — GPT ảnh lại kiểu v2.6.27 (4 góc rời)

- Không rollback cả extension (không có bản lưu 2.6.27).
- Tab Ảnh: **GPT tạo 4 góc SP** — chính diện / 3/4 / chi tiết / bên (file rời), gen trước thoại.
- Giữ khóa form (cấm thủy tinh / chất lỏng / đổi chất liệu).

## 2.6.30 — Sheet góc SP lại ở tab Ảnh

- Gen ảnh **trước** kịch bản được: nút **GPT sheet nhiều góc** về tab Ảnh.
- Không bắt buộc thoại; vẫn khóa cùng SKU / cấm trong suốt–chất lỏng (prompt 2.6.29).

## 2.6.29 — Contact sheet khóa form SP

- Prompt sheet: **cùng một SKU**, chỉ đổi góc/crop; không diễn beat thoại thành cảnh dùng.
- Cấm trong suốt / cắt đôi / chất lỏng / đổi chất liệu giữa panel; thoại chỉ gợi chi tiết ngoại thất (nắp, tay cầm, logo…).

## 2.6.28 — Sheet góc SP sau kịch bản

- Flow: **viết thoại + prompt trước** → mới GPT tạo **1 contact sheet** nhiều góc theo beat thoại.
- Nút chuyển sang tab **Video**; tab Ảnh chỉ giữ ảnh listing gốc.
- 1 lần `gpt-image-2.6-sunburst`; không tay/người; panel khớp điểm bán trong kịch bản.

## 2.6.27 — GPT tạo nhiều góc nhìn SP (cho Grok)

- Đổi mục đích: không gen cảnh Hands-only; gen góc SP từ ảnh listing (sau đó 2.6.28 gộp thành 1 sheet sau kịch bản).

## 2.6.26 — GPT tạo ảnh (Sunburst)

- Tab Ảnh + `/v1/images/edits` với `gpt-image-2.6-sunburst` (sau đó đổi sang multi-angle ở 2.6.27).

## 2.6.25 — Hands-only UGC

- Thêm phong cách **Hands-only UGC**: chỉ tay, nền bàn xám cố định, VO, không mặt / không ảnh Min.
- UI Prompt: chọn Character UGC · Min hoặc Hands-only; lưu `videoStyle`.
- `assembleLocalPack` + Master Prompt khóa hands; Đưa Grok không gửi ảnh nhân vật khi format hands.

## 2.6.24 — Gắn ảnh Grok chắc hơn

- `grok-fill`: mở nút +, gán `input[type=file]`, fallback paste/drop vào ô chat, đếm thumbnail trước khi gửi.
- Thông báo lỗi rõ hơn khi UI chưa nhận ảnh.

## 2.6.23 — Đưa Grok tái dùng tab đang mở

- Sửa `openQuietTab` / `openExactGrok`: không mở tab mới khi đã có grok.com (kể cả tab đang active).
- Chỉ `tabs.create` khi chưa có tab Grok nào.

## 2.6.22 — Bỏ GPT Director (không viết mô tả SP)

- Pipeline chỉ còn GPT **viết thoại**. Không gọi API dựng cảnh / BODY GEOMETRY.
- `assembleLocalPack`: Master Prompt khóa SP theo ảnh + tên/SKU; timeline gắn từng câu thoại; caption/hashtag local.
- Nút chính: «Viết thoại + prompt Grok». Tab Ngoại hình hiện khóa ngắn. Chi phí ~một nửa (không stage direction).

## 2.6.21 — Pipeline tự động dùng video 30s

- Telegram / hàng đợi / `produceForTelegram`: viết thoại + Master Prompt **30 giây** (trước đó khóa 15s).
- Copy bot, công tắc Hàng đợi và tin trạng thái đổi thành «Prompt 30s + Grok». Tab Prompt vẫn chọn được 15s khi làm tay.

## 2.6.20 — Auto mở giá, soft theo trang, bớt duyệt tay

- Soft «Chưa tới / Tầm» + Sản phẩm gốc: nói được cụm giá trang dù các SKU lệch bậc (chỉ chặn khi một SKU đơn lệch giá trang).
- Mặc định Cách mở = Nhấn giá; Tự chọn cũng nâng lên mở giá khi soft/exact sẵn. Telegram auto dùng hook giá.
- Nút chính: Viết và dựng cảnh tự động. «Chỉ viết 3 bản» chuyển secondary.
- Writer: mở bằng giá khi được phép; ba bản sáng tạo độc lập; tự sửa lặp trước khi trả — không chồng quy tắc hook kiểu cũ.

## 2.6.19 — Writer System Prompt tối giản (thí nghiệm)

- Thay `writerInstructions` bằng brief sáng tạo ngắn (không mẫu kể chuyện, không chồng quy tắc hook/câu/địa phương).
- `OPENINGS` trong packet chỉ còn gợi ý ngắn; schema JSON `scripts` / `alternateOpenings` giữ nguyên.
- `sellerBrief` (ChatGPT Web) dùng cùng brief tối giản + khung tiếng. Xem payload: Prompt → Xem dữ liệu API → System prompt / Dữ liệu đầu vào.

## 2.6.18 — Hook bán hàng, hết mở bằng nỗi ngại

- `OPENINGS.auto` / benefit: mở bằng nét riêng hoặc lợi ích gắn đúng món; bỏ gợi ý «nỗi ngại» và cảnh nấu–cọ dài.
- Writer + sellerBrief: cấm câu đầu Ngại/Ngán, Cái hay là, chuỗi mã kỹ thuật; mẫu đèn hết dạy «ngại nhất…».
- `openingFeedback` + `selectVoice`: cảnh báo và phạt mở tình huống; bỏ điểm cộng cho chữ «ngại» trong hook.

## Câu mở và bước duyệt trên v2.6.17

- Thêm một câu mở thay thế cho mỗi bản ngay trong lượt viết. So sánh cả đoạn với từng câu mở và cho đổi riêng câu đầu ngay trên máy.
- Cảnh báo câu mở liệt kê, dài dòng hoặc lặp ý với câu hai. Lọc chi tiết riêng theo kích thước khi chưa chọn phân loại và đánh dấu rõ kết quả cũ khi đang duyệt.

## Chỉnh tab Prompt trên v2.6.17

- Viết ba đoạn thoại hoàn chỉnh với ví dụ theo thời lượng từ ba ngành hàng. Tách phần viết khỏi chỉ dẫn dựng cảnh. Có thể gửi ảnh sản phẩm để đối chiếu kiểu dáng.
- Xếp hạng trước khi chia cảnh, giải thích các cảnh báo và cho phép duyệt, sửa lời trước khi gọi API dựng cảnh. Giữ lựa chọn tự động.
- Cho xem nội dung yêu cầu, System prompt và cấu trúc JSON ngay trong tab Prompt. Tắt cách nói giá ước lượng khi giá trang trùng nhiều loại và các loại khác có giá khác.
- Giữ phiên bản, dữ liệu dự án cũ, nhân vật, Master Prompt V5 và quy trình Grok.

## 2.6.17 — So sánh bản thoại theo dữ liệu của sản phẩm

- Bỏ mẫu hỏi giá bắt buộc, gợi ý đặt giá ở câu hai và yêu cầu ba bản cùng số dòng. Chế độ Hỏi đáp vẫn mở bằng câu hỏi.
- Ưu tiên chi tiết vệ sinh có nguồn cho video 30 giây. Đối chiếu các ý trong từng bản với dữ liệu đã lọc theo phân loại. Giảm ưu tiên câu đệm và cách nói dài dòng.
- Bỏ điểm cộng cố định cho bản Điểm khác biệt. Mở Phân tích để xem các từ khóa nhận diện và cảnh báo của từng bản lúc tạo.
- Sửa lỗi đổi bản thoại ghi vào ô mô tả hình. Nút số tiếng đưa tới đúng ô lời thoại và tab Ngoại hình cập nhật cùng lúc.

## 2.6.16 — Thoại 30s bán hàng, không kể nấu; nới khung tiếng

- Khung mềm: 15s 50–65 · 30s 100–125. Chỉ cảnh báo khi thiếu rõ (>5 tiếng dưới sàn), không bắt thêm vì thiếu 1 tiếng.
- Writer/sellerBrief: viết đoạn hoàn chỉnh trước rồi mới ngắt câu; 30s thêm điểm bán (giá, thiết kế, đa bếp, BH…) — không kéo dài bằng tình huống nấu ăn.

## 2.6.15 — Tinh giản System Prompt viết thoại

- Thay `sellerBrief` + Writer bằng brief ngắn: creator bán hàng tự do chọn điểm bán, giọng miền Nam, không công thức cố định, 3 hướng khác nhau.
- Bỏ chồng quy tắc PFAS/checklist/4 nguyên tắc dài. Director / Deep Visual / Character giữ nguyên.

## 2.6.14 — Thoại đời thường muốn mua, không đọc thông số

- sellerBrief / Writer tinh gọn quanh 4 nguyên tắc: thoại sáng tạo · không bịa dữ liệu · nhân vật app giữ · ngoại hình bước dựng cảnh khóa.
- Ưu tiên tiếng dễ hiểu (gốm đá, dễ lau, bếp từ, giá) hơn PFAS/PTFE/PFOA; bảo hành nói một lần; không checklist / không đệm tiếng.

## 2.6.13 — Thoại bán hàng liền mạch, bớt ràng buộc

- Gọn `sellerBrief` / Writer: dữ liệu là nguyên liệu; sắp xếp theo sức hấp dẫn; cho gộp công dụng; cấm checklist mô tả.
- Giữ khóa giá/SKU/cautions và Deep Product Visual / Ngoại hình. `selectVoice` (ưu tiên khác biệt, phạt câu giá phình) giữ nguyên.

## 2.6.12 — Chọn bản thoại theo điểm bán, không theo câu giá dài

- `selectVoice`: soft price không còn +20 điểm bắt buộc; phạt câu giá >16 tiếng / >32% tổng; ưu tiên `direct` + marker từ title (PFAS, gốm đá…).
- Writer/sellerBrief: câu giá ≤14 tiếng, cấm nhồi lại công dụng; hook khác biệt; ưu tiên PTFE/gốm trước «dễ lau».

## 2.6.11 — Thoại 8–9đ + soft giá trang multi-SKU

- Soft price + «Sản phẩm gốc»: dùng được giá trang khi nhiều SKU khác giá (chỉ chặn khi một SKU lệch trang).
- Writer/sellerBrief: hook = món + điểm khác biệt; cấm mở «Ngại…»; ≥2 điểm bán thật; thiếu tiếng thì thêm evidence, không đệm đời thường.
- Soft price instruction: ưu tiên mở bằng khác biệt, giá gắn giá trị (không bắt buộc mở bằng giá).

## 2.6.10 — Thoại bán hàng theo chiến lược, không viết để đủ tiếng

- `sellerBrief`: COMMERCIAL DIALOGUE INTELLIGENCE — tự chọn góc bán theo loại món; chất lượng > cố đủ 55–65 tiếng.
- Writer: ba bản = Điểm khác biệt / Giá trị nhận được / Lợi ích & nhu cầu (giữ key direct·conversation·benefit).
- UI đổi nhãn ba bản thoại. Ngoại hình / Director giữ nguyên.

## 2.6.9 — Ngoại hình dễ thấy hơn

- Tab **Ngoại hình** đứng đầu hàng tab, tô cyan; nút **Ngoại hình** trên header Kết quả.
- Sau khi tạo API xong tự mở tab Ngoại hình nếu có identity/visual. Tab kết quả xuống dòng (không bị trượt mất).

## 2.6.8 — Hiện Ngoại hình & mô tả cảnh trên UI

- Tab kết quả **Ngoại hình**: Product Identity Lock, Environment, Physical Realism, visual từng cảnh; nút Sao chép.
- Tab **Cảnh**: tách ô «Mô tả hình» và «Lời thoại».
- Pane Phân tích có bản rút gọn ngoại hình.

## 2.6.7 — Deep Product Visual Analysis (khóa sản phẩm cho Grok)

- Master_Prompt_V5 + Project Instructions: ảnh là tham chiếu cứng; phân tích ngoại hình sâu trước khi viết concept; Character Lock giữ nguyên.
- Director API và GPT Web mặc định yêu cầu `productIdentityLock` mô tả hình học / màu từng phần / khớp nối — cùng một lần gọi, không tách API.
- `renderMasterPrompt` bổ sung khóa không redesign / không trộn biến thể / bỏ banner·voucher khi identity từ model còn mỏng.

## 2.6.6 — Bot Telegram thành pipeline, không chỉ nhận link

- Chat báo từng bước: xếp link → đang lấy SP → đã lấy → đang tạo prompt → Grok/caption; `/status` thay `/queue` gầy.
- Help và Hàng đợi nói rõ pipeline: Link → Lấy SP → Prompt 15s → Grok → Caption (video vẫn gửi tay).
- Công tắc «Prompt 15s + Grok» và dải bước trên card bot; tin thành công nhắc bước gửi video ở tab Video.

## 2.6.5 — Payload GPT Project đúng 6 mục

- Nút copy xuất đúng checklist: tên/mô tả, SKU/thông số, giá·bán·đánh giá, thời lượng, nhân vật/thoại, cài đặt nói giá.
- Không kèm Master Prompt V5. Docs quy trình 5 bước cập nhật trong `docs/PROJECT-INSTRUCTIONS.md`.

## 2.6.4 — Copy for GPT Project

- Thêm nút **Sao chép dữ liệu động · GPT Project**; loại URL ảnh trùng khi gửi GPT/Grok/API.
- Phân tích Web ghi rõ `Duration` / mật độ tiếng; SKU «Sản phẩm gốc» chỉ dùng đặc điểm chung, không tự khẳng định combo mẫu.
- Gửi GPT/Grok/API bỏ URL ảnh trùng (tối đa 6 ảnh khác nhau). Thống nhất 15s = 55–65 tiếng khi tune system prompt.
- Thêm `docs/Master_Prompt_V5.txt` và cập nhật `docs/PROJECT-INSTRUCTIONS.md` để upload vào ChatGPT Project.
- Làm lại bố cục tab Prompt (nhóm mục, CTA, tab kết quả cuộn ngang).

## 2.6.3 — Tách luật cố định khỏi payload mỗi món

- Writer API: `sellerBrief`, nhịp mẫu (`rhythmLibrary`) và compliance mặc định nằm trong developer; user JSON gọn lại với `selectedSku` / `skuLock`.
- Director API: `captionRule` và `productFocus` gắn vào developer; bỏ đếm ảnh / photoCount khỏi packet.
- ChatGPT Web: phân tích bỏ dòng gallery / đã chọn / số ảnh gửi; nhấn SKU khóa và ảnh đính kèm làm chuẩn hình.
- Thêm `docs/PROJECT-INSTRUCTIONS.md` để dán luật cố định vào ChatGPT Project; mỗi lần chỉ gửi payload sản phẩm.

## 2.6.2 — Bot Telegram rõ trạng thái

- Thẻ bot hiện tên, máy đang khóa và trạng thái Đang nghe, Đã bật, Tạm dừng hoặc Tắt. Lý do dừng nằm trên một dòng riêng.
- Ba lựa chọn thành công tắc. Token và nút Lưu cùng một hàng. Cách nối bot và cách hàng chạy thu vào mục riêng.
- Hàng đợi tô màu theo bước, hiện giờ nhận link và để trống khi chưa có link.

## 2.6.1 — Tab Video gọn lại

- Hiện sản phẩm, giá, thời lượng và năm mốc sẵn sàng trên một hàng. Ảnh gửi Grok và ảnh nhân vật nằm thành dải ngang.
- Nút đưa vào chat Grok đứng ngay dưới ảnh. Link bot thu vào mục riêng. Ô link dùng cùng kiểu ô tối với các ô khác.
- Phần gửi điện thoại hiện caption đang có và tên file đã chọn. Bấm ảnh hoặc «Đổi ảnh» để về tab Ảnh. «Sửa caption» mở lại caption ở tab Prompt.

## 2.6.0 — Dữ liệu sản phẩm và ba góc bán hàng

- Lọc và xếp hạng điểm bán trên toàn mô tả trước khi giới hạn độ dài. Hiển thị nguồn, phần bị loại và cảnh báo chi tiết mâu thuẫn.
- Yêu cầu ba bản thoại trong cùng lượt viết. Thêm góc lợi ích khi dùng, lọc bản gần trùng và giữ câu chốt khi ghép bản khác vào cảnh.
- Thêm phần xem trước dữ liệu viết thoại và xem lại nội dung hai lượt API trong bảng Prompt. Ẩn ảnh và bỏ phần xác thực.
- Bỏ giá khi gặp khoảng giá hoặc chưa đối chiếu được với phân loại. Giữ khả năng mở các bản thoại cũ.

## 2.5.1 — Thiết kế lại tab Prompt

- Đưa ảnh, giá, phân loại, thời lượng, nhân vật và phong cách lời thoại lên đầu. Thu gọn mẫu và dữ liệu ChatGPT Web.
- Thêm bốn cách mở đầu. Bước viết thoại nhận lựa chọn và Studio ưu tiên bản phù hợp khi so sánh.
- Hiện hai câu mở, số tiếng, toàn văn khi cần và lối tắt chỉnh từng cảnh. Cảnh báo câu giữa dài chiếm quá nhiều lời thoại.
- Giữ lựa chọn Không lộ mặt của từng sản phẩm sau khi tải lại, không tự gắn lại ảnh nhân vật mặc định.
- Kiểm thử giao diện ở chiều rộng 320, 390 và 540 px với API mô phỏng.

## 2.5.0 — Viết thoại và dựng cảnh riêng

- Chia quá trình tạo bằng API thành hai lượt. Viết hai bản dựa trên dữ kiện và mẫu tham khảo, chọn bản và khóa lời trước khi gửi ảnh để dựng cảnh.
- Thêm ô Phong cách lời thoại dùng chung cho Studio và Telegram. Ưu tiên cụm giá gần nhất đã kiểm tra, bỏ điểm cộng cho việc chèn lượt bán. Cảnh báo lời kể kiểu báo cáo và đuôi câu gượng.
- Hiển thị tiến độ và chi phí ước tính từng lượt. Khi bước dựng cảnh lỗi, có thể dùng lại lời thoại trong cùng phiên tối đa 30 phút nếu dữ liệu vẫn khớp.
- Bổ sung kiểm thử với mẫu nồi lẩu 7.999đ, kiểm tra lời trong Master Prompt, giới hạn chi phí và thử lại trong Chromium với API mô phỏng.

## 2.4.1 — Viết lời trước khi chia cảnh

- Tách hai bản thoại khỏi hướng dẫn hình ảnh trong cùng một phản hồi API. Chọn bản ban đầu theo lỗi và cảnh báo. Tab Thoại cho phép đổi bản và chỉnh riêng từng bản.
- Bổ sung phần xem trước điểm bán, vật liệu, nắp kính, số lượng, cụm giá và cách đọc số đã bán. Phân biệt số lượt bán với số tiền trong bước kiểm tra và thay giá.
- Lọc chỉ dẫn định dạng web, bảng thời lượng mẫu và lệnh ghép clip khỏi bản prompt tùy chỉnh gửi qua API. Hiện tên model kèm mức dùng token.
- Kiểm tra với dữ liệu mẫu nồi inox nắp kính 26cm và hai cách viết trong hồ sơ Chromium tạm.

## 2.4.0 — Lời thoại bán hàng và giá dễ đọc

- Mở bằng lợi ích hoặc cụm giá theo đúng sản phẩm. Yêu cầu giọng nữ miền Nam, chi tiết làm bằng chứng và một lời mời xem giỏ ngắn.
- Studio và Telegram mặc định dùng “chưa tới” hoặc “tầm”. Xem trước cách đọc ở tab Prompt. Giá sản phẩm gốc giữ nguyên. Telegram dừng trước khi tự gửi Grok nếu phát hiện lỗi giá.
- Đồng bộ lời nói giữa Thoại, Timeline và prompt V5. Hiển thị số tiếng và nhận xét khi sửa. Giữ ghi chú quay phim khi đổi caption.
- Đồng bộ thời lượng 15/30 giây. Tách hướng dẫn ChatGPT Web khỏi cấu trúc API khi dùng mẫu mặc định.
- Ưu tiên đúng mã sản phẩm, lọc ảnh liên quan, bảo toàn bản tốt khi lần quét mới thiếu toàn bộ ảnh. Giảm dữ liệu gửi cho danh sách lịch sử.
- Sửa xung đột khi nhận link và cập nhật hàng chờ, tiếp tục đúng mục sau captcha, bảo vệ mục đang xử lý. Khi đổi bot, xóa liên kết chat và vị trí đọc tin cũ.
- Chặn yêu cầu tạo prompt song song, ghi chi phí của phản hồi API có báo mức sử dụng kể cả khi bị cắt. Tải ảnh song song khi đính kèm và giữ thứ tự.
- Bỏ bộ đổi tên tải xuống toàn trình duyệt. Kiểm tra tệp tải xong và báo rõ ảnh lỗi. Thêm kiểm thử hàng đợi, thoại, giá và Chromium.

## 2.3.18 — Voice bán hàng, không hướng dẫn dùng

- Bỏ các câu bắt kể tình huống và cách dùng hằng ngày. Lời thoại nói thẳng điểm bán, như người bán TikTok Shop.
- System prompt đang lưu được sửa các câu cũ đó khi mở Studio.

## 2.3.17 — Lời thoại bán hàng

- Cùng số âm tiết, lời thoại phải mở bằng điểm bán: số lượng, mẫu, công dụng hoặc giá đã xác minh. Không kể dịp, không mô tả ảnh, không nói «trang ghi».
- Nhiều SKU khác số mẫu thì không chốt một con số. Giá chưa xác minh, kể cả 1đ, không được nói.

## 2.3.16 — Quét và Grok ở tab phía sau

- Lấy sản phẩm và gửi prompt Grok không kéo khỏi tab đang xem. Tab chạy phía sau.
- Gặp captcha thì tab TikTok mới nhảy ra để giải tay.

## 2.3.15 — Link chat Grok

- Tab Video có ô link chat. Dán link bot thì prompt gửi đúng trang đó. Để trống thì vẫn mở chat Grok đang dùng.

## 2.3.14 — Luôn gửi nhân vật sang Grok

- Đã có ảnh nhân vật thì video dùng người đó, không còn tự chọn video không lộ mặt.
- Prompt cũ đang cấm mặt người được sửa lại lúc đưa Grok, và ảnh nhân vật được gửi kèm.

## 2.3.13 — Telegram kèm hashtag

- Tin caption gửi về Telegram luôn có một dòng hashtag. Lấy từ caption, ô hashtag, và hashtag trên trang. Ảnh bìa và video gửi tay cũng kèm dòng đó.

## 2.3.12 — Caption là bài đăng

- Caption không còn dạng «vấn đề rồi một lợi ích» hay đọc lại tên sản phẩm. Viết 2–3 câu như tin nhắn, có một chi tiết có trên trang. Không bịa sale, không nói mình đã mua, không chép lời thoại.
- Caption giống slogan hoặc giống tên sản phẩm bị ghi chú trước khi gửi.

## 2.3.11 — Caption luôn về Telegram

- Mỗi lần tạo prompt, caption và hashtag được gửi về chat bot. Kèm tên, giá và link để biết của sản phẩm nào.
- Bấm tạo trên Studio cũng gửi caption. Video vẫn gửi tay.

## 2.3.10 — Lấy lại toàn bộ thông tin

- Gửi lại một sản phẩm đã có thì ghi đè giá, tên, mô tả, số đã bán, SKU và gallery bằng dữ liệu mới trên trang. Ảnh chọn lại từ gallery mới. Prompt cũ không được dùng lại.

## 2.3.9 — Gửi lại link thì lấy giá mới

- Sản phẩm đã có trong Studio vẫn được lấy lại, vì giá trên trang có thể đã đổi. Ảnh đã chọn được giữ nếu lần lấy mới không ra gallery.
- Sau khi có giá mới, tool viết prompt 15 giây mới và đưa Grok. Không dùng lại prompt cũ.

## 2.3.8 — Gửi lại link vẫn tạo video

- Sản phẩm đã có trong Studio không bị báo trùng nữa. Gửi lại link thì viết prompt 15 giây mới và đưa Grok, không lấy lại trang.
- Link đang chờ xử lý thì vẫn bỏ bản gửi thêm.

## 2.3.7 — Lời thoại lấy từ trang

- Tiêu đề dài được tách thành câu nói được: dung tích, cửa kính, ngăn, chế độ nấu, bảo hành. Câu mở giữ tên món ngắn. Đoạn mô tả shop dài vẫn không thành câu mở.
- Hook dễ là giá đã xác minh, số đã bán trên trang, hoặc một công dụng đó. Được mở kiểu «Chỉ với [giá trang]… một món xịn xò đến từ nhà [shop]». Bỏ giá vẫn được. Chỉ nói combo khi trang ghi combo, bộ, hoặc set.

## 2.3.6 — Video bám sản phẩm

- Cảnh quay và môi trường trong Master Prompt giữ món hàng lớn trong khung. Bối cảnh chỉ là nền, không thành một cảnh riêng.
- Prompt tạo nội dung nhận cùng luật này, kể cả khi system prompt riêng đang nhấn lifestyle.

## 2.3.5 — Prompt bán hàng, không đọc giá trước

- Nút tạo video và dòng đưa Grok theo đúng 15 hoặc 30 giây đang chọn. Timeline lệch thời lượng thì Kiểm báo lỗi, và prompt gửi Grok dùng đúng độ dài của timeline.
- «Có» nghĩa là được nói giá đúng, không bắt mở đầu bằng giá. GPT chọn nhu cầu, công dụng, thiết kế hoặc giá, cái nào bán mạnh hơn.
- Lời thoại dưới 55 âm tiết với video 15 giây, hoặc dưới 110 với 30 giây, bị ghi chú trước khi xuất.
- Caption phải là bài đăng riêng. Sản phẩm gốc không được kêu người xem chọn bản khác.

## 2.3.4 — Hai nhân vật cho hai acc

- Nâng cao: «Lưu và thêm acc» lưu người này rồi mở form trống cho acc sau. Có ảnh là lưu được, khóa mặt để trống.
- Ô «Nhân vật cho video này» đổi acc ngay lúc tạo video. Acc tick mặc định là acc bot dùng.

## 2.3.3 — Khóa món trên trang

- Loại mặc định là **Sản phẩm gốc**, nói đúng giá đang hiện. Giá gạch ngang không thành giá bán.
- Câu «không kèm» trong tên hoặc mô tả được khóa ngoài hộp. Mặt bếp trong ảnh chỉ là chỗ đặt món.

## 2.3.2 — Link Telegram vào thẳng Grok

- Gửi link từ điện thoại: tool lấy sản phẩm, tạo Master Prompt 15 giây, rồi điền và gửi vào grok.com.
- Checkbox «Lấy xong thì tạo prompt 15s và đưa Grok» tắt được. Mặc định bật.
- Hàng dừng khi Grok chưa gửi được, thiếu API key, chạm trần $5, hoặc OpenAI giới hạn tốc độ. Lấy tiếp / Lấy hết chạy lại.
- Mục đã lấy có nút «Đưa Grok» để thử lại prompt và Grok, không lấy lại sản phẩm.
- Video render xong vẫn bấm «Gửi về Telegram» tay.

## 2.3.1 — Telegram nghe liên tục

- Studio mở thì bot long-poll Telegram, link vào hàng đợi gần như ngay. Không cần bấm Kéo ngay.
- Panel đóng mà Chrome vẫn mở thì alarm 30 giây gọi lại vòng nghe.

## 2.3.0 — Telegram inbox

- Tab **Hàng đợi**: dán token bot, nhận link TikTok Shop từ điện thoại, lọc trùng, xếp hàng.
- Tự lấy từng sản phẩm trên một tab TikTok riêng khi Chrome đang mở. Captcha vẫn giải tay.
- Laptop tắt thì Telegram giữ tin. Mở Chrome lại thì tool hút hàng đợi.
- Tab **Video**: gửi caption, ảnh bìa, link sản phẩm và file video về đúng chat đã khóa.
- Bot API miễn phí, không cần VPS. Token chỉ nằm trên máy.

## 2.0.0 — TikTok Affiliate Studio (Phase 1)

### Breaking / rename
- Extension name: **TikTok Affiliate Studio** (was TikTok Product Fetch).
- Load unpacked cùng thư mục `tiktok-product-fetch/`.

### Product Fetch
- Status `OK` / `PARTIAL` / `FAILED` / `CAPTCHA_REQUIRED`.
- **Không** còn log `[product] ok … gallery=0`.
- Retry hydrate tối đa 3 lần (4s / 8s / 12s), dừng sớm khi gallery đủ.
- Không overwrite pack ảnh tốt bằng scrape 0–1 ảnh.
- Persist captcha `pending` vào `chrome.storage.local` (SW restart).

### Images
- Junk filter mạnh hơn (badge, star_shop, banner rộng, resize nhỏ).
- Phân nhóm `cover` / `detail` / `related`.
- Auto `selectedImages` 4–8 ảnh.
- UI tab **Ảnh**: chọn / đề xuất / lưu + export `images/selected/`.
- Tách `description` / `specs` / `hashtags[]`.

### Projects
- IndexedDB `projects` + `characters`.
- Tab **Lịch sử** danh sách dự án theo Product ID.

### Prompt / Grok (semi-auto)
- Bundle ChatGPT + copy clipboard (không scrape ChatGPT Web).
- Import JSON schema videos[].
- Draft local Master Prompt V5 skeleton (`templates/master-v5.json` — chờ paste đầy đủ).
- Character Manager (text lock).
- Nút chuẩn bị Grok: lưu `master_prompt.md`, copy prompt, mở grok.com.

### Chưa có (Phase 2+)
- Batch nhiều link, compliance checklist đầy đủ, OpenAI API, auto-upload ảnh Grok.
