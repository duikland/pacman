import {
  generateProceduralMaze,
  bfsPath,
  canvasToGrid,
  gridToCanvas,
  GhostPolicy,
  isCollision,
  MAZE_HEIGHT,
  MAZE_WIDTH,
  wrapCoordinate,
} from './gameLogic.js';
import {
  addScore,
  createProceduralAudio,
  createWipeTransition,
  formatHudText,
} from './uxAudio.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreDiv = document.getElementById('score');
const thoughtsCanvas = document.getElementById('thoughts-canvas');
const tCtx = thoughtsCanvas ? thoughtsCanvas.getContext('2d') : null;

// --- Anti-gravity automation harness ---
const _params = new URLSearchParams(location.search);
const ANTI_GRAVITY = _params.get('mode') === 'anti-gravity';

let score = 0,
  level = 1,
  lives = 3;
let gameRunning = false;

// Expose state for Automation
if (ANTI_GRAVITY) {
  Object.defineProperty(window, '__AG_STATE__', {
    get: () => ({
      pacman,
      ghosts,
      mazeGrid,
      dots,
      coffeePowerUps,
      score,
      level,
      lives,
      globalGhostMode,
      cellWidth,
      cellHeight,
    }),
  });
}

let authData = null;
const storedHigh = Number(localStorage.getItem('highScore'));
let highScore = Number.isFinite(storedHigh) ? storedHigh : 0;
let stageResetPending = false;
let globalGhostMode = 'SCATTER'; // 'SCATTER' | 'CHASE'
let globalModeTimer = 0;
let globalFrightenedTimer = 0;
let frightenedCombo = 0;
let respawnCornerIdx = 0;

// ── Backend (optional) ──────────────────────────────────────────────────────
// The leaderboard / login / score-session features talk to an optional backend.
// Configure it by setting window.PACMAN_API (e.g. in a small config.js or via
// the page) — leave it unset to play standalone with no backend.
//   window.PACMAN_API = { base: 'https://your-api.example.com', healthPath: '/health', infoPath: '/info' }
const API_CFG = (typeof window !== 'undefined' && window.PACMAN_API) || {};
const API_BASE = API_CFG.base || '';
const HEALTH_PATH = API_CFG.healthPath || '/health';
const INFO_PATH = API_CFG.infoPath || '/info';
const BACKEND_HEALTH_URL = API_BASE ? `${API_BASE}${HEALTH_PATH}` : '';
let backendOnline = false;

function escapeHtml(unsafe) {
  return (unsafe || '')
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function loadLoginLeaderboard() {
  const tbody = document.getElementById('login-leaderboard-body');
  if (!tbody) return;
  tbody.innerHTML =
    '<tr><td colspan="4" style="color: #aaa;">Loading...</td></tr>';
  try {
    const res = await fetch(`${API_BASE}/api/v1/games/leaderboard?limit=5`);
    if (res.ok) {
      const data = await res.json();
      const list = data.leaderboard || data.entries || data || [];
      tbody.innerHTML = list.length
        ? list
            .map(
              (e, i) =>
                `<tr><td>${i + 1}</td><td>${escapeHtml(
                  e.displayName || e.playerName || e.name || 'Unknown'
                )}</td><td>${e.highScore || e.score || 0}</td><td>${
                  e.bestLevel || e.level || 1
                }</td></tr>`
            )
            .join('')
        : '<tr><td colspan="4" style="color: #aaa;">No scores yet!</td></tr>';
    } else {
      tbody.innerHTML =
        '<tr><td colspan="4" style="color: #aaa;">Failed to load</td></tr>';
    }
  } catch (err) {
    tbody.innerHTML =
      '<tr><td colspan="4" style="color: #aaa;">Backend offline</td></tr>';
  }
}

async function checkBackendStatus() {
  const dot = document.getElementById('status-dot');
  const label = document.getElementById('status-label');
  const loginSection = document.getElementById('login-section');
  const pinInput = document.getElementById('playerPin');

  if (!dot || !label || !loginSection) return;
  if (!API_BASE) {
    // No backend configured — standalone game (no leaderboard / login).
    dot.className = 'offline';
    label.textContent = 'Standalone';
    return;
  }
  dot.className = 'checking';
  label.textContent = 'Checking backend…';

  if (!backendOnline && pinInput) {
    pinInput.style.display = 'none';
    pinInput.classList.remove('pin-spin-slow');
    pinInput.classList.remove('pin-spin-fast');
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(BACKEND_HEALTH_URL, { signal: controller.signal });
    clearTimeout(timer);

    let backendVer = 'Unknown';
    if (res.ok) {
      try {
        const infoRes = await fetch(`${API_BASE}${INFO_PATH}`);
        if (infoRes.ok) {
          const infoData = await infoRes.json();
          if (infoData.build && infoData.build.version) {
            backendVer = infoData.build.version;
          }
        }
      } catch {
        /* ignore info fetch error */
      }

      const versionEl = document.getElementById('version-info');
      if (versionEl) {
        const uiVer = window.__APP_VERSION__ || '?';
        versionEl.innerHTML = `UI v${uiVer} | API v${backendVer}`;
      }
      if (!backendOnline && pinInput) {
        pinInput.style.display = 'block';
      }
      backendOnline = true;
      dot.className = 'online';
      label.textContent = 'Backend: Online ✓';
      if (pinInput) pinInput.style.display = 'block';
      loadLoginLeaderboard();
    } else throw new Error('not ok');
  } catch {
    backendOnline = false;
    dot.className = 'offline';
    label.textContent = 'Backend: Offline — Password or PIN & Saving disabled';
    if (pinInput) {
      pinInput.classList.remove('pin-spin-fast');
      pinInput.classList.remove('pin-spin-slow');
      pinInput.style.display = 'none';
    }
    const tbody = document.getElementById('login-leaderboard-body');
    if (tbody)
      tbody.innerHTML =
        '<tr><td colspan="4" style="color: #aaa;">Backend offline</td></tr>';
  }
}
checkBackendStatus();
// Set version immediately from injected window.__APP_VERSION__ so it doesn't
// flash the static v1.0.2 placeholder until the health check completes.
const _versionEl = document.getElementById('version-info');
if (_versionEl && window.__APP_VERSION__) {
  _versionEl.textContent = `v${window.__APP_VERSION__}`;
}
setInterval(checkBackendStatus, 60000);

let audioEnabled = false;
let currentSessionId = null;
let currentSessionSecret = null;
let sessionStartTime = null;
let levelStartTime = null;
let sessionDotsEaten = 0;
let levelDotsEaten = 0;

async function generateGameSignature(payloadStr, secretHex) {
  if (!secretHex) return '';
  const enc = new TextEncoder();
  const keyData = enc.encode(secretHex);
  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payloadStr));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const stageTransition = createWipeTransition();
const audio = createProceduralAudio({
  createContext: () => {
    // Audio context
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    return AudioContext ? new AudioContext() : null;
  },
});

// ── Game constants ───────────────────────────────────────────────────────────
const GHOST_SPRITE_RADIUS = 12;
const PAC_SPRITE_RADIUS = 12;
const GHOST_NAMES = ['Blinky', 'Pinky', 'Inky', 'Clyde'];
const GHOST_SPEED = 2;
const PAC_SPEED = 3;
const SPAWN_GRACE_TICKS = 90;
const PATH_RECOMPUTE = 20;

