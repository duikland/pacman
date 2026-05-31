/**
 * ghostWorker.js — runs in a Web Worker.
 * Receives ghost state + maze grid, returns computed BFS paths for each ghost.
 */

function bfsPath(startGrid, goalGrid, grid) {
  const height = grid.length;
  if (!height) return [];
  const width = grid[0].length;
  const sx = Math.max(0, Math.min(width - 1, startGrid.x));
  const sy = Math.max(0, Math.min(height - 1, startGrid.y));
  const gx = Math.max(0, Math.min(width - 1, goalGrid.x));
  const gy = Math.max(0, Math.min(height - 1, goalGrid.y));

  if (grid[sy][sx] === 1 || grid[gy][gx] === 1) return [];
  if (sx === gx && sy === gy) return [{ x: sx, y: sy }];

  const key = (x, y) => y * width + x;
  const parent = new Map();
  parent.set(key(sx, sy), null);
  const queue = [{ x: sx, y: sy }];
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  let head = 0;
  let found = false;

  while (head < queue.length) {
    const { x, y } = queue[head++];
    if (x === gx && y === gy) {
      found = true;
      break;
    }
    for (const [dx, dy] of dirs) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (grid[ny][nx] === 1) continue;
      const nk = key(nx, ny);
      if (parent.has(nk)) continue;
      parent.set(nk, { x, y });
      queue.push({ x: nx, y: ny });
    }
  }

  if (!found) return [];
  const path = [];
  let cur = { x: gx, y: gy };
  while (cur !== null) {
    path.unshift({ x: cur.x, y: cur.y });
    const p = parent.get(key(cur.x, cur.y));
    cur = p === undefined ? null : p;
  }
  return path;
}

self.onmessage = function (e) {
  const {
    ghosts,
    grid,
    cellWidth,
    cellHeight,
    canvasWidth,
    canvasHeight,
    pacman,
    level,
    globalGhostMode,
  } = e.data;

  function canvasToGrid(pos) {
    return {
      x: Math.max(0, Math.floor(pos.x / cellWidth)),
      y: Math.max(0, Math.floor(pos.y / cellHeight)),
    };
  }

  function gridToCanvas(pos) {
    return {
      x: pos.x * cellWidth + cellWidth / 2,
      y: pos.y * cellHeight + cellHeight / 2,
    };
  }

  const results = ghosts.map((ghost) => {
    // Only recompute if timer says so
    if (!ghost.needsRecompute) return { id: ghost.id, path: null };

    // Determine target canvas position
    let targetCanvas = { x: pacman.x, y: pacman.y };

    if (ghost.state === 'EATEN') {
      targetCanvas = {
        x: canvasWidth / 2,
        y: canvasHeight / 2 - cellHeight * 2,
      };
    } else if (
      ghost.state === 'FRIGHTENED' ||
      (globalGhostMode === 'SCATTER' && ghost.scatterTarget)
    ) {
      targetCanvas = ghost.scatterTarget || { x: 0, y: 0 };
    } else {
      // Chase mode target overrides (levels 3+)
      if (level > 2) {
        const pacVel = ghost.pacVel || { dx: 0, dy: 0 };
        if (ghost.id === 1) {
          targetCanvas = {
            x: pacman.x + Math.sign(pacVel.dx) * 4 * cellWidth,
            y: pacman.y + Math.sign(pacVel.dy) * 4 * cellHeight,
          };
        } else if (ghost.id === 2 && ghost.blinkyPos) {
          const px = pacman.x + Math.sign(pacVel.dx) * 2 * cellWidth;
          const py = pacman.y + Math.sign(pacVel.dy) * 2 * cellHeight;
          targetCanvas = {
            x: px + (px - ghost.blinkyPos.x),
            y: py + (py - ghost.blinkyPos.y),
          };
        } else if (ghost.id === 3) {
          const dSq = (ghost.x - pacman.x) ** 2 + (ghost.y - pacman.y) ** 2;
          if (dSq <= (8 * cellWidth) ** 2) {
            targetCanvas = { x: 0, y: canvasHeight };
          }
        }
      }
    }

    targetCanvas.x = Math.max(0, Math.min(canvasWidth - 1, targetCanvas.x));
    targetCanvas.y = Math.max(0, Math.min(canvasHeight - 1, targetCanvas.y));

    const startGrid = canvasToGrid({ x: ghost.x, y: ghost.y });
    const targetGrid = canvasToGrid(targetCanvas);

    // If ghost is on a wall tile, skip (main thread will snap it)
    if (grid[startGrid.y]?.[startGrid.x] === 1)
      return { id: ghost.id, path: null };

    const path = bfsPath(startGrid, targetGrid, grid);
    const pathCanvas = path.map((p) => gridToCanvas(p));

    return { id: ghost.id, path, pathCanvas };
  });

  self.postMessage({ results });
};
