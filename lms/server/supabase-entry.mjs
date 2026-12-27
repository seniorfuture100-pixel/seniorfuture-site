// Supabase Edge Function 들머리(Deno). 배포되는 index.ts 는 이 파일을 커밋 고정 주소로 불러오는 한 줄이에요:
//   import 'https://raw.githubusercontent.com/seniorfuture100-pixel/seniorfuture-site/<커밋>/lms/server/supabase-entry.mjs';
// 코드를 바꾸면 그 한 줄의 <커밋>만 새 것으로 바꿔 다시 배포해요. (JWT 확인은 끔 — 인증은 app.mjs 의 세션 토큰·관리자 암호가 해요)
// SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY 는 Supabase 가 자동으로 넣어 줘요.
// SESSION_SECRET·CRON_SECRET 은 처음 켜질 때 서버가 스스로 만들어 DB(settings 'secrets')에 둬요 — 사람이 볼 일이 없어요.
// 사장님이 Supabase [Edge Functions → Secrets] 에 직접 넣는 값: ADMIN_TOKEN(관리자 암호), IMWEB_CLIENT_ID, IMWEB_CLIENT_SECRET, IMWEB_REDIRECT_URI, IMWEB_SITE_CODE
import { handle } from './app.mjs';
import { supabaseStore } from './supabase-store.mjs';
import { memberVerifier } from './member-proof.mjs';

const base = Deno.env.toObject();
const store = supabaseStore(base);
let envP;
async function loadEnv() {
  let row = await store.get('settings', { key: 'secrets' });
  if (!row) {
    const rnd = () => crypto.randomUUID() + crypto.randomUUID();
    row = await store.insert('settings', { key: 'secrets', value: { SESSION_SECRET: rnd(), CRON_SECRET: rnd() }, updated_at: new Date().toISOString() });
  }
  return { ALLOW_ORIGINS: 'https://seniorfuture.kr,https://www.seniorfuture.kr,https://seniorfuture100-pixel.github.io', IMWEB_COHORT_FIELD: 'productInfo.optionDetailCode', ...row.value, ...base, verifyMember: memberVerifier(base) };
}
Deno.serve(async (req) => handle(req, await (envP = envP || loadEnv().catch((e) => { envP = null; throw e; })), store));