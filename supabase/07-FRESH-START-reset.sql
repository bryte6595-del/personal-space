-- Personal Space: FRESH START.
-- ------------------------------------------------------------------
-- WARNING: this DELETES, for everyone, ALL posts, comments, likes, post images,
-- chat messages, group chats, photo-library items, projects, movies,
-- recommendations and reports. It CANNOT be undone.
--
-- KEPT: every account (login), every profile (name, bio, username),
-- profile pictures and banners, friendships, follows, blocks and invite codes.
--
-- HOW TO RUN (only when you really want a fresh start):
--   1. Change  'NO'  to  'YES'  on the line marked  <<< CHANGE THIS.
--   2. Paste the whole file into the Supabase SQL Editor and press Run.
--   3. Then empty two storage buckets by hand (SQL cannot do this safely):
--      Supabase dashboard > Storage > user-media    > select all > Delete
--      Supabase dashboard > Storage > message-media > select all > Delete
--      Do NOT touch the profile-media bucket: it holds profile pictures and banners.
-- ------------------------------------------------------------------

do $$
declare
  confirm_reset text := 'NO';   -- <<< CHANGE THIS to 'YES' to allow the reset
begin
  if confirm_reset <> 'YES' then
    raise exception 'Nothing was deleted. To run the reset, change ''NO'' to ''YES'' near the top of this script.';
  end if;

  -- Posts and everything attached to them.
  truncate table
    public.post_comment_likes,
    public.post_comments,
    public.post_likes,
    public.post_media,
    public.posts,
    -- Private chats and group chats.
    public.messages,
    public.group_messages,
    public.group_members,
    public.group_chats,
    -- Photo library, projects, movies, recommendations, reports.
    public.media_items,
    public.projects,
    public.movies,
    public.recommendations,
    public.reports
  -- CASCADE also empties any extra table that hangs off these (for example message_hidden),
  -- and never touches profiles or accounts.
  cascade;
end $$;

-- OPTIONAL: also forget who is friends with whom, who follows whom and who is blocked.
-- Remove the two dashes at the start of the next three lines if you want that too.
-- truncate table public.friendships;
-- truncate table public.follows;
-- truncate table public.blocks;

-- Handy check afterwards (should all show 0 except the accounts and profiles):
select
  (select count(*) from public.profiles)   as profiles_kept,
  (select count(*) from public.posts)      as posts_left,
  (select count(*) from public.messages)   as messages_left,
  (select count(*) from public.media_items) as photos_left;
