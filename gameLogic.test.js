import {
  canvasToGrid,
  gridToCanvas,
  bfsPath,
  areAllTargetsReachable,
  countDeadEnds,
  ensureTargetsReachable,
  findBridges,
  findNearestOpenTile,
  generateProceduralMaze,
  getChaseVelocity,
  getAdaptiveVelocity,
  getCoordinatedVelocity,
  GhostPolicy,
  isCollision,
  MAZE_HEIGHT,
  MAZE_WIDTH,
  removeBridges,
  removeDeadEnds,
  wouldForm2x2,
  wrapCoordinate,
} from './gameLogic.js';

describe('Grid and Canvas Coordinate Conversions', () => {
  test('canvasToGrid converts screen pixels to grid cells correctly', () => {
    // 800x600 canvas / 19x21 grid
    expect(canvasToGrid({ x: 100, y: 100 }, 40, 40)).toEqual({ x: 2, y: 2 });
    expect(canvasToGrid({ x: -10, y: -10 }, 40, 40)).toEqual({ x: 0, y: 0 });
  });

  test('gridToCanvas converts grid cells to screen pixel centres correctly', () => {
    expect(gridToCanvas({ x: 2, y: 2 }, 40, 40)).toEqual({ x: 100, y: 100 });
  });
});

describe('bfsPath Pathfinding', () => {
  test('returns empty array if start or end is a solid wall', () => {
    const grid = [
      [1, 0],
      [0, 0],
    ];
    expect(bfsPath({ x: 0, y: 0 }, { x: 1, y: 1 }, grid)).toEqual([]);
    expect(bfsPath({ x: 1, y: 1 }, { x: 0, y: 0 }, grid)).toEqual([]);
  });

  test('returns empty array if grid is empty', () => {
    expect(bfsPath({ x: 0, y: 0 }, { x: 1, y: 1 }, [])).toEqual([]);
  });

  test('returns single cell if start and end are identical', () => {
    const grid = [
      [0, 0],
      [0, 0],
    ];
    expect(bfsPath({ x: 1, y: 1 }, { x: 1, y: 1 }, grid)).toEqual([
      { x: 1, y: 1 },
    ]);
  });

  test('finds the shortest path navigating around walls', () => {
    const grid = [
      [0, 1, 0, 0],
      [0, 1, 0, 1],
      [0, 0, 0, 0],
    ];
    const path = bfsPath({ x: 0, y: 0 }, { x: 3, y: 0 }, grid);
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ x: 3, y: 0 });
  });

  test('returns empty array if no path exists', () => {
    const grid = [[0, 1, 0]];
    expect(bfsPath({ x: 0, y: 0 }, { x: 2, y: 0 }, grid)).toEqual([]);
  });

  test('treats gate tile (2) as open floor', () => {
    const grid = [[0, 2, 0]];
    const path = bfsPath({ x: 0, y: 0 }, { x: 2, y: 0 }, grid);
    expect(path.length).toBe(3);
    expect(path[1]).toEqual({ x: 1, y: 0 });
  });
});

describe('wrapCoordinate', () => {
  test('wraps to max when value is below zero', () => {
    expect(wrapCoordinate(-1, 800)).toBe(800);
  });

  test('wraps to zero when value is above max', () => {
    expect(wrapCoordinate(801, 800)).toBe(0);
  });

  test('returns original value when inside bounds', () => {
    expect(wrapCoordinate(400, 800)).toBe(400);
  });
});

describe('isCollision', () => {
  test('detects collision under threshold', () => {
    expect(isCollision({ x: 10, y: 10 }, { x: 20, y: 20 })).toBe(true);
  });

  test('does not detect collision at threshold', () => {
    expect(isCollision({ x: 10, y: 10 }, { x: 30, y: 30 })).toBe(false);
  });

  test('supports a custom threshold', () => {
    expect(isCollision({ x: 10, y: 10 }, { x: 30, y: 30 }, 25)).toBe(true);
  });
});

