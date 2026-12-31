-- Server-maintained projection for the member-readable brief. No drafts or OTPs.
alter table public.projects add column accepted_replies jsonb not null default '[]';
create function brief_private.project_replies() returns trigger language plpgsql
security definer set search_path='' as $$
declare
 replies jsonb;
begin
 if tg_op='INSERT' or new.state->'rounds' is distinct from old.state->'rounds' or new.state=old.state then
 select coalesce(jsonb_agg(jsonb_build_object(
 'category',q->'category','text',q->'answer'->'text','person',q->'answer'->'person',
 'at',q->'answer'->'at','question',q->'text','round',n,'option',q->'answer'->'option','source',q->'answer'->'source'
 ) order by n),'[]') into replies
 from jsonb_array_elements(new.state->'rounds') with ordinality as r(item,n)
 cross join lateral jsonb_array_elements(item->'questions') q
 where q->'answer'->>'status'='accepted';
 update public.projects set accepted_replies=replies where id=new.project_id and accepted_replies is distinct from replies;
 end if;
 return new;
end $$;
revoke execute on function brief_private.project_replies() from public,anon,authenticated;
create trigger accepted_replies after insert or update on public.client_links for each row execute function brief_private.project_replies();
update public.client_links set state=state;
notify pgrst,'reload schema';
