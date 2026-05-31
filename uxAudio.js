export function formatHudText({ score, level, lives, highScore }) {
  return `Score: ${score} | High Score: ${highScore} | Level: ${level} | Lives: ${lives}`;
}

export function addScore(currentScore, currentHighScore, delta) {
  const score = currentScore + delta;
  const highScore = Math.max(currentHighScore, score);
  return { score, highScore };
}

export function createWipeTransition(duration = 600, onEvent) {
  let active = false;
  let startTime = 0;
  let completeNotified = false;

  function getProgress(now = Date.now()) {
    if (!active) return 0;
    const elapsed = Math.max(0, now - startTime);
    return Math.min(1, elapsed / duration);
  }

  return {
    start(now = Date.now()) {
      active = true;
      startTime = now;
      completeNotified = false;
      onEvent?.('transition:start');
    },
    isActive(now = Date.now()) {
      if (!active) return false;
      const done = getProgress(now) >= 1;
      if (done) {
        active = false;
        if (!completeNotified) {
          completeNotified = true;
          onEvent?.('transition:complete');
        }
      }
      return active;
    },
    getProgress,
  };
}

const AUDIO_TONES = {
  dot: { frequency: 440, duration: 0.06, type: 'sine' },
  power: { frequency: 660, duration: 0.15, type: 'square' },
  levelUp: { frequency: 880, duration: 0.18, type: 'triangle' },
  hit: { frequency: 180, duration: 0.25, type: 'sawtooth' },
};

export function createProceduralAudio({
  createContext = () => new window.AudioContext(),
  onEvent,
} = {}) {
  let context = null;

  function getContext() {
    if (!context) context = createContext();
    return context;
  }

  return {
    trigger(eventName) {
      const tone = AUDIO_TONES[eventName];
      if (!tone) return false;

      onEvent?.(eventName);

      const ctx = getContext();
      if (!ctx || !ctx.createOscillator || !ctx.createGain) return false;
      if (ctx?.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }

      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = tone.type;
      oscillator.frequency.value = tone.frequency;

      oscillator.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + tone.duration
      );

      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + tone.duration);
      return true;
    },
  };
}
