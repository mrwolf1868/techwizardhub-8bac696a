ALTER TABLE public.coin_positions ADD COLUMN order_type text NOT NULL DEFAULT 'market' CHECK (order_type IN ('market','buy_limit','sell_limit','buy_stop','sell_stop'));
ALTER TABLE public.coin_positions ADD COLUMN placed_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.coin_positions DROP CONSTRAINT IF EXISTS coin_positions_status_check;
ALTER TABLE public.coin_positions ADD CONSTRAINT coin_positions_status_check CHECK (status IN ('pending','open','closed','cancelled'));
CREATE INDEX IF NOT EXISTS coin_positions_pending_idx ON public.coin_positions (status) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.coin_fill_pending() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p coin_positions; px numeric; bid numeric; ask numeric; hi numeric; lo numeric; hit boolean;
BEGIN
  SELECT price INTO px FROM coin_market_state WHERE id = 1;
  bid := px * 0.9997; ask := px * 1.0003;
  FOR p IN SELECT * FROM coin_positions WHERE status = 'pending' FOR UPDATE SKIP LOCKED LOOP
    SELECT max(h), min(l) INTO hi, lo FROM coin_candles WHERE t > date_trunc('minute', p.placed_at);
    hi := GREATEST(COALESCE(hi, px), px); lo := LEAST(COALESCE(lo, px), px);
    hit := CASE p.order_type
      WHEN 'buy_limit' THEN lo * 1.0003 <= p.entry
      WHEN 'buy_stop' THEN hi * 1.0003 >= p.entry
      WHEN 'sell_limit' THEN hi * 0.9997 >= p.entry
      WHEN 'sell_stop' THEN lo * 0.9997 <= p.entry
      ELSE false END;
    IF hit THEN
      UPDATE coin_positions SET status = 'open', opened_at = now() WHERE id = p.id;
      INSERT INTO transactions (user_id, type, amount, description) VALUES (p.user_id, 'trade', 0,
        'Coin Trade ' || replace(p.order_type, '_', ' ') || ' ' || p.lots || ' lot filled at ' || p.entry);
    END IF;
  END LOOP;
END $f$;

CREATE OR REPLACE FUNCTION public.coin_check_positions() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p coin_positions; px numeric; half numeric; stopout numeric; stop numeric; cd record; hit boolean;
BEGIN
  PERFORM coin_fill_pending();
  SELECT price INTO px FROM coin_market_state WHERE id = 1;
  half := px * 0.0003;
  FOR p IN SELECT * FROM coin_positions WHERE status = 'open' LOOP
    hit := false;
    IF p.side = 'buy' THEN
      stopout := p.entry - p.margin / (p.lots * 1000);
      stop := GREATEST(stopout, COALESCE(p.sl, stopout));
      FOR cd IN SELECT * FROM coin_candles WHERE t > date_trunc('minute', p.opened_at) ORDER BY t LOOP
        IF cd.l <= stop THEN PERFORM coin_settle(p.id, stop, CASE WHEN p.sl IS NOT NULL AND p.sl >= stopout THEN 'stop loss' ELSE 'stop out' END); hit := true; EXIT; END IF;
        IF p.tp IS NOT NULL AND cd.h >= p.tp THEN PERFORM coin_settle(p.id, p.tp, 'take profit'); hit := true; EXIT; END IF;
      END LOOP;
      IF NOT hit THEN
        IF px - half <= stop THEN PERFORM coin_settle(p.id, stop, CASE WHEN p.sl IS NOT NULL AND p.sl >= stopout THEN 'stop loss' ELSE 'stop out' END);
        ELSIF p.tp IS NOT NULL AND px - half >= p.tp THEN PERFORM coin_settle(p.id, p.tp, 'take profit'); END IF;
      END IF;
    ELSE
      stopout := p.entry + p.margin / (p.lots * 1000);
      stop := LEAST(stopout, COALESCE(p.sl, stopout));
      FOR cd IN SELECT * FROM coin_candles WHERE t > date_trunc('minute', p.opened_at) ORDER BY t LOOP
        IF cd.h >= stop THEN PERFORM coin_settle(p.id, stop, CASE WHEN p.sl IS NOT NULL AND p.sl <= stopout THEN 'stop loss' ELSE 'stop out' END); hit := true; EXIT; END IF;
        IF p.tp IS NOT NULL AND cd.l <= p.tp THEN PERFORM coin_settle(p.id, p.tp, 'take profit'); hit := true; EXIT; END IF;
      END LOOP;
      IF NOT hit THEN
        IF px + half >= stop THEN PERFORM coin_settle(p.id, stop, CASE WHEN p.sl IS NOT NULL AND p.sl <= stopout THEN 'stop loss' ELSE 'stop out' END);
        ELSIF p.tp IS NOT NULL AND px + half <= p.tp THEN PERFORM coin_settle(p.id, p.tp, 'take profit'); END IF;
      END IF;
    END IF;
  END LOOP;
END $f$;

