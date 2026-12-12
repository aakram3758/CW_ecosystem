-- 25 — deactivating a driver or a branch deactivates its login.
--
-- The dashboard's driver and branch switches set `drivers.active` / `branches.active`, but both apps and the
-- `sign-in` function check `profiles.active`, which only the staff screen's `staff_set_account_active` changed.
-- So a deactivated driver stayed signed in and could even sign in again.
--
-- Now the row's `active` is copied to its login's profile whenever it changes or a login is linked to it, and
-- deactivating also deletes the login's sessions (as `set_temp_password` does in migration 24), so the refresh
-- token stops working. `profiles` joins `supabase_realtime`, so an open app hears its own profile change at once
-- and signs out with "account disabled"; `profiles_read` lets a user read their own row whatever its state, and
-- Realtime checks that same policy before sending a change.
--
-- The existing mismatches (a row inactive, its login still active) are corrected at the end.

create function private.sync_login_active() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then return null; end if;
  update public.profiles set active = new.active where id = new.user_id and active is distinct from new.active;
  if not new.active then delete from auth.sessions where user_id = new.user_id; end if;
  return null;
end $$;

revoke execute on function private.sync_login_active() from public, anon, authenticated;

create trigger drivers_login_active after insert or update of active, user_id on public.drivers
  for each row execute function private.sync_login_active();
create trigger branches_login_active after insert or update of active, user_id on public.branches
  for each row execute function private.sync_login_active();

alter publication supabase_realtime add table public.profiles;

update public.profiles p set active = false
from public.drivers d where d.user_id = p.id and not d.active and p.active;
update public.profiles p set active = false
from public.branches b where b.user_id = p.id and not b.active and p.active;
delete from auth.sessions s using public.drivers d where d.user_id = s.user_id and not d.active;
delete from auth.sessions s using public.branches b where b.user_id = s.user_id and not b.active;
