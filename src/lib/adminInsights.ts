/** Pure calculations behind the admin Insights, Trading and Health pages. */
export const DAY_MS = 86_400_000;
export type ProfileLite = { user_id: string; phone: string; username?: string | null; coins: number; games_played: number; banned: boolean; last_active: string; created_at: string };
export type MatchLite = { id: string; game_type: string; stake: number; status: string; creator_id: string; opponent_id: string | null; winner_id: string | null; house_fee: number; created_at: string; updated_at: string };
export type MoneyRow = { amount: number; status?: string; created_at: string; fee?: number };
export type TradeLite = { id: string; user_id: string; side: string; status: string; lots: number; entry: number; margin: number; pnl: number | null; opened_at: string; closed_at: string | null; order_type?: string };

const within = (iso: string, ms: number, now: number) => now - new Date(iso).getTime() < ms;
export const sumBy = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + (Number(f(r)) || 0), 0);
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

/** Totals for a window: today, last 7 days, last 30 days and all time. */
export const windows = (rows: MoneyRow[], now = Date.now()) => ({
  today: sumBy(rows.filter((r) => within(r.created_at, DAY_MS, now)), (r) => r.amount),
  week: sumBy(rows.filter((r) => within(r.created_at, 7 * DAY_MS, now)), (r) => r.amount),
  month: sumBy(rows.filter((r) => within(r.created_at, 30 * DAY_MS, now)), (r) => r.amount),
  all: sumBy(rows, (r) => r.amount),
});

/** One value per day for the last `days` days (oldest first), keyed by local date. */
export const dailySeries = <T extends { created_at: string }>(rows: T[], days: number, value: (r: T) => number = () => 1, now = Date.now()) => {
  const out: { day: string; value: number }[] = [];
  const index = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * DAY_MS).toISOString().slice(0, 10);
    index.set(d, out.length);
    out.push({ day: d, value: 0 });
  }
  rows.forEach((r) => { const k = r.created_at.slice(0, 10); const at = index.get(k); if (at != null) out[at].value += value(r); });
  return out;
};

export const userStats = (profiles: ProfileLite[], now = Date.now()) => {
  const balances = profiles.map((p) => p.coins);
  return {
    total: profiles.length,
    newToday: profiles.filter((p) => within(p.created_at, DAY_MS, now)).length,
    new7: profiles.filter((p) => within(p.created_at, 7 * DAY_MS, now)).length,
    new30: profiles.filter((p) => within(p.created_at, 30 * DAY_MS, now)).length,
    active24: profiles.filter((p) => within(p.last_active, DAY_MS, now)).length,
    active7: profiles.filter((p) => within(p.last_active, 7 * DAY_MS, now)).length,
    dormant30: profiles.filter((p) => !within(p.last_active, 30 * DAY_MS, now)).length,
    banned: profiles.filter((p) => p.banned).length,
    zeroBalance: profiles.filter((p) => p.coins <= 0).length,
    neverPlayed: profiles.filter((p) => p.games_played === 0).length,
    withUsername: profiles.filter((p) => !!p.username).length,
    totalBalance: sumBy(balances, (b) => b),
    averageBalance: profiles.length ? Math.round(sumBy(balances, (b) => b) / profiles.length) : 0,
    medianBalance: median(balances),
  };
};

export const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

export const matchStats = (matches: MatchLite[], now = Date.now()) => {
  const finished = matches.filter((m) => m.status === "finished");
  const draws = finished.filter((m) => !m.winner_id).length;
  const played = matches.filter((m) => m.status === "finished" || m.status === "active");
  return {
    total: matches.length,
    today: matches.filter((m) => within(m.created_at, DAY_MS, now)).length,
    week: matches.filter((m) => within(m.created_at, 7 * DAY_MS, now)).length,
    finished: finished.length,
    cancelled: matches.filter((m) => m.status === "cancelled").length,
    drawRate: pct(draws, finished.length),
    completionRate: pct(finished.length, matches.filter((m) => m.status !== "waiting" && m.status !== "active").length),
    joinRate: pct(matches.filter((m) => !!m.opponent_id).length, matches.length),
    averageStake: played.length ? Math.round(sumBy(played, (m) => m.stake) / played.length) : 0,
    largestStake: played.reduce((t, m) => Math.max(t, m.stake), 0),
    volume: sumBy(played, (m) => m.stake * 2),
    fees: sumBy(matches, (m) => m.house_fee || 0),
  };
};

