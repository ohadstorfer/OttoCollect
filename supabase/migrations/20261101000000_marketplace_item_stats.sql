-- Marketplace statistics (client remark 8.1 §6).
--
-- marketplace_item_events records item page visits and "View Source" clicks.
-- Nobody reads or writes the table directly: tracking and the admin report both
-- go through the SECURITY DEFINER functions below. The seller's own activity is
-- not recorded, so the numbers reflect buyers only.

CREATE TABLE IF NOT EXISTS public.marketplace_item_events (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  marketplace_item_id UUID NOT NULL REFERENCES public.marketplace_items(id) ON DELETE CASCADE,
  event_type          TEXT NOT NULL CHECK (event_type IN ('view', 'source_click')),
  viewer_id           UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS marketplace_item_events_item_type_idx
  ON public.marketplace_item_events (marketplace_item_id, event_type);

ALTER TABLE public.marketplace_item_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.track_marketplace_item_event(
  item_id_param    UUID,
  event_type_param TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.marketplace_items
    WHERE id = item_id_param AND seller_id = v_caller
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.marketplace_item_events (marketplace_item_id, event_type, viewer_id)
  VALUES (item_id_param, event_type_param, v_caller);
END;
$$;

GRANT EXECUTE ON FUNCTION public.track_marketplace_item_event(UUID, TEXT) TO anon, authenticated;

-- Per-item numbers for the admin statistics page. Super admins only.
CREATE OR REPLACE FUNCTION public.get_marketplace_item_stats()
RETURNS TABLE (
  marketplace_item_id UUID,
  reference_code      TEXT,
  seller_username     TEXT,
  total_views         BIGINT,
  source_clicks       BIGINT,
  chat_messages       BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    mi.id,
    mi.reference_code::TEXT,
    p.username::TEXT,
    COUNT(e.id) FILTER (WHERE e.event_type = 'view'),
    COUNT(e.id) FILTER (WHERE e.event_type = 'source_click'),
    (SELECT COUNT(*) FROM public.messages m WHERE m.reference_item_id::TEXT = mi.id::TEXT)
  FROM public.marketplace_items mi
  LEFT JOIN public.profiles p ON p.id = mi.seller_id
  LEFT JOIN public.marketplace_item_events e ON e.marketplace_item_id = mi.id
  GROUP BY mi.id, mi.reference_code, p.username
  ORDER BY 4 DESC, 6 DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_marketplace_item_stats() TO authenticated;

-- How many members opted in to the daily chat digest. Super admins only.
CREATE OR REPLACE FUNCTION public.get_chat_digest_consent_stats()
RETURNS TABLE (total_members BIGINT, consented_members BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT COUNT(*), COUNT(*) FILTER (WHERE chat_email_consent)
  FROM public.profiles;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_chat_digest_consent_stats() TO authenticated;
