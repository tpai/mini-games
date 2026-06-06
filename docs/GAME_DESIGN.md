# Game Development Playbook

A generic, reusable record of how I like games built — distilled from past projects.
Treat this as the default approach for any new browser/arcade game unless a project says otherwise.

---

## 1. North star

- **Small, self-contained, runs instantly.** No build step, no framework, no install. A game should open by double-clicking `index.html` or serving the folder. Static `index.html` + `style.css` + `game.js` is the default shape.
- **Retro / arcade feel.** Lean into it: a single strong theme color, CRT scanlines + vignette, chunky pixel/mono type, punchy feedback. Pick one primary color up front and derive a small palette (light/bright/dark/darker + an accent) from it.
- **Polish through iteration.** Ship a playable core fast, then refine relentlessly based on how it actually *feels*. Expect many small tuning passes.

## 2. Tech & structure

- Plain HTML/CSS/Canvas + vanilla JS in an IIFE. No dependencies.
- Keep gameplay logic in one `game.js`, presentation in `style.css`, shell in `index.html`.
- **Centralize tunables.** Put difficulty/feel constants in one `TUNE`/config object and stage/level data in one array so they're easy to find and tweak.
- Cache static rendering to an offscreen canvas; only redraw what changes per frame. One `requestAnimationFrame` loop with a clamped `dt`.

## 3. Assets & dependencies — avoid external files

- **Sound: synthesize it.** Use the WebAudio API (oscillators + gain envelopes) for clicks/wins/hits/etc. No audio files to ship or load. Gate it behind a user gesture and a persisted mute toggle.
- **Icons: inline SVG, never emoji.** Emoji render inconsistently across platforms/fonts. Use inline `<svg>` with `fill="currentColor"` so icons inherit theme color and state (dim/active). Define each icon once and reuse.
- **Content: procedural + deterministic.** Generate levels/mazes/paths from a **seeded** RNG so they're static (identical every play) yet authored-by-algorithm. Fixed seeds = reproducible, tunable, no hand-placement.
- If a background/art image is provided, treat it as the source of truth and **measure from its pixels** (decode + analyze) rather than eyeballing positions. Match shape/position/angle exactly.

## 4. Cross-platform & responsive (desktop + mobile, always)

- Support mouse **and** touch from day one. Use Pointer Events; branch behavior by `pointerType` only where needed.
- Detect touch (`matchMedia('(pointer: coarse)')`) and make touch targets **bigger** (wider play elements, larger hit areas).
- **Fixed aspect-ratio play area** (e.g. a 2:3 board) sized to fit the viewport, centered, with a bezel on desktop and edge-to-edge on phones. Keep the board in an `overflow:hidden` frame so the page never scrolls.
- **Never produce a horizontal scrollbar.** Grids/menus should fit the screen (e.g. a fixed `repeat(N,1fr) × repeat(M,1fr)` grid that fills its area), not overflow.
- Respect safe-area insets; scale fonts with `clamp()`.

## 5. UI/UX rules (these are firm)

- **Minimize text; show, don't tell — but never zero hints.** Players parse pictures faster than words, so lead with **color, icons, and motion** (a pulsing ring, color shift, animated arrow, shake, particle burst) rather than sentences. The catch: *no* guidance is worse than a little text. So:
  - **Primary/repeated gameplay action** (the one thing the player does constantly): make it wordless — a visual cue is enough once learned (e.g. a pulsing "begin here" ring on the tail instead of "TAP TO START"; a wince + red flash for damage instead of "OUCH!").
  - **Secondary/occasional actions** (anything beyond the core verb — e.g. tapping food in a snake-tracing game): keep a visual cue **and** add a **very short** text hint (1 word, e.g. "TAP"/"CLICK"). Players won't discover these from animation alone, so the label earns its place.
  - Avoid wordy/transient strings either way ("DRAG ONTO THE TAIL", "PLOP!", "GO!", "MISSED!") — those become a color/motion cue.
