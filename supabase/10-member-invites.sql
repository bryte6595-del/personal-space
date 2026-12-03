-- Personal Space: script 10 - members can invite friends from Settings.
-- Run once in the Supabase SQL Editor. Safe to run again (but see note at the bottom).
-- Only people who ALREADY have an account when you run this get the "Invite a friend" button.

-- 1. New columns on profiles
alter table public.profiles add column if not exists can_invite boolean not null default false;
alter table public.profiles add column if not exists invited_by uuid references public.profiles(id) on delete set null;
alter table public.profiles add column if not exists invited_code text;
alter table public.invite_codes add column if not exists created_by uuid references public.profiles(id) on delete set null;

-- 2. Nobody can give themselves the button or fake who invited them (only you, in the SQL Editor, can).
create or replace function public.protect_invite_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.can_invite := false; new.invited_by := null; new.invited_code := null;
    elsif new.can_invite is distinct from old.can_invite
       or new.invited_by is distinct from old.invited_by
       or new.invited_code is distinct from old.invited_code then
      raise exception 'These fields can only be changed by the site owner.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_invite_columns on public.profiles;
create trigger protect_invite_columns before insert or update on public.profiles for each row execute function public.protect_invite_columns();

-- 3. Sign-up now remembers who invited the new person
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
  insert into public.profiles(id, username, display_name, invited_by, invited_code)
  values(new.id,
    lower(coalesce(nullif(new.raw_user_meta_data->>'username',''), 'member_' || substr(new.id::text,1,8))),
    coalesce(nullif(new.raw_user_meta_data->>'display_name',''), 'New member'),
    case when v_row.code is not null then v_row.created_by end,
    case when v_row.code is not null then v_row.code end)
  on conflict(id) do nothing;
  return new;
end;
$$;

-- 4. The Settings button calls these two functions
create or replace function public.create_my_invite(p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); allowed boolean; open_count int; c text;
begin
  if me is null then raise exception 'Please sign in first.'; end if;
  select can_invite into allowed from public.profiles where id = me;
  if not coalesce(allowed, false) then raise exception 'Your account cannot create invites.'; end if;
  select count(*) into open_count from public.invite_codes
   where created_by = me and uses < max_uses and (expires_at is null or expires_at > now());
  if open_count >= 3 then raise exception 'You already have 3 unused invites. Wait until one is used or expires.'; end if;
  c := public.new_invite_code(nullif(left(btrim(coalesce(p_note, '')), 60), ''), 1, 7);
  update public.invite_codes set created_by = me where code = c;
  return c;
end $$;
revoke all on function public.create_my_invite(text) from public, anon;
grant execute on function public.create_my_invite(text) to authenticated;

create or replace function public.my_invites()
returns table(code text, note text, uses int, max_uses int, expires_at timestamptz, created_at timestamptz, joined_name text)
language sql stable security definer set search_path = public as $$
  select i.code, i.note, i.uses, i.max_uses, i.expires_at, i.created_at,
         (select p.display_name from public.profiles p where p.invited_code = i.code limit 1)
  from public.invite_codes i
  where i.created_by = auth.uid()
  order by i.created_at desc
  limit 20;
$$;
revoke all on function public.my_invites() from public, anon;
grant execute on function public.my_invites() to authenticated;

-- 5. Everyone who has an account right now gets the button (new people who join later do not).
--    Only the FIRST time this script runs: later runs leave the button list alone.
do $$ begin
  if not exists (select 1 from public.app_settings where key = 'member_invites_started') then
    update public.profiles set can_invite = true;
    insert into public.app_settings(key, value) values ('member_invites_started', 'true');
  end if;
end $$;

-- ---- Handy commands for you (run them one at a time when you need them) ----
-- Stop one person inviting:   update public.profiles set can_invite = false where username = 'kofi';
-- Let one person invite:      update public.profiles set can_invite = true  where username = 'kofi';
-- Stop everyone inviting:     update public.profiles set can_invite = false;
-- See who invited whom:       select p.username as member, i.username as invited_by from public.profiles p left join public.profiles i on i.id = p.invited_by order by p.created_at;
