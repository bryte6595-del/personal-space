-- Personal Space: script 09 - push notifications (alerts when the site is closed).
-- Run once in the Supabase SQL Editor. Safe to run again.
-- BEFORE running: replace PASTE_SECRET_HERE (near the bottom) with the secret Claude gave you.

-- 1. Where each phone/computer that wants alerts is remembered
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "Own push devices visible" on public.push_subscriptions;
create policy "Own push devices visible" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists "Own push devices removable" on public.push_subscriptions;
create policy "Own push devices removable" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on table public.push_subscriptions from anon, authenticated;
grant select, delete on table public.push_subscriptions to authenticated;

-- 2. Saving a device goes through one safe function (it also moves a device from a previous account)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_endpoint is null or p_p256dh is null or p_auth is null or char_length(p_endpoint) > 1000 then raise exception 'Invalid subscription'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, user_agent) values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_agent, 200));
end $$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- 3. Private settings (nobody can read these from the website)
create table if not exists public.push_config (key text primary key, value text not null);
alter table public.push_config enable row level security;
revoke all on table public.push_config from anon, authenticated;
insert into public.push_config(key, value) values
  ('function_url', 'https://uzffntehtfwhevegovxq.supabase.co/functions/v1/send-push'),
  ('secret', 'PASTE_SECRET_HERE')
on conflict (key) do update set value = excluded.value where public.push_config.value = 'PASTE_SECRET_HERE';

-- 4. Tell the server function when something new happens.
--    If anything goes wrong here, sending a message is NEVER blocked.
do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net could not be enabled: %', sqlerrm; end $$;

create or replace function public.notify_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare u text; s text;
begin
  begin
    if tg_table_name = 'friendships' then
      if (to_jsonb(new)->>'status') is distinct from 'pending' then return new; end if;
    end if;
    select value into u from public.push_config where key = 'function_url';
    select value into s from public.push_config where key = 'secret';
    if u is null or s is null or s = 'PASTE_SECRET_HERE' then return new; end if;
    perform net.http_post(url := u, body := jsonb_build_object('table', tg_table_name, 'record', to_jsonb(new)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', s), timeout_milliseconds := 5000);
  exception when others then
    null;
  end;
  return new;
end $$;

drop trigger if exists push_on_message on public.messages;
create trigger push_on_message after insert on public.messages for each row execute function public.notify_push();
drop trigger if exists push_on_group_message on public.group_messages;
create trigger push_on_group_message after insert on public.group_messages for each row execute function public.notify_push();
drop trigger if exists push_on_friendship on public.friendships;
create trigger push_on_friendship after insert on public.friendships for each row execute function public.notify_push();
