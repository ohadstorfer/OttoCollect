// Thin Resend wrapper shared by the email edge functions (spec §10).
// The API key lives in the Supabase secret RESEND_API_KEY; nothing else in the
// functions knows which provider sends the mail.

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export interface SendEmailInput {
  from: string;
  to: string | string[];
  subject: string;
  text: string;
  /** Resend dedupes retries with the same key for 24h. */
  idempotencyKey?: string;
}

export async function sendEmail(input: SendEmailInput): Promise<{ id: string }> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) throw new Error('RESEND_API_KEY is not set');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (input.idempotencyKey) headers['Idempotency-Key'] = input.idempotencyKey;

  const res = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      from: input.from,
      to: Array.isArray(input.to) ? input.to : [input.to],
      subject: input.subject,
      text: input.text,
    }),
  });

  if (!res.ok) {
    throw new Error(`Resend ${res.status}: ${await res.text()}`);
  }
  return await res.json();
}

/**
 * Both email functions run with verify_jwt = false and are called only by pg_cron,
 * which sends the shared secret stored in Vault as `email_cron_secret`.
 */
export function isAuthorizedCronCall(req: Request): boolean {
  const expected = Deno.env.get('CRON_SECRET');
  if (!expected) return false;
  return req.headers.get('x-cron-secret') === expected;
}
