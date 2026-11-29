-- Personal Space v4, script 1 of 2: invite-only sign-up + editing posts.
-- Run once in the Supabase SQL Editor. Safe to run again.

-- ---------------------------------------------------------------
-- 1. Invite-only sign-up
-- ---------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value text not null
);
insert into public.app_settings(key, value) values ('invite_only', 'true')
on conflict (key) do nothing;

create table if not exists public.invite_codes (
  code text primary key,
  note text,
  max_uses int not null default 1 check (max_uses > 0),
  uses int not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- Nobody can read or change these from the website. Only you, in the SQL Editor.
alter table public.app_settings enable row level security;
alter table public.invite_codes enable row level security;
revoke all on public.app_settings from anon, authenticated;
revoke all on public.invite_codes from anon, authenticated;

-- Make a new invite code. Run:  select public.new_invite_code('for Kofi');
-- Optional second/third arguments: how many people can use it, days until it expires.
create or replace function public.new_invite_code(p_note text default null, p_max_uses int default 1, p_days int default null)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.invite_codes(code, note, max_uses, expires_at)
  values (c, p_note, p_max_uses, case when p_days is null then null else now() + make_interval(days => p_days) end);
  return c;
end;
$$;
revoke all on function public.new_invite_code(text, int, int) from public, anon, authenticated;

create or replace function public.invite_only_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true' from public.app_settings where key = 'invite_only'), true);
$$;

-- Lets the sign-up form say "that code is not valid" before creating anything.
create or replace function public.check_signup(p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.invite_only_enabled()
    or exists (
      select 1 from public.invite_codes
      where code = upper(trim(coalesce(p_code, '')))
        and uses < max_uses
        and (expires_at is null or expires_at > now())
    );
$$;
revoke all on function public.invite_only_enabled() from public, anon, authenticated;
revoke all on function public.check_signup(text) from public;
grant execute on function public.check_signup(text) to anon, authenticated;

-- The real enforcement: new accounts are only created with a valid code.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code', '')));
  v_row public.invite_codes%rowtype;
begin
  if public.invite_only_enabled() then
    select * into v_row from public.invite_codes where code = v_code for update;
    if not found or v_row.uses >= v_row.max_uses or (v_row.expires_at is not null and v_row.expires_at <= now()) then
      raise exception 'A valid invite code is required to sign up.';
    end if;
    update public.invite_codes set uses = uses + 1 where code = v_code;
  end if;
  insert into public.profiles(id, username, display_name)
  values(new.id,
    lower(coalesce(nullif(new.raw_user_meta_data->>'username',''), 'member_' || substr(new.id::text,1,8))),
    coalesce(nullif(new.raw_user_meta_data->>'display_name',''), 'New member'))
  on conflict(id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------------
-- 2. Editing posts: owners may change only the text and visibility
-- ---------------------------------------------------------------
revoke update on public.posts from authenticated;
grant update (body, visibility, updated_at) on public.posts to authenticated;

create or replace function public.touch_post_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists posts_touch_updated_at on public.posts;
create trigger posts_touch_updated_at before update on public.posts
for each row execute procedure public.touch_post_updated_at();
