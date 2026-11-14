-- Marketplace admin controls (client remarks 8.2 §1-2).
--
-- §1  The admin statistics table needs to be searchable by the item's name and
--     reference number, so get_marketplace_item_stats now also returns the item
--     name, country, listing type and state.
-- §2  Super admins can remove any listing (the banknote goes back to the
--     seller's collection, not for sale) or move it to the archive. Rows belong
--     to other users and the UPDATE/DELETE policies are seller-only, so both go
--     through SECURITY DEFINER functions that check is_super_admin().

DROP FUNCTION IF EXISTS public.get_marketplace_item_stats();

CREATE FUNCTION public.get_marketplace_item_stats()
RETURNS TABLE (
  marketplace_item_id UUID,
  reference_code      TEXT,
  seller_username     TEXT,
  item_name           TEXT,
  country             TEXT,
  listing_type        TEXT,
  status              TEXT,
  is_archived         BOOLEAN,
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
    NULLIF(TRIM(CONCAT_WS(' ',
      COALESCE(db.face_value, ub.face_value),
      '(' || COALESCE(db.extended_pick_number, ub.extended_pick_number) || ')'
    )), '')::TEXT,
    COALESCE(db.country, ub.country)::TEXT,
    COALESCE(mi.listing_type, 'sale')::TEXT,
    mi.status::TEXT,
    (mi.archived_at IS NOT NULL),
    COUNT(e.id) FILTER (WHERE e.event_type = 'view'),
    COUNT(e.id) FILTER (WHERE e.event_type = 'source_click'),
    (SELECT COUNT(*) FROM public.messages m WHERE m.reference_item_id::TEXT = mi.id::TEXT)
  FROM public.marketplace_items mi
  LEFT JOIN public.profiles p ON p.id = mi.seller_id
  LEFT JOIN public.collection_items ci ON ci.id = mi.collection_item_id
  LEFT JOIN public.detailed_banknotes db ON db.id = ci.banknote_id
  LEFT JOIN public.unlisted_banknotes ub ON ub.id = ci.unlisted_banknotes_id
  LEFT JOIN public.marketplace_item_events e ON e.marketplace_item_id = mi.id
  GROUP BY mi.id, mi.reference_code, p.username, db.face_value, db.extended_pick_number,
           db.country, ub.face_value, ub.extended_pick_number, ub.country,
           mi.listing_type, mi.status, mi.archived_at
  ORDER BY 9 DESC, 11 DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_marketplace_item_stats() TO authenticated;

-- §2: remove a listing; the banknote returns to the seller's collection.
CREATE OR REPLACE FUNCTION public.admin_remove_marketplace_item(p_item_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_collection_item_id UUID;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can remove marketplace items';
  END IF;

  DELETE FROM public.marketplace_items
  WHERE id = p_item_id
  RETURNING collection_item_id INTO v_collection_item_id;

  IF v_collection_item_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.collection_items
  SET is_for_sale = FALSE, sale_price = 0.00
  WHERE id = v_collection_item_id;

  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_remove_marketplace_item(UUID) TO authenticated;

-- §2: move a listing to the archive (same effect as the owner's Archive).
CREATE OR REPLACE FUNCTION public.admin_archive_marketplace_item(p_item_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can archive marketplace items';
  END IF;

  UPDATE public.marketplace_items
  SET archived_at = COALESCE(archived_at, now()), updated_at = now()
  WHERE id = p_item_id;

  RETURN FOUND;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_archive_marketplace_item(UUID) TO authenticated;
