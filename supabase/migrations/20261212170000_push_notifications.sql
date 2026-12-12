-- 26 — push notifications: a notification row also pops up on the phone, even with the app closed.
--
-- The mobile app registers its Expo push token after sign-in (with its platform and the app's language) and
-- removes it at sign-out. Every statement that inserts into `public.notifications` posts the new ids to the
-- `push` Edge Function with pg_net, once per statement, so the 08:00 cron's batch is one call. The function
-- reads the rows and the tokens with the service role and sends them to the Expo push service in each
-- token's language. pg_net sends only after the inserting transaction commits, so a rolled-back notification
-- never pops up, and a failure here never rolls the notification back: the in-app list is the truth, the
-- pop-up is a courtesy.
--
-- Expo answers each message with a ticket and, ~15 minutes later, a receipt. A token Expo reports as
-- `DeviceNotRegistered` (the app was uninstalled, or its data cleared) is deleted: the function prunes on the
-- ticket at once, and a cron job every 30 minutes asks it to read the receipts it saved in `push_tickets`.
--
-- Staff use the dashboard and register no token, so their rows post nothing. Only active accounts are sent to.
--
-- Clients never read `push_tokens` or `push_tickets`: RLS is on with no policy, and the two RPCs are the only
-- way in. Two Vault secrets connect the trigger to the function; until both exist the trigger does nothing:
--   push_function_url   https://<project ref>.supabase.co/functions/v1/push
--   push_webhook_secret a long random string, also set as the function's PUSH_WEBHOOK_SECRET

create extension if not exists pg_net with schema extensions;

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  language text not null default 'ar' check (language in ('ar', 'en')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- Expo push tickets waiting for their receipt. Written and read by the `push` function only.
create table public.push_tickets (
  id text primary key,
  token text not null,
  created_at timestamptz not null default now()
);
create index push_tickets_created_idx on public.push_tickets (created_at);
alter table public.push_tickets enable row level security;
revoke all on public.push_tickets from anon, authenticated;

-- One device, one account: a token already registered to someone else (another account signed in on the same
-- phone, whose sign-out could not reach the server) moves to the caller. Called again when the language changes.
-- `p_platform` is last with a default so the first preview build, which sends only token and language, still works.
create function public.register_push_token(p_token text, p_language text, p_platform text default 'android') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select private.my_role()) in ('branch', 'driver'), false) then
    raise exception 'NOT_ALLOWED';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[^]]+\]$' or p_platform not in ('android', 'ios') then
    raise exception 'INVALID_TOKEN';
  end if;
  insert into public.push_tokens (token, user_id, platform, language)
  values (p_token, auth.uid(), p_platform, case when p_language = 'en' then 'en' else 'ar' end)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, language = excluded.language, updated_at = now();
end $$;

-- No role check: an account that was just deactivated still removes its own token on the way out.
create function public.unregister_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid()
$$;

revoke execute on function public.register_push_token(text, text, text), public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text, text), public.unregister_push_token(text) to authenticated;

-- Posts `body` to the `push` function. Quiet when the Vault secrets are not set yet, and never raises.
create function private.call_push(p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    timeout_milliseconds := 10000);
exception when others then
  raise warning 'call_push: %', sqlerrm;
end $$;

create function private.push_new_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ids bigint[];
begin
  select array_agg(i.id order by i.id) into v_ids
  from inserted i
  where exists (select 1 from public.push_tokens t where t.user_id = i.user_id);
  if v_ids is not null then perform private.call_push(jsonb_build_object('ids', to_jsonb(v_ids))); end if;
  return null;
end $$;

create function private.push_check_receipts() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_tickets where created_at < now() - interval '15 minutes') then
    perform private.call_push('{"receipts": true}'::jsonb);
  end if;
end $$;

revoke execute on function private.call_push(jsonb), private.push_new_notifications(), private.push_check_receipts()
  from public, anon, authenticated;

create trigger notifications_push after insert on public.notifications
  referencing new table as inserted
  for each statement execute function private.push_new_notifications();

select cron.schedule('push-receipts', '*/30 * * * *', $$select private.push_check_receipts()$$);