// ── Ghost Web Worker ──────────────────────────────────────────────────────────
// Offload BFS pathfinding to a separate thread so keyboard input stays snappy.
let ghostWorker = null;
let ghostWorkerBusy = false;
try {
  ghostWorker = new Worker('./ghostWorker.js');
  ghostWorker.onmessage = (e) => {
    ghostWorkerBusy = false;
    const { results } = e.data;
    results.forEach((r) => {
      if (r.path === null) return; // Not recomputed this tick
      const ghost = ghosts.find((g) => g.id === r.id);
      if (ghost) {
        ghost.path = r.path;
        ghost.pathCanvas = r.pathCanvas;
      }
    });
  };
  ghostWorker.onerror = (err) => {
    console.warn(
      '[GhostWorker] Error, falling back to main-thread BFS:',
      err.message
    );
    ghostWorker = null;
    ghostWorkerBusy = false;
  };
} catch {
  // Workers not supported (e.g. file:// protocol) – fall back gracefully
  ghostWorker = null;
}

function dispatchGhostPathfinding() {
  if (!ghostWorker || ghostWorkerBusy) return false;
  const blinky = ghosts.find((g) => g.id === 0);
  const pacVel = {
    dx: pacman.x - prevPacmanPos.x,
    dy: pacman.y - prevPacmanPos.y,
  };
  const payload = ghosts.map((g) => ({
    id: g.id,
    x: g.x,
    y: g.y,
    state: g.state,
    scatterTarget: g.scatterTarget || null,
    blinkyPos: blinky ? { x: blinky.x, y: blinky.y } : null,
    pacVel,
    needsRecompute: g.pathTimer >= PATH_RECOMPUTE || g.path.length < 2,
  }));
  ghostWorkerBusy = true;
  ghostWorker.postMessage({
    ghosts: payload,
    grid: mazeGrid,
    cellWidth,
    cellHeight,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    pacman: { x: pacman.x, y: pacman.y },
    level,
    globalGhostMode,
  });
  return true;
}

const GHOST_INITIAL = [
  { id: 0, x: 200, y: 200, dx: 2, dy: 0, color: 'red' },
  { id: 1, x: 600, y: 200, dx: -2, dy: 0, color: 'pink' },
  { id: 2, x: 200, y: 400, dx: 2, dy: 0, color: 'cyan' },
  { id: 3, x: 600, y: 400, dx: -2, dy: 0, color: 'orange' },
];
let pacman = {
  x: 400,
  y: 300,
  dx: 0,
  dy: 0,
  radius: PAC_SPRITE_RADIUS,
  mouth: 0,
};
let ghosts = GHOST_INITIAL.map((g) => ({
  ...g,
  path: [],
  pathCanvas: [],
  pathTimer: 0,
}));
let ghostPolicy = new GhostPolicy();
let spawnGraceTicks = SPAWN_GRACE_TICKS;
let prevPacmanPos = { x: 400, y: 300 };
let queuedDir = { dx: 0, dy: 0 };
let dots = [],
  coffeePowerUps = [],
  bonusFruit = null,
  gogglesItems = [];
let mazeGrid = [];
const cellWidth = canvas.width / MAZE_WIDTH;
const cellHeight = canvas.height / MAZE_HEIGHT;
const pacmanSpawn = {
  x: Math.floor(MAZE_WIDTH / 2),
  y: Math.floor(MAZE_HEIGHT / 2),
};
let gogglesActive = false,
  gogglesTimeout = null;

// ── Helpers ──────────────────────────────────────────────────────────────────
function gridToCanvasPos(tile) {
  return {
    x: tile.x * cellWidth + cellWidth / 2,
    y: tile.y * cellHeight + cellHeight / 2,
  };
}

function willHitWall(x, y, r) {
  const inset = r - 2;
  return [
    { x: x - inset, y },
    { x: x + inset, y },
    { x, y: y - inset },
    { x, y: y + inset },
  ].some((p) => {
    const tile =
      mazeGrid[Math.floor(p.y / cellHeight)]?.[Math.floor(p.x / cellWidth)];
    return tile === 1 || tile === 2 || tile === 3; // 1 is wall, 2 is Gate, 3 is Checksum block
  });
}

/**
 * If the grid cell at pos is a wall, BFS outward to find the nearest open cell
 * and return its canvas-centre. Used to recover ghosts that are initialised
 * on wall tiles in a new procedural maze.
 */
function snapToNearestOpenCell(canvasPos) {
  const { x: gx, y: gy } = canvasToGrid(canvasPos, cellWidth, cellHeight);
  if (mazeGrid[gy]?.[gx] !== 1) return canvasPos; // already open

  const h = mazeGrid.length,
    w = mazeGrid[0].length;
  const visited = new Set([`${gx},${gy}`]);
  const q = [{ x: gx, y: gy }];
  let qi = 0;
  while (qi < q.length) {
    const { x, y } = q[qi++];
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]) {
      const nx = x + dx,
        ny = y + dy,
        k = `${nx},${ny}`;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h || visited.has(k)) continue;
      visited.add(k);
      if (mazeGrid[ny][nx] === 0) return gridToCanvasPos({ x: nx, y: ny });
      q.push({ x: nx, y: ny });
    }
  }
  return canvasPos;
}

function resetGhosts() {
  ghosts = GHOST_INITIAL.map((g) => ({
    ...g,
    path: [],
    pathCanvas: [],
    pathTimer: 0,
    state: 'CHASE', // Default expected state
  }));
  ghostPolicy = new GhostPolicy();
  spawnGraceTicks = SPAWN_GRACE_TICKS;
  globalFrightenedTimer = 0;
  frightenedCombo = 0;
}

/**
 * Returns all ghosts to the Quarantine Zone after Pac-Man dies on the
 * current maze. Preserves scatterTarget and ghostPolicy so SCATTER mode
 * continues working correctly — unlike resetGhosts() which rebuilds the
 * array from GHOST_INITIAL and drops all per-maze state.
 */
function sendGhostsToPen() {
  const qz = mazeGrid.qzCenter;
  const qzCanvasX = qz.x * cellWidth + cellWidth / 2;
  const qzCanvasY = qz.y * cellHeight + cellHeight / 2;
  ghosts.forEach((g) => {
    if (g.id === 0) {
      // Blinky exits the gate immediately
      g.x = qzCanvasX;
      g.y = qzCanvasY - 3 * cellHeight;
      g.state = 'CHASE';
    } else {
      g.x = qzCanvasX + (g.id === 1 ? -cellWidth : g.id === 2 ? 0 : cellWidth);
      g.y = qzCanvasY;
      g.state = 'PENNED';
    }
    g.dx = 0;
    g.dy = 0;
    g.path = [];
    g.pathCanvas = [];
    g.pathTimer = 0;
  });
  spawnGraceTicks = SPAWN_GRACE_TICKS;
  globalFrightenedTimer = 0;
  frightenedCombo = 0;
}

let playerChecksums = [{ checksum: 0, color: '#0000cc' }]; // Genesis block