describe('getChaseVelocity', () => {
  test('moves right and down when pacman is lower-right', () => {
    expect(getChaseVelocity({ x: 100, y: 100 }, { x: 200, y: 200 })).toEqual({
      dx: 2,
      dy: 2,
    });
  });

  test('moves left and up when pacman is upper-left', () => {
    expect(getChaseVelocity({ x: 200, y: 200 }, { x: 100, y: 100 })).toEqual({
      dx: -2,
      dy: -2,
    });
  });

  test('stops in axis already aligned', () => {
    expect(getChaseVelocity({ x: 100, y: 200 }, { x: 100, y: 100 })).toEqual({
      dx: 0,
      dy: -2,
    });
  });

  test('supports custom speed', () => {
    expect(getChaseVelocity({ x: 50, y: 50 }, { x: 60, y: 40 }, 5)).toEqual({
      dx: 5,
      dy: -5,
    });
  });

  test('returns zero velocity when already aligned', () => {
    expect(getChaseVelocity({ x: 120, y: 80 }, { x: 120, y: 80 })).toEqual({
      dx: 0,
      dy: 0,
    });
  });
});

describe('generateProceduralMaze', () => {
  test('creates a 19x21 maze with a valid spawn and four power pellets', () => {
    const maze = generateProceduralMaze({ score: 120, level: 1 });

    expect(maze.grid).toHaveLength(MAZE_HEIGHT);
    maze.grid.forEach((row) => expect(row).toHaveLength(MAZE_WIDTH));
    expect(maze.grid[maze.start.y][maze.start.x]).toBe(0);
    expect(maze.powerPellets).toHaveLength(4);
    maze.powerPellets.forEach((pellet) => {
      expect(maze.grid[pellet.y][pellet.x]).toBe(0);
    });
  });

  test('uses default parameters when called with no arguments', () => {
    const maze = generateProceduralMaze();
    expect(maze.grid).toHaveLength(MAZE_HEIGHT);
    expect(maze.grid[0]).toHaveLength(MAZE_WIDTH);
  });

  test('throws error if width or height is less than 9', () => {
    expect(() => generateProceduralMaze({ width: 8 })).toThrow(
      'Maze dimensions must be at least 9x9'
    );
    expect(() => generateProceduralMaze({ height: 8 })).toThrow(
      'Maze dimensions must be at least 9x9'
    );
  });

  test('uses score-based seed to vary layouts', () => {
    const lowScoreMaze = generateProceduralMaze({ score: 0, level: 2 });
    const highScoreMaze = generateProceduralMaze({ score: 500, level: 2 });

    expect(lowScoreMaze.seed).not.toBe(highScoreMaze.seed);
    expect(lowScoreMaze.grid).not.toEqual(highScoreMaze.grid);
  });

  test('guarantees every generated dot is reachable from spawn', () => {
    const maze = generateProceduralMaze({ score: 300, level: 4 });

    expect(areAllTargetsReachable(maze.grid, maze.start, maze.dots)).toBe(true);
  });

  test('eliminates all dead ends from the maze', () => {
    const easyMaze = generateProceduralMaze({ score: 200, level: 1 });
    const hardMaze = generateProceduralMaze({ score: 200, level: 8 });

    expect(countDeadEnds(easyMaze.grid)).toEqual(0);
    expect(countDeadEnds(hardMaze.grid)).toEqual(0);
  });

  test('does not create 2x2 open spaces outside the Quarantine Zone', () => {
    const maze = generateProceduralMaze({ score: 100, level: 3 });
    const { grid, qzCenter } = maze;

    // The Ring Road is at distance 3. It can organically merge with outer maze paths to
    // create 2x2 nodes at distance 4. We strictly verify the purely procedural outer maze.
    const isQZ = (x, y) =>
      Math.abs(x - qzCenter.x) <= 4 && Math.abs(y - qzCenter.y) <= 4;

    let found2x2 = false;
    for (let y = 0; y < grid.length - 1; y++) {
      for (let x = 0; x < grid[0].length - 1; x++) {
        if (
          grid[y][x] === 0 &&
          grid[y + 1][x] === 0 &&
          grid[y][x + 1] === 0 &&
          grid[y + 1][x + 1] === 0
        ) {
          // Check if this 2x2 is entirely inside the QZ
          if (
            !isQZ(x, y) ||
            !isQZ(x + 1, y) ||
            !isQZ(x, y + 1) ||
            !isQZ(x + 1, y + 1)
          ) {
            found2x2 = true;
          }
        }
      }
    }
    expect(found2x2).toBe(false);
  });

  test('keeps dot fill near 92 percent of eligible open tiles', () => {
    const maze = generateProceduralMaze({ score: 100, level: 3 });
    const reservedTiles = maze.powerPellets.length + 1 + 9; // subtract 9 QZ interior floor tiles
    const eligibleTiles = maze.metrics.openTiles - reservedTiles;
    const ratio = maze.dots.length / eligibleTiles;

    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThanOrEqual(1.0);
  });

  test('throws for unsupported maze dimensions', () => {
    expect(() => generateProceduralMaze({ width: 3, height: 4 })).toThrow(
      'Maze dimensions must be at least 9x9 for Quarantine Zone'
    );
  });

  // Regression test for the single-entrance bug: every corridor in the maze must have
  // at least two independent paths connecting it to the rest of the layout.
  // A bridge (Tarjan's definition) is a single edge whose removal disconnects the graph —
  // which is exactly what causes the "only one entrance" region shown in the screenshot.
  test('has no bridge corridors — every region has at least two independent paths back', () => {
    // Test several different seeds to catch non-deterministic layout variations
    const seeds = [
      { score: 0, level: 1 },
      { score: 120, level: 1 },
      { score: 300, level: 4 },
      { score: 690, level: 1 }, // the seed visible in the screenshot
      { score: 200, level: 8 },
    ];

    for (const params of seeds) {
      const maze = generateProceduralMaze(params);
      const bridges = findBridges(maze.grid);
      expect(bridges).toHaveLength(0);
    }
  });
});

