import { jest } from '@jest/globals';
import {
  addScore,
  createProceduralAudio,
  createWipeTransition,
  formatHudText,
} from './uxAudio.js';

describe('formatHudText', () => {
  test('includes level and high score in HUD text', () => {
    expect(
      formatHudText({ score: 120, highScore: 400, level: 3, lives: 2 })
    ).toBe('Score: 120 | High Score: 400 | Level: 3 | Lives: 2');
  });
});

describe('addScore', () => {
  test('updates score and high score', () => {
    expect(addScore(50, 60, 20)).toEqual({ score: 70, highScore: 70 });
  });

  test('does not reduce an existing high score', () => {
    expect(addScore(50, 90, 20)).toEqual({ score: 70, highScore: 90 });
  });
});

describe('createWipeTransition', () => {
  test('fires start and complete events when transition advances', () => {
    const events = [];
    const transition = createWipeTransition(100, (event) => events.push(event));

    transition.start(0);
    expect(transition.isActive(50)).toBe(true);
    expect(transition.isActive(100)).toBe(false);

    expect(events).toEqual(['transition:start', 'transition:complete']);
  });
});

describe('createProceduralAudio', () => {
  function createMockAudioContext() {
    const oscillator = {
      connect: jest.fn(),
      start: jest.fn(),
      stop: jest.fn(),
      frequency: { value: 0 },
      type: 'sine',
    };
    const gainNode = {
      connect: jest.fn(),
      gain: {
        setValueAtTime: jest.fn(),
        exponentialRampToValueAtTime: jest.fn(),
      },
    };
    return {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: jest.fn().mockResolvedValue(undefined),
      createOscillator: jest.fn(() => oscillator),
      createGain: jest.fn(() => gainNode),
      oscillator,
      gainNode,
    };
  }

  test('fires hook and synthesizes tone for known event', () => {
    const events = [];
    const context = createMockAudioContext();
    const audio = createProceduralAudio({
      createContext: () => context,
      onEvent: (event) => events.push(event),
    });

    expect(audio.trigger('dot')).toBe(true);
    expect(events).toEqual(['dot']);
    expect(context.createOscillator).toHaveBeenCalledTimes(1);
    expect(context.oscillator.frequency.value).toBe(440);
    expect(context.oscillator.start).toHaveBeenCalledWith(0);
  });

  test('returns false for unknown events', () => {
    const context = createMockAudioContext();
    const audio = createProceduralAudio({ createContext: () => context });
    expect(audio.trigger('unknown')).toBe(false);
    expect(context.createOscillator).not.toHaveBeenCalled();
  });
});
