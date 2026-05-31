let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (error) {
  console.error(
    "This script requires the 'playwright' package.\n" +
      'Install it with: npm install --save-dev playwright\n' +
      'Then install the browser binaries with: npx playwright install chromium'
  );
  process.exit(1);
}

const BASE = process.env.PACMAN_URL || 'http://localhost:8080';

// Convert canvas coordinate to grid coordinate
function canvasToGrid(pos, cellWidth, cellHeight) {
  return {
    x: Math.floor(pos.x / cellWidth),
    y: Math.floor(pos.y / cellHeight),
  };
}

// Keep track of target score globally in module
let targetScore = 0;
let hasReachedTargetScore = false;

(async () => {
  const browser = await chromium.launch({ headless: false }); // Show UI so we can see it play!
  const context = await browser.newContext({ recordVideo: { dir: 'videos/' } });
  const page = await context.newPage();

  let leaderboardStatus = 200;
  page.on('response', (resp) => {
    if (resp.url().includes('/leaderboard')) {
      leaderboardStatus = resp.status();
    }
  });

  // Navigate to Anti-Gravity mode
  await page.goto(`${BASE}?mode=anti-gravity&botName=JoeTheBot`);

  console.log('Waiting for game to load...');
  await page.waitForSelector('#loginBtn', { timeout: 10_000 });
  await page.waitForTimeout(1000); // Give the fetch a tiny bit longer to hit the response listener

  if (leaderboardStatus >= 400) {
    console.error(`[FATAL] Leaderboard API is returning ${leaderboardStatus}.`);
    console.log(
      'Skipping automated gameplay to prevent database pollution. Please investigate!'
    );
    await browser.close();
    process.exit(1);
  }

  // 1. Check who is number 1, and set target
  await page
    .waitForFunction(
      () => {
        const row = document.querySelector(
          '#login-leaderboard-body tr:first-child'
        );
        return row && row.querySelectorAll('td').length >= 3;
      },
      { timeout: 10000 }
    )
    .catch(() => console.log('Leaderboard did not populate in time.'));

  const { topScore, topPlayer } = await page.evaluate(() => {
    const firstRow = document.querySelector(
      '#login-leaderboard-body tr:first-child'
    );
    if (!firstRow) return { topScore: 0, topPlayer: null };
    const tds = firstRow.querySelectorAll('td');
    if (tds.length >= 3) {
      return {
        topPlayer: tds[1].innerText.trim(),
        topScore: parseInt(tds[2].innerText, 10) || 0,
      };
    }
    return { topScore: 0, topPlayer: null };
  });

  if (topPlayer === 'JoeTheBot') {
    console.log(
      `JoeTheBot is already #1 on the leaderboard with ${topScore} points! Skipping today's run.`
    );
    await browser.close();
    process.exit(0);
  }

  targetScore = topScore + 100;
  console.log(
    `Leaderboard #1 is ${topPlayer || 'Unknown'} with ${topScore}. Target Score is: ${targetScore}`
  );

  // 2. Login with JoeTheBot and pin 0864
  console.log('Logging in as JoeTheBot with PIN 0864...');
  await page.fill('#playerName', 'JoeTheBot');
  await page.fill('#playerPin', '0864');
  await page.click('#loginBtn');
  await page.waitForTimeout(1000);

  let runLoop = true;
  page.on('close', () => {
    runLoop = false;
  });

  while (runLoop) {
    try {
      const state = await page.evaluate(() => {
        const agState = window.__AG_STATE__;
        if (typeof agState !== 'object') return null;
        return agState;
      });

      if (!state || !state.pacman || state.lives <= 0) {
        if (state && state.lives <= 0 && state.score >= targetScore) {
          console.log(
            `Mission Accomplished! Final Score: ${state.score} (Target was ${targetScore})! Waiting for game over sequence...`
          );
          await page.waitForTimeout(5000);
          break;
        }
        await page.waitForTimeout(100);
        continue;
      }

      await playTick(page, state);
    } catch (e) {
      if (e.message.includes('Execution context was destroyed')) {
        console.log('Navigation or close detected, stopping loop.');
        break;
      }
    }
    await page.waitForTimeout(50); // Evaluate roughly at 20 FPS
  }

  // await browser.close();
})();

