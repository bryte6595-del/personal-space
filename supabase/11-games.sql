-- Personal Space: script 11 - games (scores and friends leaderboards).
-- Run once in the Supabase SQL Editor. Safe to run again. It only ADDS things; nothing existing is changed.

-- 1. The list of games and the sanity limits for scores
create table if not exists public.game_rules (
  game text primary key,
  title text not null,
  higher_is_better boolean not null default true,
  min_score int not null default 0,
  max_score int not null
);
alter table public.game_rules enable row level security;
revoke all on table public.game_rules from anon, authenticated;
insert into public.game_rules(game, title, higher_is_better, min_score, max_score) values
  ('snake',    'Snake',        true,  0,   2000),
  ('memory',   'Memory Match', false, 4,   999),
  ('g2048',    '2048',         true,  0,   1000000),
  ('sokoban',  'Sokoban',      true,  0,   100),
  ('shooter',  'Space Shooter',true,  0,   1000000),
  ('oware',    'Oware',        true,  0,   1000)
on conflict (game) do update set title = excluded.title, higher_is_better = excluded.higher_is_better, min_score = excluded.min_score, max_score = excluded.max_score;

-- 2. Each person's best score per game (the website talks to it only through the functions below)
create table if not exists public.game_scores (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game text not null references public.game_rules(game) on delete cascade,
  score int not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, game)
);
alter table public.game_scores enable row level security;
revoke all on table public.game_scores from anon, authenticated;

-- 3. Save a score (only kept if it beats your old best). Returns your best.
create or replace function public.submit_game_score(p_game text, p_score int)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.game_rules%rowtype; old int; best int;
begin
  if me is null then raise exception 'Please sign in first.'; end if;
  select * into r from public.game_rules where game = p_game;
  if not found then raise exception 'Unknown game.'; end if;
  if p_score is null or p_score < r.min_score or p_score > r.max_score then raise exception 'That score is not possible.'; end if;
  select score into old from public.game_scores where user_id = me and game = p_game;
  if old is null then
    insert into public.game_scores(user_id, game, score) values (me, p_game, p_score);
    return p_score;
  end if;
  best := case when r.higher_is_better then greatest(old, p_score) else least(old, p_score) end;
  if best <> old then update public.game_scores set score = best, updated_at = now() where user_id = me and game = p_game; end if;
  return best;
end $$;
revoke all on function public.submit_game_score(text, int) from public, anon;
grant execute on function public.submit_game_score(text, int) to authenticated;

-- 4. Your own bests
create or replace function public.my_game_scores()
returns table(game text, score int) language sql stable security definer set search_path = public as $$
  select game, score from public.game_scores where user_id = auth.uid();
$$;
revoke all on function public.my_game_scores() from public, anon;
grant execute on function public.my_game_scores() to authenticated;

-- 5. Leaderboard: you and your accepted friends (nobody you blocked or who blocked you)
create or replace function public.game_leaderboard(p_game text)
returns table(user_id uuid, username text, display_name text, avatar_url text, score int, is_me boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_url, s.score, p.id = auth.uid()
  from public.game_scores s
  join public.profiles p on p.id = s.user_id
  join public.game_rules r on r.game = s.game
  where s.game = p_game and auth.uid() is not null
    and (p.id = auth.uid() or (public.is_friend(auth.uid(), p.id)
         and not exists (select 1 from public.blocks b where (b.blocker_id = auth.uid() and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = auth.uid()))))
  order by case when r.higher_is_better then -s.score else s.score end, s.updated_at
  limit 20;
$$;
revoke all on function public.game_leaderboard(text) from public, anon;
grant execute on function public.game_leaderboard(text) to authenticated;
