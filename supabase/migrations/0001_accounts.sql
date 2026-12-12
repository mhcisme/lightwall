-- idoLED accounts: a private profile and the user's saved signs.
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Safe to run again.
--
-- Times (updated_at, deleted_at, order_updated_at) are milliseconds from the
-- device that made the change. Sync keeps whichever copy is newest.

-- ---------- tables ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  -- ids of the user's saved signs, in the order they arranged them
  sign_order jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sign_order) = 'array' and jsonb_array_length(sign_order) <= 2000),
  order_updated_at bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.signs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 40),
  text text not null check (char_length(text) <= 120),
  style jsonb not null check (jsonb_typeof(style) = 'object' and pg_column_size(style) <= 4000),
  updated_at bigint not null,
  -- set when the sign was deleted (text and style are blanked), so the
  -- deletion reaches the user's other devices
  deleted_at bigint,
  primary key (user_id, id)
);

-- ---------- only the owner can see or change their rows ----------

alter table public.profiles enable row level security;
alter table public.signs enable row level security;

drop policy if exists "read own profile" on public.profiles;
drop policy if exists "create own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "create own profile" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "update own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "read own signs" on public.signs;
drop policy if exists "add own signs" on public.signs;
drop policy if exists "change own signs" on public.signs;
drop policy if exists "remove own signs" on public.signs;
create policy "read own signs" on public.signs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "add own signs" on public.signs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "change own signs" on public.signs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "remove own signs" on public.signs for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Signed-out visitors get nothing; signed-in users get only what the policies allow.
revoke all on public.profiles, public.signs from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.signs to authenticated;

-- ---------- a profile row for every new account ----------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- a ceiling per account, so nobody can fill the database ----------

create or replace function public.limit_signs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.signs where user_id = new.user_id) >= 2000 then
    raise exception 'idoled: too many signs on this account';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_signs on public.signs;
create trigger limit_signs before insert on public.signs
  for each row execute function public.limit_signs();

-- ---------- delete my account (App Store rule 5.1.1(v)) ----------
-- Removes the login, the profile and every sign (the tables cascade).

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Only the app's signed-in users may call delete_my_account; nobody may call the trigger helpers.
revoke execute on function public.handle_new_user(), public.limit_signs(), public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;
