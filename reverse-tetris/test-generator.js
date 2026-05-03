// Generates N stages and simulates a human player solving each one.
// Run: node test-generator.js [count=100] [--verbose]
//
// Two modes per stage:
//   replay  – use the generator's exact (rot, x) for each piece
//   solver  – find any valid (rot, x) for each piece by comparing board vs target

const N = parseInt(process.argv[2]) || 100;
const VERBOSE = process.argv.includes('--verbose');

// ── Core game constants & logic (mirrors index.html) ─────────────────────────

const BW = 10, BH = 22;

const PIECES = {
  I: { rots: [[[1,1,1,1]], [[1],[1],[1],[1]]] },
  O: { rots: [[[1,1],[1,1]]] },
  T: { rots: [
    [[1,1,1],[0,1,0]], [[1,0],[1,1],[1,0]],
    [[0,1,0],[1,1,1]], [[0,1],[1,1],[0,1]]
  ]},
  S: { rots: [[[0,1,1],[1,1,0]], [[1,0],[1,1],[0,1]]] },
  Z: { rots: [[[1,1,0],[0,1,1]], [[0,1],[1,1],[1,0]]] },
  J: { rots: [
    [[1,0,0],[1,1,1]], [[1,1],[1,0],[1,0]],
    [[1,1,1],[0,0,1]], [[0,1],[0,1],[1,1]]
  ]},
  L: { rots: [
    [[0,0,1],[1,1,1]], [[1,0],[1,0],[1,1]],
    [[1,1,1],[1,0,0]], [[1,1],[0,1],[0,1]]
  ]}
};
const PNAMES = Object.keys(PIECES);

const mkBoard = () => Array.from({ length: BH }, () => Array(BW).fill(0));

const shapeOf = (name, rot) => {
  const p = PIECES[name];
  return p.rots[((rot % p.rots.length) + p.rots.length) % p.rots.length];
};

const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);
const range   = n   => Array.from({ length: n }, (_, i) => i);

function fits(board, sh, x, y) {
  for (let r = 0; r < sh.length; r++)
    for (let c = 0; c < sh[r].length; c++)
      if (sh[r][c]) {
        const nx = x + c, ny = y + r;
        if (nx < 0 || nx >= BW || ny >= BH) return false;
        if (ny >= 0 && board[ny][nx]) return false;
      }
  return true;
}

function stamp(board, sh, x, y, val) {
  for (let r = 0; r < sh.length; r++)
    for (let c = 0; c < sh[r].length; c++)
      if (sh[r][c]) {
        const nx = x + c, ny = y + r;
        if (ny >= 0 && ny < BH && nx >= 0 && nx < BW) board[ny][nx] = val;
      }
}

function dropYFree(board, sh, x) {
  let y = 0;
  while (fits(board, sh, x, y + 1)) y++;
  return y;
}

