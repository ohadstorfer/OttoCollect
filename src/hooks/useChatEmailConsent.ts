import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';

/**
 * Chat→email digest consent (spec §7.1) — stored on the profile, revocable any
 * time. `consent` is null until loaded. `setConsent` saves optimistically and
 * rolls back (returning false) if the update fails.
 */
export function useChatEmailConsent() {
  const { user } = useAuth();
  const [consent, setConsentState] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('chat_email_consent')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (!cancelled) setConsentState(Boolean((data as any)?.chat_email_consent));
      });
    return () => { cancelled = true; };
  }, [user?.id]);

  const setConsent = useCallback(async (next: boolean): Promise<boolean> => {
    if (!user?.id) return false;
    setConsentState(next);
    const { error } = await supabase
      .from('profiles')
      .update({
        chat_email_consent: next,
        chat_email_consent_at: next ? new Date().toISOString() : null,
      } as any)
      .eq('id', user.id);
    if (error) {
      console.error('Error saving chat email consent:', error);
      setConsentState(!next);
      return false;
    }
    return true;
  }, [user?.id]);

  return { consent, setConsent };
}
