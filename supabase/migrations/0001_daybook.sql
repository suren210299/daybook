-- Daybook schema. Run once in the Supabase SQL editor (or `supabase db push`).
--
-- Privacy and approval are enforced here, in the database, so they hold even if
-- someone skips the app and calls the Supabase API directly:
--   * expenses and settings are visible only to the person who owns them,
--     and only while that person is approved. Admins get no exception.
--   * new accounts start as 'pending'. Only an approved admin can change that.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Tables ---------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null default '',
  full_name   text not null default '' check (char_length(full_name) <= 80),
  role        text not null default 'user'    check (role in ('user', 'admin')),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);

create table public.user_settings (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  currency       text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  monthly_budget numeric(12, 2) check (monthly_budget > 0),
  categories     text[] not null default array[
    'Groceries', 'Eating out', 'Transport', 'Bills', 'Home',
    'Health', 'Shopping', 'Fun', 'Other'
  ] check (cardinality(categories) between 1 and 30)
);

create table public.expenses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  spent_on   date not null,
  amount     numeric(12, 2) not null check (amount > 0),
  category   text not null check (char_length(category) between 1 and 40),
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

create index expenses_user_day on public.expenses (user_id, spent_on);

-- Helpers used by the policies -------------------------------------------------

create function private.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'approved'
  );
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'approved' and role = 'admin'
  );
$$;

-- Every new sign-up gets a pending profile and default settings.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80)
  );
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

create function private.handle_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

revoke all on all functions in schema private from public;
grant execute on function private.is_approved(), private.is_admin() to authenticated;

create trigger daybook_new_user after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger daybook_email_change after update of email on auth.users
  for each row execute function private.handle_email_change();

-- Accounts that already existed before this migration also start as pending.
insert into public.profiles (id, email) select id, coalesce(email, '') from auth.users;
insert into public.user_settings (user_id) select id from auth.users;

-- Row level security -------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.user_settings enable row level security;
alter table public.expenses      enable row level security;

-- Start from nothing, then grant only what the app needs. The column lists matter:
-- nobody can write role, status or user_id through the API.
revoke all on public.profiles, public.user_settings, public.expenses from anon, authenticated;

grant select, update (full_name) on public.profiles to authenticated;
grant select, update (currency, monthly_budget, categories) on public.user_settings to authenticated;
grant select, delete,
      insert (spent_on, amount, category, note),
      update (spent_on, amount, category, note) on public.expenses to authenticated;

create policy "see own profile, admins see all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "rename self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own settings only" on public.user_settings
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()))
  with check (user_id = (select auth.uid()) and (select private.is_approved()));

create policy "own expenses only" on public.expenses
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()))
  with check (user_id = (select auth.uid()) and (select private.is_approved()));

-- Functions the app calls -----------------------------------------------------------

create function public.my_profile() returns setof public.profiles
language sql stable security invoker set search_path = '' as $$
  select * from public.profiles where id = (select auth.uid());
$$;

-- The only way to change someone's status or role.
create function public.admin_update_user(target uuid, new_status text, new_role text)
returns setof public.profiles
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Only an admin can do this.' using errcode = '42501';
  end if;
  -- Stops an admin locking themselves out, so there is always at least one.
  if target = auth.uid() then
    raise exception 'You cannot change your own access.' using errcode = 'P0001';
  end if;
  return query
    update public.profiles
       set status = new_status, role = new_role,
           reviewed_at = now(), reviewed_by = auth.uid()
     where id = target
    returning *;
end;
$$;

revoke all on function public.my_profile(), public.admin_update_user(uuid, text, text)
  from public, anon;
grant execute on function public.my_profile(), public.admin_update_user(uuid, text, text)
  to authenticated;
