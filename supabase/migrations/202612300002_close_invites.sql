-- Invitations cannot be accepted on a locked project. Remove only pending rows.
create function brief_private.cancel_invitations() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.project_members where project_id=new.id and member_id is null;
 return null;
end $$;
revoke execute on function brief_private.cancel_invitations() from public,anon,authenticated;
create trigger cancel_invitations after update on public.projects
for each row when(new.status='Closed') execute function brief_private.cancel_invitations();
