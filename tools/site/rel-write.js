// 관리자 '연관상품' 목록을 상세 '함께 보면 좋은 강의'용 SFUI.relMap 에 적어요.
// 사용: node tools/site/rel-write.js '{"115":[116],"116":[115]}'  (만드는 법: tools/site/rel-sync.md)
const fs = require('fs'), p = __dirname + '/../../site/src/js/patch/15-productRelated.js';
const map = JSON.parse(process.argv[2] || '{}'), out = {};
Object.keys(map).sort((a, b) => a - b).forEach(k => {
  const v = [...new Set(map[k].map(Number))].filter(x => x > 0 && x !== +k);
  if (!/^\d+$/.test(k)) throw Error('상품 번호가 아니에요: ' + k);
  if (v.length) out[k] = v;
});
const s = fs.readFileSync(p, 'utf8'), re = /\/\*REL\*\/[\s\S]*?\/\*REL\*\//;
if (!re.test(s)) throw Error('15-productRelated.js 에 /*REL*/ 표시가 없어요');
fs.writeFileSync(p, s.replace(re, '/*REL*/' + JSON.stringify(out) + '/*REL*/'));
console.log('연관상품 ' + Object.keys(out).length + '개 상품:', JSON.stringify(out));
