DROP POLICY IF EXISTS "Read non-secret site configuration" ON public.admin_settings;
DROP POLICY IF EXISTS "Verified admins edit non-secret settings" ON public.admin_settings;
CREATE POLICY "Read non-secret site configuration" ON public.admin_settings FOR SELECT TO authenticated
USING (key = ANY (ARRAY['locked_games','stake_limits','wallet_limits','site_announcement','mpesa_shortcode','mpesa_till','mpesa_env','mullahc_env','deposit_provider','max_pairing_attempts_per_hour','max_sessions','anti_spam']));
CREATE POLICY "Verified admins edit non-secret settings" ON public.admin_settings FOR ALL TO authenticated
USING (public.admin_access_verified() AND key = ANY (ARRAY['locked_games','stake_limits','wallet_limits','site_announcement','mpesa_shortcode','mpesa_till','mpesa_env','mullahc_env','deposit_provider','max_pairing_attempts_per_hour','max_sessions','anti_spam']))
WITH CHECK (public.admin_access_verified() AND key = ANY (ARRAY['locked_games','stake_limits','wallet_limits','site_announcement','mpesa_shortcode','mpesa_till','mpesa_env','mullahc_env','deposit_provider','max_pairing_attempts_per_hour','max_sessions','anti_spam']));
INSERT INTO public.admin_settings(key,value) VALUES ('deposit_provider','"mpesa"'::jsonb) ON CONFLICT (key) DO NOTHING;