/* Quixo rules and move scoring, shared by the page and the tests.
 *
 * The board is a 25-character string, row by row: "." blank, "x" or "o".
 * Player 1 plays X and player 2 plays O.
 *
 * A move takes a cube from the edge (blank, or showing your symbol), turns
 * it to your symbol and pushes it back in at an end of the row or column it
 * came from, but never where it was taken from.
 */
(function (root) {
  "use strict";

  const SIZE = 5;
  const EMPTY = ".".repeat(SIZE * SIZE);
  const SYMBOLS = { 1: "x", 2: "o" };
  const WIN = 100000;
  const LINE_WEIGHTS = [0, 1, 4, 12, 40];

  const idx = (r, c) => r * SIZE + c;
  const rc = (i) => [Math.floor(i / SIZE), i % SIZE];
  const isEdge = (i) => {
    const [r, c] = rc(i);
    return r === 0 || c === 0 || r === SIZE - 1 || c === SIZE - 1;
  };
  const EDGE = Array.from({ length: SIZE * SIZE }, (_, i) => i).filter(isEdge);

  const LINES = [];
  for (let k = 0; k < SIZE; k++) {
    LINES.push(Array.from({ length: SIZE }, (_, j) => idx(k, j)));
    LINES.push(Array.from({ length: SIZE }, (_, j) => idx(j, k)));
  }
  LINES.push(Array.from({ length: SIZE }, (_, j) => idx(j, j)));
  LINES.push(Array.from({ length: SIZE }, (_, j) => idx(j, SIZE - 1 - j)));

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);

  /** Where a cube taken from `from` may go back in. */
  function destinations(from) {
    const [r, c] = rc(from);
    const ends = [idx(r, 0), idx(r, SIZE - 1), idx(0, c), idx(SIZE - 1, c)];
    return ends.filter((to, k) => to !== from && ends.indexOf(to) === k);
  }

  function canTake(board, from, player) {
    return isEdge(from) && (board[from] === "." || board[from] === symbolOf(player));
  }

  function getMoves(state, player) {
    if (state.w) return [];
    const moves = [];
    for (const from of EDGE) {
      if (!canTake(state.b, from, player)) continue;
      for (const to of destinations(from)) moves.push({ from, to });
    }
    return moves;
  }

  /** Which way the cubes slide when the cube goes back in at `to`. */
  function pushDirection(from, to) {
    const [fr, fc] = rc(from);
    const [tr, tc] = rc(to);
    if (fr === tr) return tc === 0 ? "right" : "left";
    return tr === 0 ? "down" : "up";
  }

  function slide(board, from, to, symbol) {
    const cells = board.split("");
    const [fr, fc] = rc(from);
    const [tr, tc] = rc(to);
    if (fr === tr) {
      const step = tc > fc ? 1 : -1;
      for (let c = fc; c !== tc; c += step) cells[idx(fr, c)] = cells[idx(fr, c + step)];
    } else {
      const step = tr > fr ? 1 : -1;
      for (let r = fr; r !== tr; r += step) cells[idx(r, fc)] = cells[idx(r + step, fc)];
    }
    cells[to] = symbol;
    return cells.join("");
  }

  function linesOf(board, symbol) {
    return LINES.filter((line) => line.every((i) => board[i] === symbol));
  }

  /** Making a line of your opponent's symbol loses, even if you make your own line too. */
  function winnerAfter(board, player) {
    const mine = symbolOf(player);
    const theirs = symbolOf(other(player));
    if (linesOf(board, theirs).length) return theirs;
    if (linesOf(board, mine).length) return mine;
    return "";
  }

  function isLegal(state, player, move) {
    return (
      !state.w &&
      move &&
      canTake(state.b, move.from, player) &&
      destinations(move.from).includes(move.to)
    );
  }

  function getNextState(state, player, move) {
    if (!isLegal(state, player, move)) return { state, player };
    const b = slide(state.b, move.from, move.to, symbolOf(player));
    return { state: { b, w: winnerAfter(b, player) }, player: other(player) };
  }

  function heuristic(board, symbol) {
    const theirs = symbol === "x" ? "o" : "x";
    let score = 0;
    for (const line of LINES) {
      let mine = 0;
      let blocked = false;
      for (const i of line) {
        if (board[i] === symbol) mine++;
        else if (board[i] === theirs) blocked = true;
      }
      if (!blocked) score += LINE_WEIGHTS[mine] || 0;
      score += mine * 0.5; // cubes you own can't be taken by the other player
    }
    return score;
  }

  /** Higher is better for `player`. Sooner wins score higher. */
  function getStateScore(state, player, movesRemaining) {
    const symbol = symbolOf(player);
    if (state.w === symbol) return WIN + (movesRemaining || 0) * 1000;
    if (state.w) return 0;
    return heuristic(state.b, symbol);
  }

  /** Can the player to move win right now? */
  function hasWinningMove(state, player) {
    const symbol = symbolOf(player);
    return getMoves(state, player).some((m) => getNextState(state, player, m).state.w === symbol);
  }

  /**
   * For the quick one-move ranking (used if the full search fails), which
   * can't see the other player's reply. Check the ranked moves in order: take
   * a win if there is one, otherwise the best move that leaves no winning reply.
   */
  function pickMove(scored, state, player) {
    if (!scored.length) return null;
    const symbol = symbolOf(player);
    const after = scored.map(({ move }) => getNextState(state, player, move).state);
    const win = after.findIndex((s) => s.w === symbol);
    if (win >= 0) return scored[win].move;
    const safe = after.findIndex((s) => !s.w && !hasWinningMove(s, other(player)));
    return scored[safe >= 0 ? safe : 0].move;
  }

  /**
   * The state for a board typed in by hand with `player` to move. A line on it
   * was made by the other player's last move, so `winnerAfter` decides it: if
   * both symbols have a line, the player to move wins.
   */
  function stateFor(board, player) {
    return { b: board, w: winnerAfter(board, other(player)) };
  }

  /**
   * A quick ranking that only looks one move ahead, for when the full search
   * can't be used. Same shape as MinnieMax's scored moves, best first.
   */
  function quickScoredMoves(state, player) {
    const them = other(player);
    return getMoves(state, player)
      .map((move) => {
        const next = getNextState(state, player, move).state;
        return { move, score: getStateScore(next, player, 1) - getStateScore(next, them, 1) };
      })
      .sort((a, b) => b.score - a.score);
  }

  /** A board must hold only ".", "x" and "o", 25 of them. */
  function normalize(state) {
    const b = state && typeof state.b === "string" && /^[.xo]{25}$/.test(state.b) ? state.b : EMPTY;
    const w = state && (state.w === "x" || state.w === "o") ? state.w : "";
    return { b, w };
  }

  /** Every move that leads from the step before to the last one. */
  function lastMoves(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before) return [];
    const state = normalize(before.state);
    return getMoves(state, before.player).filter((m) => getNextState(state, before.player, m).state.b === now.state.b);
  }

  /** The places in the row or column a move slides, from where the cube is taken to where it goes back in. */
  function pathOf({ from, to }) {
    const [fr, fc] = rc(from), [tr, tc] = rc(to);
    const steps = Math.max(Math.abs(tr - fr), Math.abs(tc - fc));
    return Array.from({ length: steps + 1 }, (_, k) => idx(fr + Math.sign(tr - fr) * k, fc + Math.sign(tc - fc) * k));
  }

  /**
   * Where the last cube was pushed in, to mark it on the board. -1 when there's nothing to show (a
   * new game, an edited board) or no way to tell: now and then two moves make the same board.
   */
  function lastMove(history) {
    const places = new Set(lastMoves(history).map((m) => m.to));
    return places.size === 1 ? [...places][0] : -1;
  }

  const api = {
    SIZE, EMPTY, EDGE, LINES, WIN,
    idx, rc, isEdge, symbolOf, other, destinations, canTake, getMoves, pushDirection,
    slide, linesOf, winnerAfter, isLegal, getNextState, heuristic, getStateScore, normalize,
    hasWinningMove, pickMove, stateFor, quickScoredMoves,
    initialState: () => ({ b: EMPTY, w: "" }), lastMoves, pathOf, lastMove,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Quixo = api;
})(this);
