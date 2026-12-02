/** Rules for Reversi, Five in a Row and Oware, shared by the browser and the game-move function. */
export type Seat = "w" | "b";
export type Outcome = "win" | "draw" | "loss" | "";
const other = (s: Seat): Seat => (s === "w" ? "b" : "w");
const count = (s: string, ch: string) => s.split("").filter((c) => c === ch).length;

/* ---------- Reversi: 8x8, "." empty, cream (w) moves first ---------- */
export const REVERSI_START = ".".repeat(27) + "wb" + ".".repeat(6) + "bw" + ".".repeat(27);
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const flipsFor = (s: string, cell: number, seat: Seat): number[] => {
  if (cell < 0 || cell > 63 || s[cell] !== ".") return [];
  const r0 = Math.floor(cell / 8), c0 = cell % 8, opp = other(seat), all: number[] = [];
  for (const [dr, dc] of DIRS) {
    const line: number[] = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && s[r * 8 + c] === opp) { line.push(r * 8 + c); r += dr; c += dc; }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && s[r * 8 + c] === seat) all.push(...line);
  }
  return all;
};
export const reversiMoves = (s: string, seat: Seat): number[] => {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) if (flipsFor(s, i, seat).length) out.push(i);
  return out;
};
/** Place a disc and flip the captured line(s); null when the move flips nothing. */
export const reversiPlay = (s: string, cell: number, seat: Seat): string | null => {
  const flips = flipsFor(s, cell, seat);
  if (!flips.length) return null;
  const b = s.split("");
  b[cell] = seat;
  for (const i of flips) b[i] = seat;
  return b.join("");
};
/** A player with no legal move must pass, unless the game is already over. */
export const reversiCanPass = (s: string, seat: Seat) => reversiMoves(s, seat).length === 0 && reversiMoves(s, other(seat)).length > 0;
export const reversiOutcome = (next: string, mover: Seat): Outcome => {
  if (reversiMoves(next, "w").length || reversiMoves(next, "b").length) return "";
  const mine = count(next, mover), theirs = count(next, other(mover));
  return mine > theirs ? "win" : mine === theirs ? "draw" : "loss";
};

/* ---------- Five in a Row: 15x15, five or more in a line wins ---------- */
export const GOMOKU_SIZE = 15;
export const gomokuPlay = (s: string, cell: number, seat: Seat): string | null => {
  if (cell < 0 || cell >= GOMOKU_SIZE * GOMOKU_SIZE || s[cell] !== "." || gomokuWinner(s)) return null;
  return s.slice(0, cell) + seat + s.slice(cell + 1);
};
export const gomokuWinner = (s: string): Seat | null => {
  const N = GOMOKU_SIZE;
  const at = (r: number, c: number) => (r >= 0 && r < N && c >= 0 && c < N ? s[r * N + c] : "");
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const p = at(r, c);
    if (p !== "w" && p !== "b") continue;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      if ([1, 2, 3, 4].every((k) => at(r + dr * k, c + dc * k) === p)) return p as Seat;
    }
  }
  return null;
};
export const gomokuOutcome = (next: string): Outcome => (gomokuWinner(next) ? "win" : next.includes(".") ? "" : "draw");

/* ---------- Oware (Abapa): 12 pits, 4 seeds each ----------
 * State: "p0,...,p11,storeW,storeB,moves". Pits 0-5 belong to cream (w), 6-11 to black (b);
 * seeds travel 0→11 and wrap around. 25 seeds wins; after 200 moves each side keeps its own row. */
export const OWARE_START = "4,4,4,4,4,4,4,4,4,4,4,4,0,0,0";
export const OWARE_MAX_MOVES = 200;
export type OwareState = { pits: number[]; store: { w: number; b: number }; moves: number };
export const parseOware = (s: string): OwareState | null => {
  if (!/^\d{1,2}(,\d{1,2}){13},\d{1,3}$/.test(s)) return null;
  const n = s.split(",").map(Number);
  if (n.slice(0, 14).reduce((a, b) => a + b, 0) !== 48) return null;
  return { pits: n.slice(0, 12), store: { w: n[12], b: n[13] }, moves: n[14] };
};
const formatOware = (o: OwareState) => [...o.pits, o.store.w, o.store.b, o.moves].join(",");
export const owareRow = (seat: Seat) => (seat === "w" ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11]);
const rowSeeds = (pits: number[], seat: Seat) => owareRow(seat).reduce((t, i) => t + pits[i], 0);
const sow = (o: OwareState, pit: number, seat: Seat): OwareState => {
  const pits = [...o.pits];
  let seeds = pits[pit], i = pit;
  pits[pit] = 0;
  while (seeds > 0) { i = (i + 1) % 12; if (i === pit) continue; pits[i]++; seeds--; }
  const oppRow = owareRow(other(seat));
  let gained = 0;
  const captured = [...pits];
  let j = i;
  while (oppRow.includes(j) && (captured[j] === 2 || captured[j] === 3)) { gained += captured[j]; captured[j] = 0; j = (j + 11) % 12; }
  // Grand slam: taking every seed from the opponent's row is allowed, but nothing is captured.
  const keep = gained > 0 && rowSeeds(captured, other(seat)) > 0;
  return { pits: keep ? captured : pits, store: { ...o.store, [seat]: o.store[seat] + (keep ? gained : 0) }, moves: o.moves + 1 };
};
/** Pits the player may sow; when the opponent's row is empty, only moves that give them seeds count. */
export const owareMoves = (s: string, seat: Seat): number[] => {
  const o = parseOware(s);
  if (!o || owareFinished(o)) return [];
  const own = owareRow(seat).filter((i) => o.pits[i] > 0);
  if (rowSeeds(o.pits, other(seat)) > 0) return own;
  return own.filter((i) => rowSeeds(sow(o, i, seat).pits, other(seat)) > 0);
};
const owareFinished = (o: OwareState) => o.store.w > 24 || o.store.b > 24 || (o.store.w === 24 && o.store.b === 24);
const collect = (o: OwareState): OwareState => {
  const pits = Array(12).fill(0);
  return { pits, store: { w: o.store.w + rowSeeds(o.pits, "w"), b: o.store.b + rowSeeds(o.pits, "b") }, moves: o.moves };
};
export const owarePlay = (s: string, pit: number, seat: Seat): string | null => {
  const o = parseOware(s);
  if (!o || !owareMoves(s, seat).includes(pit)) return null;
  let next = sow(o, pit, seat);
  // The game ends when someone has more than half the seeds, the move limit is reached,
  // or the next player has no legal move; remaining seeds go to the owner of each row.
  if (!owareFinished(next) && (next.moves >= OWARE_MAX_MOVES || owareMoves(formatOware(next), other(seat)).length === 0)) next = collect(next);
  return formatOware(next);
};
export const owareOutcome = (next: string, mover: Seat): Outcome => {
  const o = parseOware(next);
  if (!o) return "";
  const over = owareFinished(o) || o.pits.every((p) => p === 0);
  if (!over) return "";
  const mine = o.store[mover], theirs = o.store[other(mover)];
  return mine > theirs ? "win" : mine === theirs ? "draw" : "loss";
};
