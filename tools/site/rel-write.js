// 관리자 '연관상품' 목록을 상세 '함께 보면 좋은 강의'용으로 적어요.
//   site/rel.json (화면이 바로 읽는 파일) + 15-productRelated.js 의 SFUI.relMap (못 읽을 때 쓰는 사본)
// 사용: node tools/site/rel-write.js '{"115":[116],"116":[115]}' [--json-only] [--keep=35,41]
//   --keep : 못 읽은 상품 번호 — 그 상품은 rel.json 의 기존 값을 그대로 둬요
//   --json-only : rel.json 만 고쳐요(매일 자동 점검용 — 재빌드·재배포 없이 반영).  만드는 법: tools/site/rel-sync.md
const fs = require('fs'), root = __dirname + '/../../';
const map = JSON.parse(process.argv[2] || '{}'), out = {}, jp = root + 'site/rel.json';
const old = fs.existsSync(jp) ? JSON.parse(fs.readFileSync(jp, 'utf8')) : {};
const keep = ((process.argv.find(a => a.startsWith('--keep=')) || '').slice(7)).split(',').filter(Boolean);
keep.forEach(k => { delete map[k]; if (old[k]) map[k] = old[k]; });
Object.keys(map).sort((a, b) => a - b).forEach(k => {
  if (!/^\d+$/.test(k)) throw Error('상품 번호가 아니에요: ' + k);
  if (!Array.isArray(map[k])) return;
  const v = [...new Set(map[k].map(Number))].filter(x => x > 0 && x !== +k);
  if (v.length) out[k] = v;
});
const js = JSON.stringify(out);
const before = fs.existsSync(jp) ? fs.readFileSync(jp, 'utf8').trim() : '';
fs.writeFileSync(jp, js + '\n');
if (!process.argv.includes('--json-only')) {
  const p = root + 'site/src/js/patch/15-productRelated.js', s = fs.readFileSync(p, 'utf8'), re = /\/\*REL\*\/[\s\S]*?\/\*REL\*\//;
  if (!re.test(s)) throw Error('15-productRelated.js 에 /*REL*/ 표시가 없어요');
  fs.writeFileSync(p, s.replace(re, '/*REL*/' + js + '/*REL*/'));
}
console.log((before === js ? '바뀐 것 없음' : '바뀜') + ' · 연관상품 ' + Object.keys(out).length + '개 상품: ' + js);
