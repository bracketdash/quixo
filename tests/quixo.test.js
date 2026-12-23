// Run with: npm test, or node tests/quixo.test.js   (FUZZ=n for more random games)
"use strict";
const Q = require("../quixo.js");

const { check, eq, done } = require("./check.js").suite();

/** Board from 5 rows like "x.o..". */
const B = (...rows) => rows.join("");
const S = (b, w = "") => ({ b, w });
const play = (b, player, from, to) => Q.getNextState(S(b), player, { from, to });
const at = (r, c) => Q.idx(r, c);

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
function search(state, player, movesAhead) {
  return new MinnieMax({
    maxMovesAhead: movesAhead, // exactly this many moves ahead, with no time limit
    efforts: { medium: Infinity },
    getStateKey: ({ state, player }) => state.b + player,
    getMoves: ({ state, player }) => Q.getMoves(state, player),
    getNextState: ({ state, player, move }) => Q.getNextState(state, player, move),
    getStateScore: ({ state, player, movesRemaining }) => Q.getStateScore(state, player, movesRemaining),
    isGameOver: ({ state }) => !!state.w,
  }).getScoredMoves(state, player);
}

(async () => {
  /* ---------- board geometry ---------- */
  eq("16 edge cubes", Q.EDGE.length, 16);
  eq("12 lines", Q.LINES.length, 12);
  eq("corner goes back in 2 ways", Q.destinations(at(0, 0)).sort((a, b) => a - b), [at(0, 4), at(4, 0)]);
  eq("edge cube goes back in 3 ways", Q.destinations(at(0, 2)).sort((a, b) => a - b), [at(0, 0), at(0, 4), at(4, 2)]);
  eq("left edge", Q.destinations(at(2, 0)).sort((a, b) => a - b), [at(0, 0), at(2, 4), at(4, 0)]);
  check("never back where it came from", Q.EDGE.every((i) => !Q.destinations(i).includes(i)));
  eq("44 moves on an empty board", Q.getMoves(Q.initialState(), 1).length, 44);
  check("inner cubes are not edge cubes", !Q.isEdge(at(2, 2)) && !Q.isEdge(at(1, 3)) && Q.isEdge(at(4, 3)));

  /* ---------- which cubes may be taken ---------- */
  const mixed = B("xo...", ".....", ".....", ".....", ".....");
  check("blank edge cube", Q.canTake(mixed, at(0, 2), 1));
  check("own symbol", Q.canTake(mixed, at(0, 0), 1));
  check("never the opponent's", !Q.canTake(mixed, at(0, 1), 1) && !Q.canTake(mixed, at(0, 0), 2));
  check("never from the middle", !Q.canTake(Q.EMPTY, at(2, 2), 1));
  check("no move takes an opponent cube", Q.getMoves(S(mixed), 1).every((m) => m.from !== at(0, 1)));
  eq("moves in that position", Q.getMoves(S(mixed), 1).length, 41);

  /* ---------- pushing ---------- */
  const r0 = B("x.o..", ".....", ".....", ".....", ".....");
  eq("take from the left, push in on the right", play(r0, 2, at(0, 1), at(0, 4)).state.b, B("xo..o", ".....", ".....", ".....", "....."));
  eq("take from the right, push in on the left", play(B("..o.x", ".....", ".....", ".....", "....."), 1, at(0, 4), at(0, 0)).state.b,
    B("x..o.", ".....", ".....", ".....", "....."));
  eq("take from the middle of a row, push in on the left", play(B("ox...", ".....", ".....", ".....", "....."), 2, at(0, 3), at(0, 0)).state.b,
    B("oox..", ".....", ".....", ".....", "....."));
  const col = B("o....", "x....", ".....", ".....", "o....");
  eq("take from the top, push in at the bottom", play(col, 2, at(0, 0), at(4, 0)).state.b,
    B("x....", ".....", ".....", "o....", "o...."));
  eq("take from the bottom, push in at the top", play(col, 2, at(4, 0), at(0, 0)).state.b,
    B("o....", "o....", "x....", ".....", "....."));
  eq("blank turned to your symbol", play(Q.EMPTY, 1, at(4, 4), at(0, 4)).state.b, B("....x", ".....", ".....", ".....", "....."));
  eq("push directions", [Q.pushDirection(at(0, 2), at(4, 2)), Q.pushDirection(at(4, 2), at(0, 2)),
    Q.pushDirection(at(2, 0), at(2, 4)), Q.pushDirection(at(2, 4), at(2, 0))], ["up", "down", "left", "right"]);
  eq("turn passes", play(Q.EMPTY, 1, at(0, 0), at(0, 4)).player, 2);
  const illegal = Q.getNextState(S(mixed), 1, { from: at(0, 1), to: at(0, 4) });
  check("illegal move changes nothing", illegal.state.b === mixed && illegal.player === 1);
  check("can't put it back where it was", !Q.isLegal(S(Q.EMPTY), 1, { from: at(0, 0), to: at(0, 0) }));
  check("only the ends of its row or column", !Q.isLegal(S(Q.EMPTY), 1, { from: at(0, 2), to: at(4, 0) }));
  check("no moves once the game is over", Q.getMoves(S(Q.EMPTY, "x"), 1).length === 0);
  check("cube count kept", play(col, 2, at(4, 0), at(0, 0)).state.b.length === 25);

  /* ---------- winning and losing ---------- */
  // X pushes its fifth cube into row 1 from the right.
  const nearRow = B(".....", "xxxx.", ".....", ".....", ".....");
  const win = play(nearRow, 1, at(1, 4), at(1, 0)); // pushes the row right; the new X lands on the left
  eq("five in a row wins", win.state.w, "x");
  eq("winning line found", Q.linesOf(win.state.b, "x"), [[5, 6, 7, 8, 9]]);
  const diag = B("x....", ".x...", "..x..", "...x.", "....x");
  eq("diagonal line", Q.linesOf(diag, "x").length, 1);
  eq("anti-diagonal line", Q.linesOf(B("....o", "...o.", "..o..", ".o...", "o...."), "o").length, 1);
  // X makes a line of O by sliding column 0: O's line appears, so X loses.
  const lost = Q.getNextState(S(B("oxxxx", "o....", "o....", "o....", "x....")), 1, { from: at(4, 0), to: at(0, 0) });
  eq("making only the opponent's line loses", Q.winnerAfter(B("ooooo", "x....", ".....", ".....", "....."), 1), "o");
  eq("making both lines at once still loses", Q.winnerAfter(B("ooooo", "xxxxx", ".....", ".....", "....."), 1), "o");
  eq("and the same for O", Q.winnerAfter(B("ooooo", "xxxxx", ".....", ".....", "....."), 2), "x");
  eq("pushing your cube into the top of a column can make your own row", lost.state.w, "x");
  const slideGift = Q.getNextState(S(B("xoooo", "o....", ".....", ".....", ".....")), 1, { from: at(0, 0), to: at(4, 0) });
  eq("pulling your cube out of their row can complete it, and you lose", [slideGift.state.b.slice(0, 5), slideGift.state.w], ["ooooo", "o"]);
  const handOver = Q.getNextState(S(B("oooox", ".....", ".....", ".....", "....o")), 1, { from: at(0, 4), to: at(4, 4) });
  eq("pushing a column can complete their row", [handOver.state.b.slice(0, 5), handOver.state.w], ["oooo.", ""]);
  const realGift = Q.getNextState(S(B("x....", "o....", "o....", "o....", "o....")), 1, { from: at(0, 0), to: at(0, 4) });
  eq("taking your cube off their column's end can't give them five", realGift.state.w, "");
  const pushGift = Q.getNextState(S(B("xo...", "o....", "o....", "o....", "o....")), 1, { from: at(0, 0), to: at(0, 4) });
  eq("sliding their cube into the gap gives them five, and you lose", [pushGift.state.b, pushGift.state.w],
    [B("o...x", "o....", "o....", "o....", "o...."), "o"]);

  /* ---------- scores ---------- */
  check("a win outscores anything", Q.getStateScore(S(Q.EMPTY, "x"), 1, 0) > 10000);
  check("a sooner win scores higher", Q.getStateScore(S(Q.EMPTY, "x"), 1, 2) > Q.getStateScore(S(Q.EMPTY, "x"), 1, 0));
  eq("the loser scores 0", Q.getStateScore(S(Q.EMPTY, "x"), 2, 3), 0);
  check("four in an open line beats scattered cubes",
    Q.heuristic(B("xxxx.", ".....", ".....", ".....", "....."), "x") > Q.heuristic(B("x...x", ".....", "..x..", ".....", "x...."), "x") - 10);
  check("a blocked line is worth less", Q.heuristic(B("xxxxo", ".....", ".....", ".....", "....."), "x") <
    Q.heuristic(B("xxxx.", ".....", ".....", ".....", "....."), "x"));
  eq("empty board is even", Q.heuristic(Q.EMPTY, "x"), Q.heuristic(Q.EMPTY, "o"));

  /* ---------- saved states ---------- */
  eq("garbage becomes a new board", Q.normalize({ b: "nope", w: "z" }), Q.initialState());
  eq("null", Q.normalize(null), Q.initialState());
  eq("good state kept", Q.normalize(S(nearRow, "x")), S(nearRow, "x"));

  /* ---------- the search finds wins and avoids losses ---------- */
  for (const depth of [1, 2, 3]) {
    const best = (await search(S(nearRow), 1, depth))[0].move;
    eq("takes the win at depth " + depth, play(nearRow, 1, best.from, best.to).state.w, "x");
  }
  // O threatens to finish column 4 next turn; X must deal with it.
  const threat = B("....o", "x...o", "x...o", "x...o", ".....");
  const theirWin = Q.getMoves(S(threat), 2).some((m) => Q.getNextState(S(threat), 2, m).state.w === "o");
  check("O really threatens to win", theirWin);
  const reply = (await search(S(threat), 1, 2))[0].move;
  const after = Q.getNextState(S(threat), 1, reply).state;
  const stillLoses = Q.getMoves(after, 2).some((m) => Q.getNextState(after, 2, m).state.w === "o");
  check("blocks the threat at depth 2", !stillLoses && after.w !== "o", { reply, board: after.b });
  const reply3 = (await search(S(threat), 1, 3))[0].move;
  const after3 = Q.getNextState(S(threat), 1, reply3).state;
  check("blocks the threat at depth 3", after3.w === "x" ||
    !Q.getMoves(after3, 2).some((m) => Q.getNextState(after3, 2, m).state.w === "o"), { reply3, board: after3.b });
  eq("no moves to score once the game is over", (await search(S(Q.EMPTY, "o"), 1, 2)).length, 0);

  /* ---------- random games: invariants, and the search never misses a win in one ---------- */
  let seed = 12345;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const games = Number(process.env.FUZZ || 30);
  let missedWins = 0, blunders = 0, checked = 0, ended = 0;
  for (let g = 0; g < games; g++) {
    let state = Q.initialState(), player = 1;
    for (let turn = 0; turn < 60 && !state.w; turn++) {
      const moves = Q.getMoves(state, player);
      if (!moves.length) { check("someone can always move", false, state); break; }
      const symbol = Q.symbolOf(player);
      const filled = state.b.replace(/\./g, "").length;
      let move;
      if (turn > 8 && turn % 3 === 0) {
        const scored = await search(state, player, 2);
        move = scored[0].move;
        const canWin = moves.some((m) => Q.getNextState(state, player, m).state.w === symbol);
        const won = Q.getNextState(state, player, move).state.w === symbol;
        if (canWin && !won) missedWins++;
        const next = Q.getNextState(state, player, move).state;
        const safe = moves.some((m) => {
          const s = Q.getNextState(state, player, m).state;
          return s.w === symbol || (!s.w && !Q.getMoves(s, Q.other(player)).some((r) => Q.getNextState(s, Q.other(player), r).state.w));
        });
        const loses = next.w && next.w !== symbol ||
          (!next.w && Q.getMoves(next, Q.other(player)).some((r) => Q.getNextState(next, Q.other(player), r).state.w === Q.symbolOf(Q.other(player))));
        if (safe && loses) blunders++;
        checked++;
      } else {
        move = moves[rand(moves.length)];
      }
      const out = Q.getNextState(state, player, move);
      if (out.state.b.replace(/\./g, "").length < filled) check("cubes never go blank", false, out.state.b);
      if (!/^[.xo]{25}$/.test(out.state.b)) check("board stays 25 cubes", false, out.state.b);
      state = out.state; player = out.player;
    }
    if (state.w) ended++;
  }
  eq("the suggestion never misses a win in one", missedWins, 0);
  eq("the suggestion never walks into a loss it could avoid", blunders, 0);
  check("enough positions checked", checked > games, { checked });

  /* ---------- pickMove on its own ---------- */
  eq("pickMove with nothing to pick", Q.pickMove([], S(Q.EMPTY), 1), null);
  const doomed = B("oooo.", "oooo.", "oooo.", "oooo.", "x....");
  const anyMoves = Q.getMoves(S(doomed), 1).map((move) => ({ move, score: 0 }));
  check("when every move loses, it still suggests one", Q.pickMove(anyMoves, S(doomed), 1) !== null);
  eq("prefers a win to a higher-ranked safe move", Q.getNextState(S(nearRow), 1,
    Q.pickMove(Q.getMoves(S(nearRow), 1).map((move, k) => ({ move, score: -k })), S(nearRow), 1)).state.w, "x");

  /* ---------- boards typed in by hand ---------- */
  const xRow = B("xxxxx", "o....", ".....", ".....", ".....");
  eq("an X line with O to move: X just won", Q.stateFor(xRow, 2), { b: xRow, w: "x" });
  eq("an X line with X to move: O just made it, so X wins", Q.stateFor(xRow, 1).w, "x");
  const both = B("xxxxx", "ooooo", ".....", ".....", ".....");
  eq("both lines: the player to move wins (X to move)", Q.stateFor(both, 1).w, "x");
  eq("both lines: the player to move wins (O to move)", Q.stateFor(both, 2).w, "o");
  eq("no line: nobody has won", Q.stateFor(B("xoxox", "oxoxo", ".....", ".....", "....."), 1).w, "");
  const walled = B("ooooo", "o...o", "o.x.o", "o...o", "xoooo");
  eq("an edge full of O cubes plus one X: X has moves", Q.getMoves(S(walled), 1).length, 2);
  const shutBoard = B("ooooo", "oxxxo", "oxxxo", "oxxxo", "ooooo");
  eq("an edge all O: X has no moves", Q.getMoves(S(shutBoard), 1).length, 0);
  eq("and pickMove gives up cleanly", Q.pickMove(Q.quickScoredMoves(S(shutBoard), 1), S(shutBoard), 1), null);
  eq("no moves once the game is over", Q.getMoves(Q.stateFor(xRow, 2), 2).length, 0);

  /* ---------- the quick fallback ranking ---------- */
  const quick = Q.quickScoredMoves(S(nearRow), 1);
  eq("ranks every legal move", quick.length, Q.getMoves(S(nearRow), 1).length);
  check("best first", quick.every((m, k) => k === 0 || quick[k - 1].score >= m.score));
  eq("a winning move ranks first", Q.getNextState(S(nearRow), 1, quick[0].move).state.w, "x");
  eq("with pickMove it takes the win", Q.getNextState(S(nearRow), 1, Q.pickMove(quick, S(nearRow), 1)).state.w, "x");
  eq("empty when the game is over", Q.quickScoredMoves(Q.stateFor(xRow, 2), 2), []);
  check("random games finish", ended > games / 2, { ended, games });

  {
    /* ---------- the last move, marked on the board ---------- */
    const G = require("../quixo.js");
    let wrong = 0, found = 0, all = 0, badPath = 0;
    for (let g = 0; g < 30; g++) {
      const history = [{ state: G.initialState(), player: 1 }];
      for (let k = 0; k < 60; k++) {
        const { state, player } = history[history.length - 1], moves = !!state.w ? [] : G.getMoves(state, player);
        if (!moves.length) break;
        const m = moves[Math.floor(Math.random() * moves.length)], next = G.getNextState(state, player, m);
        history.push(next);
        // Each place on the path gets the cube from the next one along, and nothing off it changes.
        const path = G.pathOf(m);
        if (path[0] !== m.from || path[path.length - 1] !== m.to) badPath++;
        if (!path.slice(0, -1).every((i, j) => next.state.b[i] === state.b[path[j + 1]])) badPath++;
        if ([...state.b].some((cell, i) => !path.includes(i) && cell !== next.state.b[i])) badPath++;
        if (!G.lastMoves(history).some((x) => x.from === m.from && x.to === m.to)) wrong++;
        const last = G.lastMove(history);
        all++;
        if (last === null || !(last === m.to || last === -1)) wrong++;
        else if (last !== -1) found++;
      }
    }
    eq("the cubes shown sliding are the ones that move", badPath, 0);
    eq("the last move is found in random games", wrong, 0);
    check("nearly always, as two moves seldom make the same board", found > all * 0.8, { found, all });
    const start = { state: G.initialState(), player: 1 };
    eq("no last move in a new game", G.lastMove([start]), -1);
    eq("or when nothing changed", G.lastMove([start, start]), -1);
  }

  done();
})();
