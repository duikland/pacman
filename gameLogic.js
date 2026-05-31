export function wrapCoordinate(value, limit) {
  if (value < 0) return limit;
  if (value > limit) return 0;
  return value;
}

export function isCollision(a, b, threshold = 20) {
  return Math.abs(a.x - b.x) < threshold && Math.abs(a.y - b.y) < threshold;
}

export function getChaseVelocity(ghostPosition, pacmanPosition, speed = 2) {
  let dx = 0;
  let dy = 0;
  if (ghostPosition.x < pacmanPosition.x) dx = speed;
  else if (ghostPosition.x > pacmanPosition.x) dx = -speed;
  if (ghostPosition.y < pacmanPosition.y) dy = speed;
  else if (ghostPosition.y > pacmanPosition.y) dy = -speed;
  return { dx, dy };
}

export function canvasToGrid(canvasPos, cellW, cellH) {
  return {
    x: Math.max(0, Math.floor(canvasPos.x / cellW)),
    y: Math.max(0, Math.floor(canvasPos.y / cellH)),
  };
}

export function gridToCanvas(gridPos, cellW, cellH) {
  return {
    x: gridPos.x * cellW + cellW / 2,
    y: gridPos.y * cellH + cellH / 2,
  };
}

export function bfsPath(startGrid, goalGrid, grid) {
  const height = grid.length;
  if (!height) return [];
  const width = grid[0].length;
  const sx = Math.max(0, Math.min(width - 1, startGrid.x));
  const sy = Math.max(0, Math.min(height - 1, startGrid.y));
  const gx = Math.max(0, Math.min(width - 1, goalGrid.x));
  const gy = Math.max(0, Math.min(height - 1, goalGrid.y));

  // Notice we now allow pathing through the Quarantine Zone gate (value 2) as if it were floor.
  // We'll enforce one-way gate rules in script.js when they are moving.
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
      if (grid[ny][nx] === 1) continue; // 1 is wall. 0 is floor, 2 is gate.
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

export const MAZE_WIDTH = 19;
export const MAZE_HEIGHT = 21;

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function countOpenNeighbors(grid, x, y) {
  return [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ].reduce((count, [dx, dy]) => {
    const nx = x + dx,
      ny = y + dy;
    if (grid[ny]?.[nx] === 0 || grid[ny]?.[nx] === 2) return count + 1;
    return count;
  }, 0);
}

export function countDeadEnds(grid) {
  let deadEnds = 0;
  for (let y = 1; y < grid.length - 1; y++)
    for (let x = 1; x < grid[0].length - 1; x++)
      if (grid[y][x] === 0 && countOpenNeighbors(grid, x, y) === 1) deadEnds++;
  return deadEnds;
}

function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

function getMazeSeed(score, level, playerName = 'guest', prevChecksum = 0) {
  const base = (score * 2654435761) >>> 0;
  const levelHash = (base ^ ((level + 1) * 1013904223)) >>> 0;
  // Chain the player name and previous block's hash
  const playerHash = cyrb53(playerName + prevChecksum.toString(16), levelHash);
  return playerHash >>> 0;
}

function createBaseMaze(width, height, start, random) {
  const grid = Array.from({ length: height }, () => Array(width).fill(1));
  const stack = [start];
  grid[start.y][start.x] = 0;
  const directions = [
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 0],
  ];
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const candidates = [];
    directions.forEach(([dx, dy]) => {
      const nx = current.x + dx,
        ny = current.y + dy;
      if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1)
        if (grid[ny][nx] === 1) candidates.push({ x: nx, y: ny, dx, dy });
    });
    if (candidates.length === 0) {
      stack.pop();
      continue;
    }
    const next = candidates[Math.floor(random() * candidates.length)];
    grid[current.y + next.dy / 2][current.x + next.dx / 2] = 0;
    grid[next.y][next.x] = 0;
    stack.push({ x: next.x, y: next.y });
  }
  return grid;
}

