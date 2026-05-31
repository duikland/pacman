# Pac-Man

A browser **Pac-Man** clone in vanilla JavaScript + `<canvas>` — no framework, no
build step. Synthesized audio (Web Audio API), ghost AI in a web worker, and a
BFS-pathfinding **auto-player** that plays the game on its own.

## Play

```bash
npm install
npm start          # http://localhost:8080
```

Or just open `index.html` in a browser.

## Watch the AI play

```bash
node automation/play-ai.cjs      # Playwright + BFS pathfinding
```
See [`automation/README.md`](automation/README.md).

## Test

```bash
npm test
npm run test:coverage
```

## Docker

```bash
docker build -t pacman .
docker run -p 8080:80 pacman     # http://localhost:8080
```

## Optional leaderboard backend

The game plays fully standalone. If you want online scores/login, point it at your
own backend before loading `script.js`:

```html
<script>
  window.PACMAN_API = { base: 'https://your-api.example.com', healthPath: '/health', infoPath: '/info' };
</script>
```
Leave it unset and the game just runs (high score is kept in `localStorage`).

## Layout

| File | What |
|------|------|
| `index.html` | entry point + HUD |
| `script.js` | game loop, rendering, input |
| `gameLogic.js` | pure game rules (unit-tested) |
| `ghostWorker.js` | ghost AI web worker |
| `uxAudio.js` | Web-Audio sound effects |
| `automation/play-ai.cjs` | BFS auto-player |

## License

ISC
