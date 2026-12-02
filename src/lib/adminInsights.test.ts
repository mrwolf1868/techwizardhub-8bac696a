import { describe, expect, it } from "vitest";
import { dailySeries, healthChecks, leaderboard, matchStats, median, pct, perGame, tradeStats, userStats, windows, DAY_MS, type MatchLite } from "./adminInsights";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const match = (o: Partial<MatchLite>): MatchLite => ({ id: Math.random().toString(), game_type: "chess", stake: 100, status: "finished", creator_id: "a", opponent_id: "b", winner_id: "a", house_fee: 10, created_at: ago(1000), updated_at: ago(1000), ...o });

describe("admin insights", () => {
  it("splits money into today, week, month and all time", () => {
    const w = windows([{ amount: 5, created_at: ago(1000) }, { amount: 7, created_at: ago(3 * DAY_MS) }, { amount: 11, created_at: ago(60 * DAY_MS) }], NOW);
    expect(w).toEqual({ today: 5, week: 12, month: 12, all: 23 });
  });
  it("counts each day of the series", () => {
    const s = dailySeries([{ created_at: ago(1000) }, { created_at: ago(1000) }, { created_at: ago(DAY_MS) }], 3, () => 1, NOW);
    expect(s.map((d) => d.value)).toEqual([0, 1, 2]);
  });
  it("gives the winner both stakes and the loser minus their stake", () => {
    const board = leaderboard([match({}), match({ winner_id: "b" }), match({ winner_id: null })]);
    const a = board.find((r) => r.user_id === "a")!;
    expect(a).toMatchObject({ wins: 1, losses: 1, draws: 1, net: 0 });
  });
  it("measures draw rate and join rate", () => {
    const s = matchStats([match({}), match({ winner_id: null }), match({ status: "waiting", opponent_id: null })], NOW);
    expect(s.drawRate).toBe(50);
    expect(s.joinRate).toBeCloseTo(66.7);
    expect(s.fees).toBe(30);
  });
  it("groups matches per game", () => {
    expect(perGame([match({}), match({ game_type: "oware" }), match({})])[0]).toMatchObject({ game: "chess", matches: 2, fees: 20, volume: 400 });
  });
  it("treats player trading losses as house profit", () => {
    const t = tradeStats([
      { id: "1", user_id: "a", side: "buy", status: "closed", lots: 1, entry: 100, margin: 1000, pnl: -300, opened_at: ago(1), closed_at: ago(1) },
      { id: "2", user_id: "b", side: "sell", status: "open", lots: 0.5, entry: 100, margin: 500, pnl: null, opened_at: ago(1), closed_at: null },
    ]);
    expect(t.housePnl).toBe(300);
    expect(t.shortLots).toBe(0.5);
    expect(t.marginHeld).toBe(500);
  });
  it("flags old searches and negative balances", () => {
    const h = healthChecks({ matches: [match({ status: "waiting", opponent_id: null, created_at: ago(7 * 3600_000) })], deposits: [], withdrawals: [], profiles: [{ user_id: "x", phone: "1", coins: -5, games_played: 0, banned: false, last_active: ago(1), created_at: ago(1) }] }, NOW);
    expect(h.staleSearches).toHaveLength(1);
    expect(h.negativeBalances).toHaveLength(1);
  });
  it("computes medians and percentages", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(pct(1, 3)).toBe(33.3);
    expect(userStats([], NOW).averageBalance).toBe(0);
  });
});