export function wouldForm2x2(grid, x, y) {
  const isOpen = (gx, gy) =>
    grid[gy] && (grid[gy][gx] === 0 || grid[gy][gx] === 2);

  for (let dy = -1; dy <= 0; dy++) {
    for (let dx = -1; dx <= 0; dx++) {
      if (
        isOpen(x + dx, y + dy) &&
        isOpen(x + dx + 1, y + dy) &&
        isOpen(x + dx, y + dy + 1) &&
        isOpen(x + dx + 1, y + dy + 1)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function removeDeadEnds(grid, random) {
  const height = grid.length,
    width = grid[0].length;
  let modified = true;

  while (modified) {
    modified = false;
    const deadEnds = [];

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (grid[y][x] === 0 && countOpenNeighbors(grid, x, y) === 1) {
          deadEnds.push({ x, y });
        }
      }
    }

    for (const de of deadEnds) {
      if (grid[de.y][de.x] !== 0 || countOpenNeighbors(grid, de.x, de.y) !== 1)
        continue;

      const potentialWalls = [
        { x: de.x, y: de.y - 1 },
        { x: de.x + 1, y: de.y },
        { x: de.x, y: de.y + 1 },
        { x: de.x - 1, y: de.y },
      ].filter(
        (w) =>
          w.x > 0 &&
          w.x < width - 1 &&
          w.y > 0 &&
          w.y < height - 1 &&
          grid[w.y][w.x] === 1
      );

      shuffle(potentialWalls, random);
      let punched = false;

      for (const w of potentialWalls) {
        const wallNeighbors = [
          { x: w.x, y: w.y - 1 },
          { x: w.x + 1, y: w.y },
          { x: w.x, y: w.y + 1 },
          { x: w.x - 1, y: w.y },
        ].filter(
          (n) =>
            grid[n.y] &&
            (grid[n.y][n.x] === 0 || grid[n.y][n.x] === 2) &&
            (n.x !== de.x || n.y !== de.y)
        );

        if (wallNeighbors.length === 0) continue;

        let minPathLength = Infinity;
        for (const target of wallNeighbors) {
          const path = bfsPath(de, target, grid);
          if (path.length > 0 && path.length < minPathLength) {
            minPathLength = path.length;
            if (minPathLength < 15) {
              break;
            }
          }
        }

        if (minPathLength > 0 && minPathLength < 15) continue;

        grid[w.y][w.x] = 0;
        if (!wouldForm2x2(grid, w.x, w.y)) {
          punched = true;
          modified = true;
          break;
        }
        grid[w.y][w.x] = 1; // Revert
      }

      if (!punched) {
        grid[de.y][de.x] = 1;
        modified = true;
      }
    }
  }
}

/**
 * Carves a 3x3 Quarantine Zone (Ghost House) with a gate out of the centre of the maze.
 */
function carveQuarantineZone(grid) {
  const height = grid.length,
    width = grid[0].length;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  // Build the 3x3 open interior (we'll keep it as 0 floor for now, but script.js treats it specially)
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      grid[y][x] = 0;
    }
  }

  // Build the walls around it
  for (let x = cx - 2; x <= cx + 2; x++) {
    grid[cy - 2][x] = 1;
    grid[cy + 2][x] = 1;
  }
  for (let y = cy - 2; y <= cy + 2; y++) {
    grid[y][cx - 2] = 1;
    grid[y][cx + 2] = 1;
  }

  // Create the Gate (value 2 represents the one-way gate, 0 is floor, 1 is wall)
  // The gate is the top-centre tile of the surrounding wall
  grid[cy - 2][cx] = 2; // Gate

  // Carve a ring road around the Quarantine Zone (box at dist 3) to prevent maze dead-ends
  for (let x = cx - 3; x <= cx + 3; x++) {
    grid[cy - 3][x] = 0;
    grid[cy + 3][x] = 0;
  }
  for (let y = cy - 3; y <= cy + 3; y++) {
    grid[y][cx - 3] = 0;
    grid[y][cx + 3] = 0;
  }

  return { cx, cy };
}

