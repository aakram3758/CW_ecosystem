-- No sign-in lock: the owner asked on 14 Dec 2026 for wrong passwords to have no limit.
-- The `sign-in` Edge Function still calls these two, so they stay and simply never count or lock.
-- To bring the lock back, restore both bodies from 20261027071822_login_lockout.sql.
create or replace function public.login_guard_check(p_login text) returns int
language sql stable security definer set search_path = '' as $$ select 0 $$;

create or replace function public.login_guard_record(p_login text, p_ok boolean) returns json
language sql security definer set search_path = '' as $$ select json_build_object('locked_seconds', 0) $$;

delete from private.login_attempts;
