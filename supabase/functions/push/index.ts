// Sends new notifications to phones through the Expo push service, and deletes tokens Expo says are dead.
// Called by the database only (migration 26), never by an app:
//   POST { ids: number[] }   after an insert into public.notifications — one call per inserting statement
//   POST { receipts: true }  every 30 minutes (pg_cron), to read Expo's receipts for earlier sends
// The caller proves itself with the `x-push-secret` header, which must equal the PUSH_WEBHOOK_SECRET secret.
// Deployed with verify_jwt = false: pg_net holds no user JWT. EXPO_ACCESS_TOKEN is optional, needed only if
// "enhanced push security" is turned on for the Expo project.
//
// Each phone gets the notification in its own app language (`push_tokens.language`), and never a sentence in
// the other language: an English phone whose row has no English body gets the title alone.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';
import { admin, json } from '../_shared/admin.ts';

const EXPO = 'https://exp.host/--/api/v2/push';
const CHUNK = 100; // Expo's limit per send request
const RECEIPTS = 1000; // Expo's limit per receipts request

type Notification = {
  id: number; user_id: string; kind: string; request_id: string | null;
  title_ar: string; title_en: string; body_ar: string | null; body_en: string | null;
};
type Token = { token: string; user_id: string; language: 'ar' | 'en' };
type Message = {
  to: string; title: string; body?: string; sound: 'default'; priority: 'high'; channelId: 'default';
  data: { notificationId: number; kind: string; requestId: string | null };
};
type Outcome = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } };

/** Constant-time comparison, so the secret cannot be guessed a character at a time from response timing. */
function sameSecret(given: string, expected: string) {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}

async function expo<T>(path: 'send' | 'getReceipts', body: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${EXPO}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.data) throw new Error(`expo ${path} ${res.status} ${JSON.stringify(payload?.errors ?? null)}`);
  return payload.data as T;
}

/** `DeviceNotRegistered` means the app is gone from that phone (uninstalled, or its data cleared). */
const isDead = (outcome: Outcome) => outcome.status === 'error' && outcome.details?.error === 'DeviceNotRegistered';

async function prune(db: SupabaseClient, dead: Set<string>) {
  if (!dead.size) return;
  const { error } = await db.from('push_tokens').delete().in('token', [...dead]);
  if (error) console.error('push: prune', error.message);
}

async function send(db: SupabaseClient, ids: number[]) {
  const { data: rows, error } = await db.from('notifications')
    .select('id, user_id, kind, request_id, title_ar, title_en, body_ar, body_en').in('id', ids);
  if (error) throw error;
  const users = [...new Set((rows as Notification[]).map(n => n.user_id))];
  if (!users.length) return { sent: 0 };
  // Only accounts that are still active: a deactivated login keeps its token until the phone signs out.
  const { data: tokens, error: tokenError } = await db.from('push_tokens')
    .select('token, user_id, language, profiles!inner(active)').in('user_id', users).eq('profiles.active', true);
  if (tokenError) throw tokenError;

  const messages: Message[] = (rows as Notification[]).flatMap(n => (tokens as Token[])
    .filter(t => t.user_id === n.user_id)
    .map(t => {
      const en = t.language === 'en';
      const body = en ? n.body_en : n.body_ar;
      return {
        to: t.token, title: en ? n.title_en : n.title_ar, ...(body ? { body } : {}),
        // `default` is the channel the app creates with high importance: that is what makes Android pop it up.
        sound: 'default', priority: 'high', channelId: 'default',
        data: { notificationId: n.id, kind: n.kind, requestId: n.request_id },
      } satisfies Message;
    }));

  const dead = new Set<string>();
  const tickets: { id: string; token: string }[] = [];
  let failed = 0;
  for (let i = 0; i < messages.length; i += CHUNK) {
    const chunk = messages.slice(i, i + CHUNK);
    try {
      const outcomes = await expo<Outcome[]>('send', chunk);
      outcomes.forEach((outcome, k) => {
        const token = chunk[k].to;
        if (outcome.status === 'ok') tickets.push({ id: outcome.id, token });
        else {
          failed++;
          if (isDead(outcome)) dead.add(token);
          else console.error('push: ticket', outcome.details?.error ?? '', outcome.message ?? '');
        }
      });
    } catch (e) {
      failed += chunk.length;
      console.error('push: send', e instanceof Error ? e.message : e);
    }
  }
  if (tickets.length) {
    const { error: ticketError } = await db.from('push_tickets').insert(tickets);
    if (ticketError) console.error('push: tickets', ticketError.message);
  }
  await prune(db, dead);
  return { sent: tickets.length, failed, pruned: dead.size };
}

async function receipts(db: SupabaseClient) {
  const cutoff = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: waiting, error } = await db.from('push_tickets').select('id, token')
    .lt('created_at', cutoff).order('created_at').limit(RECEIPTS);
  if (error) throw error;
  if (!waiting?.length) return { checked: 0 };

  const found = await expo<Record<string, Outcome>>('getReceipts', { ids: waiting.map(t => t.id) });
  const dead = new Set<string>();
  for (const ticket of waiting) {
    const receipt = found[ticket.id];
    if (!receipt || receipt.status === 'ok') continue;
    if (isDead(receipt)) dead.add(ticket.token);
    // InvalidCredentials here means the FCM / APNs credentials on EAS are missing or wrong.
    else console.error('push: receipt', receipt.details?.error ?? '', receipt.message ?? '');
  }
  await prune(db, dead);
  // A receipt is read once. One not ready yet waits for the next run, up to the day Expo keeps it.
  const done = waiting.map(t => t.id).filter(id => id in found);
  if (done.length) await db.from('push_tickets').delete().in('id', done);
  await db.from('push_tickets').delete().lt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString());
  return { checked: done.length, pruned: dead.size };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || !sameSecret(req.headers.get('x-push-secret') ?? '', secret)) return json({ error: 'NOT_ALLOWED' }, 401);

  let body: { ids?: unknown; receipts?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'INVALID_BODY' }, 400);
  }
  const db = admin();
  try {
    if (body?.receipts === true) return json(await receipts(db));
    const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is number => Number.isSafeInteger(id)).slice(0, 1000) : [];
    if (!ids.length) return json({ error: 'INVALID_BODY' }, 400);
    return json(await send(db, ids));
  } catch (e) {
    console.error('push', e instanceof Error ? e.message : e);
    return json({ error: 'SERVER_ERROR' }, 500);
  }
});
