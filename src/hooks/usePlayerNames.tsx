import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const fallbackName = (id: string) => `Player ${id.slice(-4).toUpperCase()}`;

/** Fetch public usernames for a list of player ids; unknown ids fall back to a short tag. */
export const fetchPlayerNames = async (ids: string[]) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {} as Record<string, string>;
  const { data } = await supabase.rpc("player_usernames", { _ids: unique });
  const map: Record<string, string> = {};
  for (const row of data ?? []) if (row.username) map[row.user_id] = row.username;
  return map;
};

export function usePlayerNames(ids: (string | null | undefined)[]) {
  const list = [...new Set(ids.filter((x): x is string => !!x))].sort();
  const { data } = useQuery({ queryKey: ["player-names", list], queryFn: () => fetchPlayerNames(list), enabled: list.length > 0, staleTime: 60_000 });
  return (id: string | null | undefined) => (id ? data?.[id] ?? fallbackName(id) : "—");
}

/** Shows one player's username (or a short tag while unknown). */
export function PlayerName({ id }: { id: string | null | undefined }) {
  const name = usePlayerNames([id]);
  return name(id);
}
