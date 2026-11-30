-- Personal Space v5: the new colour choices (rust, sage, cobalt, plum, mustard).
-- Run once in the Supabase SQL Editor. Safe to run again.
-- Anyone who had picked an old colour is moved to the closest new one.

alter table public.profiles drop constraint if exists profiles_ui_accent_check;

update public.profiles set ui_accent = case ui_accent
  when 'teal' then 'sage'
  when 'green' then 'sage'
  when 'blue' then 'cobalt'
  when 'purple' then 'plum'
  when 'warm' then 'rust'
  when 'rose' then 'plum'
  else ui_accent end
where ui_accent in ('teal','green','blue','purple','warm','rose');

alter table public.profiles add constraint profiles_ui_accent_check
  check (ui_accent is null or ui_accent in ('rust','sage','cobalt','plum','mustard'));
