-- 051: anyone may ask for a cards account; the owner lets them in (docs/CARDS.md).
-- Creating a login gives nothing by itself: an account has cards only once it is on pos_private.cards_access (050).
-- This adds the asking and the answering, through one function:
--   any signed-in account:  status, ask
--   the owner only:         people, approve, decline, remove
-- Asking can never put anyone on a list. At most 50 wait at a time, so a flood of strangers cannot fill the table.
-- Changes nothing for owners or for the cards accounts there are. Apply after 050, as postgres in the SQL Editor.
-- Safe to run more than once.
begin;
create table if not exists pos_private.cards_requests(
 user_id uuid primary key,
 name text not null check (char_length(name) between 1 and 80),
 state text not null default 'waiting' check (state in ('waiting','declined')),
 asked_at timestamptz not null default now(),
 answered_at timestamptz);
alter table pos_private.cards_requests owner to pos_sync_owner;
alter table pos_private.cards_requests enable row level security;
revoke all on pos_private.cards_requests from public,anon,authenticated;

create or replace function public.pos_cards_account_v1(p_request jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=auth.uid(); a text:=p_request->>'action'; is_owner boolean; who uuid; asked text; mine pos_private.cards_requests;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_request->>'protocolVersion' is distinct from '1' or a is null or a not in ('status','ask','people','approve','decline','remove') then raise exception 'Unsupported account request'; end if;
 is_owner:=exists(select 1 from pos_private.owner_access where user_id=u);
 if a in ('status','ask') then
  if is_owner then return jsonb_build_object('access','full'); end if;
  if exists(select 1 from pos_private.cards_access where user_id=u) then return jsonb_build_object('access','cards'); end if;
  select * into mine from pos_private.cards_requests where user_id=u;
  if a='ask' and mine.user_id is null then
   asked:=btrim(regexp_replace(coalesce(p_request->>'name',''),'[[:cntrl:]]',' ','g'));
   if char_length(asked) not between 1 and 80 then raise exception 'Write your name, up to 80 characters'; end if;
   perform pg_advisory_xact_lock(hashtextextended('pos_cards_requests',51));
   if (select count(*) from pos_private.cards_requests where state='waiting')>=50 then raise exception 'Too many people are waiting already. Try again later'; end if;
   insert into pos_private.cards_requests(user_id,name) values(u,asked) on conflict do nothing;
   select * into mine from pos_private.cards_requests where user_id=u;
  end if;
  return jsonb_build_object('access',coalesce(mine.state,'none'));
 end if;
 if not is_owner then raise exception 'Only the owner can do this' using errcode='42501'; end if;
 if a<>'people' then
  who:=(p_request->>'userId')::uuid;
  if who is null or not exists(select 1 from auth.users where id=who) then raise exception 'This account no longer exists'; end if;
  if exists(select 1 from pos_private.owner_access where user_id=who) then raise exception 'This is an owner''s account'; end if;
  if a='approve' then
   -- Only someone who asked: a mistaken id cannot let anyone in.
   if not exists(select 1 from pos_private.cards_requests where user_id=who) and not exists(select 1 from pos_private.cards_access where user_id=who) then raise exception 'This account has not asked for cards'; end if;
   insert into pos_private.cards_access(user_id) values(who) on conflict do nothing;
   delete from pos_private.cards_requests where user_id=who;
  else
   -- Declined and removed are one state: the account stays out and cannot ask again, until approved.
   if a='decline' and exists(select 1 from pos_private.cards_access where user_id=who) then raise exception 'This account already has cards'; end if;
   delete from pos_private.cards_access where user_id=who;
   insert into pos_private.cards_requests(user_id,name,state,answered_at) values(who,coalesce((select left(split_part(email,'@',1),80) from auth.users where id=who and email<>''),'Someone'),'declined',now())
    on conflict(user_id) do update set state='declined',answered_at=now();
  end if;
 end if;
 return jsonb_build_object(
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.user_id,'name',r.name,'email',x.email,'state',r.state,'at',r.asked_at) order by r.asked_at) from pos_private.cards_requests r join auth.users x on x.id=r.user_id),'[]'::jsonb),
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',c.user_id,'email',x.email,'at',c.added_at,
    'records',(select count(*) from pos_private.records k join pos_private.workspaces w on w.id=k.workspace_id where w.owner_id=c.user_id and not k.deleted),
    'lastChangeAt',(select max(w.last_change_at) from pos_private.workspaces w where w.owner_id=c.user_id)) order by c.added_at)
   from pos_private.cards_access c join auth.users x on x.id=c.user_id where not exists(select 1 from pos_private.owner_access o where o.user_id=c.user_id)),'[]'::jsonb));
end $$;
revoke all on function public.pos_cards_account_v1(jsonb) from public,anon;
grant execute on function public.pos_cards_account_v1(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
