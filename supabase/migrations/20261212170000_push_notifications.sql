-- 26 — push notifications: a notification row also pops up on the phone, even with the app closed.
--
-- The mobile app registers its Expo push token after sign-in (with the app's language) and removes it at
-- sign-out. Every new `public.notifications` row whose user has a token and an active account is posted from
-- here straight to the Expo push service with pg_net; Expo hands it to FCM. pg_net sends only after the
-- inserting transaction commits, so a rolled-back notification never pops up. Staff use the dashboard and
-- register no token, so their rows send nothing.
--
-- Clients never read `push_tokens`: RLS is on with no policy, and the two RPCs below are the only way in.

create extension if not exists pg_net;

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  language text not null default 'ar' check (language in ('ar', 'en')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- One device, one account: a token already registered to someone else (another account signed in on the same
-- phone) moves to the caller.
create function public.register_push_token(p_token text, p_language text) returns void
language sql security definer set search_path = '' as $$
  insert into public.push_tokens (token, user_id, language)
  select p_token, auth.uid(), case when p_language = 'en' then 'en' else 'ar' end
  where (select private.my_role()) in ('branch', 'driver') and p_token like 'ExponentPushToken[%'
  on conflict (token) do update set user_id = excluded.user_id, language = excluded.language, updated_at = now()
$$;

create function public.unregister_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid()
$$;

revoke execute on function public.register_push_token(text, text), public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text), public.unregister_push_token(text) to authenticated;

create function private.push_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'to', t.token,
    'title', case when t.language = 'en' then new.title_en else new.title_ar end,
    'body', case when t.language = 'en' then new.body_en else new.body_ar end,
    'sound', 'default', 'priority', 'high', 'channelId', 'default')))
  into v_messages
  from public.push_tokens t
  join public.profiles p on p.id = t.user_id
  where t.user_id = new.user_id and p.active;
  if v_messages is not null then
    perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := v_messages);
  end if;
  return null;
end $$;

revoke execute on function private.push_notification() from public, anon, authenticated;

create trigger notifications_push after insert on public.notifications
  for each row execute function private.push_notification();
