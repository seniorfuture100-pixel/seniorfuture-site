// 운영자가 검증 후 연결한 app_metadata만 사용합니다. 회원 편집 정보는 사용하지 않습니다.
export function memberVerifier(env, request = fetch) {
  if (!['supabase','imweb-email'].includes(env.LMS_AUTH_MODE) || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  const endpoint = new URL('/auth/v1/user', env.SUPABASE_URL);
  if (endpoint.protocol !== 'https:') return undefined;
  return async function verifyMember(_req, proof) {
    if (typeof proof !== 'string' || !proof || proof.length > 8192 || /\s/.test(proof)) return null;
    const response = await request(endpoint, {
      headers: {apikey:env.SUPABASE_SERVICE_ROLE_KEY, authorization:'Bearer '+proof},
      redirect:'error', signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;
    const user = await response.json();
    if (!user.id || user.is_anonymous) return null;
    const bound = user.app_metadata?.imweb_member_code;
    if (bound) return bound;
    // Only accept a verified email, then compare to the current Imweb profile on the server.
    if (env.LMS_AUTH_MODE === 'imweb-email' && user.email_confirmed_at && user.email && !user.new_email)
      return { confirmedEmail: user.email.trim().toLowerCase() };
    return null;
  };
}
