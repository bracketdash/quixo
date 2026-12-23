const Q = window.Quixo;
const STORAGE_KEY = "quixohelper";
const ARROWS = { down: "▼", up: "▲", right: "▶", left: "◀" };
const NAMES = { x: "X", o: "O" };
const NEXT_CELL = { ".": "x", x: "o", o: "." };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let selected = null;      // index of the cube picked up, if any
let suggestion = null;    // best move for the player to move
let scored = null;        // its score and how far MinnieMax looked, when the full search found it
let note = "";            // why the suggestion is missing or rougher than usual

/* ---------- the board: a 7x7 grid of cubes with push arrows around it ---------- */

const cubes = [];
const slots = []; // { el, to, dir }

for (let R = 0; R < 7; R++) {
  for (let C = 0; C < 7; C++) {
    const el = document.createElement("div");
    const inside = R > 0 && R < 6 && C > 0 && C < 6;
    const corner = (R === 0 || R === 6) && (C === 0 || C === 6);
    if (inside) {
      const i = Q.idx(R - 1, C - 1);
      el.className = "cube";
      el.dataset.i = i;
      el.setAttribute("role", "button");
      cubes[i] = el;
    } else if (corner) {
      el.className = "corner";
    } else {
      let to, dir;
      if (R === 0) { to = Q.idx(0, C - 1); dir = "down"; }
      if (R === 6) { to = Q.idx(4, C - 1); dir = "up"; }
      if (C === 0) { to = Q.idx(R - 1, 0); dir = "right"; }
      if (C === 6) { to = Q.idx(R - 1, 4); dir = "left"; }
      el.className = "slot " + dir;
      el.textContent = ARROWS[dir];
      el.setAttribute("role", "button");
      el.dataset.slot = slots.length;
      slots.push({ el, to, dir });
    }
    boardEl.appendChild(el);
  }
}

const slotFor = (move) =>
  slots.find((s) => s.to === move.to && s.dir === Q.pushDirection(move.from, move.to));

