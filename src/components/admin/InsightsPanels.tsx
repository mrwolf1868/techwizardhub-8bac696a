import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { gameName } from "@/lib/games";
import { csvCell } from "@/lib/csv";
import {
  dailySeries, healthChecks, hourly, leaderboard, matchStats, perGame, tradeStats, userStats, windows,
  type MatchLite, type MoneyRow, type ProfileLite, type TradeLite,
} from "@/lib/adminInsights";

const ksh = (n: number) => `KSh ${Math.round(n).toLocaleString()}`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "—");

export const nameFor = (profiles: ProfileLite[], id: string | null) => {
  if (!id) return "—";
  const p = profiles.find((x) => x.user_id === id);
  return p?.username || (p ? `+${p.phone}` : `Player ${id.slice(-4).toUpperCase()}`);
};

const downloadCsv = (name: string, header: string[], rows: (string | number | null)[][]) => {
  const body = [header, ...rows].map((r) => r.map((c) => csvCell(String(c ?? ""))).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(url);
};

const Stat = ({ label, value, tone = "text-foreground" }: { label: string; value: string | number; tone?: string }) => (
  <Card className="bg-gradient-card p-3">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className={`font-display text-xl font-black ${tone}`}>{typeof value === "number" ? value.toLocaleString() : value}</div>
  </Card>
);

const Section = ({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) => (
  <Card className="bg-gradient-card p-4">
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="font-display text-sm font-bold uppercase tracking-widest text-muted-foreground">{title}</h2>
      {action}
    </div>
    {children}
  </Card>
);

const Bars = ({ data, label }: { data: { key: string; value: number }[]; label: (v: number) => string }) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex h-36 items-end gap-[3px]" role="img" aria-label="Chart">
      {data.map((d) => (
        <div key={d.key} className="group relative flex-1" title={`${d.key}: ${label(d.value)}`}>
          <div className="w-full rounded-t-sm bg-primary/70 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(2, (d.value / max) * 136)}px` }} />
        </div>
      ))}
    </div>
  );
};

type Common = { profiles: ProfileLite[]; matches: MatchLite[] };

