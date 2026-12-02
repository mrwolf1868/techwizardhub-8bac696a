import { Chess } from "chess.js";
import { initialDraughts } from "./draughts";
import { GOMOKU_SIZE, OWARE_START, REVERSI_START } from "../../supabase/functions/_shared/boardGames";

export type GameId = "chess" | "draughts" | "tictactoe" | "connect4" | "reversi" | "gomoku" | "oware" | "quiz";
/** Games the AI rules helper explains. */
export type RulesGame = Exclude<GameId, "quiz">;
export const hasRulesHelper = (id: string): id is RulesGame => ["chess", "draughts", "tictactoe", "connect4", "reversi", "gomoku", "oware"].includes(id);
export type Seat = "w" | "b"; // w = match creator (cream, moves first), b = opponent (black)

export const GAME_IDS: GameId[] = ["chess", "draughts", "tictactoe", "connect4", "reversi", "gomoku", "oware", "quiz"];
export const isGameId = (value: string | undefined): value is GameId => !!value && (GAME_IDS as string[]).includes(value);

const NAMES = { chess: "Chess", draughts: "Draughts", tictactoe: "Tic-Tac-Toe", connect4: "Connect Four", reversi: "Reversi", gomoku: "Five in a Row", oware: "Oware", quiz: "Math Quiz", cointrade: "Coin Trade" } as Record<string, string>;
export const gameName = (id: string) => NAMES[id] ?? id;

export const initialGameState = (game: GameId) =>
  game === "quiz" ? "{}" : game === "chess" ? new Chess().fen() : game === "draughts" ? initialDraughts() : game === "tictactoe" ? ".".repeat(9)
  : game === "reversi" ? REVERSI_START : game === "gomoku" ? ".".repeat(GOMOKU_SIZE * GOMOKU_SIZE) : game === "oware" ? OWARE_START : ".".repeat(42);

// Browser and server share exactly the same grid-game rules.
export { tttWinner, tttPlay, C4_ROWS, C4_COLS, c4Drop, c4Winner, gridOutcome } from "../../supabase/functions/_shared/gridGames";
export { REVERSI_START, reversiMoves, reversiPlay, reversiCanPass, reversiOutcome, GOMOKU_SIZE, gomokuPlay, gomokuWinner, gomokuOutcome, OWARE_START, parseOware, owareRow, owareMoves, owarePlay, owareOutcome } from "../../supabase/functions/_shared/boardGames";
