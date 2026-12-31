-- One immutable question/answer pair per exchange. A null member is the
-- project's client approver. The authenticated API cannot create bot answers.
create table public.chat_messages(
 id bigint generated always as identity primary key,
 project_id uuid not null references public.projects(id) on delete cascade,
 member_id uuid references auth.users(id) on delete cascade,
 prompt text not null check(length(trim(prompt)) between 1 and 600),
 answer jsonb not null check(jsonb_typeof(answer)='object'),
 language text not null check(language in ('English','Hinglish','Hindi','Bengali','Gujarati','Tamil','Telugu','Japanese')),
 created_at timestamptz not null default now()
);
create index chat_scope on public.chat_messages(project_id,member_id,id desc);
alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from public,anon,authenticated,service_role;
grant select on public.chat_messages to authenticated;
grant select,insert on public.chat_messages to service_role;
grant usage on sequence public.chat_messages_id_seq to service_role;
create policy my_project_history on public.chat_messages for select to authenticated
 using (member_id=auth.uid() and exists(select 1 from public.projects p where p.id=project_id));
notify pgrst,'reload schema';