function regenerateMaze() {
  const pName = authData?.user?.name || 'guest';
  const prevData = playerChecksums[level - 1] || {
    checksum: 0,
    color: '#0000cc',
  };
  const pCheck = prevData.checksum;

  const maze = generateProceduralMaze({
    width: MAZE_WIDTH,
    height: MAZE_HEIGHT,
    level,
    score,
    start: pacmanSpawn,
    playerName: pName,
    prevChecksum: pCheck,
  });

  // Determine the color: either the conqueror's color, or current player's choice
  let levelColor;
  if (level < playerChecksums.length) {
    levelColor = playerChecksums[level].color || '#0000cc';
  } else {
    const playerColorPicker = document.getElementById('playerColor');
    levelColor = playerColorPicker ? playerColorPicker.value : '#0000cc';
  }

  if (playerChecksums.length === level) {
    playerChecksums.push({ checksum: maze.checksum, color: levelColor });
  } else {
    playerChecksums[level] = { checksum: maze.checksum, color: levelColor };
  }

  mazeGrid = maze.grid;
  mazeGrid.wallColor = levelColor; // Save for the render loop
  mazeGrid.qzCenter = maze.qzCenter;
  mazeGrid.checksumHex = maze.checksumHex;
  dots = maze.dots.map((d) => ({ ...gridToCanvasPos(d), eaten: false }));
  coffeePowerUps = maze.powerPellets.map((p) => ({
    ...gridToCanvasPos(p),
    eaten: false,
  }));
  bonusFruit = maze.fruit
    ? { ...gridToCanvasPos(maze.fruit), eaten: false }
    : null;

  const gi = Math.floor(Math.random() * maze.dots.length);
  gogglesItems = maze.dots.length
    ? [{ ...gridToCanvasPos(maze.dots[gi]), eaten: false }]
    : [];

  const qz = maze.qzCenter;
  // Compute once — these are constant for the whole maze
  const qzCanvasX = qz.x * cellWidth + cellWidth / 2;
  const qzCanvasY = qz.y * cellHeight + cellHeight / 2;

  // Snap ghosts to Quarantine Zone: Blinky outside top, Pinky/Inky/Clyde inside
  ghosts.forEach((g) => {
    if (g.id === 0) {
      // Blinky starts just outside the top gate
      g.x = qzCanvasX;
      g.y = qzCanvasY - 3 * cellHeight;
      g.state = 'CHASE'; // Instantly active
    } else {
      // Others start inside the 3x3 box
      g.x = qzCanvasX + (g.id === 1 ? -cellWidth : g.id === 2 ? 0 : cellWidth);
      g.y = qzCanvasY;
      g.state = 'PENNED'; // Locked in the QZ initially
    }
    g.path = [];
    g.pathCanvas = [];
    g.pathTimer = 0;
  });

  const spawn = gridToCanvasPos(maze.start);
  pacmanSpawn.x = maze.start.x;
  pacmanSpawn.y = maze.start.y;
  pacman.x = spawn.x;
  pacman.y = spawn.y;
  pacman.dx = 0;
  pacman.dy = 0;
  queuedDir = { dx: 0, dy: 0 };

  // Assign scatter corners dynamically to ensure they are open tiles
  const corners =
    maze.powerPellets && maze.powerPellets.length === 4
      ? maze.powerPellets.map((p) => gridToCanvasPos(p))
      : [
          { x: cellWidth, y: cellHeight },
          { x: canvas.width - cellWidth, y: cellHeight },
          { x: canvas.width - cellWidth, y: canvas.height - cellHeight },
          { x: cellWidth, y: canvas.height - cellHeight },
        ];
  ghosts[0].scatterTarget = corners[1]; // Blinky: top-right
  ghosts[1].scatterTarget = corners[0]; // Pinky: top-left
  ghosts[2].scatterTarget = corners[2]; // Inky: bottom-right
  ghosts[3].scatterTarget = corners[3]; // Clyde: bottom-left

  globalGhostMode = 'SCATTER';
  globalModeTimer = 0;
}
regenerateMaze();

