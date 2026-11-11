-- Daily email jobs (spec §6.1 + §7, §10).
--   chat-daily-digest   06:00 UTC → send-chat-digest    (digest to consenting users)
--   pending-urls-digest 06:05 UTC → notify-pending-urls (count to info@ottocollect.com)
--
-- Both functions run with verify_jwt = false and only accept requests that carry
-- the shared secret. The secret is read from Vault at call time, so no key is
-- committed here. One-time setup (SQL editor), with the same value as the
-- CRON_SECRET edge-function secret:
--   select vault.create_secret('<value>', 'email_cron_secret');

select cron.unschedule(jobname)
  from cron.job
 where jobname in ('chat-daily-digest', 'pending-urls-digest');

select cron.schedule(
  'chat-daily-digest',
  '0 6 * * *',
  $$
  select net.http_post(
    url := 'https://psnzolounfwgvkupepxb.supabase.co/functions/v1/send-chat-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) as request_id;
  $$
);

select cron.schedule(
  'pending-urls-digest',
  '5 6 * * *',
  $$
  select net.http_post(
    url := 'https://psnzolounfwgvkupepxb.supabase.co/functions/v1/notify-pending-urls',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);
