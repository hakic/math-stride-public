import { describe, it, expect, beforeEach } from 'vitest';
import {
  getInitialCategoryStats,
  calculateCategoryWeights,
  generateAdaptiveDailyWorkout,
  updateStatsWithSession,
  loadStoredStats,
  saveStats,
  loadSessionHistory,
  saveSessionHistory,
} from '../src/adaptive';
import { CATEGORIES } from '../src/curriculum';
import { createEmptyFactMemory } from '../src/factMemory';
import { AttemptLog, CategoryId, SessionResult } from '../src/types';

describe('Adaptive Engine (Cognitive Training & Weighting)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('getInitialCategoryStats()', () => {
    it('initializes all 10 categories with 0 attempts and reasonable benchmark latency', () => {
      const stats = getInitialCategoryStats();
      const keys = Object.keys(stats) as CategoryId[];
      expect(keys.length).toBe(10);

      keys.forEach((cat) => {
        expect(stats[cat].attemptsCount).toBe(0);
        expect(stats[cat].correctCount).toBe(0);
        expect(stats[cat].recentErrors).toBe(0);
        expect(stats[cat].avgLatencyMs).toBe(CATEGORIES[cat].targetLatencyMs * 1.5);
      });
    });
  });

  describe('calculateCategoryWeights()', () => {
    it('produces higher sampling weights for categories with high latency and low accuracy', () => {
      const stats = getInitialCategoryStats();

      // Make div_facts very slow (5000ms vs 2200ms target) and error-prone (50% error)
      stats.div_facts = {
        category: 'div_facts',
        attemptsCount: 10,
        correctCount: 5,
        totalLatencyMs: 50000,
        avgLatencyMs: 5000,
        recentErrors: 5,
      };

      // Make mult_facts fast and fluent (1500ms vs 2000ms target, 100% correct)
      stats.mult_facts = {
        category: 'mult_facts',
        attemptsCount: 20,
        correctCount: 20,
        totalLatencyMs: 30000,
        avgLatencyMs: 1500,
        recentErrors: 0,
      };

      const weights = calculateCategoryWeights(stats);

      // div_facts weight should be significantly higher than mult_facts
      expect(weights.div_facts).toBeGreaterThan(weights.mult_facts);
      expect(weights.div_facts).toBeGreaterThan(2.0);
    });

    it('clamps weights above minimum bound of 0.5', () => {
      const stats = getInitialCategoryStats();
      const weights = calculateCategoryWeights(stats);
      Object.values(weights).forEach((w) => {
        expect(w).toBeGreaterThanOrEqual(0.5);
      });
    });
  });

  describe('generateAdaptiveDailyWorkout()', () => {
    it('generates the exact requested number of questions', () => {
      const stats = getInitialCategoryStats();
      const workout25 = generateAdaptiveDailyWorkout(stats, 25);
      expect(workout25.length).toBe(25);

      const workout10 = generateAdaptiveDailyWorkout(stats, 10);
      expect(workout10.length).toBe(10);
    });

    it('produces valid questions and keeps every category under the 40% cap', () => {
      const stats = getInitialCategoryStats();
      const workout = generateAdaptiveDailyWorkout(stats, 25, { memory: createEmptyFactMemory() });

      const counts: Record<string, number> = {};
      workout.forEach((q) => {
        expect(q.prompt).toBeTruthy();
        expect(typeof q.correctAnswer).toBe('number');
        counts[q.category] = (counts[q.category] ?? 0) + 1;
      });
      Object.values(counts).forEach((c) => expect(c).toBeLessThanOrEqual(10));
      // Mixed practice: at least 4 different categories in a daily sprint
      expect(Object.keys(counts).length).toBeGreaterThanOrEqual(4);
    });

    it('avoids immediate consecutive repetition of the exact same category in adaptive zone', () => {
      const stats = getInitialCategoryStats();
      const workout = generateAdaptiveDailyWorkout(stats, 25);
      // In adaptive zone (indices 3 to 20), check consecutive variety
      let consecutiveIdenticalCount = 0;
      for (let i = 4; i < 21; i++) {
        if (workout[i].category === workout[i - 1].category) {
          consecutiveIdenticalCount++;
        }
      }
      // Out of 17 transitions, immediate identical category should be minimal or 0
      expect(consecutiveIdenticalCount).toBeLessThanOrEqual(3);
    });
  });

  describe('updateStatsWithSession()', () => {
    it('applies exponential moving average to update latency and increments attempt counts', () => {
      const initialStats = getInitialCategoryStats();
      const baselineAvg = initialStats.mult_facts.avgLatencyMs;

      const attempts: AttemptLog[] = [
        {
          attemptId: 'att_1',
          questionText: '7 × 8 = ?',
          category: 'mult_facts',
          userAnswer: 56,
          correctAnswer: 56,
          isCorrect: true,
          latencyMs: 1000,
          firstKeyLatencyMs: 800,
          timestamp: Date.now(),
        },
        {
          attemptId: 'att_2',
          questionText: '9 × 6 = ?',
          category: 'mult_facts',
          userAnswer: 54,
          correctAnswer: 54,
          isCorrect: true,
          latencyMs: 1200,
          firstKeyLatencyMs: 900,
          timestamp: Date.now(),
        },
      ];

      const updated = updateStatsWithSession(initialStats, attempts);

      expect(updated.mult_facts.attemptsCount).toBe(2);
      expect(updated.mult_facts.correctCount).toBe(2);
      expect(updated.mult_facts.recentErrors).toBe(0);
      // Faster response should pull average latency down from initial
      expect(updated.mult_facts.avgLatencyMs).toBeLessThan(baselineAvg);
    });

    it('tracks errors when answers are incorrect', () => {
      const initialStats = getInitialCategoryStats();
      const attempts: AttemptLog[] = [
        {
          attemptId: 'att_wrong',
          questionText: '48 ÷ 6 = ?',
          category: 'div_facts',
          userAnswer: 7,
          correctAnswer: 8,
          isCorrect: false,
          latencyMs: 4000,
          firstKeyLatencyMs: 2500,
          timestamp: Date.now(),
        },
      ];

      const updated = updateStatsWithSession(initialStats, attempts);
      expect(updated.div_facts.attemptsCount).toBe(1);
      expect(updated.div_facts.correctCount).toBe(0);
      expect(updated.div_facts.recentErrors).toBe(1);
    });
  });

  describe('Storage Helpers (loadStoredStats, saveStats, sessionHistory)', () => {
    it('saves and reloads student stats to and from localStorage', () => {
      const stats = getInitialCategoryStats();
      stats.mult_facts.correctCount = 42;
      saveStats(stats);

      const reloaded = loadStoredStats();
      expect(reloaded.mult_facts.correctCount).toBe(42);
    });

    it('stores and retrieves session history up to limit', () => {
      const session: SessionResult = {
        sessionId: 'sess_test_1',
        date: '2026-10-09',
        totalQuestions: 25,
        correctCount: 24,
        avgLatencyMs: 1800,
        fastestLatencyMs: 850,
        attempts: [],
        timestamp: Date.now(),
      };

      saveSessionHistory(session);
      const history = loadSessionHistory();
      expect(history.length).toBe(1);
      expect(history[0].sessionId).toBe('sess_test_1');
      expect(history[0].correctCount).toBe(24);
    });
  });
});
