# Quixo Trainer

1. Go here: https://bracketdash.github.io/quixo/
2. Play the game as normal: tap a cube on the edge, then the arrow where it goes back in. Tap the cube again to put it down. X goes first. The line above the board says whose turn it is, and who won. The row or column slides along as the cube goes back in, and the cube pushed in last is yellow. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, the cubes just change.)
3. See the best next move highlighted: the cube to take and the arrow to push it in at, and the hint under the board says when a player can force a win.
4. To match a game already in progress, tap Edit board, tap cubes to cycle them between blank, X and O, then tap Done. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
5. Or play against MinnieMax: the control bar has a row for each player: P1 for X (who moves first) and P2 for O. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best, so the suggested move is the one that holds up against the strongest reply. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds, and it looks as many moves ahead as it can in that time. Beyond that it judges a board by the lines of five each player could still make, and how full each one is. If the search ever fails, it falls back to a quicker suggestion that still takes a win and avoids handing one over.

Cubes get pushed back and forth, so a game could go round in circles: if the same position comes up three times, the game is a draw.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. Both load from jsDelivr, so the folder is just the page, `app.js` (the page's code), `quixo.js` (the rules) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/quixo.test.js` checks that the last move, and the cubes it slides, are found in random games. It also checks the moves, wins and the look-ahead, and plays random games. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