/** Matches, finished games, fees and staked volume per game, most played first. */
export const perGame = (matches: MatchLite[]) => {
  const map = new Map<string, { game: string; matches: number; finished: number; fees: number; volume: number }>();
  matches.forEach((m) => {
    const g = map.get(m.game_type) ?? { game: m.game_type, matches: 0, finished: 0, fees: 0, volume: 0 };
    g.matches++;
    if (m.status === "finished") g.finished++;
    g.fees += m.house_fee || 0;
    if (m.opponent_id) g.volume += m.stake * 2;
    map.set(m.game_type, g);
  });
  return [...map.values()].sort((a, b) => b.matches - a.matches);
};

/** Players ranked by wins, with games and net match result (winner takes both stakes, loser loses theirs). */
export const leaderboard = (matches: MatchLite[]) => {
  const map = new Map<string, { user_id: string; wins: number; losses: number; draws: number; net: number }>();
  const row = (id: string) => { const r = map.get(id) ?? { user_id: id, wins: 0, losses: 0, draws: 0, net: 0 }; map.set(id, r); return r; };
  matches.filter((m) => m.status === "finished" && m.opponent_id).forEach((m) => {
    const a = row(m.creator_id), b = row(m.opponent_id!);
    if (!m.winner_id) { a.draws++; b.draws++; return; }
    const [w, l] = m.winner_id === m.creator_id ? [a, b] : [b, a];
    w.wins++; w.net += m.stake; l.losses++; l.net -= m.stake;
  });
  return [...map.values()].sort((x, y) => y.wins - x.wins || y.net - x.net);
};

/** Busiest hours of the day (0-23) by number of matches created. */
export const hourly = (rows: { created_at: string }[]) => {
  const out = Array.from({ length: 24 }, (_, h) => ({ hour: h, value: 0 }));
  rows.forEach((r) => { out[new Date(r.created_at).getHours()].value++; });
  return out;
};

export const tradeStats = (trades: TradeLite[]) => {
  const open = trades.filter((t) => t.status === "open");
  const closed = trades.filter((t) => t.status === "closed");
  const playerPnl = sumBy(closed, (t) => t.pnl ?? 0);
  return {
    open: open.length,
    pending: trades.filter((t) => t.status === "pending").length,
    closed: closed.length,
    openLots: Math.round(sumBy(open, (t) => t.lots) * 100) / 100,
    longLots: Math.round(sumBy(open.filter((t) => t.side === "buy"), (t) => t.lots) * 100) / 100,
    shortLots: Math.round(sumBy(open.filter((t) => t.side === "sell"), (t) => t.lots) * 100) / 100,
    marginHeld: sumBy(trades.filter((t) => t.status === "open" || t.status === "pending"), (t) => t.margin),
    playerPnl,
    housePnl: -playerPnl,
    winRate: pct(closed.filter((t) => (t.pnl ?? 0) > 0).length, closed.length),
    stopOuts: trades.filter((t) => t.status === "closed" && (t as { close_reason?: string }).close_reason === "stop out").length,
    traders: new Set(trades.map((t) => t.user_id)).size,
  };
};

/** Problems worth a look: old searches, long-running matches, stuck payments and impossible balances. */
export const healthChecks = (
  { matches, deposits, withdrawals, profiles }: { matches: MatchLite[]; deposits: MoneyRow[]; withdrawals: MoneyRow[]; profiles: ProfileLite[] },
  now = Date.now(),
) => ({
  staleSearches: matches.filter((m) => m.status === "waiting" && !within(m.created_at, 6 * 3600_000, now)),
  longMatches: matches.filter((m) => m.status === "active" && !within(m.updated_at, 6 * 3600_000, now)),
  stuckDeposits: deposits.filter((d) => d.status === "pending" && !within(d.created_at, 3600_000, now)),
  stuckWithdrawals: withdrawals.filter((w) => (w.status === "pending" || w.status === "processing") && !within(w.created_at, 3600_000, now)),
  negativeBalances: profiles.filter((p) => p.coins < 0),
});
