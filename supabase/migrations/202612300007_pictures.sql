-- Private image bytes live in Postgres so deletion and limits are transactional.
create table public.picture_access(
 project_id uuid primary key references public.projects on delete cascade,
 link_hash text not null, proof text not null, expires bigint not null, verified boolean default false
);
create table public.attachments(
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects on delete cascade,
 round_no int not null check(round_no>0), created_at timestamptz default now(),
 pixels text not null check(length(pixels) between 1 and 5400000)
);
create index picture_project on public.attachments(project_id,round_no);
create table public.annotations(
 attachment_id uuid references public.attachments on delete cascade,
 n int check(n between 1 and 10), x float not null check(x between 0 and 100),
 y float not null check(y between 0 and 100), note text not null check(length(trim(note)) between 1 and 400),
 primary key(attachment_id,n)
);
alter table public.picture_access enable row level security;
alter table public.attachments enable row level security;
alter table public.annotations enable row level security;
revoke all on public.picture_access,public.attachments,public.annotations from public,anon,authenticated;
grant select,insert,update,delete on public.picture_access to service_role;
grant select,insert on public.attachments,public.annotations to service_role;

create function public.save_picture(pid uuid, r int, digest text, session_hash text, image_data text, pins jsonb)
returns boolean language plpgsql set search_path=public as $$
declare aid uuid;
begin
 perform 1 from projects where id=pid and status='Draft' for update;
 if not found then return false; end if;
 perform 1 from client_links where project_id=pid and token_hash=digest and state->>'stage' in ('Sent','Replied')
 and jsonb_array_length(state->'rounds')=r and (state->>'expires')::bigint>extract(epoch from now())*1000 for update;
 if not found or not exists(select from picture_access where project_id=pid and link_hash=digest and verified and proof=session_hash and expires>extract(epoch from now())*1000)
 or (select count(*) from attachments where project_id=pid)>=20
 or (select count(*) from attachments where project_id=pid and round_no=r)>=5
 or jsonb_array_length(pins)>10 then return false; end if;
 insert into attachments(project_id,round_no,pixels) values(pid,r,image_data) returning id into aid;
 insert into annotations select aid,ordinality::int,(value->>'x')::float,(value->>'y')::float,value->>'note' from jsonb_array_elements(pins) with ordinality;
 return true;
end $$;
revoke all on function public.save_picture from public,anon,authenticated;
grant execute on function public.save_picture to service_role;
notify pgrst,'reload schema';