/* ---------- MinnieMax ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: Q.normalize(state), player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) =>
  minnie.editing ? { state: Q.stateFor(minnie.editing.state.b, minnie.editing.player), player: minnie.editing.player } : current(minnie);

function render(minnie) {
  const { state, player } = shown(minnie);
  const symbol = Q.symbolOf(player);
  const drawn = !minnie.editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = !!state.w || drawn;
  const winLines = state.w ? Q.linesOf(state.b, state.w) : [];
  const winCells = new Set([].concat(...winLines));
  const sug = minnie.editing ? null : suggestion;
  const aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move

  const last = minnie.editing || selected !== null ? -1 : Q.lastMove(minnie.history);

  cubes.forEach((el, i) => {
    const cell = state.b[i];
    el.className = "cube" + (cell !== "." ? " " + cell : "");
    const takeable = !minnie.editing && !over && !aiTurn && Q.canTake(state.b, i, player);
    el.classList.toggle("takeable", takeable);
    el.classList.toggle("editable", !!minnie.editing);
    el.classList.toggle("selected", selected === i);
    el.classList.toggle("suggested", !!sug && selected === null && sug.from === i);
    el.classList.toggle("last", i === last);
    el.classList.toggle("won", winCells.has(i));
    const [r, c] = Q.rc(i);
    let label = `${cell === "." ? "Blank" : NAMES[cell]} cube, row ${r + 1}, column ${c + 1}`;
    if (minnie.editing) label += ", tap to change";
    else if (selected === i) label += ", picked up";
    else if (takeable) label += ", can be taken";
    if (el.classList.contains("suggested")) label += ", the best one to take";
    if (i === last) label += ", pushed in last";
    el.setAttribute("aria-label", label);
    // -1 rather than none, so the cube the keyboard is on keeps its focus when it can't be taken.
    el.tabIndex = takeable || minnie.editing ? 0 : -1;
  });

  slots.forEach((s) => {
    const legal = !minnie.editing && selected !== null && Q.isLegal(state, player, { from: selected, to: s.to }) &&
      Q.pushDirection(selected, s.to) === s.dir;
    s.el.classList.toggle("active", legal);
    const suggested = !!sug && slotFor(sug) === s && (selected === null || selected === sug.from);
    s.el.classList.toggle("suggested", suggested);
    const [r, c] = Q.rc(s.to);
    const lane = s.dir === "up" || s.dir === "down" ? `column ${c + 1}` : `row ${r + 1}`;
    s.el.setAttribute("aria-label", `Push ${s.dir} into ${lane}` + (!legal ? ", not available" : suggested ? ", best move" : ""));
    s.el.tabIndex = legal ? 0 : -1; // the arrow just used keeps the keyboard's focus too
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!minnie.editing);
  statusEl.className = "ps-turn" + (over ? " is-over" : "");
  if (drawn) {
    statusEl.textContent = "A draw: the same position came up three times.";
  } else if (over) {
    const mover = Q.symbolOf(Q.other(player));
    statusEl.textContent = state.w === mover
      ? NAMES[state.w] + " wins with five in a row!"
      : NAMES[mover] + " made a line of " + NAMES[state.w] + ", so " + NAMES[state.w] + " wins.";
  } else {
    statusEl.innerHTML = '<span class="mark ' + symbol + '"></span>' + NAMES[symbol] + " to move";
  }

  if (minnie.editing) hintEl.textContent = "Tap a cube to change it: blank, X, O. Tap Done when the board matches yours.";
  else if (over) hintEl.textContent = "Undo a move, edit the board or start a new game.";
  else if (selected !== null) hintEl.textContent = "Tap an arrow to push the cube back in, or tap the cube again to put it down.";
  else if (note) hintEl.textContent = note;
  else if (aiTurn) hintEl.textContent = `MinnieMax is choosing ${NAMES[symbol]}'s move…`;
  else if (!minnie.shouldShowBestMove()) hintEl.textContent = "Your move: take a cube from the edge, then push it back in.";
  else if (suggestion) hintEl.textContent = adviceText(player);
  else hintEl.textContent = "Thinking…";

  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = NAMES[Q.symbolOf(Q.other(player))] + "'s turn instead";
  editEl.textContent = minnie.editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  turnEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!minnie.editing);
  clearEl.hidden = !minnie.editing;
}

/** The suggestion in words, with a forced win or loss when MinnieMax can see one. */
function adviceText(player) {
  const how = "take the highlighted cube and push it in at the blue arrow";
  if (!scored) return `Best move: ${how}.`;
  const { outcome } = MinnieMax.readScore(scored, Q.WIN);
  if (outcome === "win") return `${NAMES[Q.symbolOf(player)]} can force a win: ${how}.`;
  if (outcome === "lose") return `${NAMES[Q.symbolOf(Q.other(player))]} can force a win from here. The highlighted move holds out longest.`;
  return `Best move, looking ${scored.depth === 1 ? "1 move" : `${scored.depth} moves`} ahead: ${how}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
let played = null; // the move just tapped in, for animate()
let seen = null;   // the last step drawn, so only a new move is animated
let moving = [];   // the animations running now

// The move behind each board MinnieMax could go to next. Several moves can make the same board, so the
// board alone doesn't always say which one it played.
const madeBy = new WeakMap();

/** Stop what's playing: the board is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
}

/**
 * Show the last move happening: the cube is taken out, then its row or column slides along as it's
 * pushed back in. The board underneath is already up to date, so the cubes start one space back.
 * Only for a new move, not for Undo, editing or a reload.
 */
function animate(minnie) {
  const { history } = minnie;
  const now = history[history.length - 1], before = history[history.length - 2];
  minnie.minMoveTime = 850 / rate(); // MinnieMax's next move waits for this one to play out
  if (now === seen) return; // only a setting changed
  const isNew = !!before && before === seen, mine = played;
  seen = now;
  played = null;
  stopMoving();
  if (!isNew || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const move = mine || madeBy.get(now.state) || Q.lastMoves(history)[0];
  if (!move) return; // the board was edited, or the turn handed over
  const TAKE = 200, PUSH = 420;
  const run = (el, frames, options) => {
    const a = el.animate(frames, options);
    a.playbackRate = rate();
    moving.push(a);
    return a;
  };

  // The cube as it was, lifted out from where it was taken.
  const taken = cubes[move.from], ghost = document.createElement("div");
  const was = before.state.b[move.from];
  ghost.className = "cube taken" + (was === "." ? "" : " " + was);
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.left = taken.offsetLeft + "px";
  ghost.style.top = taken.offsetTop + "px";
  boardEl.append(ghost);
  const lift = run(ghost, [{ transform: "none", opacity: 1 }, { transform: "scale(1.15)", opacity: 0 }], { duration: TAKE, easing: "ease-in", fill: "forwards" });
  lift.onfinish = lift.oncancel = () => ghost.remove();

  const path = Q.pathOf(move), next = cubes[path[1]];
  const x = next.offsetLeft - taken.offsetLeft, y = next.offsetTop - taken.offsetTop;
  path.forEach((i) => {
    // The cube going back in comes from the arrow's side, a little smaller so it fits there.
    const start = i === move.to
      ? { transform: `translate(${x * 0.78}px, ${y * 0.78}px) scale(0.45)`, opacity: 0 }
      : { transform: `translate(${x}px, ${y}px)` };
    run(cubes[i], [start, { transform: "none" }], { delay: TAKE, duration: PUSH, easing: "ease-in-out", fill: "backwards" });
  });
}

/* ---------- thinking ---------- */

function think(minnie) {
  suggestion = null;
  scored = null;
  note = "";
  render(minnie);
  const { state, player } = current(minnie);
  if (minnie.editing || state.w || minnie.isDrawByRepetition()) return;
  if (!Q.getMoves(state, player).length) {
    note = NAMES[Q.symbolOf(player)] + " has no edge cube it can take, so there is no move to suggest.";
    return render(minnie);
  }
  minnie.getSuggestions().then(
    (moves) => {
      if (!moves) return; // nothing to show, or the board has changed since
      scored = moves[0];
      suggestion = scored.move;
      render(minnie);
    },
    () => {
      // The search failed: a quick one-move suggestion that still won't hand over a win.
      suggestion = Q.pickMove(Q.quickScoredMoves(state, player), state, player);
      note = "Something went wrong while thinking, so this is a quicker suggestion.";
      render(minnie);
    }
  );
}

function play(minnie, move) {
  if (minnie.editing || minnie.isAiTurn()) return;
  const { state, player } = current(minnie);
  if (minnie.isDrawByRepetition() || !Q.isLegal(state, player, move)) return;
  const next = Q.getNextState(state, player, move);
  selected = null;
  played = move;
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (minnie.editing) return minnie.switchTurn();
  const { state, player } = current(minnie);
  minnie.switchTurn(Q.stateFor(state.b, Q.other(player)));
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { state, player } = minnie.editing;
  minnie.stopEditing(Q.stateFor(state.b, player));
}

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This helper is for finding good moves. It isn't a replacement for Quixo, so the best move always shows. To play without it, get the real game.",
  getStateKey: ({ state, player }) => state.b + player,
  initialState: Q.initialState(),
  getMoves: ({ state, player }) => Q.getMoves(state, player),
  getNextState: ({ minnie, state, player, move }) => {
    const next = Q.getNextState(state, player, move);
    if (minnie && state === minnie.getState().state) madeBy.set(next.state, move); // a move from here, not one further ahead
    return next;
  },
  getStateScore: ({ state, player, movesRemaining }) => Q.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => !!state.w,
  onChange: ({ minnie }) => {
    selected = null;
    think(minnie);
    animate(minnie);
  },
  onReady: ({ minnie }) => {
    // A saved game from an older or broken copy: a board that makes sense, and who has won on it.
    minnie.history = minnie.history.map(({ state, player }) => ({ state: Q.stateFor(Q.normalize(state).b, player), player }));
    seen = minnie.getState();
    boardEl.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".cube, .slot")) {
        e.preventDefault();
        e.target.click();
      }
    });
    boardEl.addEventListener("click", (e) => {
      const cube = e.target.closest(".cube");
      const slot = e.target.closest(".slot");
      if (minnie.editing) {
        if (!cube) return;
        const i = Number(cube.dataset.i);
        minnie.editing.state.b = minnie.editing.state.b.slice(0, i) + NEXT_CELL[minnie.editing.state.b[i]] + minnie.editing.state.b.slice(i + 1);
        return render(minnie);
      }
      const { state, player } = current(minnie);
      if (cube) {
        const i = Number(cube.dataset.i);
        if (selected === i) selected = null;
        else if (!state.w && !minnie.isDrawByRepetition() && !minnie.isAiTurn() && Q.canTake(state.b, i, player)) selected = i;
        else selected = null;
        render(minnie);
      } else if (slot && selected !== null) {
        const s = slots[Number(slot.dataset.slot)];
        if (Q.pushDirection(selected, s.to) === s.dir) play(minnie, { from: selected, to: s.to });
      } else if (selected !== null) {
        selected = null;
        render(minnie);
      }
    });
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", stopMoving);
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : minnie.startEditing()));
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.b = Q.EMPTY;
      render(minnie);
    });
    window.QuixoApp = {
      minnie, play,
      get suggestion() { return suggestion; },
      get selected() { return selected; },
      get editing() { return !!minnie.editing; },
      get note() { return note; },
    };
  },
});
