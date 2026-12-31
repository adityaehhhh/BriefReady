alter table public.projects drop constraint projects_stage_check;
alter table public.projects add constraint projects_stage_check check(stage in ('Draft','Sent','Replied','Ready to approve','Payment pending','Approved','Change requested'));
create table public.payments(
 order_id text primary key,project_id uuid not null references public.projects on delete cascade,
 payment_id text unique, amount integer not null check(amount>0), currency text not null
);
alter table public.payments enable row level security;
revoke all on public.payments from public,authenticated,anon;
grant select on public.payments to service_role;
create function brief_private.index_orders() returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb;
begin
 for p in select value from jsonb_array_elements(new.state->'payments') loop
 insert into public.payments values(p->>'order',new.project_id,p->>'captured',(p->'terms'->>'units')::int,p->'terms'->>'currency')
 on conflict(order_id) do update set payment_id=excluded.payment_id where public.payments.project_id=excluded.project_id;
 if not found then raise exception 'Duplicate order'; end if;
 end loop;
 return new;
end $$;
revoke execute on function brief_private.index_orders() from public,authenticated,anon;
create trigger index_orders after insert or update of state on public.client_links for each row execute function brief_private.index_orders();
notify pgrst,'reload schema';