export function findNearestOpenTile(grid, corner) {
  const width = grid[0].length,
    height = grid.length;
  // If the corner itself is a wall, look for nearest 0
  let queue = [corner];
  let visited = new Set([`${corner.x},${corner.y}`]);
  let qi = 0;
  while (qi < queue.length) {
    const { x, y } = queue[qi++];
    if (grid[y] && grid[y][x] === 0) return { x, y };
    [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ].forEach(([dx, dy]) => {
      const nx = x + dx,
        ny = y + dy,
        k = `${nx},${ny}`;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height && !visited.has(k)) {
        visited.add(k);
        queue.push({ x: nx, y: ny });
      }
    });
  }
  return null;
}

export function areAllTargetsReachable(grid, start, targets) {
  if (!targets.length) return true;
  if (grid[start.y]?.[start.x] !== 0 && grid[start.y]?.[start.x] !== 2)
    return false;
  const queue = [start],
    visited = new Set([`${start.x},${start.y}`]);
  let qi = 0;
  while (qi < queue.length) {
    const { x, y } = queue[qi++];
    [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ].forEach(([dx, dy]) => {
      const nx = x + dx,
        ny = y + dy,
        k = `${nx},${ny}`;
      if ((grid[ny]?.[nx] === 0 || grid[ny]?.[nx] === 2) && !visited.has(k)) {
        visited.add(k);
        queue.push({ x: nx, y: ny });
      }
    });
  }
  return targets.every((t) => visited.has(`${t.x},${t.y}`));
}

export function ensureTargetsReachable(grid, start, targets) {
  if (!areAllTargetsReachable(grid, start, targets))
    throw new Error('Generated maze contains unreachable dots');
}

function collectOpenTiles(grid, exclusions = new Set()) {
  const tiles = [];
  for (let y = 0; y < grid.length; y++)
    for (let x = 0; x < grid[0].length; x++)
      if (grid[y][x] === 0 && !exclusions.has(`${x},${y}`))
        tiles.push({ x, y });
  return tiles;
}

export function generateProceduralMaze({
  width = MAZE_WIDTH,
  height = MAZE_HEIGHT,
  level = 1,
  score = 0,
  dotFillRatio = 0.92,
  playerName = 'guest',
  prevChecksum = 0,
} = {}) {
  if (width < 9 || height < 9)
    throw new Error('Maze dimensions must be at least 9x9 for Quarantine Zone');

  const seed = getMazeSeed(score, level, playerName, prevChecksum);
  const random = createSeededRandom(seed);

  // 1. Generate standard maze (start generation near corner instead of center)
  const genStart = { x: 1, y: 1 };
  const grid = createBaseMaze(width, height, genStart, random);

  // 2. Carve the Quarantine Zone in the dead centre
  const qz = carveQuarantineZone(grid);

  // 3. Remove all dead ends to ensure continuous flow circuits
  removeDeadEnds(grid, random);

  // 4. Eliminate any remaining bridge corridors (regions with only one entrance)
  removeBridges(grid, random);

  // 5. A bridge fix may re-introduce dead ends; do a final dead-end cleanup pass
  removeDeadEnds(grid, random);
  // 6. Place Power Pellets in the 4 corners
  const corners = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: 0, y: height - 1 },
    { x: width - 1, y: height - 1 },
  ];
  const powerPellets = corners
    .map((c) => findNearestOpenTile(grid, c))
    .filter(Boolean)
    .filter((t, i, a) => a.findIndex((o) => o.x === t.x && o.y === t.y) === i);

  // 5. Exclude Quarantine Zone (inside and wall) from dots and spawn
  const qzTiles = new Set();
  for (let y = qz.cy - 2; y <= qz.cy + 2; y++) {
    for (let x = qz.cx - 2; x <= qz.cx + 2; x++) {
      qzTiles.add(`${x},${y}`);
    }
  }

  const blockedForDots = new Set([
    ...powerPellets.map((t) => `${t.x},${t.y}`),
    ...qzTiles,
  ]);
  const dotCandidates = collectOpenTiles(grid, blockedForDots);
  const dots = shuffle(dotCandidates, random).slice(
    0,
    Math.floor(dotCandidates.length * dotFillRatio)
  );

  const blockedForFruit = new Set([
    ...blockedForDots,
    ...dots.map((d) => `${d.x},${d.y}`),
  ]);
  const fruitCandidates = collectOpenTiles(grid, blockedForFruit);
  const fruit = fruitCandidates.length
    ? shuffle(fruitCandidates, random)[0]
    : null;

  // 6. Pac-Man Spawn: farthest open scatter corner
  let farthestSpawn = powerPellets[0] || genStart;
  let maxDist = -1;
  const qzCenter = { x: qz.cx, y: qz.cy };
  powerPellets.forEach((pp) => {
    const d = Math.hypot(pp.x - qzCenter.x, pp.y - qzCenter.y);
    if (d > maxDist) {
      maxDist = d;
      farthestSpawn = pp;
    }
  });

  // 7. Blockchain signature: Burn a 32-bit checksum visually into the bottom wall
  // We use the generated seed properties to construct a unique reproducible hex checksum
  const checksum = cyrb53(grid.flat().join(''), seed) >>> 0;
  const checksumBits = checksum.toString(2).padStart(32, '0');

  // Distribute max 16 bits across the bottom wall visually
  const bottomRow = height - 1;
  for (let i = 0; i < Math.min(width - 2, 16); i++) {
    if (checksumBits[i * 2] === '1') {
      grid[bottomRow][i + 1] = 3; // 3 is a Checksum Wall
    }
  }

  return {
    seed,
    checksum,
    checksumHex: checksum.toString(16).toUpperCase(),
    grid,
    start: farthestSpawn,
    qzCenter,
    dots,
    powerPellets,
    fruit,
    metrics: {
      deadEnds: countDeadEnds(grid),
      openTiles: collectOpenTiles(grid).length,
      extraPathBias: Math.max(0, 7 - Math.min(level, 7)),
    },
  };
}

