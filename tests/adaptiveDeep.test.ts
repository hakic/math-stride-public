import { describe, it, expect, beforeEach } from 'vitest';
import {
  getInitialCategoryStats,
  calculateCategoryWeights,
  generateAdaptiveDailyWorkout,
  updateStatsWithSession,
  saveSessionHistory,
  loadSessionHistory,
} from '../src/adaptive';
import { CategoryId, CategoryStat, AttemptLog, SessionResult } from '../src/types';
import { CATEGORIES } from '../src/curriculum';
import { createEmptyFactMemory } from '../src/factMemory';

describe('Adaptive Engine Deep Logic & Statistical Convergence Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('guarantees calculateCategoryWeights assigns higher weights to high-friction categories', () => {
    const stats = getInitialCategoryStats();

    // Make sub_2digit extremely difficult for student: 3x latency and high error rate
    stats.sub_2digit.avgLatencyMs = CATEGORIES.sub_2digit.targetLatencyMs * 3;
    stats.sub_2digit.attemptsCount = 10;
    stats.sub_2digit.correctCount = 4; // 60% error rate

    // Make mult_facts fully mastered: low latency, 100% accuracy
    stats.mult_facts.avgLatencyMs = 1200; // < 2000ms target
    stats.mult_facts.attemptsCount = 20;
    stats.mult_facts.correctCount = 20;

    const weights = calculateCategoryWeights(stats);

    expect(weights.sub_2digit).toBeGreaterThan(weights.mult_facts);
    expect(weights.sub_2digit).toBeGreaterThan(3.0);
    expect(weights.mult_facts).toBeLessThanOrEqual(1.5);
    expect(weights.mult_facts).toBeGreaterThanOrEqual(0.5);
  });

  it('builds a 25-question mixed workout with no category above the 40% cap', () => {
    const stats = getInitialCategoryStats();
    for (let r = 0; r < 20; r++) {
      const workout = generateAdaptiveDailyWorkout(stats, 25, { memory: createEmptyFactMemory() });
      expect(workout).toHaveLength(25);
      const counts: Record<string, number> = {};
      workout.forEach((q) => (counts[q.category] = (counts[q.category] ?? 0) + 1));
      Object.values(counts).forEach((c) => expect(c).toBeLessThanOrEqual(10));
    }
  });

  it('mostly avoids the same category twice in a row (interleaving)', () => {
    const stats = getInitialCategoryStats();
    const workout = generateAdaptiveDailyWorkout(stats, 25, { memory: createEmptyFactMemory() });
    let adjacent = 0;
    for (let i = 1; i < workout.length; i++) {
      if (workout[i].category === workout[i - 1].category) adjacent++;
    }
    expect(adjacent).toBeLessThanOrEqual(4);
  });

  it('samples more questions from a weak category, but never beyond the cap', () => {
    const stats = getInitialCategoryStats();
    // Heavily handicap add_2digit
    stats.add_2digit.avgLatencyMs = 24000;
    stats.add_2digit.attemptsCount = 10;
    stats.add_2digit.correctCount = 1;

    let add2DigitCount = 0;
    const runs = 20;
    for (let r = 0; r < runs; r++) {
      const workout = generateAdaptiveDailyWorkout(stats, 25, { memory: createEmptyFactMemory() });
      const n = workout.filter((q) => q.category === 'add_2digit').length;
      expect(n).toBeLessThanOrEqual(10);
      add2DigitCount += n;
    }

    // Uniform would be 25 / 10 = 2.5 per workout
    expect(add2DigitCount / runs).toBeGreaterThan(4.0);
  });

  it('updates Exponential Moving Average (EMA) latency accurately with 0.3 alpha', () => {
    const stats = getInitialCategoryStats();
    stats.mult_facts.avgLatencyMs = 3000;
    stats.mult_facts.attemptsCount = 0;
    stats.mult_facts.correctCount = 0;

    const singleAttempt: AttemptLog = {
      questionId: 'q1',
      category: 'mult_facts',
      prompt: '7 × 8',
      operand1: 7,
      operand2: 8,
      operator: '×',
      correctAnswer: 56,
      userAnswer: 56,
      isCorrect: true,
      latencyMs: 1000,
      timestamp: Date.now(),
    };

    const updated = updateStatsWithSession(stats, [singleAttempt]);

    // Expected EMA: round(3000 * 0.7 + 1000 * 0.3) = round(2100 + 300) = 2400
    expect(updated.mult_facts.avgLatencyMs).toBe(2400);
    expect(updated.mult_facts.attemptsCount).toBe(1);
    expect(updated.mult_facts.correctCount).toBe(1);
    expect(updated.mult_facts.totalLatencyMs).toBe(1000);
  });

  it('caps session history storage at 50 sessions to prevent localStorage bloat', () => {
    for (let i = 1; i <= 60; i++) {
      const session: SessionResult = {
        sessionId: `sess_${i}`,
        date: `2026-10-${i}`,
        totalQuestions: 25,
        correctCount: 24,
        avgLatencyMs: 2000,
        fastestLatencyMs: 800,
        attempts: [],
        timestamp: Date.now() + i,
      };
      saveSessionHistory(session);
    }

    const history = loadSessionHistory();
    expect(history.length).toBe(50);
    // Most recent session was sess_60, should be at index 0
    expect(history[0].sessionId).toBe('sess_60');
    // Oldest retained session should be sess_11
    expect(history[49].sessionId).toBe('sess_11');
  });

  it('handles corrupted JSON in session history gracefully', () => {
    localStorage.setItem('math_stride_sessions_history_v1', 'NOT_VALID_JSON{[');
    expect(loadSessionHistory()).toEqual([]);
  });
});
