import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sounds } from '../src/sound';

describe('Sound Synthesizer Unit Tests', () => {
  let mockOscillator: any;
  let mockGain: any;
  let mockAudioContext: any;

  beforeEach(() => {
    vi.restoreAllMocks();
    sounds.setMuted(false);

    mockOscillator = {
      type: 'sine',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };

    mockGain = {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };

    class MockAudioContext {
      currentTime = 10.0;
      state = 'running';
      destination = {};
      createOscillator = vi.fn(() => ({ ...mockOscillator }));
      createGain = vi.fn(() => ({ ...mockGain }));
      resume = vi.fn().mockResolvedValue(undefined);
    }

    mockAudioContext = new MockAudioContext();
    (window as any).AudioContext = vi.fn().mockImplementation(function() {
      return mockAudioContext;
    });
    (sounds as any).ctx = null;
  });

  it('manages mute and unmute state correctly', () => {
    expect(sounds.getMuted()).toBe(false);
    sounds.setMuted(true);
    expect(sounds.getMuted()).toBe(true);
    sounds.setMuted(false);
    expect(sounds.getMuted()).toBe(false);
  });

  it('suppresses audio execution when muted', () => {
    sounds.setMuted(true);
    sounds.playKeyClick();
    sounds.playCorrect();
    sounds.playIncorrect();
    sounds.playCombo(5);
    sounds.playFinish();

    // Since it was muted, AudioContext createOscillator should never have been called during these calls
    expect(mockAudioContext.createOscillator).not.toHaveBeenCalled();
  });

  it('plays key click sound with ramped frequency when active', () => {
    sounds.playKeyClick();
    expect(mockAudioContext.createOscillator).toHaveBeenCalled();
    expect(mockAudioContext.createGain).toHaveBeenCalled();
  });

  it('plays correct answer chime with two harmonic notes (C5 and G5)', () => {
    sounds.playCorrect();
    // playCorrect creates 2 oscillators (C5 and G5)
    expect(mockAudioContext.createOscillator).toHaveBeenCalledTimes(2);
    expect(mockAudioContext.createGain).toHaveBeenCalledTimes(2);
  });

  it('plays combo reward chime with 4 harmonic notes', () => {
    sounds.playCombo(10);
    // playCombo creates 4 oscillators
    expect(mockAudioContext.createOscillator).toHaveBeenCalledTimes(4);
    expect(mockAudioContext.createGain).toHaveBeenCalledTimes(4);
  });

  it('plays incorrect answer gentle tone without throwing', () => {
    sounds.playIncorrect();
    expect(mockAudioContext.createOscillator).toHaveBeenCalled();
    expect(mockAudioContext.createGain).toHaveBeenCalled();
  });

  it('plays finish celebration chime with 4 ascending chord notes', () => {
    sounds.playFinish();
    expect(mockAudioContext.createOscillator).toHaveBeenCalledTimes(4);
  });

  it('handles suspended AudioContext by calling resume', () => {
    mockAudioContext.state = 'suspended';
    sounds.playKeyClick();
    expect(mockAudioContext.resume).toHaveBeenCalled();
  });

  it('fails gracefully when AudioContext throws an error', () => {
    mockAudioContext.createOscillator = vi.fn(() => {
      throw new Error('AudioContext blocked by autoplay policy');
    });

    expect(() => sounds.playCorrect()).not.toThrow();
    expect(() => sounds.playIncorrect()).not.toThrow();
  });
});