CREATE OR REPLACE FUNCTION public.coin_place_order(_type text, _lots numeric, _price numeric, _sl numeric, _tp numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _uid uuid := auth.uid(); px numeric; bid numeric; ask numeric; _side text; e numeric; mg int; _id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF public.game_is_locked('cointrade') THEN RAISE EXCEPTION 'Coin Trade is currently locked'; END IF;
  IF public.has_role(_uid, 'admin'::public.app_role) THEN RAISE EXCEPTION 'The house account cannot trade'; END IF;
  IF EXISTS (SELECT 1 FROM profiles WHERE user_id = _uid AND banned) THEN RAISE EXCEPTION 'Account restricted'; END IF;
  IF _type NOT IN ('buy_limit','sell_limit','buy_stop','sell_stop') THEN RAISE EXCEPTION 'Choose an order type'; END IF;
  IF _lots IS NULL OR _lots < 0.01 OR _lots > 5 OR _lots <> round(_lots, 2) THEN RAISE EXCEPTION 'Lot size must be from 0.01 to 5.00'; END IF;
  IF _price IS NULL OR _price < 20 OR _price > 500 THEN RAISE EXCEPTION 'Enter an order price from 20 to 500'; END IF;
  IF (SELECT count(*) FROM coin_positions WHERE user_id = _uid AND status IN ('open','pending')) >= 10 THEN RAISE EXCEPTION 'You can have up to 10 open trades and orders'; END IF;
  PERFORM coin_sync();
  SELECT price INTO px FROM coin_market_state WHERE id = 1;
  bid := px * 0.9997; ask := px * 1.0003;
  e := round(_price, 4);
  _side := CASE WHEN _type LIKE 'buy%' THEN 'buy' ELSE 'sell' END;
  IF _type = 'buy_limit' AND e >= ask THEN RAISE EXCEPTION 'A Buy Limit price must be below the current Buy price (%)', round(ask, 3); END IF;
  IF _type = 'buy_stop' AND e <= ask THEN RAISE EXCEPTION 'A Buy Stop price must be above the current Buy price (%)', round(ask, 3); END IF;
  IF _type = 'sell_limit' AND e <= bid THEN RAISE EXCEPTION 'A Sell Limit price must be above the current Sell price (%)', round(bid, 3); END IF;
  IF _type = 'sell_stop' AND e >= bid THEN RAISE EXCEPTION 'A Sell Stop price must be below the current Sell price (%)', round(bid, 3); END IF;
  IF _side = 'buy' AND ((_sl IS NOT NULL AND _sl >= e) OR (_tp IS NOT NULL AND _tp <= e)) THEN RAISE EXCEPTION 'For a buy, stop loss must be below and take profit above the order price'; END IF;
  IF _side = 'sell' AND ((_sl IS NOT NULL AND _sl <= e) OR (_tp IS NOT NULL AND _tp >= e)) THEN RAISE EXCEPTION 'For a sell, stop loss must be above and take profit below the order price'; END IF;
  mg := GREATEST(1, ceil(_lots * 1000 * e / 100))::int;
  UPDATE profiles SET coins = coins - mg, last_active = now(), updated_at = now() WHERE user_id = _uid AND coins >= mg;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient balance: this order needs KSh % margin', mg; END IF;
  INSERT INTO coin_positions (user_id, side, lots, entry, margin, sl, tp, status, order_type, placed_at)
    VALUES (_uid, _side, _lots, e, mg, _sl, _tp, 'pending', _type, now()) RETURNING id INTO _id;
  INSERT INTO transactions (user_id, type, amount, description) VALUES (_uid, 'trade', -mg, 'Coin Trade ' || replace(_type, '_', ' ') || ' ' || _lots || ' lot order margin');
  RETURN _id;
END $f$;

CREATE OR REPLACE FUNCTION public.coin_cancel_order(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p coin_positions;
BEGIN
  PERFORM coin_sync();
  SELECT * INTO p FROM coin_positions WHERE id = _id FOR UPDATE;
  IF p.id IS NULL OR p.user_id <> auth.uid() THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'This order has already been filled'; END IF;
  UPDATE coin_positions SET status = 'cancelled', closed_at = now(), close_reason = 'cancelled', pnl = 0 WHERE id = _id;
  UPDATE profiles SET coins = coins + p.margin, updated_at = now() WHERE user_id = p.user_id;
  INSERT INTO transactions (user_id, type, amount, description) VALUES (p.user_id, 'trade', p.margin, 'Coin Trade ' || replace(p.order_type, '_', ' ') || ' order cancelled, margin returned');
END $f$;

CREATE OR REPLACE FUNCTION public.coin_close_all() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _uid uuid := auth.uid(); p coin_positions; px numeric; n int := 0;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  PERFORM coin_sync();
  SELECT price INTO px FROM coin_market_state WHERE id = 1;
  FOR p IN SELECT * FROM coin_positions WHERE user_id = _uid AND status = 'open' LOOP
    PERFORM coin_settle(p.id, round(CASE WHEN p.side = 'buy' THEN px * 0.9997 ELSE px * 1.0003 END, 4), 'closed');
    n := n + 1;
  END LOOP;
  RETURN n;
END $f$;

REVOKE ALL ON FUNCTION public.coin_fill_pending() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.coin_check_positions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.coin_place_order(text, numeric, numeric, numeric, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.coin_cancel_order(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.coin_close_all() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coin_place_order(text, numeric, numeric, numeric, numeric), public.coin_cancel_order(uuid), public.coin_close_all() TO authenticated;