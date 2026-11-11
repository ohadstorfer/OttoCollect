// Daily chat→email digest (spec §7). Called by pg_cron at 06:00 UTC.
// For every user with profiles.chat_email_consent = true, emails the messages they
// received since their last digest (fallback: last 24h) and records a
// chat_digest_runs row — only after Resend accepted the email, so a failed send is
// retried with the same window on the next run instead of being skipped.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { buildChatDigest, type DigestMessage } from '../_shared/chatDigest.ts';
import { isAuthorizedCronCall, sendEmail } from '../_shared/email.ts';

const FROM = 'OttoCollect <Chat@ottocollect.com>';
const FALLBACK_WINDOW_MS = 24 * 60 * 60 * 1000;

interface BanknoteRef {
  country: string | null;
  face_value: string | null;
  gregorian_year: string | null;
  islamic_year: string | null;
}

function describeBanknote(b: BanknoteRef | null): string | null {
  if (!b) return null;
  const year = b.gregorian_year || b.islamic_year || '';
  return `${b.country ?? ''} ${b.face_value ?? ''} (${year})`.trim();
}

Deno.serve(async (req) => {
  if (!isAuthorizedCronCall(req)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } }
  );

  // Optional body { userId } limits the run to one user (manual testing).
  let onlyUserId: string | null = null;
  try {
    const body = await req.json();
    onlyUserId = typeof body?.userId === 'string' ? body.userId : null;
  } catch {
    // empty body from cron
  }

  const now = new Date();
  const nowIso = now.toISOString();

  let usersQuery = supabase
    .from('profiles')
    .select('id, username, email')
    .eq('chat_email_consent', true)
    .not('email', 'is', null);
  if (onlyUserId) usersQuery = usersQuery.eq('id', onlyUserId);
  const { data: users, error: usersError } = await usersQuery;
  if (usersError) return json({ error: usersError.message }, 500);

  const results = { consenting: users?.length ?? 0, sent: 0, skipped: 0, failed: [] as string[] };

  for (const user of users ?? []) {
    try {
      const { data: lastRun } = await supabase
        .from('chat_digest_runs')
        .select('covered_to')
        .eq('user_id', user.id)
        .order('covered_to', { ascending: false })
        .limit(1)
        .maybeSingle();

      const from = lastRun?.covered_to ?? new Date(now.getTime() - FALLBACK_WINDOW_MS).toISOString();

      const { data: messages, error: msgError } = await supabase
        .from('messages')
        .select('content, created_at, reference_item_id, sender_id')
        .eq('receiver_id', user.id)
        .gt('created_at', from)
        .lte('created_at', nowIso)
        .order('created_at', { ascending: true });
      if (msgError) throw msgError;
      if (!messages || messages.length === 0) {
        results.skipped++;
        continue;
      }

      // messages has no FK to profiles, so sender names are a second lookup.
      const senderIds = [...new Set(messages.map((m) => m.sender_id))];
      const { data: senders, error: sendersError } = await supabase
        .from('profiles')
        .select('id, username')
        .in('id', senderIds);
      if (sendersError) throw sendersError;
      const usernames = new Map((senders ?? []).map((s) => [s.id, s.username as string | null]));

      const itemIds = [...new Set(messages.map((m) => m.reference_item_id).filter(Boolean))] as string[];
      const descriptions = new Map<string, string | null>();
      if (itemIds.length > 0) {
        const { data: items, error: itemsError } = await supabase
          .from('marketplace_items')
          .select(
            'id, collection_items(is_unlisted_banknote, detailed_banknotes:banknote_id(country, face_value, gregorian_year, islamic_year), unlisted_banknotes:unlisted_banknotes_id(country, face_value, gregorian_year, islamic_year))'
          )
          .in('id', itemIds);
        if (itemsError) throw itemsError;
        for (const item of items ?? []) {
          // deno-lint-ignore no-explicit-any
          const ci = (item as any).collection_items;
          const banknote = ci?.is_unlisted_banknote ? ci?.unlisted_banknotes : ci?.detailed_banknotes;
          descriptions.set(item.id, describeBanknote(banknote ?? null));
        }
      }

      const digestMessages: DigestMessage[] = messages.map((m) => ({
        senderUsername: usernames.get(m.sender_id) ?? 'An OttoCollect member',
        content: m.content,
        referenceItemId: m.reference_item_id,
        itemDescription: m.reference_item_id ? descriptions.get(m.reference_item_id) ?? null : null,
        createdAt: m.created_at,
      }));

      const digest = buildChatDigest(user.username ?? 'collector', digestMessages);
      if (!digest) {
        results.skipped++;
        continue;
      }

      await sendEmail({
        from: FROM,
        to: user.email!,
        subject: digest.subject,
        text: digest.text,
        idempotencyKey: `chat-digest/${user.id}/${from}`,
      });

      const { error: runError } = await supabase.from('chat_digest_runs').insert({
        user_id: user.id,
        covered_from: from,
        covered_to: nowIso,
        message_count: messages.length,
      });
      if (runError) throw runError;
      results.sent++;
    } catch (err) {
      console.error(`chat digest failed for ${user.id}:`, err);
      results.failed.push(user.id);
    }
  }

  return json(results, results.failed.length > 0 ? 207 : 200);
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
