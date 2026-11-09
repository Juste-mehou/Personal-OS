-- 028: lets the calendar-feed function check that the caller is the workspace owner (Spirit calendars, v0.9.30).
-- Apply after 027. Adds one function, callable by signed-in accounts, that answers only "am I the owner?".
begin;
create or replace function public.pos_calendar_owner() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from pos_private.owner_access where user_id=(select auth.uid()))
$$;
revoke all on function public.pos_calendar_owner() from public, anon;
grant execute on function public.pos_calendar_owner() to authenticated;
commit;