describe('findBridges', () => {
  test('returns empty array for an empty grid', () => {
    expect(findBridges([])).toEqual([]);
  });

  test('detects a single bottleneck corridor as a bridge', () => {
    // Two open rooms connected by exactly one corridor at (2,1)
    // Left room: (1,1)  Right room: (3,1) and (3,2)
    // The tile at (2,1) is the only connection between them → bridge
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    // (1,1) connects to only (2,1); (2,1) connects to (1,1) and (3,1)
    // Removing the edge (1,1)↔(2,1) disconnects (1,1) — it's a bridge
    const bridges = findBridges(grid);
    expect(bridges.length).toBeGreaterThan(0);
  });

  test('returns no bridges for a fully looped grid (ring)', () => {
    // Every tile in a ring has two independent routes to reach any other tile
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    expect(findBridges(grid)).toHaveLength(0);
  });

  test('treats gate tiles (value 2) as walkable when finding bridges', () => {
    // Two open areas joined only via a gate tile — the gate corridor is a bridge
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 2, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    const bridges = findBridges(grid);
    // At least the gate-adjacent edges must be detected as bridges
    expect(bridges.length).toBeGreaterThan(0);
  });

  test('returns no bridges when every pair of tiles has two independent paths', () => {
    // A 2-wide corridor: always biconnected because each step has a parallel neighbour
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    expect(findBridges(grid)).toHaveLength(0);
  });
});

describe('removeBridges', () => {
  test('patches a single bottleneck so the resulting grid has no bridges', () => {
    // Same bottleneck grid from the findBridges test — one corridor at row 1 connects
    // the left open tile to the right cluster, making it a bridge.
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    expect(findBridges(grid).length).toBeGreaterThan(0); // confirms bug before fix
    removeBridges(grid, () => 0.5);
    expect(findBridges(grid)).toHaveLength(0); // bridge eliminated
  });

  test('does not modify a grid that already has no bridges', () => {
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    const before = grid.map((r) => [...r]);
    removeBridges(grid, () => 0.5);
    expect(grid).toEqual(before);
  });
});

describe('wouldForm2x2', () => {
  test('returns true if punching a wall forms a 2x2 open space', () => {
    const grid = [
      [1, 1, 1, 1],
      [1, 0, 0, 1],
      [1, 0, 1, 1],
      [1, 1, 1, 1],
    ];
    // If we punch the wall at (2, 2) it will form a 2x2 room
    grid[2][2] = 0;
    expect(wouldForm2x2(grid, 2, 2)).toBe(true);
  });

  test('returns false if punching a wall does not form a 2x2 open space', () => {
    const grid = [
      [1, 1, 1, 1],
      [1, 0, 1, 1],
      [1, 0, 1, 1],
      [1, 1, 1, 1],
    ];
    grid[2][2] = 0;
    expect(wouldForm2x2(grid, 2, 2)).toBe(false);
  });
});

