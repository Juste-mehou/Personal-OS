-- 055: decks shared between friends, live (v0.9.165, docs/DECK_SHARING.md, docs/Personal_OS_Architecture.md §11.64).
-- One deck (with its subdecks) of one account is opened to one other account. What a card says is read from its
-- owner's records each time, so there is one copy of it; how well each person knows it stays in their own workspace.
--   pos_private.deck_shares       who shares which deck with whom, and what each side lets the other see
--   pos_private.deck_share_media  the images those notes name, so that only these can be read
--   public.pos_deck_share_v1      the one door
-- Nobody reaches anything else of the other's: only notes with a card in that deck, never one that is held back,
-- never a schedule or a history. Progress and the review as it happens are sent by each person's own app, only
-- while that person allows it, and refused here otherwise.
-- "Something changed" goes over Supabase Realtime to a private channel each account alone can hear (anki:<user id>).
-- Without Realtime the app asks every few seconds instead, so nothing here depends on it.
-- A cards account (050) may now keep images in its own folder, up to 50 MB: a shared deck needs its pictures.
-- Apply after 054, as postgres in the SQL Editor. Safe to run more than once.
begin;
create table if not exists pos_private.deck_shares(
 id text primary key default substr(replace(gen_random_uuid()::text,'-',''),1,12),
 owner_id uuid not null, friend_id uuid not null,
 workspace_id uuid not null references pos_private.workspaces on delete cascade,
 deck_id text not null, deck_name text not null,
 state text not null default 'offered' check (state in ('offered','active','declined','ended','copy')),
 can_study boolean not null default true, can_edit boolean not null default false,
 hidden text[] not null default '{}',             -- notes the owner holds back
 owner_progress boolean not null default false, owner_live boolean not null default false,
 friend_progress boolean not null default false, friend_live boolean not null default false,
 owner_stats jsonb, friend_stats jsonb,
 owner_now jsonb, friend_now jsonb, owner_now_at timestamptz, friend_now_at timestamptz,
 snapshot jsonb,                                  -- what the friend keeps, until their app has taken it
 version bigint not null default 1,               -- moves when the cards or the rules change
 created_at timestamptz not null default now(),
 check (owner_id<>friend_id), unique(workspace_id,deck_id,friend_id));
create index if not exists deck_shares_owner on pos_private.deck_shares(owner_id);
create index if not exists deck_shares_friend on pos_private.deck_shares(friend_id);
create table if not exists pos_private.deck_share_media(
 share_id text not null references pos_private.deck_shares on delete cascade,
 key text not null check (key ~ '^[0-9a-f]{40}$'), primary key(share_id,key));
alter table pos_private.deck_shares owner to pos_sync_owner;
alter table pos_private.deck_share_media owner to pos_sync_owner;
alter table pos_private.deck_shares enable row level security;
alter table pos_private.deck_share_media enable row level security;
revoke all on pos_private.deck_shares,pos_private.deck_share_media from public,anon,authenticated;

-- ---- The live signal ----
-- Never fails and never holds up what caused it: a signal that is lost is made up for by asking.
create or replace function pos_private.share_ring(who uuid,message jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform realtime.send(message,'anki','anki:'||who::text,true);
exception when others then null;
end $$;
revoke all on function pos_private.share_ring(uuid,jsonb) from public,anon,authenticated;
do $policy$
begin
 if to_regclass('realtime.messages') is null then return; end if;
 execute 'drop policy if exists pos_anki_inbox on realtime.messages';
 -- Each account hears its own channel. There is no policy for sending: only this file's functions send.
 execute $p$create policy pos_anki_inbox on realtime.messages for select to authenticated
  using (realtime.messages.extension='broadcast' and (select realtime.topic())='anki:'||(select auth.uid())::text)$p$;
exception when insufficient_privilege then raise warning 'The live channel could not be opened (%). Sharing works, a few seconds slower.',sqlerrm;
end $policy$;

-- ---- What a share holds ----
create or replace function pos_private.share_cards(w uuid,root text,held text[])
returns table(note_id text,ord int,deck_id text,made numeric,note_rev bigint,note jsonb)
language sql stable set search_path='' as $$
 with a as materialized (select substr(r.row_data->>'id',16) k,r.row_data->'payload' p,r.revision v from pos_private.records r
   where r.workspace_id=w and not r.deleted and r.identity like '["ankiRecord"%'),
 d as (select substr(k,6) id,p->>'name' name from a where k like 'deck:%'),
 t as (select d.id from d join d top on top.id=root where d.name=top.name or starts_with(d.name,top.name||'::')),
 c as (select p->>'noteId' note_id,(p->>'ord')::int ord,p->>'deckId' deck_id,coalesce((p->>'created')::numeric,0) made from a where k like 'card:%' and p->>'deckId' in (select id from t))
 select c.note_id,c.ord,c.deck_id,c.made,n.v,n.p from c join a n on n.k='note:'||c.note_id where not (c.note_id=any(held))
$$;
create or replace function pos_private.share_decks(w uuid,root text) returns jsonb
language sql stable set search_path='' as $$
 with d as (select substr(r.row_data->>'id',21) id,r.row_data->'payload'->>'name' name from pos_private.records r
   where r.workspace_id=w and not r.deleted and r.identity like '["ankiRecord", "legacy:anki-v1:deck:%')
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name),'[]'::jsonb) from d join d top on top.id=root
  where d.name=top.name or starts_with(d.name,top.name||'::')