async function playTick(page, state) {
  const {
    pacman,
    ghosts,
    mazeGrid,
    dots,
    cellWidth,
    cellHeight,
    score,
    level,
    lives,
  } = state;

  if (score >= targetScore && !hasReachedTargetScore) {
    hasReachedTargetScore = true;
    console.log(
      `Target Score of ${targetScore} Reached! (Current: ${score}). Commencing intentional sacrifice to save high score!`
    );
  }

  const pacGrid = canvasToGrid(pacman, cellWidth, cellHeight);

  // 1. Build Danger Map using ghosts' paths
  let dangerGrid = Array(mazeGrid.length)
    .fill(0)
    .map(() => Array(mazeGrid[0].length).fill(false));

  for (const ghost of ghosts) {
    if (ghost.state === 'EATEN' || ghost.state === 'PENNED') continue;

    const ghostGrid = canvasToGrid(ghost, cellWidth, cellHeight);

    // If frightened, they are NOT dangerous.
    // In fact, they are highly valuable targets!
    if (ghost.state === 'FRIGHTENED') continue;

    // Normal ghosts are dangerous
    if (
      dangerGrid[ghostGrid.y] &&
      dangerGrid[ghostGrid.y][ghostGrid.x] !== undefined
    ) {
      dangerGrid[ghostGrid.y][ghostGrid.x] = true;
    }

    // Extrapolate their upcoming paths as dangerous
    if (ghost.path && ghost.path.length > 0) {
      const lookahead = Math.min(ghost.path.length, 5);
      for (let i = 0; i < lookahead; i++) {
        const p = ghost.path[i];
        if (dangerGrid[p.y] && dangerGrid[p.y][p.x] !== undefined) {
          dangerGrid[p.y][p.x] = true;
          // Expand horizontal/vertical bounds gently
          [
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
          ].forEach(([dx, dy]) => {
            const nx = p.x + dx;
            const ny = p.y + dy;
            if (dangerGrid[ny] && dangerGrid[ny][nx] !== undefined) {
              dangerGrid[ny][nx] = true;
            }
          });
        }
      }
    }
  }

  // Precompute goal sets to keep BFS O(V+E)
  const dotMap = new Set();
  dots.forEach((d) => {
    if (!d.eaten) {
      const g = canvasToGrid(d, cellWidth, cellHeight);
      dotMap.add(`${g.x},${g.y}`);
    }
  });

  const frightenedMap = new Set();
  ghosts.forEach((g) => {
    if (g.state === 'FRIGHTENED') {
      const p = canvasToGrid(g, cellWidth, cellHeight);
      frightenedMap.add(`${p.x},${p.y}`);
    }
  });

  // 2. BFS Pathfinding
  const Q = [];
  const visited = new Set();

  Q.push({ x: pacGrid.x, y: pacGrid.y, path: [] });
  visited.add(`${pacGrid.x},${pacGrid.y}`);

  let targetPath = null;
  const w = mazeGrid[0].length;
  const h = mazeGrid.length;

  let qi = 0;
  while (qi < Q.length) {
    const curr = Q[qi++];

    // Goal evaluation
    if (!hasReachedTargetScore) {
      // Target #1: Frightened Ghosts!
      if (frightenedMap.has(`${curr.x},${curr.y}`) && curr.path.length > 0) {
        targetPath = curr.path;
        break; // Found the best possible target! End search!
      }

      // Target #2: Uneaten Dots
      if (
        dotMap.has(`${curr.x},${curr.y}`) &&
        curr.path.length > 0 &&
        !targetPath
      ) {
        // Keep searching just in case there is a closer frightened ghost in another branch,
        // but lock this as the fallback!
        targetPath = curr.path;
        break; // Optimization: just break, Frightened ghosts generally closer anyway if we hit them.
      }
    } else {
      // Target #3 (Suicide Protocol): Chase DANGEROUS tiles to end the game!
      if (
        dangerGrid[curr.y] &&
        dangerGrid[curr.y][curr.x] === true &&
        curr.path.length > 0
      ) {
        targetPath = curr.path;
        break;
      }
    }

    const dirs = [
      { dx: 0, dy: -1, key: 'ArrowUp' },
      { dx: 0, dy: 1, key: 'ArrowDown' },
      { dx: -1, dy: 0, key: 'ArrowLeft' },
      { dx: 1, dy: 0, key: 'ArrowRight' },
    ];

    for (const dir of dirs) {
      let nx = curr.x + dir.dx;
      let ny = curr.y + dir.dy;

      // Handle tunnel wrap
      if (nx < 0) nx = w - 1;
      if (nx >= w) nx = 0;

      if (ny >= 0 && ny < h) {
        // Treat 1 (walls) and 2 (ghost pen gate) as blocking
        const isWall = mazeGrid[ny][nx] === 1 || mazeGrid[ny][nx] === 2;
        const isDangerous = dangerGrid[ny][nx];

        // If we reached our target score, flip the logic to seek danger!
        const canStep = hasReachedTargetScore
          ? !isWall
          : !isWall && !isDangerous;

        if (canStep && !visited.has(`${nx},${ny}`)) {
          visited.add(`${nx},${ny}`);
          Q.push({ x: nx, y: ny, path: [...curr.path, dir.key] });
        }
      }
    }
  }

  // 3. Send input!
  if (targetPath && targetPath.length > 0) {
    await page.keyboard.press(targetPath[0]);
  } else if (!hasReachedTargetScore) {
    // If stuck, just move somewhere without danger
    const safeDirs = [
      { dx: 0, dy: -1, key: 'ArrowUp' },
      { dx: 0, dy: 1, key: 'ArrowDown' },
      { dx: -1, dy: 0, key: 'ArrowLeft' },
      { dx: 1, dy: 0, key: 'ArrowRight' },
    ];
    for (const d of safeDirs) {
      const nx = pacGrid.x + d.dx;
      const ny = pacGrid.y + d.dy;
      if (
        nx >= 0 &&
        nx < w &&
        ny >= 0 &&
        ny < h &&
        mazeGrid[ny][nx] !== 1 &&
        mazeGrid[ny][nx] !== 2 &&
        !dangerGrid[ny][nx]
      ) {
        await page.keyboard.press(d.key);
        break;
      }
    }
  } else {
    // If stuck and wanting to die, just spin wildly
    await page.keyboard.press(
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'][
        Math.floor(Math.random() * 4)
      ]
    );
  }
}