/**
 * Finds all bridge edges in the walkable portion of the maze using Tarjan's DFS algorithm.
 * A bridge is a single corridor whose removal would disconnect some region of the maze
 * from the rest — i.e. a tile group accessible via only one entrance.
 *
 * Treats cells with value 0 (floor) and 2 (gate) as walkable, ignores all others.
 *
 * @param {number[][]} grid - The maze grid.
 * @returns {Array<[{x:number,y:number},{x:number,y:number}]>} Array of bridge edge pairs.
 *          An empty array means the maze is fully biconnected (no isolated entry corridors).
 */
export function findBridges(grid) {
  const height = grid.length;
  if (!height) return [];
  const width = grid[0].length;

  const isWalkable = (x, y) =>
    x >= 0 &&
    x < width &&
    y >= 0 &&
    y < height &&
    (grid[y][x] === 0 || grid[y][x] === 2);

  const key = (x, y) => y * width + x;
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  const disc = new Map(); // discovery time
  const low = new Map(); // lowest disc reachable via subtree
  const bridges = [];
  let timer = 0;

  function dfs(x, y, parentKey) {
    const k = key(x, y);
    disc.set(k, timer);
    low.set(k, timer);
    timer++;

    for (const [dx, dy] of dirs) {
      const nx = x + dx,
        ny = y + dy;
      if (!isWalkable(nx, ny)) continue;
      const nk = key(nx, ny);
      if (!disc.has(nk)) {
        dfs(nx, ny, k);
        low.set(k, Math.min(low.get(k), low.get(nk)));
        // If the subtree rooted at (nx,ny) cannot reach above (x,y), this edge is a bridge
        if (low.get(nk) > disc.get(k)) {
          bridges.push([
            { x, y },
            { x: nx, y: ny },
          ]);
        }
      } else if (nk !== parentKey) {
        // Back edge — update low value
        low.set(k, Math.min(low.get(k), disc.get(nk)));
      }
    }
  }

  // Run DFS from every unvisited walkable tile (handles disconnected components)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isWalkable(x, y) && !disc.has(key(x, y))) {
        dfs(x, y, -1);
      }
    }
  }

  return bridges;
}

