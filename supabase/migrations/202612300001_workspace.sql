create schema if not exists brief_private;
revoke all on schema brief_private from public;
grant usage on schema brief_private to authenticated;

create table public.profiles (
 id uuid primary key default auth.uid() references auth.users on delete cascade,
 language text not null check(language in ('English','Hinglish'))
);
create table public.projects (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 title text not null check(length(trim(title)) between 1 and 100),
 client_name text not null check(length(trim(client_name)) between 1 and 100),
 client_email text not null check(length(client_email)<=254 and position('@' in client_email)>1),
 client_language text not null check(client_language in ('English','Hinglish')),
 request text not null check(length(request)<=8000 and length(trim(request))>0),
 edits jsonb not null default '{}' check(jsonb_typeof(edits)='object' and octet_length(edits::text)<250000),
 status text not null default 'Draft' check(status in ('Draft','Closed')),
 revision int not null default 1,
 updated_at timestamptz not null default now()
);
create index on public.projects(owner_id);
create table public.project_members (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects on delete cascade,
 email text not null check(email=lower(trim(email)) and length(email)<=254 and position('@' in email)>1),
 member_id uuid references auth.users on delete cascade,
 expires_at timestamptz not null default now()+interval '7 days',
 unique(project_id,email), unique(project_id,member_id)
);
create index on public.project_members(member_id);
create table public.comments (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects on delete cascade,
 author uuid not null default auth.uid() references auth.users on delete cascade,
 body text not null check(length(trim(body)) between 1 and 1500),
 created_at timestamptz not null default now()
);
create index on public.comments(project_id);
create table public.checks (
 project_id uuid references public.projects on delete cascade,
 category integer check(category between 0 and 14),
 primary key(project_id,category)
);
create table public.audit_log (
 id uuid primary key default gen_random_uuid(),
 actor uuid default auth.uid() references auth.users on delete cascade,
 action text not null, occurred_at timestamptz default now()
);

-- Bind invitations to a verified address, then to a stable user ID.
create function brief_private.email() returns text language sql stable security definer
 set search_path='' as $$
 select lower(email) from auth.users where id=auth.uid() and email_confirmed_at is not null
$$;
create function brief_private.allowed() returns boolean language sql stable security definer
 set search_path='' as $$
 select brief_private.email() is not null and
 (coalesce(auth.jwt()->>'aal','')='aal2' or not exists
 (select from auth.mfa_factors where user_id=auth.uid() and status='verified'))
$$;
create function brief_private.owns(p uuid) returns boolean language sql stable security definer
 set search_path='' as $$
 select exists(select from public.projects where id=p and owner_id=auth.uid() and status='Draft')
$$;
create function brief_private.member(p uuid) returns boolean language sql stable security definer
 set search_path='' as $$
 select exists(select from public.project_members where project_id=p and member_id=auth.uid())
$$;

create function brief_private.active(p uuid) returns boolean language sql stable security definer
 set search_path='' as $$ select exists(select from public.projects where id=p and status='Draft') $$;
do $$
declare t text;
begin
 foreach t in array array['profiles','projects','project_members','comments','checks','audit_log'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated, public',t);
 execute format('create policy verified on public.%I as restrictive for all to authenticated using ((select brief_private.allowed()))',t);
 end loop;
end $$;

grant select,insert,update(language),delete on public.profiles to authenticated;
create policy self on public.profiles to authenticated using(id=auth.uid());
grant select, insert(title,client_name,client_email,client_language,request,edits),update(edits,status),delete on public.projects to authenticated;
create policy project_read on public.projects for select to authenticated using(owner_id=auth.uid() or brief_private.member(id));
create policy project_create on public.projects for insert to authenticated with check(owner_id=auth.uid());
create policy project_edit on public.projects for update to authenticated using(owner_id=auth.uid() and status='Draft') with check(owner_id=auth.uid());
create policy project_remove on public.projects for delete to authenticated using(owner_id=auth.uid());

grant select,insert(project_id,email),update(member_id),delete on public.project_members to authenticated;
create policy invitations on public.project_members for select to authenticated using(
 exists(select from public.projects where id=project_id and owner_id=auth.uid())
 or member_id=auth.uid() or (member_id is null and email=brief_private.email() and expires_at>now()));
create policy invite on public.project_members for insert to authenticated with check(brief_private.owns(project_id) and email<>brief_private.email());
create policy accept on public.project_members for update to authenticated using(member_id is null and email=brief_private.email() and expires_at>now() and brief_private.active(project_id)) with check(member_id=auth.uid());
create policy revoke_access on public.project_members for delete to authenticated using(exists(select from public.projects where id=project_id and owner_id=auth.uid()));

grant select,insert(project_id,body) on public.comments to authenticated;
grant select,insert,delete on public.checks to authenticated;
create policy comments_read on public.comments for select to authenticated using(exists(select from public.projects where id=project_id));
create policy comment_write on public.comments for insert to authenticated with check(author=auth.uid() and exists(select from public.projects where id=project_id and status='Draft'));
create policy checks_read on public.checks for select to authenticated using(exists(select from public.projects where id=project_id));
create policy check_write on public.checks for insert to authenticated with check(exists(select from public.projects where id=project_id and status='Draft'));
create policy uncheck on public.checks for delete to authenticated using(exists(select from public.projects where id=project_id and status='Draft'));

create function brief_private.bump() returns trigger language plpgsql set search_path='' as $$
begin
 new.revision=old.revision+1;
 new.updated_at=now();
 return new;
end $$;
create trigger revision before update on public.projects for each row execute function brief_private.bump();
create function brief_private.audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and exists(select from auth.users where id=auth.uid()) then
 insert into public.audit_log(action) values(tg_table_name||'.'||tg_op);
 end if;
 return null;
end $$;
do $$
declare t text;
begin
 foreach t in array array['projects','project_members','comments','checks'] loop
 execute format('create trigger changed after insert or update or delete on public.%I for each row execute function brief_private.audit()',t);
 end loop;
end $$;
revoke execute on all functions in schema brief_private from public,anon;
grant execute on all functions in schema brief_private to authenticated;
