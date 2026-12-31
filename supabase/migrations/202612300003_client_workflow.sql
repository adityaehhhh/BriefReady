-- Keep the authenticated workspace lock separate from the client-facing phase.
alter table public.projects add column stage text not null default 'Draft'
 check(stage in ('Draft','Sent','Replied','Ready to approve','Approved','Change requested')),
 add column open_topics integer[];
create table public.client_links(
 project_id uuid primary key references public.projects on delete cascade,
 token_hash text unique, revision integer not null default 0,
 state jsonb not null, challenge jsonb
);
create table public.brief_versions(
 project_id uuid references public.projects on delete cascade,
 number integer not null, snapshot jsonb not null, primary key(project_id,number)
);
create table public.flow_limits(bucket text primary key, requests integer not null, expires timestamptz not null);
alter table public.client_links enable row level security;
alter table public.brief_versions enable row level security;
alter table public.flow_limits enable row level security;
revoke all on public.client_links, public.brief_versions,public.flow_limits from public,anon,authenticated;
grant select on public.client_links,public.brief_versions to service_role;

create function public.flow_limit(k text,maximum integer) returns boolean
 language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 delete from public.flow_limits where expires<now();
 insert into public.flow_limits values(k,1,now()+interval '1 minute')
 on conflict(bucket) do update set requests=public.flow_limits.requests+1 returning requests into n;
 return n<=maximum;
end $$;

create function public.write_flow(pid uuid,expected int,payload jsonb,digest text,otp jsonb,topics int[],operation text)
 returns boolean language plpgsql security definer set search_path='' as $$
declare current_state jsonb;
begin
 perform 1 from public.projects where id=pid and status='Draft' for update;
 if not found then return false; end if;
 select state into current_state from public.client_links where project_id=pid;
 if coalesce((current_state->>'revision')::int,0)<>expected or (payload->>'revision')::int<>expected+1 then return false; end if;
 if jsonb_array_length(payload->'versions')>0 and not (payload->'versions' @> coalesce(current_state->'versions','[]'::jsonb)) then return false; end if;
 if operation='approve' then
 insert into public.brief_versions values(pid,jsonb_array_length(payload->'versions'),payload->'versions'-> -1);
 end if;
 insert into public.client_links values(pid,digest,expected+1,payload,otp)
 on conflict(project_id) do update set token_hash=excluded.token_hash,revision=excluded.revision,state=excluded.state,challenge=excluded.challenge;
 if operation not in ('draft','code','invalid') then
 update public.projects set stage=payload->>'stage',open_topics=topics where id=pid;
 insert into public.audit_log(action) values('workflow.'||operation);
 end if;
 return true;
end $$;
revoke execute on function public.write_flow(uuid,int,jsonb,text,jsonb,int[],text),public.flow_limit(text,int) from public,anon,authenticated;
grant execute on function public.write_flow(uuid,int,jsonb,text,jsonb,int[],text),public.flow_limit(text,int) to service_role;
-- Preserve the Phase 2 editor revision for activity outside that editor.
create or replace function brief_private.bump() returns trigger language plpgsql set search_path='' as $$
begin
 if old.stage<>'Draft' and old.edits is distinct from new.edits then
 raise exception 'Use a new proposal to change scope';
 end if;
 if old.status<>new.status or old.edits is distinct from new.edits or old.stage=new.stage and old.open_topics is not distinct from new.open_topics then
 new.revision=old.revision+1;
 end if;
 new.updated_at=now();
 return new;
end $$;
notify pgrst,'reload schema';
