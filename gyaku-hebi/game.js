/* ============================================================
   GYAKU-HEBI — a buzz-wire Snake
   Trace the ring along the snake's body from tail to head.
   Stay on the body, and poop out the fat food bulges.
   ============================================================ */
(() => {
  'use strict';

  const C = {
    green:    '#6A8040',
    greenLt:  '#8aa35a',
    greenBr:  '#c8e088',
    greenDk:  '#4a5a2c',
    greenDkr: '#3a4a22',
    ink:      '#1a2410',
    inkDk:    '#0f1508',
    paper:    '#b8d068',
    danger:   '#d0533a',
    amber:    '#e0b552',
    food:     '#9a7b3a',
    foodLt:   '#c79a45',
  };

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // DOM
  const el = {
    hud:         document.getElementById('hud'),
    homeFx:      document.getElementById('homeFx'),
    hearts:      document.getElementById('hearts'),
    stageChip:   document.getElementById('stageChip'),
    livestars:   document.getElementById('livestars'),
    muteBtn:     document.getElementById('muteBtn'),
    homeScreen:  document.getElementById('homeScreen'),
    selectScreen:document.getElementById('selectScreen'),
    resultScreen:document.getElementById('resultScreen'),
    stageGrid:   document.getElementById('stageGrid'),
    totalStars:  document.getElementById('totalStars'),
    resultStars: document.getElementById('resultStars'),
    silverStar:  document.getElementById('silverStar'),
    endTitle:    document.getElementById('endTitle'),
    endMsg:      document.getElementById('endMsg'),
    endTime:     document.getElementById('endTime'),
    endStage:    document.getElementById('endStage'),
    startBtn:    document.getElementById('startBtn'),
    homeBtn:     document.getElementById('homeBtn'),
    retryBtn:    document.getElementById('retryBtn'),
    stagesBtn:   document.getElementById('stagesBtn'),
  };
  const heartEls = el.hearts ? Array.from(el.hearts.querySelectorAll('.heart')) : [];
  const starEls  = el.livestars ? Array.from(el.livestars.querySelectorAll('.star')) : [];
  const rstarEls = el.resultStars ? Array.from(el.resultStars.querySelectorAll('.rstar')) : [];

  // ---------- geometry helpers ----------
  const clamp = (v,a,b) => v < a ? a : v > b ? b : v;
  const lerp  = (a,b,t) => a + (b-a)*t;
  const dist2 = (ax,ay,bx,by) => { const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };

  // touch device? -> use a wider, more finger-friendly body
  const IS_TOUCH = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
                   || ('ontouchstart' in window);

  // ---------- world state ----------
  let W = 0, H = 0, DPR = 1;
  let path = null;          // generated centerline
  let screen = 'home';      // home | select | play | result
  let state = 'ready';      // (within play) ready | playing | done
  let idx = 0;              // current nearest centerline index (the ring's body position)
  let maxIdx = 0;           // furthest index reached (for progress + missed-bulge checks)
  let hearts = 3;           // lives
  let hurtCooldown = 0;     // seconds of invulnerability after taking a hit
  let onWire = false;
  let stage = 0;            // current stage index
  let engaged = false;      // has the ring touched the tail to begin tracing?
  let stageStartTime = 0;   // ms at engage of the current stage (for stars)
  let stageStars = 0;       // stars earned on the just-finished stage
  let lastClearSec = 0;     // time taken on the just-finished stage
  let pendingUnlock = null;     // stage index newly unlocked (for select-screen fx)
  let pendingStarStage = null;  // stage index whose star count just improved
  let activeBulge = null;
  let pointer = { x:-999, y:-999, active:false, isTouch:false };
  const particles = [];
  const deposits = [];     // poops left behind after clearing food
  let headHurtTimer = 0;   // >0 => snake head shows an "ouch" face
  let pulse = 0;

  const MAX_HEARTS = 3;

  // ============================================================
  //  PROGRESS — unlocked stages + best stars, saved to localStorage
  // ============================================================
  const SAVE_KEY = 'gyaku-hebi-v1';
  let progress = { unlocked: 1, stars: {}, perfect: {} };
  function loadProgress() {
    try {
      const j = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (j && j.stars) progress = { unlocked: Math.max(1, j.unlocked|0), stars: j.stars, perfect: j.perfect || {} };
    } catch (e) {}
  }
  function saveProgress() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(progress)); } catch (e) {}
  }
  const isUnlocked = (i) => i < progress.unlocked;
  const bestStars  = (i) => progress.stars[i] || 0;
  const isPerfect  = (i) => !!progress.perfect[i];
  const sumStars   = () => Object.values(progress.stars).reduce((a, b) => a + b, 0);

  // ============================================================
  //  SOUND — tiny WebAudio synth (no asset files needed)
  // ============================================================
  let actx = null, muted = false;
  function audioCtx() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(f0, f1, dur, type, vol, when) {
    const a = audioCtx(); if (!a || muted) return;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    o.connect(g); g.connect(a.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.03);
  }
  function sfx(name) {
    if (muted) return;
    switch (name) {
      case 'click':  tone(420, 540, 0.07, 'square', 0.16); break;
      case 'start':  tone(440, 660, 0.12, 'square', 0.2); tone(660, 990, 0.12, 'square', 0.18, 0.1); break;
      case 'poop':   tone(300, 90,  0.18, 'sawtooth', 0.22); break;
      case 'hurt':   tone(180, 70,  0.22, 'square', 0.28); break;
      case 'star':   tone(880, 1320,0.14, 'triangle', 0.24); break;
      case 'win':    [523,659,784,1047].forEach((f,i) => tone(f, f, 0.16, 'square', 0.18, i*0.09)); break;
      case 'lose':   [392,294,196].forEach((f,i) => tone(f, f*0.8, 0.24, 'sawtooth', 0.22, i*0.13)); break;
      case 'unlock': tone(523, 784, 0.16, 'triangle', 0.22); tone(784, 1175, 0.2, 'triangle', 0.22, 0.13); break;
    }
  }
  // inline SVG icons (no emoji)
  const SVG = {
    soundOn:
      '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 9v6h4l5 4V5L8 9H4z" stroke="none"/>' +
      '<path d="M16.5 8.5a4.5 4.5 0 0 1 0 7" fill="none"/>' +
      '<path d="M19 6a8 8 0 0 1 0 12" fill="none"/></svg>',
    soundOff:
      '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 9v6h4l5 4V5L8 9H4z" stroke="none"/>' +
      '<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none"/></svg>',
    lock:
      '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" aria-hidden="true">' +
      '<rect x="5" y="10.5" width="14" height="9.5" rx="2" stroke="none"/>' +
      '<path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke-width="2"/></svg>',
    star:
      '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M12 2.2l2.95 5.98 6.6.96-4.78 4.66 1.13 6.58L12 17.27 6.1 20.36l1.13-6.58L2.45 9.14l6.6-.96z"/></svg>',
  };

  function setMute(m) {
    muted = m;
    try { localStorage.setItem('gyaku-hebi-mute', m ? '1' : '0'); } catch (e) {}
    if (el.muteBtn) { el.muteBtn.innerHTML = m ? SVG.soundOff : SVG.soundOn; el.muteBtn.classList.toggle('off', m); }
  }

  // tuning
  const TUNE = {
    hurtGrace: 1.0,       // invulnerability window (s) after losing a heart
    backWindow: 14,       // how many points back the ring may re-project
    fwdWindowPx: 190,     // how far forward (px) the ring may advance per frame search
    winFrac: 0.985,
  };

  // ============================================================
  //  STAGES — 20 STATIC mazes. Each fills a fixed grid with a
  //  squeezed, maze-like body (a deterministic Hamiltonian path,
  //  fixed seed => identical layout every play). Denser = harder.
  //  Stages 15-20 use a thinner snake on much larger grids.
  // ============================================================
  const STAGE_NAMES = [
    'WARREN','TANGLE','KNOT','GORDIAN','SNARE','BRAMBLE','CIRCUIT','WEAVE',
    'LATTICE','THICKET','VORTEX','RIDDLE','SPRAWL','MEANDER','CATACOMB',
    'WARP','ABYSS','SERPENTARIUM','PANDEMONIUM','THE GORGON',
  ];
  //  stages 1-10 -> 5×8,  stages 11-20 -> 7×10
  const STAGES = Array.from({ length: 20 }, (_, i) => {
    const [cols, rows] = i < 10 ? [5, 8] : [7, 10];
    return {
      name: STAGE_NAMES[i],
      cols, rows,
      seed: (0x1A2B3C + i * 0x9E3779B1) >>> 0,
      bulges: clamp(Math.round(cols * rows / 20) + 2, 3, 10),
    };
  });

  //  star time thresholds (seconds) per stage band: [3★, 2★, 1★] (inclusive)
  const stageTimes = (i) => (i < 10 ? [10, 15, 20] : [15, 20, 25]);
  function starsFor(sec, i) {
    const [t3, t2, t1] = stageTimes(i);
    return sec <= t3 ? 3 : sec <= t2 ? 2 : sec <= t1 ? 1 : 0;
  }

  // small deterministic RNG so each stage's maze is identical every time
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Hamiltonian path over a cols×rows grid via seeded backtracking with a
  // Warnsdorff heuristic — visits every cell once => a space-filling maze.
  function hamiltonian(cols, rows, seed) {
    const rng = mulberry32(seed);
    const total = cols * rows;
    const id = (x, y) => y * cols + x;
    const visited = new Uint8Array(total);
    const path = [];
    const onward = (x, y) => {
      let c = 0;
      if (x+1 < cols && !visited[id(x+1,y)]) c++;
      if (x-1 >= 0   && !visited[id(x-1,y)]) c++;
      if (y+1 < rows && !visited[id(x,y+1)]) c++;
      if (y-1 >= 0   && !visited[id(x,y-1)]) c++;
      return c;
    };
    const neighbours = (x, y) => {
      const ns = [];
      if (x+1 < cols) ns.push([x+1,y]);
      if (x-1 >= 0)   ns.push([x-1,y]);
      if (y+1 < rows) ns.push([x,y+1]);
      if (y-1 >= 0)   ns.push([x,y-1]);
      for (let i = ns.length-1; i > 0; i--) {           // seeded shuffle
        const j = Math.floor(rng() * (i+1));
        const t = ns[i]; ns[i] = ns[j]; ns[j] = t;
      }
      ns.sort((p, q) => onward(p[0],p[1]) - onward(q[0],q[1])); // fewest-options first
      return ns;
    };
    let steps = 0, cap = total * total * 8;
    const dfs = (x, y) => {
      if (++steps > cap) return false;
      visited[id(x,y)] = 1; path.push([x,y]);
      if (path.length === total) return true;
      for (const [nx, ny] of neighbours(x, y)) {
        if (!visited[id(nx,ny)] && dfs(nx, ny)) return true;
      }
      visited[id(x,y)] = 0; path.pop();
      return false;
    };
    if (dfs(0, 0)) return path;
    // fallback: plain boustrophedon (always Hamiltonian) — never hang
    const fb = [];
    for (let y = 0; y < rows; y++) {
      if (y % 2 === 0) for (let x = 0; x < cols; x++) fb.push([x,y]);
      else             for (let x = cols-1; x >= 0; x--) fb.push([x,y]);
    }
    return fb;
  }

  // turn a list of grid-cell centres into a smooth polyline (rounded corners)
  function roundedPath(centres, radius) {
    const raw = [centres[0]];
    for (let i = 1; i < centres.length - 1; i++) {
      const p = centres[i], a = centres[i-1], b = centres[i+1];
      const di = { x: Math.sign(p.x-a.x), y: Math.sign(p.y-a.y) };
      const dout = { x: Math.sign(b.x-p.x), y: Math.sign(b.y-p.y) };
      if (di.x === dout.x && di.y === dout.y) { raw.push(p); continue; } // straight
      const aPt = { x: p.x - di.x*radius,   y: p.y - di.y*radius };
      const bPt = { x: p.x + dout.x*radius, y: p.y + dout.y*radius };
      const c   = { x: p.x + (dout.x-di.x)*radius, y: p.y + (dout.y-di.y)*radius };
      let a0 = Math.atan2(aPt.y-c.y, aPt.x-c.x);
      let a1 = Math.atan2(bPt.y-c.y, bPt.x-c.x);
      let d = a1 - a0;
      while (d >  Math.PI) d -= Math.PI*2;
      while (d < -Math.PI) d += Math.PI*2;
      const steps = 8;
      for (let s = 0; s <= steps; s++) {
        const ang = a0 + d * (s/steps);
        raw.push({ x: c.x + Math.cos(ang)*radius, y: c.y + Math.sin(ang)*radius });
      }
    }
    raw.push(centres[centres.length-1]);
    return raw;
  }

  // ============================================================
  //  PATH GENERATION — build a static maze for the given stage.
  // ============================================================
  function buildPath(w, h, cfg) {
    cfg = cfg || STAGES[0];

    // play-box: reserve a blank band up top for the HUD so the body never
    // routes under it (keeps the cursor out of the UI while tracing).
    const box = {
      x0: clamp(w * 0.05, 14, 60),
      y0: clamp(h * 0.12, 88, 140),     // <- UI safe-zone (HUD lives here)
      x1: w - clamp(w * 0.05, 14, 60),
      y1: h - clamp(h * 0.035, 14, 40),
    };

    const cols = cfg.cols, rows = cfg.rows;
    const cellW = (box.x1 - box.x0) / cols;
    const cellH = (box.y1 - box.y0) / rows;
    const cell = Math.min(cellW, cellH);

    const baseFrac = IS_TOUCH ? 0.40 : 0.36;   // squeezed body; a bit wider on touch
    const tubeR = Math.max(cell * baseFrac, 6.5);
    const corner = clamp(cell * 0.46, tubeR * 1.04, cell * 0.49);

    const cells = hamiltonian(cols, rows, cfg.seed);
    const centres = cells.map(([cx, cy]) => ({
      x: box.x0 + (cx + 0.5) * cellW,
      y: box.y0 + (cy + 0.5) * cellH,
    }));

    const raw = roundedPath(centres, corner);
    return finalizePath(raw, tubeR, cfg.bulges, cfg.seed);
  }

  function finalizePath(raw, tubeR, bulgeCount, seed) {
    // --- resample to uniform spacing ---
    const ds = 5;
    const pts = [{ x: raw[0].x, y: raw[0].y }];
    for (let i = 1; i < raw.length; i++) {
      let ax = pts[pts.length-1].x, ay = pts[pts.length-1].y;
      let bx = raw[i].x, by = raw[i].y;
      let segLen = Math.hypot(bx-ax, by-ay);
      while (segLen >= ds - 1e-6) {
        const t = ds / segLen;
        const nx = ax + (bx-ax)*t, ny = ay + (by-ay)*t;
        pts.push({ x:nx, y:ny });
        ax = nx; ay = ny;
        segLen = Math.hypot(bx-ax, by-ay);
      }
    }

    const N = pts.length;
    const arc = new Float64Array(N);
    const tx = new Float64Array(N), ty = new Float64Array(N); // unit tangent
    for (let i = 0; i < N; i++) {
      if (i > 0) arc[i] = arc[i-1] + Math.hypot(pts[i].x-pts[i-1].x, pts[i].y-pts[i-1].y);
      const a = pts[Math.max(0,i-1)], b = pts[Math.min(N-1,i+1)];
      let dx = b.x-a.x, dy = b.y-a.y; const m = Math.hypot(dx,dy) || 1;
      tx[i] = dx/m; ty[i] = dy/m;
    }
    const totalArc = arc[N-1];

    // body keeps a constant thickness — food sits *inside* it (no bloating)
    const rad = new Float64Array(N);
    for (let i = 0; i < N; i++) rad[i] = tubeR;

    // food blobs: a marker zone along the body you must tap before passing
    const bulges = [];
    const bcount = clamp(bulgeCount, 1, 9);
    const zone = tubeR * 2.4;     // half-length of the "must poop here" window
    const brng = mulberry32((seed || 1) ^ 0x9E3779B9);   // deterministic jitter
    for (let b = 0; b < bcount; b++) {
      const frac = (b + 0.7 + (brng()-0.5)*0.4) / bcount;
      const peakArc = clamp(frac, 0.08, 0.92) * totalArc;
      bulges.push({ peakArc, cleared:false,
                    startArc: peakArc - zone, endArc: peakArc + zone,
                    x:0, y:0 });
    }
    for (const bg of bulges) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < N; i++) { const dd = Math.abs(arc[i]-bg.peakArc); if (dd<bd){bd=dd;best=i;} }
      bg.idx = best; bg.x = pts[best].x; bg.y = pts[best].y;
    }

    return { pts, arc, rad, tx, ty, N, totalArc, tubeR, bulges,
             head: pts[N-1], tail: pts[0],
             headTan:{ x:tx[N-1], y:ty[N-1] }, tailTan:{ x:tx[0], y:ty[0] } };
  }

  // ============================================================
  //  RESIZE
  // ============================================================
  const ASPECT = 2 / 3; // width : height
  const frameEl = document.getElementById('frame');

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    // largest 2:3 box that fits the viewport (with a little breathing room on desktop)
    const coarse = IS_TOUCH;
    const availW = window.innerWidth  - (coarse ? 0 : 24);
    const availH = window.innerHeight - (coarse ? 0 : 24);
    if (availW / availH > ASPECT) { H = availH; W = Math.round(H * ASPECT); }
    else                          { W = availW; H = Math.round(W / ASPECT); }

    frameEl.style.width  = W + 'px';
    frameEl.style.height = H + 'px';
    canvas.width  = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    // home particle canvas matches the frame
    if (el.homeFx) {
      el.homeFx.width = Math.floor(W * DPR);
      el.homeFx.height = Math.floor(H * DPR);
      el.homeFx.style.width = W + 'px';
      el.homeFx.style.height = H + 'px';
      if (hfxCtx) hfxCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    positionHomeStart();

    path = buildPath(W, H, STAGES[stage]);
    buildBodyLayer();
    idx = clamp(idx, 0, path.N-1);
    maxIdx = clamp(maxIdx, 0, path.N-1);
  }

  // ============================================================
  //  SCREENS
  // ============================================================
  function showScreen(name) {
    el.homeScreen.classList.toggle('show', name === 'home');
    el.selectScreen.classList.toggle('show', name === 'select');
    el.resultScreen.classList.toggle('show', name === 'result');
    // HUD only while actually playing (name === null)
    if (el.hud) el.hud.style.display = name ? 'none' : 'flex';
  }

  function openHome() {
    screen = 'home'; state = 'ready';
    showScreen('home');
  }

  // build the 20 stage tiles from saved progress (+ any unlock/star fx)
  function buildStageGrid() {
    const grid = el.stageGrid;
    grid.innerHTML = '';
    let focusTile = null;
    for (let i = 0; i < STAGES.length; i++) {
      const unlocked = isUnlocked(i);
      const best = bestStars(i);
      const perfect = isPerfect(i);
      const tile = document.createElement('button');
      tile.className = 'tile ' + (unlocked ? (best > 0 ? 'cleared' : 'unlocked') : 'locked') + (perfect ? ' perfect' : '');
      let html = `<span class="tnum">${i + 1}</span>`;
      if (unlocked) {
        if (perfect) {
          // flawless clear -> one silver star instead of three
          html += `<span class="tstars silver">${SVG.star}</span>`;
        } else {
          let stars = '';
          for (let k = 0; k < 3; k++) stars += `<span class="${k < best ? 'on' : ''}">${SVG.star}</span>`;
          html += `<span class="tstars">${stars}</span>`;
        }
        tile.addEventListener('pointerdown', (e) => { e.preventDefault(); sfx('click'); playStage(i); });
      } else {
        html += `<span class="tlock">${SVG.lock}</span>`;
      }
      tile.innerHTML = html;
      if (pendingUnlock === i) {
        tile.classList.add('fx-unlock');
        const tag = document.createElement('span'); tag.className = 'newtag'; tag.textContent = 'NEW';
        tile.appendChild(tag); focusTile = tile;
      }
      if (pendingStarStage === i) { tile.classList.add('fx-star'); if (!focusTile) focusTile = tile; }
      grid.appendChild(tile);
    }
    el.totalStars.innerHTML = `${SVG.star}<span>${sumStars()}/${STAGES.length * 3}</span>`;
    if (focusTile) focusTile.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function openSelect() {
    screen = 'select'; state = 'ready';
    buildStageGrid();
    showScreen('select');
    if (pendingStarStage != null) sfx('star');
    if (pendingUnlock != null) setTimeout(() => sfx('unlock'), 260);
    pendingUnlock = null; pendingStarStage = null;
  }

  // ============================================================
  //  PLAYING A STAGE
  // ============================================================

  function playStage(i) {
    stage = i;
    screen = 'play';
    showScreen(null);
    loadStage();
  }

  // (re)build the current stage's snake; wait for a click to start
  function loadStage() {
    idx = 0; maxIdx = 0; onWire = false; hurtCooldown = 0;
    hearts = MAX_HEARTS;
    engaged = false;
    activeBulge = null;
    particles.length = 0;
    deposits.length = 0;
    state = 'ready';
    path = buildPath(W, H, STAGES[stage]);
    buildBodyLayer();
    pointer.active = false;
    headHurtTimer = 0;
    updateHud();
  }

  // click anywhere to arm the stage; the run "engages" once the ring
  // touches the tail (handled in updateTracking) — no damage until then
  function startPlaying() {
    state = 'playing';
    engaged = false;
    idx = 0; maxIdx = 0;
    sfx('start');
  }

  // reached the head — score stars, save progress, gate the next unlock on >=1 star
  function clearStage() {
    const sec = (performance.now() - stageStartTime) / 1000;
    const s = starsFor(sec, stage);
    stageStars = s; lastClearSec = sec;
    state = 'done';
    if (navigator.vibrate) navigator.vibrate(s >= 1 ? [30,30,30] : 200);

    // flawless run = 3-star time AND no heart lost -> one big silver star
    const perfect = (s === 3 && hearts === MAX_HEARTS);
    const prevBest = bestStars(stage);
    const wasPerfect = isPerfect(stage);
    if (s > prevBest) progress.stars[stage] = s;
    if (perfect) progress.perfect[stage] = true;
    // animate the tile on the select screen if it improved or just got perfected
    pendingStarStage = (s > prevBest || (perfect && !wasPerfect)) ? stage : null;
    pendingUnlock = null;
    if (s >= 1 && stage + 1 < STAGES.length && progress.unlocked < stage + 2) {
      progress.unlocked = stage + 2;
      pendingUnlock = stage + 1;
    }
    saveProgress();
    showResult(true, s, null, perfect);
  }

  function loseStage(reason) {
    state = 'done';
    lastClearSec = stageStartTime ? (performance.now() - stageStartTime) / 1000 : 0;
    stageStars = 0;
    pendingUnlock = null; pendingStarStage = null;
    showResult(false, 0, reason, false);
  }

  function showResult(won, stars, reason, perfect) {
    screen = 'result';
    const ok = won && stars >= 1;
    el.resultStars.classList.toggle('silver', !!perfect);
    el.endTitle.textContent = perfect ? 'PERFECT!'
      : won ? (ok ? 'STAGE CLEAR' : 'SO CLOSE!') : 'GAME OVER';
    el.endTitle.className = ok ? 'win' : 'lose';
    el.endMsg.textContent = perfect ? 'Flawless run — 3★ and not a heart lost!'
      : won ? (ok ? '' : 'Reached the head — but too slow for a star. Retry for a ★!')
      : (reason === 'bulge' ? 'You barreled past a food one too many times.'
                            : 'You slipped off the body one too many times.');
    el.endStage.textContent = `${stage + 1}/${STAGES.length}`;
    el.endTime.textContent = lastClearSec.toFixed(1);
    rstarEls.forEach((s) => s.classList.remove('on', 'pop'));
    if (el.silverStar) el.silverStar.classList.remove('on', 'pop');
    showScreen('result');
    sfx(won ? 'win' : 'lose');
    if (perfect) {
      setTimeout(() => { el.silverStar.classList.add('on', 'pop'); sfx('star'); }, 460);
      setTimeout(() => sfx('unlock'), 780);   // little extra flourish
    } else {
      // light up earned stars one-by-one with a ding
      for (let k = 0; k < stars; k++) {
        setTimeout(() => { rstarEls[k].classList.add('on', 'pop'); sfx('star'); }, 460 + k * 340);
      }
    }
  }

  // deduct a heart; returns true if that was the last one (stage failed)
  function damage(reason) {
    hearts--;
    headHurtTimer = 0.9;               // snake winces "ouch"
    sfx('hurt');
    el.hearts.classList.remove('shake');
    void el.hearts.offsetWidth;        // restart the shake animation
    el.hearts.classList.add('shake');
    if (navigator.vibrate) navigator.vibrate(120);
    updateHud();
    if (hearts <= 0) { loseStage(reason); return true; }
    return false;
  }

  // ============================================================
  //  POOP ACTION — tap/click on the food bulge to expel it
  // ============================================================
  function doPoop(bg) {
    bg.cleared = true;
    spawnPoop(bg);
    // leave a poop behind at the food spot (sits in the trail as the tail passes)
    deposits.push({ x: bg.x, y: bg.y, r: path.tubeR * 0.55, born: pulse });
    sfx('poop');
    if (navigator.vibrate) navigator.vibrate(30);
    if (bg === activeBulge) activeBulge = null;
    updateHud();
  }

  // poop if the tap/click landed on (or near) the bulge the ring has reached
  function tryPoopAt(x, y) {
    if (state !== 'playing') return;
    const bg = activeBulge;
    if (bg && !bg.cleared && Math.hypot(x - bg.x, y - bg.y) <= path.tubeR * 2.8) {
      doPoop(bg);
    }
  }

  function spawnPoop(bg) {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random()*2.2;
      particles.push({
        x: bg.x, y: bg.y,
        vx: Math.cos(a)*sp, vy: Math.sin(a)*sp + 1.2,
        life: 1, r: 2 + Math.random()*3,
        col: Math.random() < .5 ? C.food : C.foodLt,
      });
    }
  }

  // ============================================================
  //  INPUT
  // ============================================================
  function setPointerFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
  }

  canvas.addEventListener('pointerdown', (e) => {
    pointer.isTouch = e.pointerType === 'touch';
    pointer.active = true;
    setPointerFromEvent(e);
    if (e.pointerType === 'touch') e.preventDefault();

    if (state === 'ready') {
      startPlaying();   // click anywhere to start; engage by touching the tail
      return;
    }
    // A tap/click on the food poops it (works for mouse and touch alike).
    tryPoopAt(pointer.x, pointer.y);
  }, { passive:false });

  canvas.addEventListener('pointermove', (e) => {
    setPointerFromEvent(e);
    pointer.active = true;
    if (e.pointerType === 'touch') e.preventDefault();
  }, { passive:false });

  canvas.addEventListener('pointerup',   () => { if (pointer.isTouch) pointer.active = false; });
  canvas.addEventListener('pointercancel',()=> { pointer.active = false; });

  // Block double-tap-to-zoom in the play area: iOS Safari ignores
  // user-scalable=no for the double-tap gesture, so swallow a quick 2nd tap.
  let lastTap = 0;
  canvas.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTap <= 350) e.preventDefault();
    lastTap = now;
  }, { passive:false });
  canvas.addEventListener('dblclick', (e) => e.preventDefault());

  // Keyboard: space / enter also poops the reached bulge (desktop convenience)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (state === 'playing' && activeBulge && !activeBulge.cleared) doPoop(activeBulge);
    }
  });

  // ---------- screen buttons ----------
  el.startBtn.addEventListener('click', () => { audioCtx(); sfx('click'); openSelect(); });
  el.homeBtn  .addEventListener('click', () => { sfx('click'); openHome(); });
  el.retryBtn .addEventListener('click', () => { sfx('click'); playStage(stage); });
  el.stagesBtn.addEventListener('click', () => { sfx('click'); openSelect(); });
  el.muteBtn  .addEventListener('click', () => { setMute(!muted); if (!muted) sfx('click'); });

  // ============================================================
  //  UPDATE
  // ============================================================
  function updateTracking(dt) {
    const { pts, rad, arc, N } = path;
    const px = pointer.x, py = pointer.y;

    // forward search window (in indices) — capped to ~6 tube-widths so the
    // ring can't skip across a path-distant neighbouring corridor in the maze
    const fwdPx = Math.min(TUNE.fwdWindowPx, path.tubeR * 6);
    const fwd = Math.ceil(fwdPx / 5);
    const lo = Math.max(0, idx - TUNE.backWindow);
    const hi = Math.min(N - 1, idx + fwd);

    let best = idx, bestD2 = Infinity;
    for (let i = lo; i <= hi; i++) {
      const d2 = dist2(px, py, pts[i].x, pts[i].y);
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
    const d = Math.sqrt(bestD2);
    const r = rad[best];
    onWire = d <= r;

    // 'ready' just tracks the cursor for the start hint
    if (state !== 'playing') return;

    // armed but not engaged: wait until the ring touches the tail to begin,
    // so a level switch / stray click can't bump you into a wall
    if (!engaged) {
      if (onWire) {
        engaged = true;
        stageStartTime = performance.now();
      }
      return;
    }

    if (hurtCooldown > 0) hurtCooldown -= dt;

    if (onWire) {
      idx = best;
      if (idx > maxIdx) maxIdx = idx;
    } else if (pointer.active && hurtCooldown <= 0) {
      // slipped off the body — costs a heart, then a short grace window to recover
      hurtCooldown = TUNE.hurtGrace;
      if (damage('wire')) return;
    }

    // --- bulge handling (each missed bulge always costs a heart) ---
    const curArc = arc[idx];
    activeBulge = null;
    for (const bg of path.bulges) {
      if (bg.cleared) continue;
      if (curArc >= bg.startArc && curArc <= bg.endArc) {
        activeBulge = bg; // inside this bulge zone
      }
      // missed it? passed the far edge without pooping -> auto-clears + costs a heart
      if (arc[maxIdx] > bg.endArc + path.tubeR*0.4) {
        bg.cleared = true;
        if (damage('bulge')) return;
      }
    }

    // --- reached the head: score the stage ---
    if (idx >= (N-1) * TUNE.winFrac && onWire) {
      clearStage();
      return;
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += 9 * dt * 4;
      p.x += p.vx; p.y += p.vy;
      p.life -= dt * 1.1;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function updateHud() {
    for (let i = 0; i < heartEls.length; i++) {
      heartEls[i].classList.toggle('lost', i >= hearts);
    }
    el.stageChip.textContent = `STAGE ${stage+1}/${STAGES.length}`;
    // live stars: dim as the clear-time thresholds pass (a wordless timer)
    let live = 3;
    if (screen === 'play' && state === 'playing' && engaged) {
      live = starsFor((performance.now() - stageStartTime) / 1000, stage);
    }
    for (let i = 0; i < starEls.length; i++) {
      starEls[i].classList.toggle('dim', i >= live);
    }
  }

  // ============================================================
  //  RENDER
  // ============================================================
  function buildTubePolygon(g, i0, i1) {
    // trace offset outline polygon for centerline range [i0,i1]
    const { pts, rad, tx, ty } = path;
    g.beginPath();
    // left side forward
    for (let i = i0; i <= i1; i++) {
      const nx = -ty[i], ny = tx[i];
      const x = pts[i].x + nx*rad[i], y = pts[i].y + ny*rad[i];
      if (i === i0) g.moveTo(x,y); else g.lineTo(x,y);
    }
    // right side backward
    for (let i = i1; i >= i0; i--) {
      const nx = -ty[i], ny = tx[i];
      const x = pts[i].x - nx*rad[i], y = pts[i].y - ny*rad[i];
      g.lineTo(x,y);
    }
    g.closePath();
  }

  // --- static body baked once per layout into an offscreen canvas ---
  let bodyCanvas = null, bctx = null;

  function buildBodyLayer() {
    const { pts, rad, tx, ty, N } = path;
    if (!bodyCanvas) bodyCanvas = document.createElement('canvas');
    bodyCanvas.width = Math.floor(W * DPR);
    bodyCanvas.height = Math.floor(H * DPR);
    bctx = bodyCanvas.getContext('2d');
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bctx.clearRect(0, 0, W, H);
    const g = bctx;

    // soft shadow under the body
    g.save();
    g.translate(0, Math.max(3, path.tubeR*0.18));
    buildTubePolygon(g, 0, N-1);
    g.fillStyle = 'rgba(0,0,0,0.30)';
    g.fill();
    g.restore();

    // dark outline
    buildTubePolygon(g, 0, N-1);
    g.fillStyle = C.greenDkr;
    g.fill();

    // bright body fill
    buildInsetTube(g, 0, N-1, 2.5);
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, C.greenLt);
    grad.addColorStop(1, C.green);
    g.fillStyle = grad;
    g.fill();

    // belly highlight stripe down the middle
    g.save();
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(200,224,136,0.18)';
    g.beginPath();
    for (let i = 0; i < N; i += 1) {
      if (i === 0) g.moveTo(pts[i].x, pts[i].y); else g.lineTo(pts[i].x, pts[i].y);
    }
    g.lineWidth = path.tubeR * 0.5;
    g.stroke();
    g.restore();

    // scale ridges across the body
    g.save();
    g.strokeStyle = 'rgba(58,74,34,0.55)';
    g.lineWidth = 1.4;
    for (let i = 6; i < N-1; i += 7) {
      const nx = -ty[i], ny = tx[i], r = rad[i]*0.92;
      g.beginPath();
      g.moveTo(pts[i].x + nx*r, pts[i].y + ny*r);
      g.lineTo(pts[i].x - nx*r, pts[i].y - ny*r);
      g.stroke();
    }
    g.restore();

    // (the tail is drawn dynamically each frame so it can move forward)
    drawHead(g);
  }

  function drawSnake() {
    const { N } = path;
    // cached static body
    ctx.drawImage(bodyCanvas, 0, 0, W, H);

    // The tail has been pulled forward to maxIdx: everything behind it is an
    // empty trail (the body is gone). Carve it out as a hollow trench.
    const cut = clamp(maxIdx, 0, N-1);
    if (cut > 1) {
      buildTubePolygon(ctx, 0, cut);          // covers body + outline
      ctx.fillStyle = C.inkDk;
      ctx.fill();
      buildInsetTube(ctx, 0, cut, 2.5);       // inner trench floor
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fill();
    }

    // poops left behind in the trail
    for (const d of deposits) drawPoop(d);

    // the moving tail tip, riding at the current progress point
    if (state === 'playing' || state === 'ready') drawTailAt(ctx, cut);

    // food inside uncleared bulges (dynamic — vanishes when pooped)
    for (const bg of path.bulges) {
      if (bg.cleared) continue;
      const r = path.tubeR * 0.62;
      const g = ctx.createRadialGradient(bg.x-r*0.3, bg.y-r*0.3, r*0.2, bg.x, bg.y, r);
      g.addColorStop(0, C.foodLt);
      g.addColorStop(1, C.food);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(bg.x, bg.y, r, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(40,30,10,0.6)';
      for (let k=0;k<5;k++){
        const a = k/5*Math.PI*2 + bg.peakArc;
        ctx.beginPath(); ctx.arc(bg.x+Math.cos(a)*r*0.45, bg.y+Math.sin(a)*r*0.45, 1.6, 0, Math.PI*2); ctx.fill();
      }
    }

    // highlight the bulge the ring has reached — "tap me!" affordance:
    // a pulsing amber ring plus ripples radiating outward, with a TAP/CLICK label
    if (state === 'playing' && activeBulge && !activeBulge.cleared) {
      const bg = activeBulge;
      const baseR = path.tubeR * 1.25;
      ctx.save();
      ctx.strokeStyle = C.amber;
      ctx.shadowColor = 'rgba(224,181,82,0.8)'; ctx.shadowBlur = 14;
      ctx.lineWidth = 3;
      const ringR = baseR * (1 + 0.12*Math.sin(pulse*7));
      ctx.beginPath(); ctx.arc(bg.x, bg.y, ringR, 0, Math.PI*2); ctx.stroke();
      ctx.shadowBlur = 0; ctx.lineWidth = 2;
      for (let k = 0; k < 2; k++) {
        const p = (pulse*0.9 + k*0.5) % 1;               // 0..1 expand progress
        ctx.globalAlpha = (1 - p) * 0.7;
        ctx.beginPath(); ctx.arc(bg.x, bg.y, baseR * (1 + p*1.1), 0, Math.PI*2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const tapMsg = IS_TOUCH ? 'TAP' : 'CLICK';
      const tapX = bg.x, tapY = bg.y - ringR - path.tubeR*0.7;
      ctx.font = `bold ${clamp(path.tubeR*0.95, 11, 18)}px "Courier New", monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = C.inkDk; ctx.lineWidth = 4;
      ctx.strokeText(tapMsg, tapX, tapY);
      ctx.fillStyle = C.amber;
      ctx.fillText(tapMsg, tapX, tapY);
      ctx.restore();
    }

    // pulsing goal ring around the head when close
    if (state === 'playing' && maxIdx > path.N * 0.8) {
      const h = path.head, tan = path.headTan, r = path.tubeR * 1.25;
      const cx = h.x + tan.x * r * 0.2, cy = h.y + tan.y * r * 0.2;
      ctx.save();
      ctx.globalAlpha = 0.6 + 0.4*Math.sin(pulse*4);
      ctx.strokeStyle = C.greenBr; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r*1.6, 0, Math.PI*2); ctx.stroke();
      ctx.restore();
    }

    // "ouch" face when a heart was just lost
    if (headHurtTimer > 0) drawHeadOuch();
  }

  // draws an X-eyed, open-mouthed wince over the head (head art is on the
  // cached layer, so we paint the ouch expression on top for a moment)
  function drawHeadOuch() {
    const h = path.head, tan = path.headTan;
    const r = path.tubeR * 1.25;
    const nx = -tan.y, ny = tan.x;
    const jitter = Math.sin(pulse*40) * r * 0.06;     // little shudder
    const cx = h.x + tan.x * r * 0.2 + nx * jitter;
    const cy = h.y + tan.y * r * 0.2 + ny * jitter;

    // re-tint the head a touch redder
    ctx.save();
    ctx.fillStyle = 'rgba(208,83,58,0.22)';
    ctx.beginPath(); ctx.ellipse(cx, cy, r*1.05, r*0.92, Math.atan2(tan.y,tan.x), 0, Math.PI*2); ctx.fill();

    // X eyes (mask the normal eyes first)
    for (const s of [1,-1]) {
      const ex = cx + nx*r*0.5*s + tan.x*r*0.15;
      const ey = cy + ny*r*0.5*s + tan.y*r*0.15;
      ctx.fillStyle = C.greenLt;
      ctx.beginPath(); ctx.arc(ex, ey, r*0.3, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = C.inkDk; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      const e = r*0.17;
      ctx.beginPath();
      ctx.moveTo(ex-e, ey-e); ctx.lineTo(ex+e, ey+e);
      ctx.moveTo(ex+e, ey-e); ctx.lineTo(ex-e, ey+e);
      ctx.stroke();
    }

    ctx.restore();
  }

  function buildInsetTube(g, i0, i1, inset) {
    const { pts, rad, tx, ty } = path;
    g.beginPath();
    for (let i = i0; i <= i1; i++) {
      const nx = -ty[i], ny = tx[i]; const r = Math.max(1, rad[i]-inset);
      const x = pts[i].x + nx*r, y = pts[i].y + ny*r;
      if (i === i0) g.moveTo(x,y); else g.lineTo(x,y);
    }
    for (let i = i1; i >= i0; i--) {
      const nx = -ty[i], ny = tx[i]; const r = Math.max(1, rad[i]-inset);
      g.lineTo(pts[i].x - nx*r, pts[i].y - ny*r);
    }
    g.closePath();
  }

  // draw the tail tip at centreline index ti, tapering backward along the body
  function drawTailAt(g, ti) {
    const { pts, tx, ty } = path;
    const p = pts[ti];
    const tanx = tx[ti], tany = ty[ti];
    const r = path.tubeR;
    const nx = -tany, ny = tanx;
    const bx = p.x - tanx * r * 2.1, by = p.y - tany * r * 2.1;  // tip
    // full-width base at the cut (blends with the body ahead) -> taper to a point
    g.beginPath();
    g.moveTo(p.x + nx*r + tanx*2, p.y + ny*r + tany*2);
    g.lineTo(p.x - nx*r + tanx*2, p.y - ny*r + tany*2);
    g.lineTo(bx, by);
    g.closePath();
    g.fillStyle = C.green;
    g.fill();
    g.strokeStyle = C.greenDkr; g.lineWidth = 2; g.stroke();
    // a little highlight stripe
    g.strokeStyle = 'rgba(200,224,136,0.30)'; g.lineWidth = r*0.4; g.lineCap='round';
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x - tanx*r*1.3, p.y - tany*r*1.3);
    g.stroke();
  }

  // a little classic poop: stacked brown blobs with a swirl
  function drawPoop(d) {
    const age = pulse - d.born;
    const pop = clamp(age / 0.18, 0, 1);
    const r = d.r * (0.6 + 0.4*pop);
    const x = d.x, y = d.y;
    ctx.save();
    ctx.translate(x, y);
    // soft shadow
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(0, r*0.85, r*1.05, r*0.35, 0, 0, Math.PI*2); ctx.fill();
    // three stacked coils
    const tiers = [
      { dy: r*0.55, rx: r*1.0,  ry: r*0.55, c:'#6b4a25' },
      { dy: r*0.05, rx: r*0.72, ry: r*0.5,  c:'#7d5730' },
      { dy:-r*0.42, rx: r*0.44, ry: r*0.42, c:'#8a623a' },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.c;
      ctx.beginPath(); ctx.ellipse(0, t.dy, t.rx, t.ry, 0, 0, Math.PI*2); ctx.fill();
    }
    // tip + tiny highlights
    ctx.fillStyle = '#8a623a';
    ctx.beginPath(); ctx.ellipse(0, -r*0.78, r*0.16, r*0.22, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.25)';
    ctx.beginPath(); ctx.ellipse(-r*0.3, -r*0.4, r*0.12, r*0.1, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  function drawHead(g) {
    const h = path.head, tan = path.headTan;
    const r = path.tubeR * 1.25;
    const nx = -tan.y, ny = tan.x;
    const cx = h.x + tan.x * r * 0.2, cy = h.y + tan.y * r * 0.2;

    // tongue
    const tlx = cx + tan.x * r * 1.5, tly = cy + tan.y * r * 1.5;
    g.strokeStyle = C.danger; g.lineWidth = 2.4; g.lineCap='round';
    g.beginPath();
    g.moveTo(cx + tan.x*r*0.7, cy + tan.y*r*0.7);
    g.lineTo(tlx, tly);
    g.stroke();
    g.beginPath();
    g.moveTo(tlx, tly); g.lineTo(tlx + tan.x*4 + nx*4, tly + tan.y*4 + ny*4);
    g.moveTo(tlx, tly); g.lineTo(tlx + tan.x*4 - nx*4, tly + tan.y*4 - ny*4);
    g.stroke();

    // head blob
    const grd = g.createRadialGradient(cx-nx*r*0.3, cy-ny*r*0.3, r*0.2, cx, cy, r);
    grd.addColorStop(0, C.greenBr); grd.addColorStop(1, C.green);
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(cx, cy, r*1.05, r*0.92, Math.atan2(tan.y,tan.x), 0, Math.PI*2); g.fill();
    g.strokeStyle = C.greenDkr; g.lineWidth = 2; g.stroke();

    // eyes
    for (const s of [1,-1]) {
      const ex = cx + nx*r*0.5*s + tan.x*r*0.15;
      const ey = cy + ny*r*0.5*s + tan.y*r*0.15;
      g.fillStyle = '#f0f4dc';
      g.beginPath(); g.arc(ex, ey, r*0.26, 0, Math.PI*2); g.fill();
      g.fillStyle = C.inkDk;
      g.beginPath(); g.arc(ex + tan.x*r*0.08, ey + tan.y*r*0.08, r*0.13, 0, Math.PI*2); g.fill();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawRing() {
    if (pointer.x < -100) return;
    const x = pointer.x, y = pointer.y;
    const baseR = path.tubeR * 0.95;
    const wob = 1 + Math.sin(pulse*6)*0.06;
    const danger = (state === 'playing' && !onWire);
    const col = danger ? C.danger : C.greenBr;

    // outer glow
    ctx.save();
    ctx.shadowColor = danger ? 'rgba(208,83,58,0.8)' : 'rgba(200,224,136,0.7)';
    ctx.shadowBlur = danger ? 22 : 14;

    // the ring (torus look): outer + inner stroke
    ctx.strokeStyle = col;
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(x, y, baseR*wob, 0, Math.PI*2); ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = danger ? 'rgba(255,200,190,0.9)' : 'rgba(245,250,220,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, baseR*wob - 3, 0, Math.PI*2); ctx.stroke();

    // crosshair center dot
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI*2); ctx.fill();

    // tick marks (buzz-wire handle feel)
    for (let k=0;k<4;k++){
      const a = k/4*Math.PI*2 + pulse;
      const r0 = baseR*wob+2, r1 = baseR*wob+7;
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x+Math.cos(a)*r0, y+Math.sin(a)*r0);
      ctx.lineTo(x+Math.cos(a)*r1, y+Math.sin(a)*r1);
      ctx.stroke();
    }
    ctx.restore();

    // danger flash overlay
    if (danger) {
      ctx.fillStyle = `rgba(208,83,58,${0.06 + 0.05*Math.sin(pulse*10)})`;
      ctx.fillRect(0,0,W,H);
    }
  }

  // wordless "begin here" beacon on the tail: a pulsing target ring plus
  // ripples radiating from it, so the player's eye goes to where to start.
  function drawReadyHint() {
    const armed = (state === 'playing' && !engaged);
    if (state !== 'ready' && !armed) return;
    const t = path.tail;
    const baseR = path.tubeR * 1.9;
    ctx.save();
    ctx.strokeStyle = C.greenBr;
    ctx.globalAlpha = 0.5 + 0.5*Math.sin(pulse*4);
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(t.x, t.y, baseR, 0, Math.PI*2); ctx.stroke();
    ctx.lineWidth = 2;
    for (let k = 0; k < 2; k++) {
      const p = (pulse*0.8 + k*0.5) % 1;                 // 0..1 expand progress
      ctx.globalAlpha = (1 - p) * 0.6;
      ctx.beginPath(); ctx.arc(t.x, t.y, baseR * (1 + p*0.9), 0, Math.PI*2); ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    if (!path) return;
    // only draw the board while playing or showing a result (home/select cover it)
    if (screen !== 'play' && screen !== 'result') return;
    drawSnake();
    drawParticles();
    if (screen === 'play') { drawReadyHint(); drawRing(); }
  }

  // ============================================================
  //  HOME ATTRACT FX — particles streaming off the tail-arrow.
  //  Geometry measured from home.png (1024×1536); the frame is the
  //  same 2:3 ratio, so art-pixels map by a single scale factor.
  // ============================================================
  const ART = { w: 1024, h: 1536 };
  const ARROW = {
    tail: { x: 375, y: 1229 },   // lower-left end of the tail
    tip:  { x: 664, y: 960 },    // upper-right point
    cx: 519, cy: 1094,           // centre
    len: 470, wid: 320,          // hotspot box — sized to fully cover the tail
    rotDeg: 47.1,                // rotated to lie along the tail (−42.9°)
  };
  const hfxCtx = el.homeFx ? el.homeFx.getContext('2d') : null;
  const HFX_COLS = ['#c8e088', '#d8f0a0', '#b6d96a', '#eaffb0', '#9fd14f'];
  let hfxParts = [];

  function scaleArt() { return W / ART.w; }   // == H/ART.h (2:3 frame)

  // place + rotate + size the transparent button to overlay the art arrow exactly
  function positionHomeStart() {
    const b = el.startBtn; if (!b) return;
    const sc = scaleArt();
    b.style.left   = (ARROW.cx * sc) + 'px';
    b.style.top    = (ARROW.cy * sc) + 'px';
    b.style.width  = (ARROW.wid * sc) + 'px';
    b.style.height = (ARROW.len * sc) + 'px';
    b.style.transform = `translate(-50%,-50%) rotate(${ARROW.rotDeg}deg)`;
  }

  function spawnHomeFx() {
    const sc = scaleArt();
    const t = 0.12 + Math.random() * 0.88;            // bias toward the head
    let x = ARROW.tail.x + (ARROW.tip.x - ARROW.tail.x) * t;
    let y = ARROW.tail.y + (ARROW.tip.y - ARROW.tail.y) * t;
    x += (Math.random() - 0.5) * 60;                  // jitter around the body
    y += (Math.random() - 0.5) * 60;
    hfxParts.push({
      x: x * sc, y: y * sc,
      vx: (10 + Math.random() * 26) * sc,             // drift up-right (arrow dir)
      vy: -(18 + Math.random() * 40) * sc,
      life: 1, ttl: 0.9 + Math.random() * 1.5,
      r: (1.4 + Math.random() * 2.6) * Math.max(0.7, sc),
      col: HFX_COLS[(Math.random() * HFX_COLS.length) | 0],
      tw: Math.random() * Math.PI * 2,
    });
  }

  function updateHomeFx(dt) {
    const want = 3;                                   // a few per frame, always on
    for (let i = 0; i < want; i++) if (Math.random() < 0.85) spawnHomeFx();
    for (let i = hfxParts.length - 1; i >= 0; i--) {
      const p = hfxParts[i];
      p.life -= dt / p.ttl;
      if (p.life <= 0) { hfxParts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy -= 8 * dt * scaleArt();                    // gentle upward acceleration
      p.tw += dt * 6;
    }
  }

  function drawHomeFx() {
    const g = hfxCtx; if (!g) return;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    for (const p of hfxParts) {
      const a = clamp(p.life, 0, 1) * (0.55 + 0.45 * Math.sin(p.tw));
      g.globalAlpha = a;
      g.shadowColor = p.col; g.shadowBlur = 10;
      g.fillStyle = p.col;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1; g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
  }

  // ============================================================
  //  MAIN LOOP
  // ============================================================
  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05; // clamp big gaps
    pulse += dt;

    if (screen === 'play' && (state === 'ready' || state === 'playing')) {
      updateTracking(dt);
    }
    // home attract particles (always running while on the home screen)
    if (screen === 'home') { updateHomeFx(dt); drawHomeFx(); }
    else if (hfxParts.length) { hfxParts.length = 0; if (hfxCtx) hfxCtx.clearRect(0, 0, W, H); }
    updateParticles(dt);
    if (headHurtTimer > 0) headHurtTimer -= dt;

    updateHud();
    render();
    requestAnimationFrame(loop);
  }

  // ============================================================
  //  BOOT
  // ============================================================
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  starEls.forEach((s) => { s.innerHTML = SVG.star; });
  rstarEls.forEach((s) => { s.innerHTML = SVG.star; });
  if (el.silverStar) el.silverStar.innerHTML = SVG.star;
  loadProgress();
  let savedMute = false;
  try { savedMute = localStorage.getItem('gyaku-hebi-mute') === '1'; } catch (e) {}
  setMute(savedMute);   // also renders the speaker SVG
  resize();
  openHome();
  requestAnimationFrame(loop);

  // expose for debugging / tests
  window.__hebi = {
    get state(){return state;}, get screen(){return screen;}, get stage(){return stage;},
    get hearts(){return hearts;}, get engaged(){return engaged;},
    get unlocked(){return progress.unlocked;}, get stars(){return progress.stars;},
    get stageCount(){return STAGES.length;},
    path:()=>path, active:()=>activeBulge,
    openSelect, playStage,
  };
})();