/**
 * Eliminates all bridge corridors from the maze by punching a second corridor into each
 * isolated sub-region. For each bridge edge A↔B, the smaller (B-side) region is flood-filled
 * and every wall tile bordering that region is a candidate for punching. Candidates are
 * sorted by distance from the bridge — farthest first — so the new corridor creates the
 * longest possible loop rather than a trivial adjacent bypass. The wouldForm2x2 guard is
 * applied before accepting a candidate.
 *
 * The loop repeats until findBridges returns an empty array (one punch may fix multiple
 * bridges, or introduce none if the geometry is tight).
 *
 * @param {number[][]} grid - The maze grid (mutated in place).
 * @param {()=>number} random - Seeded random function for tie-breaking.
 */
export function removeBridges(grid, random) {
  const height = grid.length;
  if (!height) return;
  const width = grid[0].length;
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const isWalkable = (x, y) =>
    x > 0 &&
    x < width - 1 &&
    y > 0 &&
    y < height - 1 &&
    (grid[y][x] === 0 || grid[y][x] === 2);

  // Safety cap: avoid infinite loops on pathological grids;
  // in practice each iteration fixes at least one bridge.
  const MAX_ITERATIONS = width * height;
  let iterations = 0;

  while (iterations++ < MAX_ITERATIONS) {
    const bridges = findBridges(grid);
    if (bridges.length === 0) break;

    // Pick the first bridge and determine which endpoint heads the smaller sub-region.
    // We test B-side (the second endpoint) first; if its flood-fill is smaller we treat
    // it as the isolated region, otherwise flip.
    const [a, b] = bridges[0];

    // Helper: flood-fill from `start`, treating `blocked` as a wall.
    const floodFill = (start, blocked) => {
      const region = new Set();
      const queue = [start];
      region.add(`${start.x},${start.y}`);
      let qi = 0;
      while (qi < queue.length) {
        const { x, y } = queue[qi++];
        for (const [dx, dy] of dirs) {
          const nx = x + dx,
            ny = y + dy;
          if (nx === blocked.x && ny === blocked.y) continue;
          if (!isWalkable(nx, ny)) continue;
          const k = `${nx},${ny}`;
          if (!region.has(k)) {
            region.add(k);
            queue.push({ x: nx, y: ny });
          }
        }
      }
      return region;
    };

    // Flood-fill both sides of the bridge
    const regionB = floodFill(b, a);
    const regionA = floodFill(a, b);

    // We'll punch into the smaller region (isolated side)
    const isolated = regionB.size <= regionA.size ? regionB : regionA;
    const isolatedSide = regionB.size <= regionA.size ? b : a;

    // Collect wall tiles adjacent to the isolated region that also border the outside
    const candidates = [];
    for (const k of isolated) {
      const [ix, iy] = k.split(',').map(Number);
      for (const [dx, dy] of dirs) {
        const wx = ix + dx,
          wy = iy + dy;
        // Must be an interior wall tile
        if (wx <= 0 || wx >= width - 1 || wy <= 0 || wy >= height - 1) continue;
        if (grid[wy][wx] !== 1) continue; // must be a solid wall
        // The wall must have at least one walkable neighbour on the OUTSIDE
        let touchesOutside = false;
        for (const [dx2, dy2] of dirs) {
          const ox = wx + dx2,
            oy = wy + dy2;
          if (ox === ix && oy === iy) continue; // skip back into isolated region
          if (isWalkable(ox, oy) && !isolated.has(`${ox},${oy}`)) {
            touchesOutside = true;
            break;
          }
        }
        if (!touchesOutside) continue;
        // Score: Manhattan distance from the bridge midpoint — prefer far candidates
        const dist =
          Math.abs(wx - isolatedSide.x) + Math.abs(wy - isolatedSide.y);
        candidates.push({ x: wx, y: wy, dist });
      }
    }

    if (candidates.length === 0) {
      // No valid punch position found; the geometry is too constrained.
      // Remove the dead-end tile on the isolated side (last resort) to dissolve the bridge.
      grid[isolatedSide.y][isolatedSide.x] = 1;
      continue;
    }

    // Sort farthest first, shuffle ties for variety
    candidates.sort((a, b) => b.dist - a.dist);
    const maxDist = candidates[0].dist;
    const topCandidates = candidates.filter((c) => c.dist === maxDist);
    shuffle(topCandidates, random);
    const ranked = [
      ...topCandidates,
      ...candidates.filter((c) => c.dist < maxDist),
    ];

    let punched = false;
    for (const w of ranked) {
      grid[w.y][w.x] = 0;
      if (!wouldForm2x2(grid, w.x, w.y)) {
        punched = true;
        break;
      }
      grid[w.y][w.x] = 1; // revert
    }

    if (!punched) {
      // All candidates violate 2x2 rule — collapse the isolated dead branch
      grid[isolatedSide.y][isolatedSide.x] = 1;
    }
  }
}

