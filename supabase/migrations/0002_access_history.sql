-- Full history of access changes. Run once, after 0001_daybook.sql.
--
-- Written by a trigger, so it also records changes made straight in the database.
-- Nobody can add, edit or delete entries through the app or the Supabase API.

create table public.access_changes (
  id               bigint generated always as identity primary key,
  changed_at       timestamptz not null default now(),
  -- Emails are copied, with no foreign keys, so entries outlive deleted accounts.
  user_id          uuid not null,
  user_email       text not null,
  changed_by       uuid,            -- empty when changed directly in the database
  changed_by_email text,
  old_status       text,            -- empty when it was not recorded at the time
  new_status       text not null,
  old_role         text,
  new_role         text not null
);

create function private.log_access_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.access_changes
    (user_id, user_email, changed_by, changed_by_email, old_status, new_status, old_role, new_role)
  values
    (new.id, new.email, auth.uid(),
     (select email from public.profiles where id = auth.uid()),
     old.status, new.status, old.role, new.role);
  return new;
end;
$$;
revoke all on function private.log_access_change() from public;

create trigger daybook_log_access after update on public.profiles
  for each row
  when (old.status is distinct from new.status or old.role is distinct from new.role)
  execute function private.log_access_change();

-- Changes made before this history existed: only the latest one per person is known.
insert into public.access_changes
  (changed_at, user_id, user_email, changed_by, changed_by_email, new_status, new_role)
select p.reviewed_at, p.id, p.email, p.reviewed_by, a.email, p.status, p.role
from public.profiles p left join public.profiles a on a.id = p.reviewed_by
where p.reviewed_at is not null
order by p.reviewed_at;

alter table public.access_changes enable row level security;
revoke all on public.access_changes from anon, authenticated;
grant select on public.access_changes to authenticated;
create policy "admins read history" on public.access_changes
  for select to authenticated using ((select private.is_admin()));
