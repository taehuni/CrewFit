// Capture before the SDK consumes the URL fragment. Never retain token values.
export function readAuthLink(href) {
  const url = new URL(href);
  const params = new URLSearchParams(url.search);
  for (const [key, value] of new URLSearchParams(url.hash.slice(1))) params.set(key, value);
  return {
    present: ['access_token', 'code', 'error', 'error_code', 'error_description'].some(key => params.has(key)),
    recovery: params.get('type') === 'recovery' || url.pathname === '/reset-password',
    error: params.has('error') || params.has('error_code') || params.has('error_description'),
  };
}

export const initialAuthLink = typeof window === 'undefined'
  ? { present: false, recovery: false, error: false }
  : readAuthLink(window.location.href);

// Supabase/OAuth error identifiers only (e.g. identity_already_exists).
// Descriptions and any other parameter values are never retained.
export function authLinkErrorCode(href) {
  const url = new URL(href);
  const params = new URLSearchParams(url.search);
  for (const [key, value] of new URLSearchParams(url.hash.slice(1))) params.set(key, value);
  const code = params.get('error_code') || params.get('error') || '';
  return /^[a-z0-9_]{1,64}$/.test(code) ? code : (params.has('error') || params.has('error_code') ? 'unknown' : '');
}

export const initialAuthErrorCode = typeof window === 'undefined' ? '' : authLinkErrorCode(window.location.href);

export function confirmationRedirect(origin) {
  return new URL('/auth/callback', origin).href;
}

export async function signupWithEmail(auth, { email, password, nickname, real_name }, origin, redirect = confirmationRedirect(origin)) {
  const result = await auth.signUp({ email: email.trim(), password,
    options: { data: { nickname, real_name }, emailRedirectTo: redirect } });
  if (result.error) throw result.error;
  return result.data?.session ? 'signed-in' : 'check-email';
}

export async function resendConfirmation(auth, email, origin, redirect = confirmationRedirect(origin)) {
  const { error } = await auth.resend({ type: 'signup', email: email.trim(),
    options: { emailRedirectTo: redirect } });
  if (error) throw error;
}
