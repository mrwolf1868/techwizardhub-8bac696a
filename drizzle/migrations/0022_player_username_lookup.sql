CREATE OR REPLACE FUNCTION public.find_player_by_username(_username text)
RETURNS TABLE(user_id uuid, username text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.user_id, p.username FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND p.username IS NOT NULL AND lower(p.username) = lower(trim(_username)) AND p.user_id <> auth.uid()
  LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.player_usernames(_ids uuid[])
RETURNS TABLE(user_id uuid, username text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.user_id, p.username FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND p.user_id = ANY(_ids[1:200])
$$;
REVOKE ALL ON FUNCTION public.find_player_by_username(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.player_usernames(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.find_player_by_username(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.player_usernames(uuid[]) TO authenticated;