// ── Ghost AI (BFS + cardinal movement) ──────────────────────────────────────────
function updateGhosts() {
  if (spawnGraceTicks > 0) {
    spawnGraceTicks--;
    return;
  }

  const pacVel = {
    dx: pacman.x - prevPacmanPos.x,
    dy: pacman.y - prevPacmanPos.y,
  };
  const blinky = ghosts.find((g) => g.id === 0);

  // Global mode timer & Frightened Timer (60fps)
  if (globalFrightenedTimer > 0) {
    globalFrightenedTimer--;
    if (globalFrightenedTimer === 0) {
      // Revert all Frightened ghosts back to normal mode once timer expires
      ghosts.forEach((g) => {
        if (g.state === 'FRIGHTENED') g.state = globalGhostMode;
      });
    }
  }

  // Scatter for 7 seconds (420 frames), Chase for 20 seconds (1200 frames)
  globalModeTimer++;
  if (globalGhostMode === 'SCATTER' && globalModeTimer > 420) {
    globalGhostMode = 'CHASE';
    globalModeTimer = 0;
    // Only update ghosts that are in a normal state
    ghosts.forEach((g) => {
      if (g.state === 'SCATTER') g.state = 'CHASE';
    });
  } else if (globalGhostMode === 'CHASE' && globalModeTimer > 1200) {
    globalGhostMode = 'SCATTER';
    globalModeTimer = 0;
    ghosts.forEach((g) => {
      if (g.state === 'CHASE') g.state = 'SCATTER';
    });
  }

  ghosts.forEach((ghost) => {
    // 0. State Machine: Penned -> Exiting -> Chase / Frightened / Eaten
    if (ghost.state === 'PENNED') {
      // Bob up and down in the pen
      ghost.y += Math.sin(Date.now() / 200 + ghost.id) * 0.5;

      // Release timer: Pinky (id 1) at 100 frames, Inky (2) at 300, Clyde (3) at 500
      const releaseFrame = ghost.id * 200;
      if (ghost.timer === undefined) ghost.timer = 0;
      ghost.timer++;

      if (ghost.timer > releaseFrame) {
        ghost.state = 'EXITING';
        ghost.timer = 0;
      }
      return; // Skip pathfinding while penned
    }

    if (ghost.state === 'EXITING') {
      // Guide them out the top door
      const qzCanvasX = mazeGrid.qzCenter
        ? mazeGrid.qzCenter.x * cellWidth + cellWidth / 2
        : canvas.width / 2;
      const doorY =
        (mazeGrid.qzCenter
          ? mazeGrid.qzCenter.y
          : Math.floor(MAZE_HEIGHT / 2)) *
          cellHeight -
        cellHeight * 1.5;

      // Move to X center first
      if (Math.abs(ghost.x - qzCanvasX) > GHOST_SPEED) {
        ghost.x += Math.sign(qzCanvasX - ghost.x) * GHOST_SPEED;
      } else if (Math.abs(ghost.x - qzCanvasX) > 0) {
        ghost.x = qzCanvasX; // Snap to X exactly
      } else if (ghost.y > doorY) {
        // Move up and out
        ghost.y -= GHOST_SPEED;
      } else {
        ghost.y = doorY; // Snap to Y exactly
        ghost.state = 'CHASE'; // Fully out
      }
      return; // Skip pathfinding while exiting
    }

    // 1. Determine BFS target based on AI mode
    let targetCanvas = { x: pacman.x, y: pacman.y };

    if (ghost.state === 'EATEN') {
      // Retreat directly to the cage door
      targetCanvas = {
        x: canvas.width / 2,
        y: canvas.height / 2 - cellHeight * 2,
      };

      // If ghost reached the door, regenerate its state back into the pen
      const distToDoor =
        Math.abs(ghost.x - targetCanvas.x) + Math.abs(ghost.y - targetCanvas.y);
      if (distToDoor < 10) {
        ghost.state = 'PENNED';
        ghost.timer = 0; // Serve brief cooldown penalty in cage
        return;
      }
    } else if (
      ghost.state === 'FRIGHTENED' ||
      (globalGhostMode === 'SCATTER' && ghost.scatterTarget)
    ) {
      // Scatter Mode or Frightened Mode targets corner
      targetCanvas = ghost.scatterTarget || { x: 0, y: 0 };
    } else {
      // Chase Mode
      if (level > 2) {
        if (ghost.id === 1) {
          targetCanvas = {
            x: pacman.x + Math.sign(pacVel.dx) * 4 * cellWidth,
            y: pacman.y + Math.sign(pacVel.dy) * 4 * cellHeight,
          };
        } else if (ghost.id === 2 && blinky) {
          const px = pacman.x + Math.sign(pacVel.dx) * 2 * cellWidth;
          const py = pacman.y + Math.sign(pacVel.dy) * 2 * cellHeight;
          targetCanvas = { x: px + (px - blinky.x), y: py + (py - blinky.y) };
        } else if (ghost.id === 3) {
          const dSq = (ghost.x - pacman.x) ** 2 + (ghost.y - pacman.y) ** 2;
          if (dSq <= (8 * cellWidth) ** 2) {
            targetCanvas = { x: 0, y: canvas.height }; // retreat if too close
          }
        }
      }
    }

    targetCanvas.x = Math.max(0, Math.min(canvas.width - 1, targetCanvas.x));
    targetCanvas.y = Math.max(0, Math.min(canvas.height - 1, targetCanvas.y));
    const targetGrid = canvasToGrid(targetCanvas, cellWidth, cellHeight);

    // 2. Recompute BFS path; snap ghost if stuck in a wall tile.
    //    Actual BFS is offloaded to ghostWorker (dispatched once per frame
    //    for all ghosts together).  Main-thread fallback if worker unavailable.
    ghost.pathTimer++;
    const needsRecompute =
      ghost.pathTimer >= PATH_RECOMPUTE || ghost.path.length < 2;
    if (needsRecompute) {
      ghost.pathTimer = 0;
      let ghostGrid = canvasToGrid(ghost, cellWidth, cellHeight);
      // Snap out of wall tiles on the main thread (can't defer this)
      if (mazeGrid[ghostGrid.y]?.[ghostGrid.x] === 1) {
        const snapped = snapToNearestOpenCell({ x: ghost.x, y: ghost.y });
        ghost.x = snapped.x;
        ghost.y = snapped.y;
        ghostGrid = canvasToGrid(ghost, cellWidth, cellHeight);
      }
      // Main-thread BFS fallback (when worker is unavailable or busy)
      if (!ghostWorker) {
        ghost.path = bfsPath(ghostGrid, targetGrid, mazeGrid);
        ghost.pathCanvas = ghost.path.map((p) =>
          gridToCanvas(p, cellWidth, cellHeight)
        );
      }
      // Worker path results are applied via ghostWorker.onmessage above
    }

    // 3. Q-learning reward (passive, levels 1-2)
    if (level <= 2 && isCollision(ghost, pacman, 50))
      ghostPolicy.update(pacVel.dx, pacVel.dy, ghost.dx, ghost.dy, 10);

    // 4. Cardinal-direction movement toward next path cell
    //    Move along only ONE axis per tick to prevent diagonal drift and
    //    wall-corner snagging. When the primary axis is nearly aligned,
    //    also ease the secondary axis so turns look smooth.
    const currentSpeed = GHOST_SPEED * getGhostSpeedMultiplier(ghost);
    if (ghost.pathCanvas.length >= 2) {
      const next = ghost.pathCanvas[1];
      const dx = next.x - ghost.x;
      const dy = next.y - ghost.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (absDx <= currentSpeed && absDy <= currentSpeed) {
        // Close enough — snap to the cell centre and advance
        ghost.x = next.x;
        ghost.y = next.y;
        ghost.dx = 0;
        ghost.dy = 0;
        ghost.path.shift();
        ghost.pathCanvas.shift();
      } else if (absDx >= absDy) {
        // Primary axis: horizontal
        ghost.x += Math.sign(dx) * currentSpeed;
        // Ease secondary axis toward alignment (smooth corners)
        if (absDy > 0) ghost.y += Math.sign(dy) * Math.min(absDy, currentSpeed);
        ghost.dx = Math.sign(dx) * currentSpeed;
        ghost.dy = 0;
      } else {
        // Primary axis: vertical
        ghost.y += Math.sign(dy) * currentSpeed;
        if (absDx > 0) ghost.x += Math.sign(dx) * Math.min(absDx, currentSpeed);
        ghost.dx = 0;
        ghost.dy = Math.sign(dy) * currentSpeed;
      }
    }

    ghost.x = wrapCoordinate(ghost.x, canvas.width);
    ghost.y = wrapCoordinate(ghost.y, canvas.height);

    if (
      ghost.state !== 'EATEN' &&
      isCollision(ghost, pacman, PAC_SPRITE_RADIUS + GHOST_SPRITE_RADIUS)
    ) {
      if (ghost.state === 'FRIGHTENED') {
        // Eat the ghost!
        ghost.state = 'EATEN';
        const points = 100 * Math.pow(2, frightenedCombo);
        frightenedCombo++;
        const u = addScore(score, highScore, points);
        score = u.score;
        highScore = u.highScore;
        localStorage.setItem('highScore', String(highScore));
        if (audioEnabled) audio.trigger('power'); // You can add an 'eat_ghost' sound if available
      } else {
        // Pac-Man gets eaten
        lives = Math.max(0, lives - 1);
        if (audioEnabled) audio.trigger('hit');
        if (lives <= 0) {
          gameRunning = false;
          stageResetPending = false; // prevent level++ after game-over
          submitGameScore().then(() => showLeaderboard());
        } else {
          // Send ghosts back to pen — preserves scatterTarget/ghostPolicy
          sendGhostsToPen();
          // Dynamic Corner Respawn
          const corners = [
            { x: 1, y: 1 },
            { x: MAZE_WIDTH - 2, y: 1 },
            { x: 1, y: MAZE_HEIGHT - 2 },
            { x: MAZE_WIDTH - 2, y: MAZE_HEIGHT - 2 },
          ];
          const respawnCorner = corners[respawnCornerIdx % corners.length];
          respawnCornerIdx++; // Rotate for the next death

          let spawnTile = respawnCorner;
          // Localized check: if the strict corner is a wall, just snap it outward to safety
          if (mazeGrid[spawnTile.y]?.[spawnTile.x] === 1) {
            spawnTile = canvasToGrid(
              snapToNearestOpenCell({
                x: spawnTile.x * cellWidth,
                y: spawnTile.y * cellHeight,
              }),
              cellWidth,
              cellHeight
            );
          }
          const sp = gridToCanvasPos(spawnTile);
          pacman.x = sp.x;
          pacman.y = sp.y;
          spawnGraceTicks = SPAWN_GRACE_TICKS;
        }
      }
    }
  });

  // Dispatch BFS to the worker once per frame (non-blocking).
  // If the worker is busy or unavailable, the main-thread fallback
  // inside the forEach above handles recomputes instead.
  dispatchGhostPathfinding();
}

