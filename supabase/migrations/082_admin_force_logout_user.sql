-- Admin "Reset Password" (user-admin edge function, action "setPassword") only ever updated the
-- password itself (auth.admin.updateUserById) — it never touched the user's existing sessions, so
-- anyone already logged in elsewhere stayed logged in with the OLD password's session until it
-- naturally expired (owner ask 2026-12-13: a password reset should log that person out everywhere).
--
-- Supabase's admin API has no "log this user out by their user id" call — auth.admin.signOut()
-- only takes the TARGET user's own access token (JWT), which an admin resetting someone else's
-- password never has. The documented workaround (and what every other admin-side auth tweak in
-- this app already does for anything the GoTrue REST surface doesn't expose) is a SECURITY DEFINER
-- Postgres function: it runs with its owner's privileges, so it can reach into the `auth` schema
-- that PostgREST/the JS client never expose directly.
--
-- Deletes from both tables explicitly rather than relying on a FK cascade from sessions ->
-- refresh_tokens existing/being named the way we'd guess - ask the Supabase SQL editor directly
-- instead of assuming for a schema that's auth-internal, not this app's own.
create or replace function public.admin_force_logout_user(target_auth_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from auth.refresh_tokens where user_id = target_auth_id::text;
  delete from auth.sessions where user_id = target_auth_id;
end;
$$;

-- Only the user-admin edge function (service role) ever calls this — never anon/authenticated.
revoke all on function public.admin_force_logout_user(uuid) from public, anon, authenticated;
grant execute on function public.admin_force_logout_user(uuid) to service_role;
