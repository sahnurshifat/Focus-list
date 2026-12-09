-- Run in Supabase SQL Editor
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  description text,
  due_at timestamptz,
  status text not null default 'pending' check (status in ('pending','done')),
  completed_at timestamptz,
  tag text,
  remind_offset int,
  remind_at timestamptz,
  reminded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tasks (user_id, status, due_at);
create index on public.tasks (remind_at) where reminded = false;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.tasks enable row level security;
alter table public.push_subscriptions enable row level security;
create policy "own tasks" on public.tasks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own subs" on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger tasks_touch before update on public.tasks for each row execute function public.touch();

alter publication supabase_realtime add table public.tasks;

-- Run every minute. Replace the two placeholders first.
select cron.schedule('send-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer YOUR-SERVICE-ROLE-KEY')
  );
$$);
