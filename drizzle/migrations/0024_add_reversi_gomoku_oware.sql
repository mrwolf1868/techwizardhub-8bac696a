ALTER TABLE public.game_matches DROP CONSTRAINT game_matches_game_type_check;
ALTER TABLE public.game_matches ADD CONSTRAINT game_matches_game_type_check CHECK (game_type = ANY (ARRAY['chess','draughts','tictactoe','connect4','reversi','gomoku','oware','quiz']));

CREATE OR REPLACE FUNCTION public.game_create_match_with_mode(_game text, _stake integer, _state text, _match_mode text, _opponent_id uuid DEFAULT NULL::uuid, _invite_code text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _uid uuid := auth.uid(); _coins integer; _min integer; _max integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF _game NOT IN ('chess', 'draughts', 'tictactoe', 'connect4', 'reversi', 'gomoku', 'oware', 'quiz') THEN RAISE EXCEPTION 'Invalid game'; END IF;
  IF public.game_is_locked(_game) THEN RAISE EXCEPTION 'This game is currently locked'; END IF;
  _min := GREATEST(1, public.setting_int('stake_limits', 'min', 1));
  _max := LEAST(100000, public.setting_int('stake_limits', 'max', 100000));
  IF _stake IS NULL OR _stake < _min OR _stake > _max THEN RAISE EXCEPTION 'Stake must be from KSh % to KSh %', _min, _max; END IF;
  IF _match_mode NOT IN ('open', 'friend', 'challenge') THEN RAISE EXCEPTION 'Invalid match mode'; END IF;
  IF _match_mode = 'open' AND (_opponent_id IS NOT NULL OR _invite_code IS NOT NULL) THEN RAISE EXCEPTION 'Invalid open match details'; END IF;
  IF _match_mode = 'friend' AND (_opponent_id IS NOT NULL OR _invite_code IS NULL OR upper(trim(_invite_code)) !~ '^[A-Z0-9]{6}$') THEN RAISE EXCEPTION 'Invalid friend code'; END IF;
  IF _match_mode = 'challenge' AND (_opponent_id IS NULL OR _opponent_id = _uid OR _invite_code IS NOT NULL) THEN RAISE EXCEPTION 'Invalid challenge target'; END IF;
  SELECT coins INTO _coins FROM public.profiles WHERE user_id = _uid;
  IF COALESCE(_coins, 0) < _stake + public.game_entry_fee(_stake) THEN
    RAISE EXCEPTION 'Insufficient balance (stake % + entry fee %)', _stake, public.game_entry_fee(_stake);
  END IF;
  IF EXISTS (SELECT 1 FROM public.game_matches WHERE creator_id = _uid AND status = 'waiting') THEN
    RAISE EXCEPTION 'You already have a match search open. Cancel it before starting another.';
  END IF;
  INSERT INTO public.game_matches (game_type, stake, creator_id, opponent_id, invited_user_id, state, turn, house_fee, match_mode, invite_code, creator_charged)
  VALUES (_game, _stake, _uid, NULL, CASE WHEN _match_mode = 'challenge' THEN _opponent_id ELSE NULL END,
    _state, _uid, 0, _match_mode,
    CASE WHEN _match_mode = 'friend' THEN upper(trim(_invite_code)) ELSE NULL END, false)
  RETURNING id INTO _id;
  RETURN _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.canonical_match_start() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$ DECLARE s text:=''; r integer; c integer; BEGIN
 IF NEW.game_type='chess' THEN NEW.state:='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 ELSIF NEW.game_type='draughts' THEN FOR r IN 0..7 LOOP FOR c IN 0..7 LOOP s:=s||CASE WHEN (r+c)%2=1 AND r<3 THEN 'b' WHEN (r+c)%2=1 AND r>4 THEN 'w' ELSE '.' END; END LOOP; END LOOP; NEW.state:=s;
 ELSIF NEW.game_type='tictactoe' THEN NEW.state:=repeat('.',9);
 ELSIF NEW.game_type='connect4' THEN NEW.state:=repeat('.',42);
 ELSIF NEW.game_type='reversi' THEN NEW.state:=repeat('.',27)||'wb'||repeat('.',6)||'bw'||repeat('.',27);
 ELSIF NEW.game_type='gomoku' THEN NEW.state:=repeat('.',225);
 ELSIF NEW.game_type='oware' THEN NEW.state:='4,4,4,4,4,4,4,4,4,4,4,4,0,0,0';
 END IF; RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.apply_verified_game_move(_id uuid,_uid uuid,_previous text,_next text,_result text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE m public.game_matches; BEGIN
 SELECT * INTO m FROM public.game_matches WHERE id=_id FOR UPDATE;
 IF m.id IS NULL OR m.status<>'active' OR m.turn IS DISTINCT FROM _uid OR _uid NOT IN(m.creator_id,m.opponent_id) THEN RAISE EXCEPTION 'Not your turn'; END IF;
 IF m.state IS DISTINCT FROM _previous THEN RAISE EXCEPTION 'Board changed. Try again'; END IF;
 IF m.game_type='quiz' THEN RAISE EXCEPTION 'Use quiz submission'; END IF;
 UPDATE public.game_matches SET state=_next,turn=CASE WHEN _uid=m.creator_id THEN m.opponent_id ELSE m.creator_id END,updated_at=now() WHERE id=_id;
 IF _result='win' THEN PERFORM public.game_settle(_id,_uid);
 ELSIF _result='loss' THEN PERFORM public.game_settle(_id,CASE WHEN _uid=m.creator_id THEN m.opponent_id ELSE m.creator_id END);
 ELSIF _result='draw' THEN PERFORM public.game_settle(_id,NULL); END IF;
 END $$;
REVOKE ALL ON FUNCTION public.apply_verified_game_move(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_game_move(uuid,uuid,text,text,text) TO service_role;