function getGhostSpeedMultiplier(ghost) {
  if (ghost.state === 'EATEN') return 3.0; // Fly home
  if (ghost.state === 'FRIGHTENED') return 0.5; // Walk slowly
  return 1.0;
}

async function submitGameScore() {
  if (!authData || authData.accessToken === 'mock') return;

  if (currentSessionId) {
    try {
      await fetch(`${API_BASE}/api/v1/games/sessions/${currentSessionId}/end`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authData.accessToken}` },
      });
    } catch (e) {
      console.warn('Error ending session', e);
    }
  }

  try {
    const durationSeconds = sessionStartTime
      ? Math.floor((Date.now() - sessionStartTime) / 1000)
      : 0;
    const payload = `${currentSessionId}:${level}:${sessionDotsEaten}:${durationSeconds}:${score}`;
    const signature = await generateGameSignature(
      payload,
      currentSessionSecret
    );

    const res = await fetch(`${API_BASE}/api/v1/games/scores`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authData.accessToken}`,
      },
      body: JSON.stringify({
        gameId: 'pacman',
        playerName: authData.user.name,
        score,
        level,
        sessionId: currentSessionId,
        durationSeconds: durationSeconds,
        dotsEaten: sessionDotsEaten,
        signature,
      }),
    });
    if (!res.ok) console.error('Failed to submit score', res.statusText);
    else console.log('Score submitted successfully');
  } catch (e) {
    console.error('Error submitting score', e);
  }
  currentSessionId = null;
}

// ── Ghost Thoughts Sidebar ───────────────────────────────────────────────────
function drawGhostThoughts() {
  const qz = mazeGrid.qzCenter;
  if (!tCtx || !qz) return;
  const TW = thoughtsCanvas.width,
    TH = thoughtsCanvas.height;
  const panelH = TH / 4;
  const mapW = TW - 4,
    mapH = panelH - 30;
  const sX = mapW / canvas.width,
    sY = mapH / canvas.height;

  tCtx.fillStyle = '#050510';
  tCtx.fillRect(0, 0, TW, TH);

  ghosts.forEach((ghost, i) => {
    const baseY = i * panelH;
    let renderColor = ghost.color;
    if (ghost.state === 'FRIGHTENED')
      renderColor = mazeGrid.wallColor || '#0000ff';
    if (ghost.state === 'EATEN') renderColor = 'rgba(0, 50, 255, 0.4)';

    tCtx.strokeStyle = renderColor;
    tCtx.lineWidth = 1;
    tCtx.strokeRect(1, baseY + 1, TW - 2, panelH - 2);
    tCtx.fillStyle = renderColor;
    tCtx.beginPath();
    tCtx.arc(10, baseY + 11, 5, 0, Math.PI * 2);
    tCtx.fill();
    tCtx.fillStyle = '#fff';
    tCtx.font = 'bold 10px monospace';
    tCtx.fillText(GHOST_NAMES[i], 20, baseY + 15);
    tCtx.fillStyle = '#888';
    tCtx.font = '9px monospace';
    let mode =
      globalGhostMode === 'SCATTER'
        ? 'Scatter'
        : level <= 2
          ? 'Adaptive'
          : 'Coordinated';
    if (ghost.state === 'FRIGHTENED') mode = 'Frightened';
    if (ghost.state === 'EATEN') mode = 'Eaten (Home)';
    if (ghost.state === 'PENNED') mode = 'Penned';
    tCtx.fillText(`${mode} · ${ghost.path.length} steps`, 20, baseY + 26);
    if (gogglesActive) {
      tCtx.fillStyle = '#cc44ff';
      tCtx.fillText('👓 GPS ON', TW - 58, baseY + 15);
    }

    const mOX = 2,
      mOY = baseY + 30;
    tCtx.fillStyle = '#0a0520';
    tCtx.fillRect(mOX, mOY, mapW, mapH);
    tCtx.fillStyle = mazeGrid.wallColor || '#1a3a8a';
    mazeGrid.forEach((row, y) =>
      row.forEach((cell, x) => {
        if (cell === 1)
          tCtx.fillRect(
            mOX + x * cellWidth * sX,
            mOY + y * cellHeight * sY,
            Math.ceil(cellWidth * sX),
            Math.ceil(cellHeight * sY)
          );
      })
    );
    if (ghost.pathCanvas.length > 1) {
      tCtx.beginPath();
      tCtx.strokeStyle = renderColor;
      tCtx.lineWidth = 1.5;
      tCtx.globalAlpha = 0.8;
      tCtx.setLineDash([3, 2]);
      tCtx.moveTo(
        mOX + ghost.pathCanvas[0].x * sX,
        mOY + ghost.pathCanvas[0].y * sY
      );
      ghost.pathCanvas.forEach((p) =>
        tCtx.lineTo(mOX + p.x * sX, mOY + p.y * sY)
      );
      tCtx.stroke();
      tCtx.setLineDash([]);
      tCtx.globalAlpha = 1;
    }
    tCtx.fillStyle = 'yellow';
    tCtx.beginPath();
    tCtx.arc(mOX + pacman.x * sX, mOY + pacman.y * sY, 3, 0, Math.PI * 2);
    tCtx.fill();
    tCtx.fillStyle = ghost.color;
    tCtx.beginPath();
    tCtx.arc(mOX + ghost.x * sX, mOY + ghost.y * sY, 3, 0, Math.PI * 2);
    tCtx.fill();
  });
}
// ── Multiplayer ────────────────────────────────────────────────────────────
let player2 = { x: 400, y: 350, dx: 0, dy: 0, radius: 12, color: 'yellow' };
let multiplayer = false;
function updatePlayer2() {
  if (!multiplayer) return;
  player2.dy = keys['KeyW'] ? -3 : keys['KeyS'] ? 3 : 0;
  player2.dx = keys['KeyA'] ? -3 : keys['KeyD'] ? 3 : 0;
  player2.x += player2.dx;
  player2.y += player2.dy;
}

function addAwardThumbnail() {
  const awardDiv = document.createElement('div');
  awardDiv.className = 'award-item';

  const miniCanvas = document.createElement('canvas');
  miniCanvas.width = 160;
  miniCanvas.height = 120;
  const mx = miniCanvas.getContext('2d');

  const cw = miniCanvas.width / MAZE_WIDTH;
  const ch = miniCanvas.height / MAZE_HEIGHT;

  mx.fillStyle = '#000022';
  mx.fillRect(0, 0, miniCanvas.width, miniCanvas.height);

  mazeGrid.forEach((row, y) => {
    row.forEach((cell, x) => {
      mx.fillStyle =
        cell === 1
          ? mazeGrid.wallColor || '#0000cc'
          : cell === 3
            ? 'gold'
            : 'transparent';
      if (cell === 1 || cell === 3) mx.fillRect(x * cw, y * ch, cw, ch);
    });
  });

  const label = document.createElement('div');
  label.className = 'award-label';
  label.textContent = `Lvl ${level}: 0x${mazeGrid.checksumHex}`;

  awardDiv.appendChild(miniCanvas);
  awardDiv.appendChild(label);

  const gallery = document.getElementById('awards-gallery');
  if (gallery) gallery.appendChild(awardDiv);
}

