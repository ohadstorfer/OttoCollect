// Daily pending-URLs email to the admins (spec §6.1). Called by pg_cron at 06:05 UTC.
// Sends only when at least one website is waiting for approval.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { isAuthorizedCronCall, sendEmail } from '../_shared/email.ts';

const FROM = 'OttoCollect <noreply@ottocollect.com>';
const TO = 'info@ottocollect.com';

Deno.serve(async (req) => {
  if (!isAuthorizedCronCall(req)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } }
  );

  const { data, error } = await supabase
    .from('pending_domain_requests')
    .select('domain, created_at')
    .order('created_at', { ascending: true });
  if (error) return json({ error: error.message }, 500);

  const domains = new Set((data ?? []).map((r) => r.domain));
  if (domains.size === 0) return json({ pending: 0, sent: false });

  const oldest = new Date(data![0].created_at).toISOString().slice(0, 10);
  const n = domains.size;
  const today = new Date().toISOString().slice(0, 10);

  await sendEmail({
    from: FROM,
    to: TO,
    subject: `${n} website${n === 1 ? '' : 's'} waiting for approval`,
    text: [
      `${n} website(s) are waiting for approval — oldest request: ${oldest}.`,
      '',
      `Domains: ${[...domains].join(', ')}`,
      '',
      'Review them in Admin → URLs: https://ottocollect.com/admin',
    ].join('\n'),
    idempotencyKey: `pending-urls/${today}`,
  });

  return json({ pending: n, sent: true });
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
