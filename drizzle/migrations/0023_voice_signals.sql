CREATE TABLE public.voice_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL,
  from_user uuid NOT NULL,
  to_user uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('offer','answer','ice','hangup')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(payload::text) < 20000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voice_signals_to_idx ON public.voice_signals (to_user, created_at);
GRANT SELECT, INSERT ON public.voice_signals TO authenticated;
GRANT ALL ON public.voice_signals TO service_role;
ALTER TABLE public.voice_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players read signals sent to them" ON public.voice_signals FOR SELECT TO authenticated USING (to_user = auth.uid());
CREATE POLICY "Players signal their opponent in an active match" ON public.voice_signals FOR INSERT TO authenticated WITH CHECK (
  from_user = auth.uid() AND EXISTS (
    SELECT 1 FROM public.game_matches m WHERE m.id = match_id AND m.status = 'active'
      AND ((m.creator_id = auth.uid() AND m.opponent_id = to_user) OR (m.opponent_id = auth.uid() AND m.creator_id = to_user))
  )
);
ALTER PUBLICATION supabase_realtime ADD TABLE public.voice_signals;