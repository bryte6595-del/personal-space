-- Personal Space v4, script 2 of 2: group chats.
-- Run once in the Supabase SQL Editor (after 04). Safe to run again.

create table if not exists public.group_chats (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.group_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members(user_id);

create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.group_chats(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '',
  media_path text,
  media_type text,
  media_name text,
  media_size bigint,
  created_at timestamptz not null default now(),
  check (char_length(body) between 0 and 5000 and (char_length(body) > 0 or media_path is not null))
);
create index if not exists group_messages_group_idx on public.group_messages(group_id, created_at desc);

-- Helpers (security definer so the policies below never loop on themselves).
create or replace function public.is_group_member(g uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members m where m.group_id = g and m.user_id = auth.uid());
$$;
create or replace function public.shares_group(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members a join public.group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;
revoke all on function public.is_group_member(uuid) from public, anon;
revoke all on function public.shares_group(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.shares_group(uuid) to authenticated;

alter table public.group_chats enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;

revoke all on public.group_chats, public.group_members, public.group_messages from anon, authenticated;
grant select on public.group_chats to authenticated;
grant update (name) on public.group_chats to authenticated;
grant select on public.group_members to authenticated;
grant update (last_read_at) on public.group_members to authenticated;
grant select, insert, delete on public.group_messages to authenticated;

-- Groups: members can see them; only the owner can rename. Creating, adding, removing
-- and leaving go through the functions below, which check friendships and blocks.
drop policy if exists "Members read groups" on public.group_chats;
create policy "Members read groups" on public.group_chats for select to authenticated
using (public.is_group_member(id));
drop policy if exists "Owner renames group" on public.group_chats;
create policy "Owner renames group" on public.group_chats for update to authenticated
using (exists (select 1 from public.group_members m where m.group_id = id and m.user_id = auth.uid() and m.role = 'owner'))
with check (exists (select 1 from public.group_members m where m.group_id = id and m.user_id = auth.uid() and m.role = 'owner'));

drop policy if exists "Members read member list" on public.group_members;
create policy "Members read member list" on public.group_members for select to authenticated
using (public.is_group_member(group_id));
drop policy if exists "Members update own read marker" on public.group_members;
create policy "Members update own read marker" on public.group_members for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Members read group messages" on public.group_messages;
create policy "Members read group messages" on public.group_messages for select to authenticated
using (public.is_group_member(group_id));
drop policy if exists "Members send group messages" on public.group_messages;
create policy "Members send group messages" on public.group_messages for insert to authenticated
with check (sender_id = auth.uid() and public.is_group_member(group_id));
drop policy if exists "Senders delete own group messages" on public.group_messages;
create policy "Senders delete own group messages" on public.group_messages for delete to authenticated
using (sender_id = auth.uid());

-- People who share a group can see each other's names, even if not friends
-- (unless that person has blocked you).
drop policy if exists "Profiles visible to group-mates" on public.profiles;
create policy "Profiles visible to group-mates" on public.profiles for select to authenticated
using (public.shares_group(id) and not public.blocked_by(id));

-- Group chat pictures follow the group: members can view them.
drop policy if exists "Group members view group images" on storage.objects;
create policy "Group members view group images" on storage.objects for select to authenticated
using (
  bucket_id = 'message-media'
  and exists (
    select 1 from public.group_messages gm
    where gm.media_path = storage.objects.name and public.is_group_member(gm.group_id)
  )
);

-- Create a group. Members must all be your friends and not blocked either way.
create or replace function public.create_group(p_name text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid uuid;
  u uuid;
  members uuid[];
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Give the group a name (1–60 characters).';
  end if;
  select coalesce(array_agg(distinct x), '{}') into members from unnest(coalesce(p_members, '{}')) x where x <> me;
  if coalesce(array_length(members, 1), 0) < 1 then raise exception 'Pick at least one friend.'; end if;
  if array_length(members, 1) > 29 then raise exception 'A group can have at most 30 people.'; end if;
  foreach u in array members loop
    if not public.is_friend(me, u) or public.is_blocked(me, u) then
      raise exception 'You can only add friends you have not blocked.';
    end if;
  end loop;
  insert into public.group_chats(name, created_by) values (btrim(p_name), me) returning id into gid;
  insert into public.group_members(group_id, user_id, role) values (gid, me, 'owner');
  insert into public.group_members(group_id, user_id) select gid, x from unnest(members) x;
  return gid;
end;
$$;

-- Any member can add their own friends (up to 30 people in total).
create or replace function public.add_group_members(p_group uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  u uuid;
  members uuid[];
begin
  if me is null or not public.is_group_member(p_group) then raise exception 'You are not in this group.'; end if;
  select coalesce(array_agg(distinct x), '{}') into members from unnest(coalesce(p_members, '{}')) x
    where x <> me and not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = x);
  if coalesce(array_length(members, 1), 0) = 0 then return; end if;
  if (select count(*) from public.group_members where group_id = p_group) + array_length(members, 1) > 30 then
    raise exception 'A group can have at most 30 people.';
  end if;
  foreach u in array members loop
    if not public.is_friend(me, u) or public.is_blocked(me, u) then
      raise exception 'You can only add friends you have not blocked.';
    end if;
  end loop;
  insert into public.group_members(group_id, user_id) select p_group, x from unnest(members) x;
end;
$$;

-- Leave a group. If you were the owner, the longest-standing member takes over.
-- If you were the last one, the group is deleted.
create or replace function public.leave_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.group_members where group_id = p_group and user_id = me) then
    raise exception 'You are not in this group.';
  end if;
  delete from public.group_members where group_id = p_group and user_id = me;
  if not exists (select 1 from public.group_members where group_id = p_group) then
    delete from public.group_chats where id = p_group;
  elsif not exists (select 1 from public.group_members where group_id = p_group and role = 'owner') then
    update public.group_members set role = 'owner'
    where (group_id, user_id) = (select group_id, user_id from public.group_members where group_id = p_group order by joined_at, user_id limit 1);
  end if;
end;
$$;

-- The owner can remove someone else.
create or replace function public.remove_group_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the group owner can remove people.';
  end if;
  if p_user = auth.uid() then raise exception 'Use Leave group instead.'; end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
end;
$$;

revoke all on function public.create_group(text, uuid[]) from public, anon;
revoke all on function public.add_group_members(uuid, uuid[]) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.remove_group_member(uuid, uuid) from public, anon;
grant execute on function public.create_group(text, uuid[]) to authenticated;
grant execute on function public.add_group_members(uuid, uuid[]) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;

-- Live updates.
do $$ begin
  alter publication supabase_realtime add table public.group_messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.group_members;
exception when duplicate_object then null; when undefined_object then null; end $$;