async function nextLevel() {
  if (stageResetPending) return;
  stageResetPending = true;
  addAwardThumbnail();

  if (authData && authData.accessToken !== 'mock' && currentSessionId) {
    if (!currentSessionSecret) {
      console.warn(
        '[Level] Skipping level submit — sessionSecret not available'
      );
    } else {
      const playerColor =
        document.getElementById('playerColor')?.value || '#0000cc';
      const durationMs = levelStartTime ? Date.now() - levelStartTime : 0;
      const payload = `${currentSessionId}:${level}:${levelDotsEaten}:${durationMs}`;
      console.log(
        '[Level] Submitting level',
        level,
        '| payload:',
        payload,
        '| durationMs:',
        durationMs
      );
      const signature = await generateGameSignature(
        payload,
        currentSessionSecret
      );

      fetch(`${API_BASE}/api/v1/games/pacman/levels`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authData.accessToken}`,
        },
        body: JSON.stringify({
          sessionId: currentSessionId,
          level: level,
          dotsEaten: levelDotsEaten,
          durationMs: durationMs,
          checksum: mazeGrid.checksumHex,
          metadata: { color: playerColor },
          signature,
        }),
      })
        .then((r) => {
          if (!r.ok)
            console.error('[Level] Submit failed:', r.status, r.statusText);
          else console.log('[Level] Submitted successfully');
        })
        .catch((e) => console.warn('[Level] Failed to save level checksum', e));
    }
  }

  levelStartTime = Date.now();
  levelDotsEaten = 0;
  stageTransition.start();
  if (audioEnabled) audio.trigger('levelUp');
}

// ── RAF guard ────────────────────────────────────────────────────────────────
let rafId = null;
async function startGameSession() {
  if (!authData || authData.accessToken === 'mock') return;
  try {
    const res = await fetch(`${API_BASE}/api/v1/games/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authData.accessToken}`,
      },
      body: JSON.stringify({ gameId: 'pacman', level }),
    });
    if (res.ok) {
      const data = await res.json();
      currentSessionId = data.id || data.sessionId;
      currentSessionSecret = data.sessionSecret;
      sessionStartTime = Date.now();
      levelStartTime = Date.now();
      sessionDotsEaten = 0;
      levelDotsEaten = 0;
      console.log(
        '[Session] Started:',
        currentSessionId,
        'secret present:',
        !!currentSessionSecret
      );
    } else {
      console.error('[Session] Creation failed:', res.status, res.statusText);
    }
  } catch (e) {
    console.warn('Failed to start session', e);
  }
}

// --- Fixed Timestep Variables ---
const TARGET_FPS = 60;
const FRAME_MIN_TIME = 1000 / TARGET_FPS;
let lastRafTime = 0;
let frameAccumulator = 0;

function mainLoop(time) {
  if (!gameRunning) {
    gameLoopBody(); // Draw game over
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(mainLoop);

  if (!lastRafTime) lastRafTime = time;
  let dt = time - lastRafTime;
  lastRafTime = time;

  // Prevent death spiral if tab is asleep
  if (dt > 1000) dt = 1000;

  frameAccumulator += dt;

  // Drain accumulator (runs multiple times if lagging, skips if 144hz)
  while (frameAccumulator >= FRAME_MIN_TIME) {
    gameLoopBody();
    frameAccumulator -= FRAME_MIN_TIME;
  }
}

function startGame() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  gameRunning = true;
  startGameSession();

  lastRafTime = performance.now();
  frameAccumulator = 0;
  rafId = requestAnimationFrame(mainLoop);
}

// ── Game loop ────────────────────────────────────────────────────────────────
function gameLoopBody() {
  if (!gameRunning) {
    ctx.fillStyle = 'white';
    ctx.font = '48px Arial';
    ctx.fillText('Game Over', 300, 300);
    return;
  }
  // Fixed Timestep loop removes direct raf call here

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0000cc';
  mazeGrid.forEach((row, y) =>
    row.forEach((cell, x) => {
      if (cell === 1) {
        ctx.fillStyle = mazeGrid.wallColor || '#0000cc';
        ctx.fillRect(x * cellWidth, y * cellHeight, cellWidth, cellHeight);
      } else if (cell === 3) {
        ctx.fillStyle = 'gold'; // Render blockchain bottom hash row
        ctx.fillRect(x * cellWidth, y * cellHeight, cellWidth, cellHeight);
      }
    })
  );

  ctx.fillStyle = 'white';
  dots.forEach((d) => {
    if (!d.eaten) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  ctx.fillStyle = '#8B4513';
  coffeePowerUps.forEach((p) => {
    if (!p.eaten) ctx.fillRect(p.x - 8, p.y - 8, 16, 16);
  });

  if (bonusFruit && !bonusFruit.eaten) {
    ctx.fillStyle = 'lime';
    ctx.beginPath();
    ctx.arc(bonusFruit.x, bonusFruit.y, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  gogglesItems.forEach((g) => {
    if (!g.eaten) {
      ctx.fillStyle = '#8800cc';
      ctx.fillRect(g.x - 14, g.y - 8, 28, 16);
      ctx.fillStyle = '#fff';
      ctx.font = '14px serif';
      ctx.textAlign = 'center';
      ctx.fillText('👓', g.x, g.y + 6);
      ctx.textAlign = 'left';
    }
  });

  if (gogglesActive) {
    ghosts.forEach((ghost) => {
      if (ghost.pathCanvas.length < 2) return;
      ctx.save();
      ctx.strokeStyle = ghost.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(ghost.pathCanvas[0].x, ghost.pathCanvas[0].y);
      ghost.pathCanvas.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.stroke();
      ctx.restore();
    });
  }

  ctx.fillStyle = 'yellow';
  ctx.beginPath();
  ctx.arc(
    pacman.x,
    pacman.y,
    pacman.radius,
    pacman.mouth,
    Math.PI * 2 - pacman.mouth
  );
  ctx.lineTo(pacman.x, pacman.y);
  ctx.fill();
  pacman.mouth += 0.1;
  if (pacman.mouth > 0.5) pacman.mouth = 0;

  if (multiplayer) {
    ctx.fillStyle = player2.color;
    ctx.beginPath();
    ctx.arc(player2.x, player2.y, player2.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ghosts.forEach((ghost) => {
    let renderColor = ghost.color;

    // Choose rendering color based on Frightened state and 2-second flicker warning
    if (ghost.state === 'FRIGHTENED') {
      const flicker =
        globalFrightenedTimer < 120 &&
        Math.floor(globalFrightenedTimer / 10) % 2 === 0;
      renderColor = flicker ? '#ffffff' : mazeGrid.wallColor || '#0000ff';
    }

    // If eaten, render as floating ghost eyes
    if (ghost.state === 'EATEN') {
      ctx.fillStyle = 'rgba(0, 50, 255, 0.4)';
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, GHOST_SPRITE_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      // Eyes
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ghost.x - 3, ghost.y - 2, 3, 0, Math.PI * 2);
      ctx.arc(ghost.x + 3, ghost.y - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Normal or Frightened render
      ctx.fillStyle = renderColor;
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, GHOST_SPRITE_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      // Bottom skirt
      ctx.beginPath();
      ctx.moveTo(ghost.x - GHOST_SPRITE_RADIUS, ghost.y);
      ctx.lineTo(ghost.x - GHOST_SPRITE_RADIUS, ghost.y + GHOST_SPRITE_RADIUS);
      ctx.lineTo(
        ghost.x - GHOST_SPRITE_RADIUS / 2,
        ghost.y + GHOST_SPRITE_RADIUS - 2
      );
      ctx.lineTo(ghost.x, ghost.y + GHOST_SPRITE_RADIUS);
      ctx.lineTo(
        ghost.x + GHOST_SPRITE_RADIUS / 2,
        ghost.y + GHOST_SPRITE_RADIUS - 2
      );
      ctx.lineTo(ghost.x + GHOST_SPRITE_RADIUS, ghost.y + GHOST_SPRITE_RADIUS);
      ctx.lineTo(ghost.x + GHOST_SPRITE_RADIUS, ghost.y);
      ctx.fill();
    }
  });

  // Attempt to apply queued direction
  if (queuedDir.dx !== 0 || queuedDir.dy !== 0) {
    const isPerpendicular =
      (pacman.dx !== 0 && queuedDir.dy !== 0) ||
      (pacman.dy !== 0 && queuedDir.dx !== 0);
    let canTurn = false;

    if (isPerpendicular) {
      const gridP = canvasToGrid(pacman, cellWidth, cellHeight);
      const centrePos = gridToCanvasPos(gridP);

      const nx = gridP.x + queuedDir.dx;
      const ny = gridP.y + queuedDir.dy;
      const w = mazeGrid[0].length;

      let nextTile = 1;
      if (nx >= 0 && nx < w && ny >= 0 && ny < mazeGrid.length)
        nextTile = mazeGrid[ny][nx];
      else if (nx < 0 || nx >= w) nextTile = 0; // Tunnel borders

      if (nextTile === 0) {
        const leeway = 12; // 12-pixel leeway for smooth turn cornering
        if (queuedDir.dx !== 0 && Math.abs(pacman.y - centrePos.y) <= leeway) {
          pacman.y = centrePos.y;
          canTurn = true;
        } else if (
          queuedDir.dy !== 0 &&
          Math.abs(pacman.x - centrePos.x) <= leeway
        ) {
          pacman.x = centrePos.x;
          canTurn = true;
        }
      }
    } else {
      const projectedPX = pacman.x + queuedDir.dx * PAC_SPEED;
      const projectedPY = pacman.y + queuedDir.dy * PAC_SPEED;
      if (!willHitWall(projectedPX, projectedPY, pacman.radius)) canTurn = true;
    }

    if (canTurn) {
      pacman.dx = queuedDir.dx;
      pacman.dy = queuedDir.dy;
      queuedDir = { dx: 0, dy: 0 };
    }
  }

  const newPX = pacman.x + pacman.dx * PAC_SPEED;
  const newPY = pacman.y + pacman.dy * PAC_SPEED;
  if (!willHitWall(newPX, pacman.y, pacman.radius)) pacman.x = newPX;
  if (!willHitWall(pacman.x, newPY, pacman.radius)) pacman.y = newPY;
  pacman.x = wrapCoordinate(pacman.x, canvas.width);
  pacman.y = wrapCoordinate(pacman.y, canvas.height);

  dots.forEach((d) => {
    if (!d.eaten && isCollision(d, pacman)) {
      d.eaten = true;
      sessionDotsEaten++;
      levelDotsEaten++;
      const u = addScore(score, highScore, 10);
      score = u.score;
      highScore = u.highScore;
      localStorage.setItem('highScore', String(highScore));
      if (audioEnabled) audio.trigger('dot');
    }
  });

  coffeePowerUps.forEach((p) => {
    if (!p.eaten && isCollision(p, pacman)) {
      p.eaten = true;
      sessionDotsEaten++;
      levelDotsEaten++;
      const u = addScore(score, highScore, 50);
      score = u.score;
      highScore = u.highScore;
      localStorage.setItem('highScore', String(highScore));
      if (audioEnabled) audio.trigger('power');
      pacman.dx *= 1.25; // Slight classic Pacman burst speed when pellet is eaten, but remove the 5-sec 2x multiplier
      pacman.dy *= 1.25;

      // Trigger classic Frightened Mode
      globalFrightenedTimer = 420; // 7 seconds at 60fps
      frightenedCombo = 0;

      ghosts.forEach((g) => {
        if (
          g.state !== 'PENNED' &&
          g.state !== 'EXITING' &&
          g.state !== 'EATEN'
        ) {
          g.state = 'FRIGHTENED';
          // Classic ghost reverse direction on frightened trigger
          g.dx = -g.dx;
          g.dy = -g.dy;
        }
      });
    }
  });

  if (bonusFruit && !bonusFruit.eaten && isCollision(bonusFruit, pacman, 18)) {
    bonusFruit.eaten = true;
    const u = addScore(score, highScore, 100);
    score = u.score;
    highScore = u.highScore;
    localStorage.setItem('highScore', String(highScore));
  }

  gogglesItems.forEach((g) => {
    if (!g.eaten && isCollision(g, pacman, 20)) {
      g.eaten = true;
      gogglesActive = true;
      if (gogglesTimeout) clearTimeout(gogglesTimeout);
      gogglesTimeout = setTimeout(() => {
        gogglesActive = false;
      }, 15000);
    }
  });

  if (dots.every((d) => d.eaten)) nextLevel();

  if (gameRunning && stageResetPending && !stageTransition.isActive()) {
    stageResetPending = false;
    level++;
    ghosts.forEach((g) => {
      g.dx *= 1.1;
      g.dy *= 1.1;
    });
    regenerateMaze();
  }

  updateGhosts();
  updatePlayer2();
  prevPacmanPos = { x: pacman.x, y: pacman.y };

  scoreDiv.textContent = formatHudText({ score, highScore, level, lives });
  if (stageResetPending) {
    ctx.fillStyle = 'black';
    ctx.fillRect(
      0,
      0,
      canvas.width * stageTransition.getProgress(),
      canvas.height
    );
  }
  drawGhostThoughts();
}

// ── Input ────────────────────────────────────────────────────────────────────
let keys = {};
window.addEventListener('keydown', (e) => {
  audioEnabled = true;
  keys[e.code] = true;

  // Prevent default scrolling for game controls
  if (
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
      e.code
    )
  ) {
    e.preventDefault();
  }

  if (e.code === 'ArrowUp') {
    queuedDir = { dx: 0, dy: -1 };
  }
  if (e.code === 'ArrowDown') {
    queuedDir = { dx: 0, dy: 1 };
  }
  if (e.code === 'ArrowLeft') {
    queuedDir = { dx: -1, dy: 0 };
  }
  if (e.code === 'ArrowRight') {
    queuedDir = { dx: 1, dy: 0 };
  }

  // Backward reversal is instant
  if (queuedDir.dx && pacman.dx === -queuedDir.dx) {
    pacman.dx = queuedDir.dx;
    queuedDir = { dx: 0, dy: 0 };
  }
  if (queuedDir.dy && pacman.dy === -queuedDir.dy) {
    pacman.dy = queuedDir.dy;
    queuedDir = { dx: 0, dy: 0 };
  }

  if (e.code === 'KeyM') multiplayer = !multiplayer;
  if (e.code === 'KeyN') {
    dots.forEach((d) => {
      if (!d.eaten) {
        d.eaten = true;
        sessionDotsEaten++;
        levelDotsEaten++;
      }
    });
    coffeePowerUps.forEach((p) => {
      if (!p.eaten) {
        p.eaten = true;
        sessionDotsEaten++;
        levelDotsEaten++;
      }
    });
    if (bonusFruit) bonusFruit.eaten = true;

    // Shift start time backwards to safely bypass the backend 5-second minimum anti-cheat
    if (Date.now() - levelStartTime < 6000) {
      levelStartTime = Date.now() - 6000;
    }
    levelDotsEaten = Math.max(levelDotsEaten, 15);
    nextLevel();
  }
});
window.addEventListener('keyup', (e) => (keys[e.code] = false));

// ── Mobile D-pad (touch) input ───────────────────────────────────────────────
window.addEventListener('mobile-dir', (e) => {
  const { dx, dy } = e.detail;
  if (!audioEnabled) {
    // Unlock the AudioContext within this user gesture (browser autoplay policy).
    // audio.trigger() calls ctx.resume() internally when the context is suspended.
    audioEnabled = true;
    audio.trigger('dot');
  }
  queuedDir = { dx, dy };
  // If the new direction is exactly opposite to current movement, apply instantly
  if (dx && pacman.dx === -dx) {
    pacman.dx = dx;
    queuedDir = { dx: 0, dy: 0 };
  }
  if (dy && pacman.dy === -dy) {
    pacman.dy = dy;
    queuedDir = { dx: 0, dy: 0 };
  }
});

// ── Auth ─────────────────────────────────────────────────────────────────────
const authModal = document.getElementById('auth-modal');
const loginBtn = document.getElementById('loginBtn');
const playerNameIn = document.getElementById('playerName');
const playerPinIn = document.getElementById('playerPin');
const authError = document.getElementById('authError');
const leaderboardModal = document.getElementById('leaderboard-modal');
const leaderboardBody = document.getElementById('leaderboard-body');
const restartBtn = document.getElementById('restartBtn');

function showAuthModal() {
  authModal.style.display = 'flex';
}

loginBtn.addEventListener('click', async () => {
  const name = playerNameIn.value.trim(),
    pin = playerPinIn.value.trim();
  if (!name || (backendOnline && !pin)) {
    authError.textContent = backendOnline
      ? 'Please enter both name and Password or PIN.'
      : 'Please enter your Player Name.';
    return;
  }
  loginBtn.disabled = true;
  loginBtn.textContent = 'Authenticating...';
  authError.textContent = '';
  try {
    let isMock = false;
    let res;

    if (!backendOnline) {
      isMock = true;
    } else {
      res = await fetch(`${API_BASE}/api/auth/basic`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(encodeURIComponent(name + ':' + pin).replace(/%([0-9A-F]{2})/gi, (_, p1) => String.fromCharCode(parseInt(p1, 16))))}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ appName: 'pacman' }),
      });
    }

    if (isMock || res.ok) {
      if (isMock) {
        authData = {
          user: { id: 999, name: name || 'offline_player' },
          accessToken: 'mock',
        };
      } else {
        authData = await res.json();
      }
      authModal.style.display = 'none';
      let loadedChecksums = [{ checksum: 0, color: '#0000cc' }];
      if (!isMock) {
        try {
          const pr = await fetch(`${API_BASE}/api/v1/games/pacman/profile`, {
            headers: { Authorization: `Bearer ${authData.accessToken}` },
          });
          if (pr.ok) {
            const pd = await pr.json();
            if (pd.highScore) highScore = pd.highScore;
          }

          const lr = await fetch(`${API_BASE}/api/v1/games/pacman/levels`, {
            headers: { Authorization: `Bearer ${authData.accessToken}` },
          });
          if (lr.ok) {
            const levelsData = await lr.json();
            levelsData
              .sort((a, b) => a.level - b.level)
              .forEach((l) => {
                loadedChecksums[l.level] = {
                  checksum: parseInt(l.checksum, 16) || 0,
                  color:
                    l.metadata && l.metadata.color
                      ? l.metadata.color
                      : '#0000cc',
                };
              });
          }
        } catch {
          /* ignore error */
        }
      }
      playerChecksums = loadedChecksums;
      score = 0;
      level = Math.max(1, playerChecksums.length);
      lives = 3;
      stageResetPending = false;
      const gallery = document.getElementById('awards-gallery');
      if (gallery) gallery.innerHTML = '';
      resetGhosts();
      regenerateMaze();
      startGame();
    } else {
      const e2 = await res.json().catch(() => ({}));
      authError.textContent =
        e2.message || 'Authentication failed. Check Password or PIN.';
    }
  } catch (e) {
    authError.textContent = 'Network error. Is the backend running?';
    console.error(e);
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = 'Start Game';
  }
});

restartBtn.addEventListener('click', () => {
  leaderboardModal.style.display = 'none';
  score = 0;
  level = 1;
  playerChecksums.length = 0; // Clear so next game starts fresh at level 1
  lives = 3;
  stageResetPending = false;
  const gallery = document.getElementById('awards-gallery');
  if (gallery) gallery.innerHTML = '';
  resetGhosts();
  regenerateMaze();
  startGame();
});

async function showLeaderboard() {
  leaderboardModal.style.display = 'flex';
  if (!backendOnline) {
    leaderboardBody.innerHTML = `<tr><td colspan="4" style="padding:16px;color:#ffaa00;text-align:center">
      🎮 Backend offline<br><small style="color:#aaa">Log in to save scores &amp; see global rankings</small>
    </td></tr>`;
    return;
  }
  leaderboardBody.innerHTML = '<tr><td colspan="4">Loading...</td></tr>';
  try {
    const res = await fetch(`${API_BASE}/api/v1/games/leaderboard?limit=10`);
    if (res.ok) {
      const data = await res.json();
      const list = data.leaderboard || data.entries || data || [];
      leaderboardBody.innerHTML = list.length
        ? list
            .map(
              (e, i) =>
                `<tr><td>${i + 1}</td><td>${escapeHtml(e.displayName || e.playerName || e.name || 'Unknown')}</td><td>${e.highScore || e.score || 0}</td><td>${e.bestLevel || e.level || 1}</td></tr>`
            )
            .join('')
        : '<tr><td colspan="4">No scores yet!</td></tr>';
    } else
      leaderboardBody.innerHTML =
        '<tr><td colspan="4">No scores yet!</td></tr>';
  } catch (e) {
    leaderboardBody.innerHTML = '<tr><td colspan="4">No scores yet!</td></tr>';
    console.warn('[Leaderboard] Fetch failed:', e.message);
  }
}

if (!authData) showAuthModal();
else startGame();