$$;
-- What a note says, without where it was imported from.
create or replace function pos_private.share_note(p jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('kind',p->'kind','text',p->'text','extra',p->'extra','tags',p->'tags','image',p->'image','masks',p->'masks','occlude',p->'occlude','created',p->'created','modified',p->'modified'))
$$;
-- The storage keys of the images a note names (src/anki-images.js: the first 40 hex digits of the name's SHA-256).
create or replace function pos_private.share_image_keys(p jsonb) returns setof text language sql immutable set search_path='' as $$
 select distinct left(encode(sha256(convert_to(x.name,'UTF8')),'hex'),40) from (
  select p->>'image' name where p->>'kind'='occlusion'
  union all
  select replace(replace(replace(replace(replace(coalesce(m[1],m[2],m[3]),'&quot;','"'),'&#39;',''''),'&lt;','<'),'&gt;','>'),'&amp;','&')
   from regexp_matches(coalesce(p->>'text','')||' '||coalesce(p->>'extra',''),'<img[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|''([^'']*)''|([^\s>"'']+))','gi') m) x
 where x.name<>'' and x.name !~* '^(https?:|data:|blob:)'
$$;

create or replace function pos_private.share_view(s pos_private.deck_shares,u uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare mine boolean:=s.owner_id=u; other uuid:=case when s.owner_id=u then s.friend_id else s.owner_id end; who jsonb;
begin
 select to_jsonb(x) into who from auth.users x where x.id=other;
 return jsonb_build_object('id',s.id,'role',case when mine then 'owner' else 'friend' end,'state',s.state,'deckId',s.deck_id,'version',s.version,
  'workspaceId',case when mine then s.workspace_id end,'folder',s.owner_id,
  'deck',coalesce((select r.row_data->'payload'->>'name' from pos_private.records r where r.workspace_id=s.workspace_id and not r.deleted and r.identity=jsonb_build_array('ankiRecord','legacy:anki-v1:deck:'||s.deck_id)::text),s.deck_name),
  'other',jsonb_build_object('email',who->>'email','name',coalesce(nullif(btrim(who->'raw_user_meta_data'->>'name'),''),split_part(who->>'email','@',1),'Someone')),
  'canStudy',s.can_study,'canEdit',s.can_edit,'hidden',case when mine then to_jsonb(s.hidden) end,
  'mine',jsonb_build_object('progress',case when mine then s.owner_progress else s.friend_progress end,'live',case when mine then s.owner_live else s.friend_live end),
  'theirs',jsonb_build_object('progress',case when mine then s.friend_progress else s.owner_progress end,'live',case when mine then s.friend_live else s.owner_live end,
   'stats',case when s.state='active' then case when mine and s.friend_progress then s.friend_stats when not mine and s.owner_progress then s.owner_stats end end,
   'now',case when s.state='active' then case when mine and s.friend_live and s.friend_now_at>now()-interval '10 minutes' then s.friend_now when not mine and s.owner_live and s.owner_now_at>now()-interval '10 minutes' then s.owner_now end end));
end $$;

-- ---- A friend's change to the owner's cards, where the owner allows it ----
-- The same three writes as pos_sync_v1: the record, the workspace's head, the change the owner's devices will pull.
-- The caller holds the workspace's row lock.
create or replace function pos_private.share_put(w uuid,k text,p jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare rid text:='legacy:anki-v1:'||k; ident text:=jsonb_build_array('ankiRecord',rid)::text; old pos_private.records; r jsonb;
begin
 select * into old from pos_private.records where workspace_id=w and identity=ident;
 if p is null then
  if old.identity is null or old.deleted then return null; end if;
  update pos_private.records set revision=revision+1,deleted=true where workspace_id=w and identity=ident returning * into old;
 else
  r:=case when old.identity is not null then old.row_data else (select x.row_data-'shell' from pos_private.records x where x.workspace_id=w and not x.deleted and x.identity like '["ankiRecord", "legacy:anki-v1:deck:%' limit 1) end;
  r:=r||jsonb_build_object('id',rid,'payload',p,'locator',(r->'locator')||jsonb_build_object('path',jsonb_build_array(k)));
  if pos_private.identity(r)<>ident then raise exception 'Record identity mismatch'; end if;
  perform pos_private.validate_row(r,old.row_data,false);
  insert into pos_private.records values(w,ident,coalesce(old.revision,0)+1,r,false)
   on conflict(workspace_id,identity) do update set revision=excluded.revision,row_data=excluded.row_data,deleted=false returning * into old;
 end if;
 return jsonb_build_object('identity',ident,'revision',old.revision::text,'row',old.row_data,'deleted',old.deleted);
end $$;

-- ---- The cards changed: whoever shares them is told ----
-- A review changes a card's record too, and there is nothing in it to tell a friend: its last history entry is as new
-- as the record. Anything that goes wrong here is let go: the owner's sync must not fail over a share.
create or replace function pos_private.share_noticed() returns trigger
language plpgsql security definer set search_path='' as $$
declare s record;
begin
 if not exists(select 1 from pos_private.deck_shares where workspace_id=new.workspace_id and state='active') then return null; end if;
 if not exists(select 1 from jsonb_array_elements(new.rows_json) x where x->>'identity' like '["ankiRecord", "legacy:anki-v1:note:%' or x->>'identity' like '["ankiRecord", "legacy:anki-v1:deck:%'
   or (x->>'identity' like '["ankiRecord", "legacy:anki-v1:card:%' and ((x->>'deleted')::boolean or x->'row'->'payload'->'history'->-1->0 is distinct from x->'row'->'payload'->'modified'))) then return null; end if;
 for s in update pos_private.deck_shares set version=version+1 where workspace_id=new.workspace_id and state='active' returning id,friend_id loop
  perform pos_private.share_ring(s.friend_id,jsonb_build_object('t','deck','id',s.id));
 end loop;
 return null;
exception when others then return null;
end $$;
drop trigger if exists pos_share_noticed on pos_private.changes;
create trigger pos_share_noticed after insert on pos_private.changes for each row execute function pos_private.share_noticed();

revoke all on function pos_private.share_cards(uuid,text,text[]),pos_private.share_decks(uuid,text),pos_private.share_note(jsonb),pos_private.share_image_keys(jsonb),
 pos_private.share_view(pos_private.deck_shares,uuid),pos_private.share_put(uuid,text,jsonb),pos_private.share_noticed() from public,anon,authenticated;

create or replace function public.pos_deck_share_v1(p_request jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=auth.uid(); a text:=p_request->>'action'; s pos_private.deck_shares; mine boolean; other uuid; mail text; who uuid; w uuid; n int;
 v jsonb; p jsonb; old jsonb; nid text; deck text; rev bigint; ms bigint:=(extract(epoch from clock_timestamp())*1000)::bigint; k int; pos numeric; item jsonb; changed jsonb:='[]'; ids text[]; cid bigint;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_request->>'protocolVersion' is distinct from '1' or a is null then raise exception 'Unsupported sharing request'; end if;
 if not pos_private.voice_account(u) then raise exception 'This account is not enabled' using errcode='42501'; end if;

 if a='list' then
  return jsonb_build_object('shares',coalesce((select jsonb_agg(pos_private.share_view(x,u) order by x.created_at,x.id) from pos_private.deck_shares x
   where (x.owner_id=u and x.state in ('offered','active','declined')) or (x.friend_id=u and x.state in ('offered','active','copy') and pos_private.voice_account(x.owner_id))),'[]'::jsonb));
 end if;

 if a='offer' then
  w:=(p_request->>'workspaceId')::uuid;deck:=p_request->>'deckId';mail:=lower(btrim(coalesce(p_request->>'email','')));
  if not exists(select 1 from pos_private.workspaces where id=w and owner_id=u) then raise exception 'Workspace not owned by this account' using errcode='42501'; end if;
  select r.row_data->'payload'->>'name' into nid from pos_private.records r where r.workspace_id=w and not r.deleted and r.identity=jsonb_build_array('ankiRecord','legacy:anki-v1:deck:'||deck)::text;
  if nid is null then raise exception 'This deck has not reached the cloud yet. Wait until it has synced, then share it'; end if;
  select x.id into who from auth.users x where lower(x.email)=mail limit 1;
  if who=u then raise exception 'That is your own account'; end if;
  -- One answer for an unknown email and for one that is not let in.
  if who is null or not pos_private.voice_account(who) then raise exception 'Nobody with cards here uses that email. They need an account on the Cards page first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,55));
  if (select count(*) from pos_private.deck_shares where owner_id=u and state in ('offered','active'))>=100 then raise exception 'You share 100 decks already. Stop one first'; end if;
  select * into s from pos_private.deck_shares where workspace_id=w and deck_id=deck and friend_id=who for update;
  if s.state='active' then raise exception 'You already share this deck with them'; end if;
  if s.id is null then
   insert into pos_private.deck_shares(owner_id,friend_id,workspace_id,deck_id,deck_name) values(u,who,w,deck,nid) returning * into s;
  end if;
  -- Shared again, it is the same share: the friend's own progress is still under its id.
  update pos_private.deck_shares set state='offered',deck_name=nid,snapshot=null,can_study=coalesce((p_request->>'canStudy')::boolean,true),can_edit=coalesce((p_request->>'canEdit')::boolean,false),
   owner_progress=coalesce((p_request->>'progress')::boolean,false),owner_live=coalesce((p_request->>'live')::boolean,false),friend_progress=false,friend_live=false,
   owner_stats=null,friend_stats=null,owner_now=null,friend_now=null,hidden=case when jsonb_typeof(p_request->'hidden')='array' then array(select jsonb_array_elements_text(p_request->'hidden') limit 30000) else hidden end,
   version=version+1 where id=s.id returning * into s;
  perform pos_private.share_ring(who,jsonb_build_object('t','shares'));
  return pos_private.share_view(s,u);
 end if;

 -- Everything else is about one share, by one of its two people. A friend's edit takes the workspace first, as sync does.
 if a in ('save','remove') then
  select x.workspace_id into w from pos_private.deck_shares x where x.id=p_request->>'id' and x.friend_id=u and x.state='active' and x.can_edit;
  if w is null then raise exception 'Only the owner of this deck can change its cards' using errcode='42501'; end if;
  perform 1 from pos_private.workspaces where id=w for update;
 end if;
 select * into s from pos_private.deck_shares where id=p_request->>'id' and (owner_id=u or friend_id=u) for update;
 if s.id is null or not pos_private.voice_account(s.owner_id) then raise exception 'This deck is not shared with you any more' using errcode='42501'; end if;
 mine:=s.owner_id=u;other:=case when mine then s.friend_id else s.owner_id end;

 if a in ('accept','decline') then
  if mine or s.state<>'offered' then raise exception 'There is nothing to answer here'; end if;
  update pos_private.deck_shares set state=case when a='accept' then 'active' else 'declined' end,version=version+1,
   friend_progress=a='accept' and coalesce((p_request->>'progress')::boolean,false),friend_live=a='accept' and coalesce((p_request->>'live')::boolean,false) where id=s.id returning * into s;
  perform pos_private.share_ring(other,jsonb_build_object('t','shares'));return pos_private.share_view(s,u);
 end if;

 if a in ('stop','leave') then
  if a='stop' and not mine or a='leave' and mine then raise exception 'Not yours to end' using errcode='42501'; end if;
  if a='stop' and s.state='active' and coalesce((p_request->>'keep')::boolean,false) then
   -- What the friend was allowed to see at this moment, once.
   select jsonb_build_object('decks',pos_private.share_decks(s.workspace_id,s.deck_id),
     'notes',coalesce((select jsonb_object_agg(q.note_id,q.n) from (select distinct on (c.note_id) c.note_id,pos_private.share_note(c.note) n from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c order by c.note_id) q),'{}'::jsonb),
     'cards',coalesce((select jsonb_agg(jsonb_build_array(c.note_id,c.ord,c.deck_id) order by c.made,c.ord) from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c),'[]'::jsonb)) into v;
   insert into pos_private.deck_share_media select distinct s.id,i from jsonb_each(v->'notes') e,pos_private.share_image_keys(e.value) i on conflict do nothing;
   update pos_private.deck_shares set state='copy',snapshot=v,owner_now=null,friend_now=null,owner_stats=null,friend_stats=null,version=version+1 where id=s.id returning * into s;
  else
   update pos_private.deck_shares set state='ended',snapshot=null,owner_now=null,friend_now=null,owner_stats=null,friend_stats=null,version=version+1 where id=s.id returning * into s;
   delete from pos_private.deck_share_media where share_id=s.id;
  end if;
  perform pos_private.share_ring(other,jsonb_build_object('t','shares'));return jsonb_build_object('ok',true);
 end if;

 if a in ('take','taken') then
  if mine or s.state<>'copy' then raise exception 'There is no copy to take'; end if;
  if a='take' then return s.snapshot; end if;
  update pos_private.deck_shares set state='ended',snapshot=null,version=version+1 where id=s.id;
  delete from pos_private.deck_share_media where share_id=s.id;return jsonb_build_object('ok',true);
 end if;

 if a='set' then
  if s.state not in ('offered','active') then raise exception 'This deck is not shared any more'; end if;
  if not mine and (p_request ? 'canStudy' or p_request ? 'canEdit' or p_request ? 'hidden') then raise exception 'Only the owner of this deck decides that' using errcode='42501'; end if;
  if mine then
   update pos_private.deck_shares set can_study=coalesce((p_request->>'canStudy')::boolean,can_study),can_edit=coalesce((p_request->>'canEdit')::boolean,can_edit),
    hidden=case when jsonb_typeof(p_request->'hidden')='array' then array(select jsonb_array_elements_text(p_request->'hidden') limit 30000) else hidden end,
    owner_progress=coalesce((p_request->>'progress')::boolean,owner_progress),owner_live=coalesce((p_request->>'live')::boolean,owner_live),version=version+1 where id=s.id returning * into s;
   update pos_private.deck_shares set owner_stats=case when owner_progress then owner_stats end,owner_now=case when owner_live and not (owner_now->>'noteId'=any(hidden)) then owner_now end where id=s.id returning * into s;
   if p_request ? 'hidden' then
    -- An image that only a held-back card shows is closed again.
    delete from pos_private.deck_share_media m where m.share_id=s.id and not exists(select 1 from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c,pos_private.share_image_keys(c.note) i where i=m.key);
   end if;
  else
   update pos_private.deck_shares set friend_progress=coalesce((p_request->>'progress')::boolean,friend_progress),friend_live=coalesce((p_request->>'live')::boolean,friend_live) where id=s.id returning * into s;
   update pos_private.deck_shares set friend_stats=case when friend_progress then friend_stats end,friend_now=case when friend_live then friend_now end where id=s.id returning * into s;
  end if;
  perform pos_private.share_ring(other,jsonb_build_object('t','shares'));return pos_private.share_view(s,u);
 end if;

 if s.state<>'active' then raise exception 'This deck is not shared any more' using errcode='42501'; end if;

 if a='stats' then
  -- Numbers this person's own app counted. Nothing is kept unless they allow it.
  if not (case when mine then s.owner_progress else s.friend_progress end) then return jsonb_build_object('ok',false); end if;
  select coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) into v from jsonb_each(coalesce(p_request->'stats','{}'::jsonb)) e where e.key in ('due','fresh','today','known','total','right','asked','at') and jsonb_typeof(e.value)='number';
  if mine then update pos_private.deck_shares set owner_stats=v where id=s.id; else update pos_private.deck_shares set friend_stats=v where id=s.id; end if;
  perform pos_private.share_ring(other,jsonb_build_object('t','stats','id',s.id,'stats',v));return jsonb_build_object('ok',true);
 end if;
 if a='now' then
  if not (case when mine then s.owner_live else s.friend_live end) then return jsonb_build_object('ok',false); end if;
  p:=p_request->'now';
  v:=case when jsonb_typeof(p)<>'object' or p is null then null
   when p->>'noteId'=any(s.hidden) then jsonb_build_object('held',true,'at',ms)
   else jsonb_build_object('noteId',left(p->>'noteId',80),'ord',(p->>'ord')::int,'side',case when p->>'side'='back' then 'back' else 'front' end,'done',least(greatest(coalesce((p->>'done')::int,0),0),100000),
     'last',case when (p->>'last')::int between 1 and 4 then (p->>'last')::int end,'at',ms) end;
  if mine then update pos_private.deck_shares set owner_now=v,owner_now_at=now() where id=s.id; else update pos_private.deck_shares set friend_now=v,friend_now_at=now() where id=s.id; end if;
  perform pos_private.share_ring(other,jsonb_build_object('t','now','id',s.id,'now',v));return jsonb_build_object('ok',true);
 end if;

 if a='index' then
  if mine then raise exception 'These are your own cards'; end if;
  return jsonb_build_object('version',s.version,'decks',pos_private.share_decks(s.workspace_id,s.deck_id),
   'cards',coalesce((select jsonb_agg(jsonb_build_array(c.note_id,c.note_rev::text,c.ord,c.deck_id) order by c.made,c.ord) from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c),'[]'::jsonb));
 end if;
 if a='notes' then
  if mine then raise exception 'These are your own cards'; end if;
  if jsonb_typeof(p_request->'ids') is distinct from 'array' or jsonb_array_length(p_request->'ids')>500 then raise exception 'Up to 500 notes at a time'; end if;
  ids:=array(select jsonb_array_elements_text(p_request->'ids'));
  select coalesce(jsonb_object_agg(q.note_id,jsonb_build_object('rev',q.note_rev::text,'note',q.n)),'{}'::jsonb) into v from
   (select distinct on (c.note_id) c.note_id,c.note_rev,pos_private.share_note(c.note) n from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c where c.note_id=any(ids) order by c.note_id) q;
  insert into pos_private.deck_share_media select distinct s.id,i from jsonb_each(v) e,pos_private.share_image_keys(e.value->'note') i on conflict do nothing;
  return jsonb_build_object('notes',v);
 end if;

 -- A picture the friend is about to add to the owner's deck: its place is opened, never one that is taken.
 if a='image' then
  if mine or not s.can_edit then raise exception 'Only the owner of this deck can change its cards' using errcode='42501'; end if;
  if coalesce(p_request->>'key','') !~ '^[0-9a-f]{40}$' or exists(select 1 from storage.objects o where o.bucket_id='pos-anki-media' and o.name=s.owner_id::text||'/'||(p_request->>'key')||'.img') then raise exception 'This picture cannot be added'; end if;
  insert into pos_private.deck_share_media values(s.id,p_request->>'key') on conflict do nothing;
  return jsonb_build_object('path',s.owner_id::text||'/'||(p_request->>'key')||'.img');
 end if;

 if a not in ('save','remove') then raise exception 'Unsupported sharing request'; end if;
 nid:=p_request->>'noteId';
 if nid is not null then
  select c.note,c.note_rev,c.deck_id into old,rev,deck from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c where c.note_id=nid limit 1;
  if old is null then raise exception 'This card is not in the shared deck any more'; end if;
  if rev::text is distinct from p_request->>'revision' then raise exception 'This card was changed by someone else meanwhile. It is shown as it is now'; end if;
 end if;
 if a='remove' then
  if nid is null then raise exception 'Which card?'; end if;
  for item in select pos_private.share_put(w,substr(r.row_data->>'id',16),null) from pos_private.records r where r.workspace_id=w and not r.deleted and r.identity like '["ankiRecord", "legacy:anki-v1:card:%' and r.row_data->'payload'->>'noteId'=nid loop changed:=changed||jsonb_build_array(item); end loop;
  changed:=changed||jsonb_build_array(pos_private.share_put(w,'note:'||nid,null));
 else
  p:=p_request->'note';
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>200000 then raise exception 'This card is too large'; end if;
  if old is null then
   deck:=coalesce(p_request->>'deckId',s.deck_id);
   if not exists(select 1 from jsonb_array_elements(pos_private.share_decks(w,s.deck_id)) d where d->>'id'=deck) then raise exception 'That deck is not shared with you'; end if;
   while exists(select 1 from pos_private.records r where r.workspace_id=w and r.identity=jsonb_build_array('ankiRecord','legacy:anki-v1:note:'||ms)::text) loop ms:=ms+1; end loop;
   nid:=ms::text;old:=jsonb_build_object('kind',case when p->>'kind'='occlusion' then 'occlusion' else 'cloze' end,'deckId',deck,'created',ms);
  end if;
  v:=old||jsonb_build_object('text',coalesce(p->>'text',''),'extra',coalesce(p->>'extra',''),'tags',case when jsonb_typeof(p->'tags')='array' then p->'tags' else '[]'::jsonb end,'modified',ms);
  if v->>'kind'='occlusion' then
   if jsonb_typeof(p->'masks') is distinct from 'array' or coalesce(p->>'image','')='' then raise exception 'An image card needs its image and at least one mask'; end if;
   v:=v||jsonb_build_object('image',p->'image','masks',p->'masks','occlude',case when p->>'occlude'='one' then 'one' else 'all' end);
   select array_agg(distinct (m->>'n')) into ids from jsonb_array_elements(p->'masks') m where m->>'n' ~ '^[0-9]{1,3}$';
  else
   select array_agg(distinct m[1]) into ids from regexp_matches(v->>'text','\{\{c([0-9]{1,3})::','g') m;
  end if;
  if ids is null then raise exception 'A card needs at least one part to guess'; end if;
  -- A name is enough to open an image (deck_share_media), so a friend may only name those already open to them.
  if exists(select 1 from pos_private.share_image_keys(v) i where not exists(select 1 from pos_private.deck_share_media m where m.share_id=s.id and m.key=i)) then raise exception 'A picture in this card is not in the shared deck'; end if;
  changed:=changed||jsonb_build_array(pos_private.share_put(w,'note:'||nid,v));
  select coalesce(max((r.row_data->'payload'->>'due')::numeric),0) into pos from pos_private.records r where r.workspace_id=w and not r.deleted and r.identity like '["ankiRecord", "legacy:anki-v1:card:%' and r.row_data->'payload'->>'type'='0';
  cid:=ms;
  for k in select x::int from unnest(ids) x order by 1 loop
   continue when exists(select 1 from pos_private.records r where r.workspace_id=w and not r.deleted and r.identity like '["ankiRecord", "legacy:anki-v1:card:%' and r.row_data->'payload'->>'noteId'=nid and r.row_data->'payload'->>'ord'=k::text);
   while exists(select 1 from pos_private.records r where r.workspace_id=w and r.identity=jsonb_build_array('ankiRecord','legacy:anki-v1:card:'||cid)::text) loop cid:=cid+1; end loop;
   pos:=pos+1;
   changed:=changed||jsonb_build_array(pos_private.share_put(w,'card:'||cid,jsonb_build_object('noteId',nid,'ord',k,'deckId',deck,'type',0,'queue',0,'due',pos,'ivl',0,'factor',0,'reps',0,'lapses',0,'left',0,'created',cid,'modified',cid,'history','[]'::jsonb)));
   cid:=cid+1;
  end loop;
  if pos_private.cards_only(s.owner_id) and (select count(*) from pos_private.records r where r.workspace_id=w and not r.deleted)>(select c.max_records from pos_private.cards_access c where c.user_id=s.owner_id) then raise exception 'The owner''s account is full: too many notes and cards'; end if;
 end if;
 update pos_private.workspaces set head=head+1,last_change_at=now() where id=w returning head into rev;
 insert into pos_private.changes values(w,rev,changed);
 -- The other people of this deck hear it from the trigger; the owner's devices pull it when told.
 perform pos_private.share_ring(s.owner_id,jsonb_build_object('t','sync'));
 return jsonb_build_object('noteId',nid);
end $$;
alter function public.pos_deck_share_v1(jsonb) set statement_timeout='20s';
revoke all on function public.pos_deck_share_v1(jsonb) from public,anon;
grant execute on function public.pos_deck_share_v1(jsonb) to authenticated;

-- ---- Images ----
-- One's own folder: the owner's as before (053); a cards account's too, up to 50 MB. In someone else's: only the
-- images the shared notes name.
create or replace function pos_private.anki_media_access(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{40}\.img$' and split_part(object_name,'/',1)=(select auth.uid())::text and pos_private.voice_account((select auth.uid())),false)
$$;
create or replace function pos_private.anki_media_shared(object_name text,adding boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{40}\.img$' and pos_private.voice_account((select auth.uid())) and exists(select 1 from pos_private.deck_shares s join pos_private.deck_share_media m on m.share_id=s.id
  where s.friend_id=(select auth.uid()) and s.owner_id::text=split_part(object_name,'/',1) and m.key=substr(object_name,38,40)
   and case when adding then s.state='active' and s.can_edit else s.state in ('active','copy') end),false)
$$;
create or replace function pos_private.anki_media_room(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select (pos_private.anki_media_access(object_name) or pos_private.anki_media_shared(object_name,true)) and (exists(select 1 from pos_private.owner_access o where o.user_id::text=split_part(object_name,'/',1))
  or coalesce((select sum(coalesce((o.metadata->>'size')::bigint,0)) from storage.objects o where o.bucket_id='pos-anki-media' and o.name like split_part(object_name,'/',1)||'/%'),0)<50000000)
$$;
revoke all on function pos_private.anki_media_access(text),pos_private.anki_media_shared(text,boolean),pos_private.anki_media_room(text) from public;
grant execute on function pos_private.anki_media_access(text),pos_private.anki_media_shared(text,boolean),pos_private.anki_media_room(text) to authenticated,anon;
drop policy if exists pos_anki_media_insert on storage.objects;
create policy pos_anki_media_insert on storage.objects for insert to authenticated with check (bucket_id='pos-anki-media' and pos_private.anki_media_room(name));
drop policy if exists pos_anki_media_insert_guard on storage.objects;
create policy pos_anki_media_insert_guard on storage.objects as restrictive for insert to public with check (bucket_id<>'pos-anki-media' or pos_private.anki_media_room(name));
drop policy if exists pos_anki_media_read on storage.objects;
create policy pos_anki_media_read on storage.objects for select to authenticated using (bucket_id='pos-anki-media' and (pos_private.anki_media_access(name) or pos_private.anki_media_shared(name,false)));
drop policy if exists pos_anki_media_read_guard on storage.objects;
create policy pos_anki_media_read_guard on storage.objects as restrictive for select to public using (bucket_id<>'pos-anki-media' or pos_private.anki_media_access(name) or pos_private.anki_media_shared(name,false));

-- ---- Speech ----
-- The cloud job (052) also makes the speech of the shared decks an account studies, in that account's own folder.
-- The records it would find if the app wrote them down: the same ids as src/anki-share.js gives them.
create or replace function pos_private.shared_voice_records(who uuid,own jsonb) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_object_agg(x.k,x.p),'{}'::jsonb) from pos_private.deck_shares s cross join lateral (
  select 'deck:sh.'||s.id||'.'||(d->>'id') k,jsonb_build_object('name','sh.'||s.id||'::'||(d->>'name'),'presetId',case when own ? ('preset:sh.'||s.id) then 'sh.'||s.id else '1' end) p from jsonb_array_elements(pos_private.share_decks(s.workspace_id,s.deck_id)) d
  union all select 'deck:sh.'||s.id,jsonb_build_object('name','sh.'||s.id,'presetId',case when own ? ('preset:sh.'||s.id) then 'sh.'||s.id else '1' end)
  union all select y.k,y.p from pos_private.share_cards(s.workspace_id,s.deck_id,s.hidden) c cross join lateral (values
   ('note:sh.'||s.id||'.'||c.note_id,jsonb_strip_nulls(jsonb_build_object('text',c.note->'text','extra',c.note->'extra','kind',c.note->'kind','masks',case when jsonb_typeof(c.note->'masks')='array' and jsonb_array_length(c.note->'masks')>0 then '[1]'::jsonb end))),
   ('card:sh.'||s.id||'.'||c.note_id||'.'||c.ord,jsonb_build_object('noteId','sh.'||s.id||'.'||c.note_id,'ord',c.ord,'deckId','sh.'||s.id||'.'||c.deck_id,'type',0,'queue',0,'due',c.made,'ivl',0,'factor',0,'reps',0,'lapses',0,'left',0))) y(k,p)) x
 where s.friend_id=who and s.state='active' and s.can_study and pos_private.voice_account(s.owner_id)
$$;
revoke all on function pos_private.shared_voice_records(uuid,jsonb) from public,anon,authenticated;
do $patch$
declare definition text; step text[]; steps text[][]:=array[
 [$s$return jsonb_build_object('records',coalesce((select jsonb_object_agg($s$,$s$p:=coalesce((select jsonb_object_agg($s$],
 [$s$r.row_data->'locator'->'path'->>0 is not null),'{}'::jsonb));$s$,
  $s$r.row_data->'locator'->'path'->>0 is not null),'{}'::jsonb);return jsonb_build_object('records',pos_private.shared_voice_records(who,p)||p);$s$],
 [$s$r.identity like '["ankiRecord"%') stamp$s$,$s$r.identity like '["ankiRecord"%')+coalesce((select sum(ds.version) from pos_private.deck_shares ds where ds.friend_id=s.id and ds.state='active'),0)::bigint stamp$s$]];
begin
 definition:=pg_get_functiondef('public.pos_voice_work_v1(jsonb)'::regprocedure);
 if position('shared_voice_records' in definition)=0 then
  foreach step slice 1 in array steps loop
   if (length(definition)-length(replace(definition,step[1],'')))/length(step[1])<>1 then raise exception 'Unexpected voice function definition (%); no changes applied',step[1];end if;
   definition:=replace(definition,step[1],step[2]);
  end loop;
  execute definition;
 end if;
end $patch$;
notify pgrst,'reload schema';
commit;
