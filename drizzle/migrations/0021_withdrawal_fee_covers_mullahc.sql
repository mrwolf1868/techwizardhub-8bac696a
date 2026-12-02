CREATE OR REPLACE FUNCTION public.payout_complete(_kind text, _id uuid, _conversation_id text, _originator_id text, _success boolean, _receipt text, _desc text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE w public.wallet_withdrawals; p public.admin_profit_withdrawals;
BEGIN
  IF _kind IS NULL OR _kind = 'wallet' THEN
    SELECT * INTO w FROM public.wallet_withdrawals
      WHERE (_id IS NOT NULL AND id = _id)
         OR (_id IS NULL AND ((_conversation_id IS NOT NULL AND conversation_id = _conversation_id) OR (_originator_id IS NOT NULL AND originator_conversation_id = _originator_id)))
      LIMIT 1 FOR UPDATE;
    IF w.id IS NOT NULL THEN
      IF w.status NOT IN ('pending', 'processing') THEN RETURN 'already_final'; END IF;
      IF _success THEN
        -- The 2% fee pays Mullahc's 2% transaction charge; it is not admin profit.
        UPDATE public.wallet_withdrawals SET status = 'paid', mpesa_receipt = _receipt, result_desc = _desc, processed_at = now() WHERE id = w.id;
      ELSE
        UPDATE public.wallet_withdrawals SET status = 'failed', result_desc = _desc, processed_at = now() WHERE id = w.id;
        UPDATE public.profiles SET coins = coins + w.amount + w.fee, updated_at = now() WHERE user_id = w.user_id;
        INSERT INTO public.transactions (user_id, type, amount, description) VALUES (w.user_id, 'withdrawal_refund', w.amount + w.fee, 'Withdrawal failed — amount and fee returned');
      END IF;
      RETURN 'wallet';
    END IF;
  END IF;
  IF _kind IS NULL OR _kind = 'profit' THEN
    SELECT * INTO p FROM public.admin_profit_withdrawals
      WHERE (_id IS NOT NULL AND id = _id)
         OR (_id IS NULL AND ((_conversation_id IS NOT NULL AND conversation_id = _conversation_id) OR (_originator_id IS NOT NULL AND originator_conversation_id = _originator_id)))
      LIMIT 1 FOR UPDATE;
    IF p.id IS NOT NULL THEN
      IF p.status <> 'processing' THEN RETURN 'already_final'; END IF;
      IF _success THEN
        UPDATE public.admin_profit_withdrawals SET status = 'paid', mpesa_receipt = _receipt, result_desc = _desc, processed_at = now() WHERE id = p.id;
      ELSE
        UPDATE public.admin_profit_withdrawals SET status = 'failed', result_desc = _desc, processed_at = now() WHERE id = p.id;
        UPDATE public.profiles SET coins = coins + p.amount, updated_at = now() WHERE user_id = p.created_by;
        INSERT INTO public.transactions (user_id, type, amount, description) VALUES (p.created_by, 'withdrawal_refund', p.amount, 'Profit withdrawal failed — returned to wallet');
      END IF;
      RETURN 'profit';
    END IF;
  END IF;
  RETURN 'not_found';
END;
$function$;