// Feature #9: Adaptive ghost AI (levels 1-2)
export class GhostPolicy {
  constructor() {
    this.qTable = new Map();
  }
  getStateKey(px, py) {
    return `${Math.sign(px)},${Math.sign(py)}`;
  }
  update(px, py, gx, gy, reward) {
    const state = this.getStateKey(px, py);
    const action = `${Math.sign(gx)},${Math.sign(gy)}`;
    if (!this.qTable.has(state)) this.qTable.set(state, {});
    const acts = this.qTable.get(state);
    // NOTE: Simplified positive-only Q-update.
    acts[action] = (acts[action] || 0) + 0.1 * (reward - (acts[action] || 0));
  }
  getBestAction(px, py) {
    const state = this.getStateKey(px, py);
    if (!this.qTable.has(state)) return null;
    const acts = this.qTable.get(state);
    let best = null,
      maxQ = -Infinity;
    for (const [a, q] of Object.entries(acts))
      if (q > maxQ) {
        maxQ = q;
        best = a;
      }
    if (!best) return null;
    const [dx, dy] = best.split(',').map(Number);
    return { dx, dy };
  }
}

export function getAdaptiveVelocity(
  ghostPos,
  pacmanPos,
  pacmanVelocity,
  policy,
  speed = 2
) {
  if (policy && (pacmanVelocity.dx !== 0 || pacmanVelocity.dy !== 0)) {
    const best = policy.getBestAction(pacmanVelocity.dx, pacmanVelocity.dy);
    if (best) return { dx: best.dx * speed, dy: best.dy * speed };
  }
  if (pacmanVelocity.dx !== 0 || pacmanVelocity.dy !== 0)
    return getChaseVelocity(
      ghostPos,
      {
        x: pacmanPos.x + pacmanVelocity.dx * 20,
        y: pacmanPos.y + pacmanVelocity.dy * 20,
      },
      speed
    );
  return getChaseVelocity(ghostPos, pacmanPos, speed);
}

// Feature #10: Coordinated ghosts (level 3+)
export function getCoordinatedVelocity(
  ghostIndex,
  ghostPos,
  pacmanPos,
  pacmanVelocity,
  blinkyPos,
  speed = 2
) {
  let target = { ...pacmanPos };
  if (ghostIndex === 1) {
    target = {
      x: pacmanPos.x + Math.sign(pacmanVelocity.dx) * 4 * 20,
      y: pacmanPos.y + Math.sign(pacmanVelocity.dy) * 4 * 20,
    };
  } else if (ghostIndex === 2) {
    const pivotX = pacmanPos.x + Math.sign(pacmanVelocity.dx) * 2 * 20;
    const pivotY = pacmanPos.y + Math.sign(pacmanVelocity.dy) * 2 * 20;
    const ref = blinkyPos || ghostPos;
    target = { x: pivotX + (pivotX - ref.x), y: pivotY + (pivotY - ref.y) };
  } else if (ghostIndex === 3) {
    const distSq =
      Math.pow(ghostPos.x - pacmanPos.x, 2) +
      Math.pow(ghostPos.y - pacmanPos.y, 2);
    if (distSq <= Math.pow(8 * 20, 2))
      target = { x: 0, y: Number.MAX_SAFE_INTEGER };
  }
  return getChaseVelocity(ghostPos, target, speed);
}