describe('removeDeadEnds', () => {
  test('reverts a hole punch if it would form a 2x2 room', () => {
    const grid = [
      [1, 1, 0, 0, 1, 1],
      [1, 0, 1, 0, 1, 1],
      [1, 0, 1, 1, 1, 1],
      [1, 0, 1, 1, 1, 1],
      [1, 1, 1, 1, 1, 1],
    ];
    // (1,1) is a dead end. (2,1) is a wall. If punched, it forms 2x2 with (2,0), (3,0), (3,1).
    // The path from (1,1) to (3,1) is Infinity since they are disconnected.
    removeDeadEnds(grid, () => 0.5);
    // The wall at (2,1) should remain 1 because of the 2x2 rule Revert
    expect(grid[1][2]).toBe(1);
  });
});

describe('findNearestOpenTile', () => {
  test('returns null if there are absolutely no open tiles reachable', () => {
    const solidGrid = [
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
    ];
    const target = { x: 0, y: 0 };
    expect(findNearestOpenTile(solidGrid, target)).toBeNull();
  });
});

describe('areAllTargetsReachable', () => {
  test('returns false when the start tile is blocked', () => {
    const grid = [
      [1, 1, 1],
      [1, 1, 0],
      [1, 1, 1],
    ];

    expect(areAllTargetsReachable(grid, { x: 1, y: 1 }, [{ x: 2, y: 1 }])).toBe(
      false
    );
  });

  test('returns false when a target is isolated by walls', () => {
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 1, 1, 1],
      [1, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    const start = { x: 1, y: 1 };
    const targets = [{ x: 3, y: 3 }];

    expect(areAllTargetsReachable(grid, start, targets)).toBe(false);
  });

  test('returns true if targets array is empty', () => {
    expect(areAllTargetsReachable([[0]], { x: 0, y: 0 }, [])).toBe(true);
  });
});

describe('ensureTargetsReachable', () => {
  test('throws when targets are unreachable', () => {
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 1, 1, 1],
      [1, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
    ];

    expect(() =>
      ensureTargetsReachable(grid, { x: 1, y: 1 }, [{ x: 3, y: 3 }])
    ).toThrow('Generated maze contains unreachable dots');
  });

  test('does not throw when targets are reachable', () => {
    expect(() =>
      ensureTargetsReachable([[0]], { x: 0, y: 0 }, [{ x: 0, y: 0 }])
    ).not.toThrow();
  });
});

describe('GhostPolicy (Adaptive AI)', () => {
  test('updates Q-table and returns best action', () => {
    const policy = new GhostPolicy();

    // Simulate Pacman moving Right (1, 0), Ghost action Up (0, -1) has reward 10
    policy.update(1, 0, 0, -1, 10);
    expect(policy.getBestAction(1, 0)).toEqual({ dx: 0, dy: -1 });

    // Simulate another action with higher reward
    policy.update(1, 0, 1, 0, 20);
    expect(policy.getBestAction(1, 0)).toEqual({ dx: 1, dy: 0 });
  });

  test('returns null if state has no history', () => {
    const policy = new GhostPolicy();
    expect(policy.getBestAction(0, 1)).toBeNull();
  });

  test('returns null if state actions are explicitly empty', () => {
    const policy = new GhostPolicy();
    policy.qTable.set('1,0', {}); // Empty actions object
    expect(policy.getBestAction(1, 0)).toBeNull();
  });
});