function generateRandom() {
  const sim = mkBoard(), seq = [];
  const goal = 22 + Math.floor(Math.random() * 12);
  for (let i = 0; i < goal; i++) {
    const name = PNAMES[Math.floor(Math.random() * PNAMES.length)];
    let placed = false;
    outer:
    for (const rot of shuffle(range(PIECES[name].rots.length))) {
      const sh = shapeOf(name, rot);
      for (const x of shuffle(range(BW - sh[0].length + 1))) {
        const y = dropYFree(sim, sh, x);
        if (y + sh.findIndex(row => row.some(v => v)) < 4) continue;
        stamp(sim, sh, x, y, name);
        seq.push({ name, rot, x });
        placed = true;
        break outer;
      }
    }
    if (!placed) break;
  }
  return { target: sim, seq };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function boardsMatch(a, b) {
  for (let r = 0; r < BH; r++)
    for (let c = 0; c < BW; c++)
      if (!!a[r][c] !== !!b[r][c]) return false;
  return true;
}

function copyBoard(b) {
  return b.map(row => [...row]);
}

function printBoards(label, boardA, boardB, titleA = 'Player', titleB = 'Target') {
  const lines = [`  ${label}`, `  ${titleA.padEnd(BW + 2)}  ${titleB}`];
  for (let r = 0; r < BH; r++) {
    const rowA = boardA[r].map(c => c ? '#' : '.').join('');
    const rowB = boardB[r].map(c => c ? '#' : '.').join('');
    const marker = rowA === rowB ? ' ' : '!';
    lines.push(`  |${rowA}|${marker} |${rowB}|`);
  }
  console.log(lines.join('\n'));
}

// ── Check: can the player spawn and hard-drop a piece at given (rot, x)? ──────
// Returns an array of violation strings (empty = ok).
function checkReachable(board, name, rot, x) {
  const sh = shapeOf(name, rot);
  const issues = [];

  // 1. Must fit at spawn (y=0)
  if (!fits(board, sh, x, 0)) {
    issues.push(`cannot spawn at y=0 (stack too high at x=${x})`);
    return issues; // further checks meaningless
  }

  // 2. Rows 0-3 clear so any x is reachable horizontally; verify that invariant
  const spawnX = Math.floor((BW - sh[0].length) / 2);
  const lo = Math.min(spawnX, x), hi = Math.max(spawnX, x);
  for (let tx = lo; tx <= hi; tx++) {
    if (!fits(board, sh, tx, 0)) {
      issues.push(`horizontal path blocked at x=${tx} (cannot slide from spawn x=${spawnX})`);
      break;
    }
  }

  return issues;
}

// ── Replay simulation ─────────────────────────────────────────────────────────
// Uses the exact (name, rot, x) recorded by the generator for every piece.
function simulateReplay(gen) {
  const { target, seq } = gen;
  const board = mkBoard();
  const log = [];
  let firstFailIdx = -1;

  for (let i = 0; i < seq.length; i++) {
    const { name, rot, x } = seq[i];
    const sh = shapeOf(name, rot);

    const reachable = checkReachable(board, name, rot, x);
    const y = dropYFree(board, sh, x);

    // Check that every stamped cell is inside the target
    const outsideTarget = [];
    for (let r = 0; r < sh.length; r++)
      for (let c = 0; c < sh[r].length; c++)
        if (sh[r][c]) {
          const nx = x + c, ny = y + r;
          if (ny >= 0 && ny < BH && nx >= 0 && nx < BW && !target[ny][nx])
            outsideTarget.push(`(col=${nx},row=${ny})`);
        }

    const issues = [...reachable, ...outsideTarget.map(pos => `cell ${pos} not in target`)];

    log.push({ i, name, rot, x, y, issues });
    if (issues.length && firstFailIdx === -1) firstFailIdx = i;

    stamp(board, sh, x, y, name);
  }

  const finalMatch = boardsMatch(board, target);
  if (!finalMatch && firstFailIdx === -1) firstFailIdx = seq.length;

  return { success: finalMatch && firstFailIdx === -1, firstFailIdx, log, board, target };
}

// ── Solver simulation ─────────────────────────────────────────────────────────
// Simulates a human who can see the target but not the generator's (rot, x).
// For each piece it collects all physically reachable (rot, x) placements whose
// cells are all labeled with this piece's name in the target (and not yet filled),
// then picks the one with the lowest y on the board — matching the generator's
// bottom-up build order.  Ties in y are broken by x.
function simulateSolver(gen) {
  const { target, seq } = gen;
  const board = mkBoard();
  const log = [];
  let firstFailIdx = -1;

  for (let i = 0; i < seq.length; i++) {
    const name = seq[i].name;
    const numRots = PIECES[name].rots.length;
    const candidates = [];

    for (let rot = 0; rot < numRots; rot++) {
      const sh = shapeOf(name, rot);
      for (let x = 0; x <= BW - sh[0].length; x++) {
        if (!fits(board, sh, x, 0)) continue;
        const y = dropYFree(board, sh, x);
        let ok = true;
        for (let r = 0; r < sh.length && ok; r++)
          for (let c = 0; c < sh[r].length && ok; c++)
            if (sh[r][c]) {
              const nx = x + c, ny = y + r;
              if (ny < 0 || ny >= BH || nx < 0 || nx >= BW) { ok = false; break; }
              if (target[ny][nx] !== name) ok = false;   // must be this piece's cell
              if (board[ny][nx])           ok = false;   // already filled
            }
        if (ok) candidates.push({ rot, x, y });
      }
    }

    // Pick the lowest placement (highest y = deepest on board); break ties by x
    candidates.sort((a, b) => b.y - a.y || a.x - b.x);
    const chosen = candidates[0] || null;

    if (!chosen) {
      log.push({ i, name, issues: ['no valid placement found'] });
      if (firstFailIdx === -1) firstFailIdx = i;
      continue;
    }

    const sh = shapeOf(name, chosen.rot);
    log.push({ i, name, rot: chosen.rot, x: chosen.x, y: chosen.y, issues: [] });
    stamp(board, sh, chosen.x, chosen.y, name);
  }

  const finalMatch = boardsMatch(board, target);
  if (!finalMatch && firstFailIdx === -1) firstFailIdx = seq.length;

  return { success: finalMatch && firstFailIdx === -1, firstFailIdx, log, board, target };
}

// ── Run ───────────────────────────────────────────────────────────────────────

const stats = {
  replay:  { pass: 0, fail: 0, failures: [] },
  solver:  { pass: 0, fail: 0, failures: [] },
};

for (let run = 1; run <= N; run++) {
  const gen = generateRandom();

  const replay = simulateReplay(gen);
  const solver = simulateSolver(gen);

  if (replay.success) {
    stats.replay.pass++;
  } else {
    stats.replay.fail++;
    stats.replay.failures.push({ run, gen, result: replay });
  }

  if (solver.success) {
    stats.solver.pass++;
  } else {
    stats.solver.fail++;
    stats.solver.failures.push({ run, gen, result: solver });
  }

  if (VERBOSE) {
    const rTag = replay.success ? 'PASS' : 'FAIL';
    const sTag = solver.success ? 'PASS' : 'FAIL';
    console.log(`Run ${String(run).padStart(3)}: pieces=${gen.seq.length.toString().padStart(2)}  replay=${rTag}  solver=${sTag}`);
  }
}

// ── Summary ───────────────────────────────────────────────────────────────────

console.log(`\n${'='.repeat(50)}`);
console.log(`Runs: ${N}`);
console.log(`\nReplay (exact generator sequence):`);
console.log(`  Pass: ${stats.replay.pass}  Fail: ${stats.replay.fail}`);
console.log(`\nSolver (find any valid placement per piece):`);
console.log(`  Pass: ${stats.solver.pass}  Fail: ${stats.solver.fail}`);
console.log('='.repeat(50));

// Print details for up to 3 failures per mode
for (const [mode, data] of [['REPLAY', stats.replay], ['SOLVER', stats.solver]]) {
  if (data.failures.length === 0) continue;
  console.log(`\n--- ${mode} FAILURES (showing first 3) ---`);
  for (const { run, gen, result } of data.failures.slice(0, 3)) {
    console.log(`\nRun ${run}: ${gen.seq.length} pieces, first fail at piece #${result.firstFailIdx}`);
    const failLog = result.log.filter(e => e.issues && e.issues.length > 0).slice(0, 5);
    for (const e of failLog) {
      console.log(`  Piece ${e.i} (${e.name} rot=${e.rot} x=${e.x} y=${e.y}):`);
      for (const iss of e.issues) console.log(`    ✗ ${iss}`);
    }
    if (VERBOSE) printBoards(`Run ${run}`, result.board, result.target);
  }
}

if (stats.replay.fail === 0 && stats.solver.fail === 0) {
  console.log('\nAll stages are physically valid and solvable.');
}
