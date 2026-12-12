// The chain list for the branch side of the mobile app's sign-in screen.
// A branch signs in with chain + branch number, so it has to pick its chain before it has a session —
// and `anon` can't read anything in this database. Hence an Edge Function with the service role,
// rather than a grant to `anon`: one place to change, and the "anon reads nothing" rule stays true.
// GET (or POST, so a bare functions.invoke() works too)
//   200 { chains: [{ code, name_ar, name_en }], ops_phone }  — active chains only, by Arabic name
//   ops_phone: `app_settings.ops_phone` (or null), for "forgot password" before there is a session.
// Deployed with verify_jwt = false: the caller has no session yet.
//
// Deliberately NOT returned: chain ids, inactive chains, and anything about branches. The app needs
// the code to build `b-<code>-<branch number>@branches.cloudswater.co` and the names to show the
// picker; nothing else belongs on a public endpoint.
import { admin, cors, json } from '../_shared/admin.ts';

const headers = {
  ...cors,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
  // No HTTP caching: a chain ops just added must show on the sign-in screen at once. A cached copy
  // lives in the phone's HTTP cache, which survives closing the app, so even a short max-age hid a
  // new chain from a branch trying to sign in. The query is one small indexed read.
  'Cache-Control': 'no-store',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const db = admin();
  const [{ data, error }, { data: setting, error: settingError }] = await Promise.all([
    db.from('chains').select('code, name_ar, name_en').eq('active', true).order('name_ar'),
    db.from('app_settings').select('value').eq('key', 'ops_phone').maybeSingle(),
  ]);

  if (error || settingError) return json({ error: 'SERVER_ERROR' }, 500);

  return new Response(JSON.stringify({ chains: data ?? [], ops_phone: setting?.value ?? null }), { status: 200, headers });
});
