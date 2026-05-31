# Pac-Man AI Automation Harness

This directory contains the \play-ai.cjs\ script, a Playwright-based AI bot that plays Pac-Man.

## Prerequisites

\\\ash
cd pacman
npm install
npx playwright install chromium
\\\

## Run the AI Bot

To run the bot against a local server:
\\\ash
npm run dev # or npx http-server -p 8080
node automation/play-ai.cjs
\\\

To run the bot against the **live production** frontend:
\\\ash

# The live backend MUST have the telemetry changes merged!

PACMAN_URL=http://localhost:8080 node automation/play-ai.cjs
\\\

## How it works:

1. The script automatically starts Pac-Man with \?mode=anti-gravity\.
2. It scrapes the Live Leaderboard immediately and calculates the required score to claim the #1 spot.
3. Automatically logs in as \JoeTheBot\ with the secure PIN.
4. Uses A\* Pathfinding to actively navigate to dots.
5. Intelligently prioritizes actively hunting \FRIGHTENED\ ghosts for massive score multipliers.
6. Once the required #1 Score is achieved, it inverts its pathfinding to intentionally sacrifice itself to un-frightened ghosts.
7. Dying triggers \submitGameScore()\ which officially saves the session.