- **Consistency.** One button system, one spacing scale, one palette. Reuse classes; don't invent per-screen styles.
- **Components never overlap.** No floating control sitting on top of another. If a control is needed on multiple screens, place it in each screen's own layout, not as a global floating element over everything.
- **Don't cover the art.** On image-backed screens, overlay only what's necessary; leave the artwork visible.
- **Generous hit areas.** A clickable region should fully cover its visual target (err on the side of larger). Verify the hit area, don't assume.
- **Diegetic when possible.** A transparent button shaped/placed to match an art element beats a generic box pasted on top.
- Accessibility: `aria-label`s on icon buttons, visually-hidden text labels, real `<button>`s.

## 6. Game loop & screens

Standard flow:

```
Home (title art) → Level Select → Play → Result → back to Level Select
```

- **Home**: minimal — title art + a single clear call-to-action, ideally drawing the eye (e.g. continuous particles emanating from the start control).
- **Level select**: a grid of levels showing locked/unlocked + score earned. Lock future levels behind progress.
- **Play**: a clean HUD (lives, current level, live score indicator) that hides on non-play screens.
- **Result**: outcome + score animation, with Retry and Back-to-select.
- Drive screen visibility from one `screen` state; pause gameplay updates when not on the play screen.

## 7. Progression & persistence

- Persist progress to `localStorage` (unlocked count + best score/stars per level). Save on every change; load on boot.
- **Gate advancement on a minimum result** (e.g. ≥1 star) so weak clears don't unlock the next level.
- Always start a fresh run from level 1; let the select screen be the hub.

## 8. Difficulty & scoring

- Group levels into **bands** with shared rules (grid size, time thresholds), ramping across bands.
- **Time-based star ratings** are a good fit: 3/2/1 stars by completion time, with **inclusive** thresholds (`<=`, so hitting the cutoff exactly earns the higher tier). Later bands get bigger levels but proportionally more generous time.
- Show a **wordless live indicator** of the current achievable tier (e.g. stars dimming as time passes) instead of a raw timer when that fits the vibe.
- **Add a "mastery" tier above the top score** for replay value: a *flawless* run (top rating **and** no damage taken) earns a distinct reward — e.g. a single big **silver** star replacing the three gold ones, with its own title/sound. Persist it as a separate flag and **surface it on the level-select tile** (silver star + tint) so it reads as a long-term goal. Once earned it should stick (a weaker replay never downgrades it).

## 9. Feedback & juice (do not skimp)

- A sound for every meaningful action (start, score, hit, win, lose, unlock).
- Particles for impactful moments — and as an **attract** device on idle/home screens.
- Screen/element reactions: shakes, flashes, color pulses, expression changes (e.g. a character wincing on damage), pop-in animations. **Prefer wordless cues over text banners** — a color flash or shake reads faster than a "MISSED!"/"GO!" pop-up.
- Haptics on mobile (`navigator.vibrate`) for hits/wins.
- Forgiving feel: brief invulnerability/grace after a mistake; an explicit "engage" step so accidental input (e.g. during a screen transition) can't cause an instant failure.

## 10. Iteration & verification

- Expect the spec to evolve through play; keep constants and level data easy to edit.
- **Verify without a real browser** when possible: a headless Node harness that stubs the DOM/canvas and drives the actual game code can confirm full flows (win, each loss path, persistence, screen transitions) and catch runtime errors before reload.
- Re-run a quick smoke check after each change; reload the served page to feel it.

## 11. Quick checklist for a new game

- [ ] One primary color → derived palette; CRT/retro treatment.
- [ ] `index.html` / `style.css` / `game.js`, no build, no deps.
- [ ] Fixed aspect board, fits viewport, no scrollbars, safe-area aware.
- [ ] Mouse + touch; bigger targets on touch.
- [ ] WebAudio sfx + persisted mute; inline SVG icons (no emoji).
- [ ] Seeded/deterministic levels in a config array; `TUNE` constants.
- [ ] Home → Select → Play → Result loop; HUD only during play.
- [ ] localStorage progress; unlock gating; star/score ratings (inclusive thresholds) + a flawless "mastery" tier shown on select.
- [ ] Juice: sounds, particles, shakes, color pulses, haptics — wordless cues over text.
- [ ] Consistent UI, no overlapping components, generous verified hit areas.
- [ ] Headless smoke test of all flows; then playtest and tune.
