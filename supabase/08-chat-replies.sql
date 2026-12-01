-- Lets a chat message quote another one ("reply"). Safe to run more than once.
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
alter table public.group_messages add column if not exists reply_to uuid references public.group_messages(id) on delete set null;
