const Q = window.Quixo;
const STORAGE_KEY = "quixohelper";
const ARROWS = { down: "▼", up: "▲", right: "▶", left: "◀" };
const NAMES = { x: "X", o: "O" };
const NEXT_CELL = { ".": "x", x: "o", o: "." };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let selected = null;      // index of the cube picked up, if any
let suggestion = null;    // best move for the player to move
let scored = null;        // its score and how far MinnieMax looked, when the full search found it
let note = "";            // why the suggestion is missing or rougher than usual
let editing = null;       // { b, player, top, length } while the board is being edited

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
  editing ? { state: Q.stateFor(editing.b, editing.player), player: editing.player } : current(minnie);

function render(minnie) {
  const { state, player } = shown(minnie);
  const symbol = Q.symbolOf(player);
  const drawn = !editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = !!state.w || drawn;
  const winLines = state.w ? Q.linesOf(state.b, state.w) : [];
  const winCells = new Set([].concat(...winLines));
  const sug = editing ? null : suggestion;
  const aiTurn = !editing && minnie.isAiTurn(); // MinnieMax is choosing its own move

  cubes.forEach((el, i) => {
    const cell = state.b[i];
    el.className = "cube" + (cell !== "." ? " " + cell : "");
    const takeable = !editing && !over && !aiTurn && Q.canTake(state.b, i, player);
    el.classList.toggle("takeable", takeable);
    el.classList.toggle("editable", !!editing);
    el.classList.toggle("selected", selected === i);
    el.classList.toggle("suggested", !!sug && selected === null && sug.from === i);
    el.classList.toggle("won", winCells.has(i));
    const [r, c] = Q.rc(i);
    let label = `${cell === "." ? "Blank" : NAMES[cell]} cube, row ${r + 1}, column ${c + 1}`;
    if (editing) label += ", tap to change";
    else if (selected === i) label += ", picked up";
    else if (takeable) label += ", can be taken";
    if (el.classList.contains("suggested")) label += ", the best one to take";
    el.setAttribute("aria-label", label);
    // -1 rather than none, so the cube the keyboard is on keeps its focus when it can't be taken.
    el.tabIndex = takeable || editing ? 0 : -1;
  });

  slots.forEach((s) => {
    const legal = !editing && selected !== null && Q.isLegal(state, player, { from: selected, to: s.to }) &&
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
  boardEl.classList.toggle("editing", !!editing);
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

  if (editing) hintEl.textContent = "Tap a cube to change it: blank, X, O. Tap Done when the board matches yours.";
  else if (over) hintEl.textContent = "Undo a move, edit the board or start a new game.";
  else if (selected !== null) hintEl.textContent = "Tap an arrow to push the cube back in, or tap the cube again to put it down.";
  else if (note) hintEl.textContent = note;
  else if (aiTurn) hintEl.textContent = `MinnieMax is choosing ${NAMES[symbol]}'s move…`;
  else if (!minnie.shouldShowBestMove()) hintEl.textContent = "Your move: take a cube from the edge, then push it back in.";
  else if (suggestion) hintEl.textContent = adviceText(player);
  else hintEl.textContent = "Thinking…";

  turnEl.textContent = NAMES[Q.symbolOf(Q.other(player))] + "'s turn instead";
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  turnEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!editing);
  clearEl.hidden = !editing;
}

/** The suggestion in words, with a forced win or loss when MinnieMax can see one. */
function adviceText(player) {
  const how = "take the highlighted cube and push it in at the blue arrow";
  if (!scored) return `Best move: ${how}.`;
  if (scored.score >= Q.WIN) return `${NAMES[Q.symbolOf(player)]} can force a win: ${how}.`;
  if (scored.score <= -Q.WIN) return `${NAMES[Q.symbolOf(Q.other(player))]} can force a win from here. The highlighted move holds out longest.`;
  return `Best move, looking ${scored.depth === 1 ? "1 move" : `${scored.depth} moves`} ahead: ${how}.`;
}

function think(minnie) {
  suggestion = null;
  scored = null;
  note = "";
  render(minnie);
  if (editing) return;
  const { state, player } = current(minnie);
  if (state.w || minnie.isDrawByRepetition()) return;
  if (!Q.getMoves(state, player).length) {
    note = NAMES[Q.symbolOf(player)] + " has no edge cube it can take, so there is no move to suggest.";
    return render(minnie);
  }
  if (!minnie.shouldShowBestMove()) return; // "Highlight best move" is off, or MinnieMax is to move
  minnie.getScoredMoves(state, player).then(
    (moves) => {
      if (!moves || editing || !minnie.shouldShowBestMove()) return; // the board changed while it was waiting to think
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
  if (editing || minnie.isAiTurn()) return;
  const { state, player } = current(minnie);
  if (minnie.isDrawByRepetition() || !Q.isLegal(state, player, move)) return;
  const next = Q.getNextState(state, player, move);
  selected = null;
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  selected = null;
  if (editing) {
    editing.player = Q.other(editing.player);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  const other = Q.other(player);
  minnie.replaceState(Q.stateFor(state.b, other), other);
}

function startEditing(minnie) {
  const { state, player } = current(minnie);
  selected = null;
  editing = { b: state.b, player, top: minnie.getState(), length: minnie.history.length };
  think(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { b, player } = editing;
  const { state, player: was } = current(minnie);
  editing = null;
  if (b !== state.b) minnie.pushState(Q.stateFor(b, player), player);
  else if (player !== was) minnie.replaceState(Q.stateFor(b, player), player);
  else if (minnie.isAiTurn()) minnie.replaceState(state, player); // nothing changed, but MinnieMax was given this side meanwhile
  else think(minnie); // nothing changed: just show the suggestion again
}

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  getStateKey: ({ state, player }) => state.b + player,
  initialState: Q.initialState(),
  getMoves: ({ state, player }) => Q.getMoves(state, player),
  getNextState: ({ state, player, move }) => Q.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => Q.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => !!editing || !!state.w, // MinnieMax waits while the board is being edited
  onChange: ({ minnie }) => {
    selected = null;
    // Undo and New Game drop an unfinished edit; changing how far to think keeps it.
    if (editing && (minnie.history.length !== editing.length || minnie.getState() !== editing.top)) editing = null;
    think(minnie);
  },
  onReady: ({ minnie }) => {
    // A saved game from an older or broken copy: a board that makes sense, and who has won on it.
    minnie.history = minnie.history.map(({ state, player }) => ({ state: Q.stateFor(Q.normalize(state).b, player), player }));
    boardEl.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".cube, .slot")) {
        e.preventDefault();
        e.target.click();
      }
    });
    boardEl.addEventListener("click", (e) => {
      const cube = e.target.closest(".cube");
      const slot = e.target.closest(".slot");
      if (editing) {
        if (!cube) return;
        const i = Number(cube.dataset.i);
        editing.b = editing.b.slice(0, i) + NEXT_CELL[editing.b[i]] + editing.b.slice(i + 1);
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
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (editing ? stopEditing(minnie) : startEditing(minnie)));
    clearEl.addEventListener("click", () => {
      if (!editing) return;
      editing.b = Q.EMPTY;
      render(minnie);
    });
    window.QuixoApp = {
      minnie, play, switchTurn,
      get suggestion() { return suggestion; },
      get selected() { return selected; },
      get editing() { return !!editing; },
      get note() { return note; },
    };
  },
});
