CREATE OR REPLACE FUNCTION public.coin_open(_side text, _lots numeric, _sl numeric, _tp numeric)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); px numeric; e numeric; mg int; _id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF public.game_is_locked('cointrade') THEN RAISE EXCEPTION 'Coin Trade is currently locked'; END IF;
  IF public.has_role(_uid, 'admin'::public.app_role) THEN RAISE EXCEPTION 'The house account cannot trade'; END IF;
  IF EXISTS (SELECT 1 FROM profiles WHERE user_id = _uid AND banned) THEN RAISE EXCEPTION 'Account restricted'; END IF;
  IF _side NOT IN ('buy','sell') THEN RAISE EXCEPTION 'Choose buy or sell'; END IF;
  IF _lots IS NULL OR _lots < 0.01 OR _lots > 5 OR _lots <> round(_lots, 2) THEN RAISE EXCEPTION 'Lot size must be from 0.01 to 5.00'; END IF;
  IF (SELECT count(*) FROM coin_positions WHERE user_id = _uid AND status IN ('open','pending')) >= 10 THEN RAISE EXCEPTION 'You can have up to 10 open trades and orders'; END IF;
  PERFORM coin_sync();
  SELECT price INTO px FROM coin_market_state WHERE id = 1;
  e := round(CASE WHEN _side = 'buy' THEN px * 1.0003 ELSE px * 0.9997 END, 4);
  IF _side = 'buy' AND ((_sl IS NOT NULL AND _sl >= e) OR (_tp IS NOT NULL AND _tp <= e)) THEN RAISE EXCEPTION 'For a buy, stop loss must be below and take profit above the price'; END IF;
  IF _side = 'sell' AND ((_sl IS NOT NULL AND _sl <= e) OR (_tp IS NOT NULL AND _tp >= e)) THEN RAISE EXCEPTION 'For a sell, stop loss must be above and take profit below the price'; END IF;
  mg := GREATEST(1, ceil(_lots * 1000 * e / 100))::int;
  UPDATE profiles SET coins = coins - mg, last_active = now(), updated_at = now() WHERE user_id = _uid AND coins >= mg;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient balance: this trade needs KSh % margin', mg; END IF;
  INSERT INTO coin_positions (user_id, side, lots, entry, margin, sl, tp) VALUES (_uid, _side, _lots, e, mg, _sl, _tp) RETURNING id INTO _id;
  INSERT INTO transactions (user_id, type, amount, description) VALUES (_uid, 'trade', -mg, 'Coin Trade ' || _side || ' ' || _lots || ' lot margin');
  RETURN _id;
END $function$;