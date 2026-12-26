// Voiceover 10/10: anti-brochure rewrites, spoken rhythm, lint checks, price woven into the sentence.
import assert from 'node:assert/strict';
import { LINATRAN_SPOKEN_RULES, voiceFeedback, writerInstructions } from '../src/core/sales-voice.js';
import { buildNarrationRequest } from '../src/core/content-engine.js';
import { buildDirectorPrompts } from '../src/core/director-scenes.js';
import { variedPriceInstruction } from '../src/core/voice-price.js';
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
for (const s of ['CHỐNG GIỌNG TỜ RƠI / BROCHURE', 'tận dụng được', 'một vùng nấu', 'liếc cái là biết mục nào', 'NHỊP CHO GIỌNG ĐỌC', 'mỗi câu khoảng 6–16 tiếng', 'TIỂU TỪ', 'nha… nha', 'GIÁ NÓI LIỀN MẠCH', 'Vẫn an toàn TikTok Shop'])
  ok(LINATRAN_SPOKEN_RULES.includes(s), 'rules include: ' + s);
const product = { title: 'Bếp hồng ngoại đơn', priceDisplay: '₫295.000', skus: [{ name: 'Mặc định', price: '₫295.000', priceSource: 'sku' }] };
const req = JSON.stringify(buildNarrationRequest({ model: 'gpt-6.2-sol', product, settings: { priceMode: 'auto', duration: 30 } }));
ok(req.includes('CHỐNG GIỌNG TỜ RƠI / BROCHURE') && req.includes('NHỊP CHO GIỌNG ĐỌC'), 'writer request carries new voice rules');
ok(req.includes('HOOK GIÁ') && req.includes('CÂU ĐẦU TIÊN'), 'auto price rule puts the price in the opening hook');
ok(JSON.stringify(buildDirectorPrompts(product, {})).includes('NHỊP CHO GIỌNG ĐỌC'), 'director prompt carries new voice rules');
ok(writerInstructions(15).includes('TIỂU TỪ'), '15s writer has particle rule');
ok(variedPriceInstruction('tầm trăm tư', '₫142.000').includes('câu rời'), 'price instruction warns against bolted-on price line');
const bad1 = 'Con bếp hồng ngoại đơn này không kén nồi, nồi dùng được trên bếp điện mà không bắt từ thì vẫn tận dụng được. Đang nấu muốn chỉnh nhiệt thì nhìn ngay bảng tiếng Việt, khỏi phải đoán từng nút. Các bác xem trong giỏ hàng nha.';
ok(voiceFeedback(bad1, 30).notes.some((n) => n.includes('tận dụng được')), 'lint catches tận dụng được');
const bad2 = 'Em chỉ các bác con bếp hồng ngoại một vùng nấu này, cái hay là không kén nồi, nồi nấu canh hay chảo rán ở nhà vẫn dùng được. Mà chỉnh nhiệt ngay trên bảng cảm ứng có chữ tiếng Việt, liếc cái là biết mục nào để chỉnh. Các bác xem trong giỏ hàng nha.';
ok(voiceFeedback(bad2, 30).notes.some((n) => /một vùng nấu|cái hay là|vẫn dùng được/.test(n)), 'lint catches brochure phrases in latest script');
const runOn = 'Nhà bác nào hay nấu ăn mà cứ phải đứng canh bếp gas sợ trào nước thì thử con bếp này xem sao nha các bác ơi xem liền đi. Xem trong giỏ nha.';
ok(voiceFeedback(runOn, 30).notes.some((n) => n.includes('vế câu dài')), 'lint catches long unpunctuated clause');
const rep = 'Bếp này xinh lắm. Bếp để góc nào cũng gọn. Bếp lau cái là sạch. Bếp nấu canh nhanh ghê. Xem trong giỏ nha.';
// 4 mentions stay allowed; check 6+
const rep6 = rep.replace('Xem trong', 'Bếp dùng bền lắm. Bếp nhỏ mà mạnh. Xem trong');
ok(voiceFeedback(rep6, 30).notes.some((n) => n.includes('lặp 6 lần')), 'lint catches repeated product noun');
const part = 'Bếp này nhỏ gọn nha. Nấu nhanh lắm nha. Xem trong giỏ nha.';
ok(voiceFeedback(part, 30).notes.some((n) => n.includes('cùng kết bằng một tiểu từ')), 'lint catches repeated ending particle');
const good = 'Nhà bác nào ngại bếp gas thì nhìn con bếp hồng ngoại này nè! Không kén nồi đâu nha. Nồi canh hay chảo chiên, đặt lên là nấu được hết á. Muốn tăng giảm lửa hả? Nhìn bảng tiếng Việt là chỉnh liền, khỏi đoán mò luôn! Nhỏ gọn vậy mà chỉ độ ba trăm thôi á! Bác nào đang cần bếp phụ thì bấm giỏ hàng góc trái xem thử nha.';
const gn = voiceFeedback(good, 30).notes.filter((n) => /mô tả shop|vế câu dài|lặp|tiểu từ|Mà/.test(n));
ok(gn.length === 0, 'good spoken script gets no new lint notes: ' + gn.join(' | '));
console.log('voiceover 10/10 rules + lints OK: ' + checks + ' checks');
