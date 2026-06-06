# GYAKU-HEBI · 逆ヘビ

A retro **buzz-wire Snake**. The snake fills the screen as a winding maze — grab its
**tail** and trace the ring all the way to the **head** without slipping off the body.
Tap the food lumps to poop them out before you pass, and race the clock for stars.

## How to play

1. On the home screen, click the glowing **tail arrow** to start.
2. Pick a stage, then **click/tap to begin** and move the ring onto the tail.
3. **Trace the body** from tail to head — stay on the wire or you lose a ❤ (3 hearts).
4. **Tap/click the food** when the ring reaches it, before you pass, or lose a ❤.
5. Reach the head to clear the stage. Clear it fast for more **★** (faster = more stars).
   You need at least **1★** to unlock the next stage. Beat all **20 mazes** to win.

### Controls
- **Desktop:** move the mouse to steer · click the food to poop.
- **Mobile:** drag with a finger to steer · tap the food to poop.

### Scoring (per stage, by clear time)
- **Stages 1–10** (5×8 mazes): 3★ ≤10s · 2★ ≤15s · 1★ ≤20s
- **Stages 11–20** (7×10 mazes): 3★ ≤15s · 2★ ≤20s · 1★ ≤25s
- **Silver star** — clear with a 3★ time **and no hearts lost** for a flawless run.
  It shows on the result screen and is kept on the stage's tile in the select grid.

## Run it

No build step. Either open `index.html` directly, or serve the folder:

```bash
python3 -m http.server 8137
# then visit http://localhost:8137/
```

Progress (unlocked stages + best stars) is saved in your browser's local storage.

## Files
- `index.html` — markup & screens (home / stage-select / play / result)
- `style.css` — retro-green theme, CRT effects, responsive layout
- `game.js` — gameplay, maze generation, scoring, sound, particles
- `home.png` — title-screen artwork
