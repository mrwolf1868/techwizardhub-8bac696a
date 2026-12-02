CREATE TABLE public.admin_user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  author_id uuid NOT NULL DEFAULT auth.uid(),
  note text NOT NULL CHECK (char_length(trim(note)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_user_notes_user_idx ON public.admin_user_notes (user_id, created_at DESC);
GRANT SELECT, INSERT, DELETE ON public.admin_user_notes TO authenticated;
GRANT ALL ON public.admin_user_notes TO service_role;
ALTER TABLE public.admin_user_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Verified admins read notes" ON public.admin_user_notes FOR SELECT TO authenticated USING (public.admin_access_verified());
CREATE POLICY "Verified admins add notes" ON public.admin_user_notes FOR INSERT TO authenticated WITH CHECK (public.admin_access_verified() AND author_id = auth.uid());
CREATE POLICY "Verified admins delete notes" ON public.admin_user_notes FOR DELETE TO authenticated USING (public.admin_access_verified());

CREATE OR REPLACE FUNCTION public.admin_close_coin_position(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p coin_positions; px numeric;
BEGIN
  IF NOT public.admin_access_verified() THEN RAISE EXCEPTION 'Verify your admin password first'; END IF;
  PERFORM coin_sync();
  SELECT * INTO p FROM coin_positions WHERE id = _id;
  IF p.id IS NULL OR p.status <> 'open' THEN RAISE EXCEPTION 'This trade is no longer open'; END IF;
  SELECT price INTO px FROM coin_market_state WHERE id = 1;
  PERFORM coin_settle(_id, round(CASE WHEN p.side = 'buy' THEN px * 0.9997 ELSE px * 1.0003 END, 4), 'closed by admin');
  INSERT INTO activity_logs (user_id, actor_id, event, detail) VALUES (p.user_id, auth.uid(), 'admin_trade_close', 'Closed ' || p.side || ' ' || p.lots || ' lot at market');
END $f$;

CREATE OR REPLACE FUNCTION public.admin_cancel_coin_order(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p coin_positions;
BEGIN
  IF NOT public.admin_access_verified() THEN RAISE EXCEPTION 'Verify your admin password first'; END IF;
  SELECT * INTO p FROM coin_positions WHERE id = _id FOR UPDATE;
  IF p.id IS NULL OR p.status <> 'pending' THEN RAISE EXCEPTION 'This order is no longer waiting'; END IF;
  UPDATE coin_positions SET status = 'cancelled', closed_at = now(), close_reason = 'cancelled by admin', pnl = 0 WHERE id = _id;
  UPDATE profiles SET coins = coins + p.margin, updated_at = now() WHERE user_id = p.user_id;
  INSERT INTO transactions (user_id, type, amount, description) VALUES (p.user_id, 'trade', p.margin, 'Coin Trade order cancelled by admin, margin returned');
  INSERT INTO activity_logs (user_id, actor_id, event, detail) VALUES (p.user_id, auth.uid(), 'admin_order_cancel', 'Cancelled ' || replace(p.order_type, '_', ' ') || ' ' || p.lots || ' lot');
END $f$;

CREATE OR REPLACE FUNCTION public.admin_cancel_stale_searches(_hours integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE n integer;
BEGIN
  IF NOT public.admin_access_verified() THEN RAISE EXCEPTION 'Verify your admin password first'; END IF;
  IF _hours IS NULL OR _hours < 1 OR _hours > 720 THEN RAISE EXCEPTION 'Choose 1 to 720 hours'; END IF;
  UPDATE game_matches SET status = 'cancelled', updated_at = now()
    WHERE status = 'waiting' AND opponent_id IS NULL AND NOT creator_charged AND created_at < now() - make_interval(hours => _hours);
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO activity_logs (actor_id, event, detail) VALUES (auth.uid(), 'admin_cleanup', 'Cancelled ' || n || ' searches older than ' || _hours || 'h');
  RETURN n;
END $f$;

REVOKE ALL ON FUNCTION public.admin_close_coin_position(uuid), public.admin_cancel_coin_order(uuid), public.admin_cancel_stale_searches(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_close_coin_position(uuid), public.admin_cancel_coin_order(uuid), public.admin_cancel_stale_searches(integer) TO authenticated;