/* ---------- Insights ---------- */
export const InsightsPanel = ({ profiles, matches, fees, deposits, withdrawals }: Common & { fees: MoneyRow[]; deposits: MoneyRow[]; withdrawals: MoneyRow[] }) => {
  const [days, setDays] = useState(30);
  const paidDeposits = deposits.filter((d) => d.status === "success" || d.status === "completed");
  const paidOut = withdrawals.filter((w) => w.status === "paid");
  const earn = windows(fees), dep = windows(paidDeposits), out = windows(paidOut);
  const u = userStats(profiles), m = matchStats(matches);
  const games = perGame(matches);
  const board = leaderboard(matches).slice(0, 10);
  const feeSeries = dailySeries(fees, days, (r) => r.amount);
  const signupSeries = dailySeries(profiles, days);
  const hours = hourly(matches);
  const busiest = [...hours].sort((a, b) => b.value - a.value)[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((d) => (
          <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>{d} days</Button>
        ))}
        <Button size="sm" variant="secondary" className="ml-auto" onClick={() => downloadCsv("daily-earnings", ["day", "fees_ksh", "new_players"], feeSeries.map((f, i) => [f.day, f.value, signupSeries[i].value]))}>
          <Download className="mr-1 h-4 w-4" /> Export daily report
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Earnings today" value={ksh(earn.today)} tone="text-win" />
        <Stat label="Earnings 7 days" value={ksh(earn.week)} tone="text-win" />
        <Stat label="Earnings 30 days" value={ksh(earn.month)} tone="text-win" />
        <Stat label="Earnings all time" value={ksh(earn.all)} tone="text-coin" />
        <Stat label="Deposits today" value={ksh(dep.today)} />
        <Stat label="Deposits 30 days" value={ksh(dep.month)} />
        <Stat label="Paid out today" value={ksh(out.today)} />
        <Stat label="Paid out 30 days" value={ksh(out.month)} />
        <Stat label="Net deposits 30 days" value={ksh(dep.month - out.month)} tone="text-primary" />
        <Stat label="Players" value={u.total} />
        <Stat label="New today / 7d / 30d" value={`${u.newToday} / ${u.new7} / ${u.new30}`} />
        <Stat label="Active 24h / 7d" value={`${u.active24} / ${u.active7}`} />
        <Stat label="Inactive 30+ days" value={u.dormant30} />
        <Stat label="Never played" value={u.neverPlayed} />
        <Stat label="Zero balance" value={u.zeroBalance} />
        <Stat label="Have a username" value={u.withUsername} />
        <Stat label="Player balances" value={ksh(u.totalBalance)} />
        <Stat label="Average balance" value={ksh(u.averageBalance)} />
        <Stat label="Middle balance" value={ksh(u.medianBalance)} />
        <Stat label="Banned" value={u.banned} tone="text-lose" />
        <Stat label="Matches today / 7d" value={`${m.today} / ${m.week}`} />
        <Stat label="Finished / cancelled" value={`${m.finished} / ${m.cancelled}`} />
        <Stat label="Joined searches" value={`${m.joinRate}%`} />
        <Stat label="Draw rate" value={`${m.drawRate}%`} />
        <Stat label="Average stake" value={ksh(m.averageStake)} />
        <Stat label="Largest stake" value={ksh(m.largestStake)} />
        <Stat label="Money staked" value={ksh(m.volume)} />
        <Stat label="Busiest hour" value={busiest?.value ? `${String(busiest.hour).padStart(2, "0")}:00` : "—"} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title={`Earnings per day (${days} days)`}><Bars data={feeSeries.map((f) => ({ key: f.day, value: f.value }))} label={ksh} /></Section>
        <Section title={`New players per day (${days} days)`}><Bars data={signupSeries.map((f) => ({ key: f.day, value: f.value }))} label={(v) => `${v} players`} /></Section>
        <Section title="Matches by hour of day"><Bars data={hours.map((h) => ({ key: `${h.hour}:00`, value: h.value }))} label={(v) => `${v} matches`} /></Section>
        <Section title="Games">
          <Table>
            <TableHeader><TableRow><TableHead>Game</TableHead><TableHead className="text-right">Matches</TableHead><TableHead className="text-right">Finished</TableHead><TableHead className="text-right">Staked</TableHead><TableHead className="text-right">Fees</TableHead></TableRow></TableHeader>
            <TableBody>
              {games.map((g) => (
                <TableRow key={g.game}><TableCell className="text-xs">{gameName(g.game)}</TableCell><TableCell className="text-right text-xs">{g.matches}</TableCell><TableCell className="text-right text-xs">{g.finished}</TableCell><TableCell className="text-right text-xs">{ksh(g.volume)}</TableCell><TableCell className="text-right text-xs text-win">{ksh(g.fees)}</TableCell></TableRow>
              ))}
              {!games.length && <TableRow><TableCell colSpan={5} className="text-center text-xs text-muted-foreground">No matches yet</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Section>
      </div>

      <Section title="Leaderboard" action={<Button size="sm" variant="secondary" onClick={() => downloadCsv("leaderboard", ["player", "wins", "losses", "draws", "net_ksh"], board.map((b) => [nameFor(profiles, b.user_id), b.wins, b.losses, b.draws, b.net]))}><Download className="mr-1 h-4 w-4" /> CSV</Button>}>
        <Table>
          <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Player</TableHead><TableHead className="text-right">Wins</TableHead><TableHead className="text-right">Losses</TableHead><TableHead className="text-right">Draws</TableHead><TableHead className="text-right">Net</TableHead></TableRow></TableHeader>
          <TableBody>
            {board.map((b, i) => (
              <TableRow key={b.user_id}><TableCell className="text-xs">{i + 1}</TableCell><TableCell className="text-xs">{nameFor(profiles, b.user_id)}</TableCell><TableCell className="text-right text-xs">{b.wins}</TableCell><TableCell className="text-right text-xs">{b.losses}</TableCell><TableCell className="text-right text-xs">{b.draws}</TableCell><TableCell className={`text-right text-xs font-bold ${b.net >= 0 ? "text-win" : "text-lose"}`}>{ksh(b.net)}</TableCell></TableRow>
            ))}
            {!board.length && <TableRow><TableCell colSpan={6} className="text-center text-xs text-muted-foreground">No finished matches yet</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
};

/* ---------- Trading ---------- */
type Trade = TradeLite & { sl: number | null; tp: number | null; exit_price: number | null; close_reason: string | null; placed_at: string };
const useTrades = () => useQuery({
  queryKey: ["admin", "coin_positions"],
  queryFn: async () => {
    const { data, error } = await supabase.from("coin_positions").select("*").order("placed_at", { ascending: false }).limit(1000);
    if (error) throw error;
    return (data || []) as Trade[];
  },
});

export const TradingPanel = ({ profiles }: { profiles: ProfileLite[] }) => {
  const qc = useQueryClient();
  const trades = useTrades();
  const [filter, setFilter] = useState<"open" | "pending" | "closed" | "cancelled">("open");
  const act = useMutation({
    mutationFn: async ({ id, kind }: { id: string; kind: "close" | "cancel" }) => {
      const { error } = kind === "close"
        ? await supabase.rpc("admin_close_coin_position", { _id: id })
        : await supabase.rpc("admin_cancel_coin_order", { _id: id });
      if (error) throw error;
      return kind;
    },
    onSuccess: (kind) => { toast.success(kind === "close" ? "Trade closed at market price" : "Order cancelled and margin returned"); void qc.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (trades.isLoading) return <p className="text-sm text-muted-foreground">Loading trades…</p>;
  if (trades.error) return <p className="text-sm text-lose">Could not load trades.</p>;
  const all = trades.data || [];
  const s = tradeStats(all);
  const rows = all.filter((t) => t.status === filter);
  const topTraders = [...all.filter((t) => t.status === "closed").reduce((m, t) => m.set(t.user_id, (m.get(t.user_id) || 0) + (t.pnl || 0)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Your trading result" value={ksh(s.housePnl)} tone={s.housePnl >= 0 ? "text-win" : "text-lose"} />
        <Stat label="Open trades" value={s.open} />
        <Stat label="Waiting orders" value={s.pending} />
        <Stat label="Closed trades" value={s.closed} />
        <Stat label="Open lots (buy / sell)" value={`${s.longLots} / ${s.shortLots}`} />
        <Stat label="Margin held" value={ksh(s.marginHeld)} />
        <Stat label="Player win rate" value={`${s.winRate}%`} />
        <Stat label="Traders" value={s.traders} />
      </div>
      <Section title="Trades" action={
        <Button size="sm" variant="secondary" onClick={() => downloadCsv("trades", ["player", "status", "type", "side", "lots", "entry", "exit", "margin", "pnl", "placed", "closed"], all.map((t) => [nameFor(profiles, t.user_id), t.status, t.order_type || "market", t.side, t.lots, t.entry, t.exit_price, t.margin, t.pnl, t.placed_at, t.closed_at]))}><Download className="mr-1 h-4 w-4" /> CSV</Button>
      }>
        <div className="mb-3 flex flex-wrap gap-2">
          {(["open", "pending", "closed", "cancelled"] as const).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>{f === "pending" ? "Waiting" : f[0].toUpperCase() + f.slice(1)}</Button>
          ))}
        </div>
        <div className="max-h-[520px] overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Player</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Lots</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">SL / TP</TableHead><TableHead className="text-right">Margin</TableHead><TableHead className="text-right">Result</TableHead><TableHead>Placed</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="text-xs">{nameFor(profiles, t.user_id)}</TableCell>
                  <TableCell className={`text-xs font-bold ${t.side === "buy" ? "text-primary" : "text-lose"}`}>{(t.order_type && t.order_type !== "market" ? t.order_type.replace("_", " ") : t.side).toUpperCase()}</TableCell>
                  <TableCell className="text-right text-xs">{t.lots}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{t.entry}{t.exit_price ? ` → ${t.exit_price}` : ""}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{t.sl ?? "—"} / {t.tp ?? "—"}</TableCell>
                  <TableCell className="text-right text-xs">{ksh(t.margin)}</TableCell>
                  <TableCell className={`text-right text-xs font-bold ${(t.pnl || 0) >= 0 ? "text-win" : "text-lose"}`}>{t.pnl == null ? "—" : ksh(t.pnl)}{t.close_reason ? <span className="block text-[10px] font-normal text-muted-foreground">{t.close_reason}</span> : null}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{when(t.placed_at)}</TableCell>
                  <TableCell className="text-right">
                    {t.status === "open" && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => { if (window.confirm("Close this trade at the current market price?")) act.mutate({ id: t.id, kind: "close" }); }}>Close</Button>}
                    {t.status === "pending" && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => { if (window.confirm("Cancel this order and return its margin?")) act.mutate({ id: t.id, kind: "cancel" }); }}>Cancel</Button>}
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && <TableRow><TableCell colSpan={9} className="text-center text-xs text-muted-foreground">Nothing here</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Section>
      <Section title="Traders by result">
        <Table>
          <TableHeader><TableRow><TableHead>Player</TableHead><TableHead className="text-right">Player result</TableHead></TableRow></TableHeader>
          <TableBody>
            {topTraders.slice(0, 15).map(([id, pnl]) => (
              <TableRow key={id}><TableCell className="text-xs">{nameFor(profiles, id)}</TableCell><TableCell className={`text-right text-xs font-bold ${pnl >= 0 ? "text-win" : "text-lose"}`}>{ksh(pnl)}</TableCell></TableRow>
            ))}
            {!topTraders.length && <TableRow><TableCell colSpan={2} className="text-center text-xs text-muted-foreground">No closed trades yet</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
};

/* ---------- Health ---------- */
export const HealthPanel = ({ profiles, matches, deposits, withdrawals, onChange }: Common & { deposits: (MoneyRow & { phone?: string })[]; withdrawals: (MoneyRow & { phone?: string })[]; onChange: () => void }) => {
  const [hours, setHours] = useState("6");
  const h = healthChecks({ matches, deposits, withdrawals, profiles });
  const clean = useMutation({
    mutationFn: async () => {
      const n = Number(hours);
      if (!Number.isInteger(n) || n < 1 || n > 720) throw new Error("Enter between 1 and 720 hours");
      const { data, error } = await supabase.rpc("admin_cancel_stale_searches", { _hours: n });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n) => { toast.success(`${n} old search${n === 1 ? "" : "es"} cancelled`); onChange(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const items = [
    { label: "Searches waiting 6+ hours", count: h.staleSearches.length },
    { label: "Matches with no move for 6+ hours", count: h.longMatches.length },
    { label: "Deposits pending 1+ hour", count: h.stuckDeposits.length },
    { label: "Withdrawals pending 1+ hour", count: h.stuckWithdrawals.length },
    { label: "Negative balances", count: h.negativeBalances.length },
  ];
  const ok = items.every((i) => i.count === 0);
  return (
    <div className="space-y-4">
      <Card className={`p-4 ${ok ? "border-win/40" : "border-lose/40"}`}>
        <div className={`font-display text-lg font-black ${ok ? "text-win" : "text-lose"}`}>{ok ? "Everything looks healthy" : "Some things need a look"}</div>
        <p className="text-xs text-muted-foreground">Based on the latest records loaded in the panel.</p>
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {items.map((i) => <Stat key={i.label} label={i.label} value={i.count} tone={i.count ? "text-lose" : "text-win"} />)}
      </div>
      <Section title="Clear old searches">
        <p className="mb-3 text-xs text-muted-foreground">Searches never take money, so cancelling them refunds nothing and costs players nothing.</p>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); clean.mutate(); }}>
          <label htmlFor="stale-hours" className="text-sm">Older than</label>
          <Input id="stale-hours" type="number" min={1} max={720} value={hours} onChange={(e) => setHours(e.target.value)} className="h-9 w-24" />
          <span className="text-sm">hours</span>
          <Button size="sm" type="submit" disabled={clean.isPending}>{clean.isPending ? "Cancelling…" : "Cancel old searches"}</Button>
        </form>
      </Section>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Old searches">
          <Table><TableBody>
            {h.staleSearches.slice(0, 20).map((m) => <TableRow key={m.id}><TableCell className="text-xs">{gameName(m.game_type)}</TableCell><TableCell className="text-xs">{nameFor(profiles, m.creator_id)}</TableCell><TableCell className="text-xs">{ksh(m.stake)}</TableCell><TableCell className="text-xs text-muted-foreground">{when(m.created_at)}</TableCell></TableRow>)}
            {!h.staleSearches.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table>
        </Section>
        <Section title="Quiet live matches">
          <Table><TableBody>
            {h.longMatches.slice(0, 20).map((m) => <TableRow key={m.id}><TableCell className="text-xs">{gameName(m.game_type)}</TableCell><TableCell className="text-xs">{nameFor(profiles, m.creator_id)} vs {nameFor(profiles, m.opponent_id)}</TableCell><TableCell className="text-xs text-muted-foreground">{when(m.updated_at)}</TableCell></TableRow>)}
            {!h.longMatches.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table>
        </Section>
        <Section title="Stuck payments">
          <Table><TableBody>
            {[...h.stuckDeposits.map((d) => ({ ...d, kind: "Deposit" })), ...h.stuckWithdrawals.map((w) => ({ ...w, kind: "Withdrawal" }))].slice(0, 20).map((r, i) => (
              <TableRow key={i}><TableCell className="text-xs">{r.kind}</TableCell><TableCell className="font-mono text-xs">{(r as { phone?: string }).phone || "—"}</TableCell><TableCell className="text-xs">{ksh(r.amount)}</TableCell><TableCell className="text-xs text-muted-foreground">{when(r.created_at)}</TableCell></TableRow>
            ))}
            {!h.stuckDeposits.length && !h.stuckWithdrawals.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table>
        </Section>
        <Section title="Negative balances">
          <Table><TableBody>
            {h.negativeBalances.map((p) => <TableRow key={p.user_id}><TableCell className="text-xs">{nameFor(profiles, p.user_id)}</TableCell><TableCell className="text-xs text-lose">{ksh(p.coins)}</TableCell></TableRow>)}
            {!h.negativeBalances.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table>
        </Section>
      </div>
    </div>
  );
};

/* ---------- Ledger (all balance movements) ---------- */
type Tx = { id: string; user_id: string; type: string; amount: number; description: string; created_at: string };
export const LedgerPanel = ({ profiles }: { profiles: ProfileLite[] }) => {
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const txs = useQuery({
    queryKey: ["admin", "transactions", type],
    queryFn: async () => {
      let query = supabase.from("transactions").select("id,user_id,type,amount,description,created_at").order("created_at", { ascending: false }).limit(1000);
      if (type !== "all") query = query.eq("type", type);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as Tx[];
    },
  });
  const types = useMemo(() => Array.from(new Set((txs.data || []).map((t) => t.type))).sort(), [txs.data]);
  const needle = q.trim().toLowerCase();
  const rows = (txs.data || []).filter((t) => !needle || nameFor(profiles, t.user_id).toLowerCase().includes(needle) || t.description.toLowerCase().includes(needle));
  const total = rows.reduce((s, t) => s + t.amount, 0);
  return (
    <Section title="All balance movements" action={<Button size="sm" variant="secondary" onClick={() => downloadCsv("transactions", ["player", "type", "amount", "description", "when"], rows.map((t) => [nameFor(profiles, t.user_id), t.type, t.amount, t.description, t.created_at]))}><Download className="mr-1 h-4 w-4" /> CSV</Button>}>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or description" className="h-9 max-w-xs" aria-label="Search transactions" />
        <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
          <option value="all">All types</option>
          {[...new Set([...types, type !== "all" ? type : ""])].filter(Boolean).map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </select>
        <span className="ml-auto self-center text-xs text-muted-foreground">{rows.length} rows · net {ksh(total)}</span>
      </div>
      {txs.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : txs.error ? <p className="text-sm text-lose">Could not load transactions.</p> : (
        <div className="max-h-[600px] overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Player</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Description</TableHead><TableHead>When</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id}><TableCell className="text-xs">{nameFor(profiles, t.user_id)}</TableCell><TableCell className="text-xs">{t.type.replace(/_/g, " ")}</TableCell><TableCell className={`text-right text-xs font-bold ${t.amount >= 0 ? "text-win" : "text-lose"}`}>{ksh(t.amount)}</TableCell><TableCell className="text-xs">{t.description}</TableCell><TableCell className="text-xs text-muted-foreground">{when(t.created_at)}</TableCell></TableRow>
              ))}
              {!rows.length && <TableRow><TableCell colSpan={5} className="text-center text-xs text-muted-foreground">No transactions</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}
    </Section>
  );
};

/* ---------- Player profile with private notes ---------- */
type Note = { id: string; user_id: string; author_id: string; note: string; created_at: string };
export const PlayerPanel = ({ profiles, matches, playerId, onPick }: Common & { playerId: string | null; onPick: (id: string | null) => void }) => {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState("");
  const p = profiles.find((x) => x.user_id === playerId) as (ProfileLite & { email?: string | null; banned_at?: string | null }) | undefined;
  const details = useQuery({
    queryKey: ["admin", "player", playerId],
    enabled: !!playerId,
    queryFn: async () => {
      const [tx, trades, notes, wd, logs, dep] = await Promise.all([
        supabase.from("transactions").select("id,user_id,type,amount,description,created_at").eq("user_id", playerId!).order("created_at", { ascending: false }).limit(200),
        supabase.from("coin_positions").select("*").eq("user_id", playerId!).order("placed_at", { ascending: false }).limit(200),
        supabase.from("admin_user_notes").select("*").eq("user_id", playerId!).order("created_at", { ascending: false }),
        supabase.from("wallet_withdrawals").select("id,amount,fee,status,created_at").eq("user_id", playerId!).order("created_at", { ascending: false }).limit(100),
        supabase.from("activity_logs").select("id,event,detail,created_at").eq("user_id", playerId!).order("created_at", { ascending: false }).limit(100),
        supabase.from("mpesa_transactions").select("amount,status,coins_credited").eq("user_id", playerId!).limit(500),
      ]);
      const err = tx.error || trades.error || notes.error || wd.error || logs.error || dep.error;
      if (err) throw err;
      return { tx: (tx.data || []) as Tx[], trades: (trades.data || []) as Trade[], notes: (notes.data || []) as Note[], withdrawals: wd.data || [], logs: logs.data || [], deposits: dep.data || [] };
    },
  });
  const addNote = useMutation({
    mutationFn: async () => {
      const note = draft.trim();
      if (!note) throw new Error("Write a note first");
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("admin_user_notes").insert({ user_id: playerId!, note: note.slice(0, 1000), author_id: u.user!.id });
      if (error) throw error;
    },
    onSuccess: () => { setDraft(""); toast.success("Note saved"); void qc.invalidateQueries({ queryKey: ["admin", "player", playerId] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const delNote = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("admin_user_notes").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "player", playerId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!playerId || !p) {
    const needle = q.trim().toLowerCase();
    const list = profiles.filter((x) => !needle || x.phone.includes(needle) || (x.username || "").toLowerCase().includes(needle)).slice(0, 50);
    return (
      <Section title="Find a player">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Username or phone" className="mb-3 max-w-sm" aria-label="Find a player" />
        <Table><TableBody>
          {list.map((x) => (
            <TableRow key={x.user_id} className="cursor-pointer" onClick={() => onPick(x.user_id)}>
              <TableCell className="text-xs font-bold">{x.username || "—"}</TableCell><TableCell className="font-mono text-xs">{x.phone}</TableCell><TableCell className="text-right text-xs">{ksh(x.coins)}</TableCell><TableCell className="text-right"><Button size="sm" variant="outline">Open</Button></TableCell>
            </TableRow>
          ))}
        </TableBody></Table>
      </Section>
    );
  }

  const own = matches.filter((m) => m.creator_id === p.user_id || m.opponent_id === p.user_id);
  const finished = own.filter((m) => m.status === "finished" && m.opponent_id);
  const wins = finished.filter((m) => m.winner_id === p.user_id).length;
  const draws = finished.filter((m) => !m.winner_id).length;
  const tx = details.data?.tx || [];
  const deposited = (details.data?.deposits || []).filter((d) => d.coins_credited).reduce((s, d) => s + d.amount, 0);
  const tradePnl = (details.data?.trades || []).filter((t) => t.status === "closed").reduce((s, t) => s + (t.pnl || 0), 0);
  const withdrawn = (details.data?.withdrawals || []).filter((w: { status: string }) => w.status === "paid").reduce((s: number, w: { amount: number }) => s + w.amount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onPick(null)}><X className="mr-1 h-4 w-4" /> All players</Button>
        <h2 className="font-display text-xl font-black">{p.username || `+${p.phone}`}</h2>
        {p.banned && <span className="rounded-full bg-lose/20 px-2 py-0.5 text-[10px] font-bold text-lose">banned</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Balance" value={ksh(p.coins)} tone="text-coin" />
        <Stat label="Phone" value={`+${p.phone}`} />
        <Stat label="Email" value={p.email || "—"} />
        <Stat label="Joined" value={new Date(p.created_at).toLocaleDateString()} />
        <Stat label="Last active" value={when(p.last_active)} />
        <Stat label="Matches" value={own.length} />
        <Stat label="Wins / losses / draws" value={`${wins} / ${finished.length - wins - draws} / ${draws}`} />
        <Stat label="Win rate" value={finished.length ? `${Math.round((wins / finished.length) * 100)}%` : "—"} />
        <Stat label="Deposited" value={ksh(deposited)} />
        <Stat label="Withdrawn" value={ksh(withdrawn)} />
        <Stat label="Trading result" value={ksh(tradePnl)} tone={tradePnl >= 0 ? "text-win" : "text-lose"} />
      </div>

      <Section title="Private notes">
        <p className="mb-2 text-xs text-muted-foreground">Only admins can see these. Players never see them.</p>
        <form className="mb-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); addNote.mutate(); }}>
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} placeholder="Write a note about this player" aria-label="New note" />
          <Button size="sm" type="submit" className="self-end" disabled={addNote.isPending}>Save note</Button>
        </form>
        {(details.data?.notes || []).map((n) => (
          <div key={n.id} className="mb-2 flex items-start justify-between gap-2 rounded-md border border-border/60 p-2">
            <div><p className="whitespace-pre-wrap text-sm">{n.note}</p><p className="text-[10px] text-muted-foreground">{when(n.created_at)}</p></div>
            <Button size="sm" variant="ghost" aria-label="Delete note" onClick={() => delNote.mutate(n.id)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        {details.isSuccess && !details.data.notes.length && <p className="text-xs text-muted-foreground">No notes yet.</p>}
      </Section>

      {details.isLoading && <p className="text-sm text-muted-foreground">Loading history…</p>}
      {details.error && <p className="text-sm text-lose">Could not load this player's history.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Matches">
          <div className="max-h-80 overflow-auto"><Table><TableBody>
            {own.slice(0, 50).map((m) => (
              <TableRow key={m.id}><TableCell className="text-xs">{gameName(m.game_type)}</TableCell><TableCell className="text-xs">vs {nameFor(profiles, m.creator_id === p.user_id ? m.opponent_id : m.creator_id)}</TableCell><TableCell className="text-xs">{ksh(m.stake)}</TableCell><TableCell className="text-xs">{m.status === "finished" ? (m.winner_id === p.user_id ? "Won" : m.winner_id ? "Lost" : "Draw") : m.status}</TableCell></TableRow>
            ))}
            {!own.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">No matches</TableCell></TableRow>}
          </TableBody></Table></div>
        </Section>
        <Section title="Balance movements">
          <div className="max-h-80 overflow-auto"><Table><TableBody>
            {tx.slice(0, 100).map((t) => (
              <TableRow key={t.id}><TableCell className="text-xs">{t.description}</TableCell><TableCell className={`text-right text-xs font-bold ${t.amount >= 0 ? "text-win" : "text-lose"}`}>{ksh(t.amount)}</TableCell><TableCell className="text-xs text-muted-foreground">{when(t.created_at)}</TableCell></TableRow>
            ))}
            {details.isSuccess && !tx.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table></div>
        </Section>
        <Section title="Trades">
          <div className="max-h-80 overflow-auto"><Table><TableBody>
            {(details.data?.trades || []).slice(0, 100).map((t) => (
              <TableRow key={t.id}><TableCell className="text-xs">{t.side.toUpperCase()} {t.lots}</TableCell><TableCell className="text-xs">{t.status}</TableCell><TableCell className={`text-right text-xs ${(t.pnl || 0) >= 0 ? "text-win" : "text-lose"}`}>{t.pnl == null ? "—" : ksh(t.pnl)}</TableCell></TableRow>
            ))}
            {details.isSuccess && !details.data.trades.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table></div>
        </Section>
        <Section title="Activity">
          <div className="max-h-80 overflow-auto"><Table><TableBody>
            {(details.data?.logs || []).map((l: { id: string; event: string; detail: string | null; created_at: string }) => (
              <TableRow key={l.id}><TableCell className="text-xs">{l.event}</TableCell><TableCell className="text-xs">{l.detail || "—"}</TableCell><TableCell className="text-xs text-muted-foreground">{when(l.created_at)}</TableCell></TableRow>
            ))}
            {details.isSuccess && !details.data.logs.length && <TableRow><TableCell className="text-center text-xs text-muted-foreground">None</TableCell></TableRow>}
          </TableBody></Table></div>
        </Section>
      </div>
    </div>
  );
};