describe('getAdaptiveVelocity', () => {
  test('uses policy if available', () => {
    const policy = new GhostPolicy();
    policy.update(1, 0, 0, 1, 100); // Pacman goes right, ghost should go down
    const velocity = getAdaptiveVelocity(
      { x: 100, y: 100 },
      { x: 200, y: 200 },
      { dx: 1, dy: 0 },
      policy,
      3
    );
    expect(velocity).toEqual({ dx: 0, dy: 3 });
  });

  test('predicts ahead if no policy but pacman is moving', () => {
    // Pacman at 200,200 moving right (vx=1), predicted target is 220,200
    // Ghost at 220, 100, should chase straight down
    const velocity = getAdaptiveVelocity(
      { x: 220, y: 100 },
      { x: 200, y: 200 },
      { dx: 1, dy: 0 },
      null,
      2
    );
    expect(velocity).toEqual({ dx: 0, dy: 2 });
  });

  test('falls back to pure chase if pacman is perfectly still', () => {
    const velocity = getAdaptiveVelocity(
      { x: 300, y: 200 }, // ghost
      { x: 200, y: 200 }, // pacman
      { dx: 0, dy: 0 }, // STILL
      null,
      3
    );
    // ghost should just move left towards pacman
    expect(velocity).toEqual({ dx: -3, dy: 0 }); // dx: -3
  });

  test('ignores policy if pacman is still', () => {
    const policy = new GhostPolicy();
    policy.update(1, 0, 0, 1, 100);
    // pacman still -> dx: 0, dy: 0
    const velocity = getAdaptiveVelocity(
      { x: 300, y: 200 },
      { x: 200, y: 200 },
      { dx: 0, dy: 0 },
      policy,
      3
    );
    expect(velocity).toEqual({ dx: -3, dy: 0 });
  });

  test('ignores policy if no best action found in table', () => {
    const policy = new GhostPolicy();
    // moving but no data in policy
    const velocity = getAdaptiveVelocity(
      { x: 300, y: 200 },
      { x: 200, y: 200 },
      { dx: 1, dy: 0 },
      policy,
      3
    );
    // predictable chase target = pacman.x + 20
    expect(velocity).toEqual({ dx: -3, dy: 0 });
  });
});

describe('getCoordinatedVelocity', () => {
  const pacman = { x: 200, y: 200 };
  const pacmanVel = { dx: 1, dy: 0 }; // moving right

  test('Blinky (0) chases pacman directly', () => {
    const ghost = { x: 200, y: 100 };
    const vel = getCoordinatedVelocity(0, ghost, pacman, pacmanVel, ghost, 2);
    expect(vel).toEqual({ dx: 0, dy: 2 });
  });

  test('Pinky (1) aims 4 tiles ahead of pacman', () => {
    const ghost = { x: 280, y: 100 };
    // pacman moving right, target = 200 + (1 * 80) = 280, 200
    // ghost should go straight down
    const vel = getCoordinatedVelocity(1, ghost, pacman, pacmanVel, ghost, 2);
    expect(vel).toEqual({ dx: 0, dy: 2 });
  });

  test('Clyde (3) scatters if close, chases if far', () => {
    const farGhost = { x: 800, y: 800 }; // far away from 200,200 (> 160)
    const farVel = getCoordinatedVelocity(
      3,
      farGhost,
      pacman,
      pacmanVel,
      farGhost,
      2
    );
    expect(farVel).toEqual({ dx: -2, dy: -2 }); // chases pacman

    const nearGhost = { x: 200, y: 150 }; // closer to 200,200 (< 160)
    const nearVel = getCoordinatedVelocity(
      3,
      nearGhost,
      pacman,
      pacmanVel,
      nearGhost,
      2
    );
    // Scatters to 0, MAX_SAFE_INTEGER
    expect(nearVel.dx).toBe(-2);
    expect(nearVel.dy).toBe(2);
  });

  test('Inky (2) flanks based on Blinky position', () => {
    const ghost = { x: 300, y: 300 };
    const blinky = { x: 100, y: 100 };
    // pacman at 200,200 moving right.
    const vel = getCoordinatedVelocity(2, ghost, pacman, pacmanVel, blinky, 2);
    // target = 380, 300. ghost is at 300, 300. should move right.
    expect(vel).toEqual({ dx: 2, dy: 0 });
  });
});

describe('Velocity Default Parameters', () => {
  test('getAdaptiveVelocity uses default speed of 2', () => {
    const vel = getAdaptiveVelocity(
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { dx: 1, dy: 0 },
      null
    );
    expect(vel).toEqual({ dx: 2, dy: 0 });
  });

  test('getCoordinatedVelocity uses default speed of 2 and works without blinky', () => {
    const vel = getCoordinatedVelocity(
      2,
      { x: 300, y: 300 },
      { x: 200, y: 200 },
      { dx: 1, dy: 0 }
    );
    // Without blinky, uses self as ref to flank.
    expect(vel.dx).toBeLessThan(0);
    expect(vel.dy).toBeLessThan(0);
  });
});
