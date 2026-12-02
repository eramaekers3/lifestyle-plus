-- lifestyle+ notifications. Safe to run more than once.
-- Run it in Supabase: Dashboard → SQL Editor → New query → paste → Run.

-- Phones that turned notifications on. One row per device.
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh      text not null,
  auth        text not null,
  tz          text not null default 'America/Chicago',
  user_agent  text,
  updated_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "Own push subscriptions" on public.push_subscriptions;
create policy "Own push subscriptions" on public.push_subscriptions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Which notifications were already sent, so each one goes out once. Server only.
create table if not exists public.push_log (
  user_id  uuid not null references auth.users on delete cascade,
  key      text not null,
  sent_at  timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.push_log enable row level security;

-- Every minute, ask the app to send whatever is due. The app address and the cron secret live in
-- Supabase's vault (not pasted into this file), so re-running this script can't break the job.
-- One-time, if they aren't there yet (use the same secret as CRON_SECRET in Vercel):
--   select vault.create_secret('https://lifestyle-plus.vercel.app', 'lifestyle_app_url');
--   select vault.create_secret('<your CRON_SECRET>', 'lifestyle_cron_secret');
-- To change the secret later: select vault.update_secret(id, '<new>') using the id from vault.secrets.
create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.schedule(
  'lifestyle-push-tick',
  '* * * * *',
  $cron$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'lifestyle_app_url') || '/api/push-tick',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lifestyle_cron_secret'),
        'Content-Type', 'application/json'),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    );
  $cron$
);

-- Added Nov 2026: fit+ and shoot+ send notifications too and share this table, so each phone's
-- row says which app it's for. Existing rows are lifestyle+'s.
alter table public.push_subscriptions add column if not exists app text not null default 'lifestyle';
create index if not exists push_subscriptions_app_user on public.push_subscriptions (app, user_id);
