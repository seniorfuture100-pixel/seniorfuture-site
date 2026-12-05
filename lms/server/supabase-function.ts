// Supabase Edge Function 들머리. ⚠ 미검증(프로젝트 생성 후 배포해 확인).
// 배포: 이 폴더의 app.mjs·imweb.mjs·supabase-store.mjs 와 함께 supabase/functions/lms/ 에 넣고 index.ts 로 이름을 바꿔요.
//   supabase functions deploy lms --no-verify-jwt   (인증은 app.mjs 의 세션 토큰·관리자 토큰이 해요)
// 환경 변수: SESSION_SECRET, ADMIN_TOKEN, CRON_SECRET, ALLOW_ORIGINS, IMWEB_ACCESS_TOKEN (SUPABASE_URL·SERVICE_ROLE_KEY 는 자동)
import { handle } from './app.mjs';
import { supabaseStore } from './supabase-store.mjs';

// @ts-ignore Deno 전역
const env = Deno.env.toObject();
const store = supabaseStore(env);
// @ts-ignore
Deno.serve((req: Request) => handle(req, env, store));
