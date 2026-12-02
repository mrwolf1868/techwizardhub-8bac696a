import { describe, expect, it } from "vitest";
import { c4Drop, c4Winner, gridOutcome, initialGameState, tttPlay, tttWinner } from "./games";

describe("tic-tac-toe", () => {
  it("detects a completed row as a win", () => {
    expect(tttWinner("www.b.b..")).toBe("w");
    expect(gridOutcome("tictactoe", "www.b.b..")).toBe("win");
  });
  it("refuses a move on an occupied cell", () => {
    expect(tttPlay("w........", 0, "b")).toBeNull();
  });
  it("reports a full board with no line as a draw", () => {
    expect(gridOutcome("tictactoe", "wbwwbbbwb")).toBe("draw");
  });
});

describe("connect four", () => {
  it("drops a disc to the lowest empty row", () => {
    const next = c4Drop(initialGameState("connect4"), 3, "w")!;
    expect(next.indexOf("w")).toBe(5 * 7 + 3);
  });
  it("detects four in a column", () => {
    let s = initialGameState("connect4");
    for (let k = 0; k < 4; k++) s = c4Drop(s, 0, "b")!;
    expect(c4Winner(s)).toBe("b");
  });
  it("refuses a drop into a full column", () => {
    let s = initialGameState("connect4");
    for (let k = 0; k < 6; k++) s = c4Drop(s, 2, k % 2 ? "w" : "b")!;
    expect(c4Drop(s, 2, "w")).toBeNull();
  });
});

import { GOMOKU_SIZE, OWARE_START, gomokuOutcome, gomokuPlay, owareMoves, owareOutcome, owarePlay, parseOware, reversiCanPass, reversiMoves, reversiOutcome, reversiPlay } from "./games";
import { validateGameMove } from "../../supabase/functions/_shared/validateGameMove";
import { Chess } from "chess.js";

describe("reversi", () => {
  it("starts with four legal moves for cream", () => {
    expect(reversiMoves(initialGameState("reversi"), "w")).toHaveLength(4);
  });
  it("flips the trapped disc", () => {
    const next = reversiPlay(initialGameState("reversi"), 20, "w")!; // row 2, column 4 traps the black disc at 28
    expect(next[20]).toBe("w");
    expect(next[28]).toBe("w");
  });
  it("refuses a move that flips nothing", () => {
    expect(reversiPlay(initialGameState("reversi"), 0, "w")).toBeNull();
  });
  it("lets a player pass only when they have no move", () => {
    const stuck = "wb" + ".".repeat(62); // cream cannot move, black can capture... none either
    expect(reversiCanPass(initialGameState("reversi"), "w")).toBe(false);
    expect(reversiCanPass(stuck, "w")).toBe(false);
  });
  it("gives the win to whoever has more discs when nobody can move", () => {
    const full = "w".repeat(40) + "b".repeat(24);
    expect(reversiOutcome(full, "w")).toBe("win");
    expect(reversiOutcome(full, "b")).toBe("loss");
    expect(reversiOutcome("w".repeat(32) + "b".repeat(32), "b")).toBe("draw");
  });
});

describe("five in a row", () => {
  it("wins with five in a diagonal", () => {
    let s = initialGameState("gomoku");
    for (let k = 0; k < 4; k++) s = gomokuPlay(s, k * (GOMOKU_SIZE + 1), "b")!;
    expect(gomokuOutcome(s)).toBe("");
    s = gomokuPlay(s, 4 * (GOMOKU_SIZE + 1), "b")!;
    expect(gomokuOutcome(s)).toBe("win");
  });
  it("refuses an occupied point", () => {
    const s = gomokuPlay(initialGameState("gomoku"), 7, "w")!;
    expect(gomokuPlay(s, 7, "b")).toBeNull();
  });
});

describe("oware", () => {
  it("sows four seeds into the next pits", () => {
    const o = parseOware(owarePlay(OWARE_START, 5, "w")!)!;
    expect(o.pits.slice(0, 12)).toEqual([4, 4, 4, 4, 4, 0, 5, 5, 5, 5, 4, 4]);
    expect(o.moves).toBe(1);
  });
  it("only allows a player to sow their own pits", () => {
    expect(owarePlay(OWARE_START, 6, "w")).toBeNull();
    expect(owareMoves(OWARE_START, "b")).toEqual([6, 7, 8, 9, 10, 11]);
  });
  it("captures an opponent pit that ends on 2 or 3", () => {
    // cream pit 5 holds 1 seed; black pit 6 holds 1 so it becomes 2 and is captured
    const s = "4,4,4,4,4,1,1,6,6,6,4,4,0,0,0";
    const o = parseOware(owarePlay(s, 5, "w")!)!;
    expect(o.pits[6]).toBe(0);
    expect(o.store.w).toBe(2);
  });
  it("does not capture every opponent seed (grand slam)", () => {
    const s = "8,8,8,8,1,1,1,0,0,0,0,0,6,7,0";
    const o = parseOware(owarePlay(s, 5, "w")!)!;
    expect(o.pits[6]).toBe(2);
    expect(o.store.w).toBe(6);
  });
  it("declares the player with more than 24 seeds the winner", () => {
    expect(owareOutcome("0,0,0,0,0,0,1,1,1,1,1,1,30,12,40", "w")).toBe("win");
    expect(owareOutcome("0,0,0,0,0,0,1,1,1,1,1,1,30,12,40", "b")).toBe("loss");
  });
});

describe("server move check for the new games", () => {
  const chess = (fen: string) => new Chess(fen);
  it("accepts a legal Reversi move and rejects an illegal one", () => {
    const start = initialGameState("reversi");
    expect(validateGameMove("reversi", start, reversiPlay(start, 20, "w")!, "w", chess)).toBe("");
    expect(() => validateGameMove("reversi", start, start, "w", chess)).toThrow();
  });
  it("rejects an Oware state that was not produced by a real move", () => {
    expect(() => validateGameMove("oware", OWARE_START, "0,0,0,0,0,0,4,4,4,4,4,4,24,0,1", "w", chess)).toThrow();
  });
});
