import { describe, it, expect, beforeEach } from 'vitest';
import {
  FACT_MEMORY_KEY,
  BOX_INTERVALS,
  createEmptyFactMemory,
  loadFactMemory,
  saveFactMemory,
  updateFactMemory,
  classifyAttempt,
  getWeakFacts,
  getReviewFacts,
  getMasteredFacts,
  FactMemory,
} from '../src/factMemory';
import { generateAdaptiveDailyWorkout, getInitialCategoryStats, computeWeakShare } from '../src/adaptive';
import { CATEGORIES, generateQuestion, buildQuestion, factKeyOf } from '../src/curriculum';
import { AttemptLog, CategoryId } from '../src/types';

function attempt(
  category: CategoryId,
  operand1: number,
  operator: string,
  operand2: number,
  isCorrect: boolean,
  latencyMs: number
): AttemptLog {
  const q = buildQuestion(category, operand1, operand2, operator);
  return {
    questionId: q.id,
    category,
    prompt: q.prompt,
    operand1,
    operand2,
    operator,
    correctAnswer: q.correctAnswer,
    userAnswer: isCorrect ? q.correctAnswer : q.correctAnswer + 1,
    isCorrect,
    latencyMs,
    timestamp: Date.now(),
  };
}

const FAST = 900; // well under every category target
const SLOW = 9000; // well over every category target

describe('Fact-level spaced repetition (Leitner) & research-based workout mix', () => {
  beforeEach(() => localStorage.clear());

  describe('buildQuestion()', () => {
    it('reproduces generateQuestion answers and hints exactly for every category', () => {
      for (const cat of Object.keys(CATEGORIES) as CategoryId[]) {
        for (let i = 0; i < 150; i++) {
          const q = generateQuestion(cat);
          const rebuilt = buildQuestion(q.category, q.operand1, q.operand2, q.operator);
          expect(rebuilt.correctAnswer).toBe(q.correctAnswer);
          expect(rebuilt.prompt).toBe(q.prompt);
          expect(rebuilt.hint).toBe(q.hint);
          expect(factKeyOf(rebuilt)).toBe(factKeyOf(q));
        }
      }
    });
  });

  describe('classifyAttempt()', () => {
    it('classifies wrong, slow-correct and fluent answers', () => {
      expect(classifyAttempt(attempt('mult_facts', 7, '×', 8, false, FAST))).toBe('wrong');
      expect(classifyAttempt(attempt('mult_facts', 7, '×', 8, true, SLOW))).toBe('slow');
      expect(classifyAttempt(attempt('mult_facts', 7, '×', 8, true, FAST))).toBe('fluent');
    });
  });

  describe('updateFactMemory()', () => {
    it('places brand-new facts into box 0 / 1 / 2 by outcome', () => {
      const m = updateFactMemory(createEmptyFactMemory(), [
        attempt('mult_facts', 7, '×', 8, false, FAST),
        attempt('mult_facts', 6, '×', 9, true, SLOW),
        attempt('mult_facts', 3, '×', 4, true, FAST),
      ]);
      expect(m.sessionCount).toBe(1);
      expect(m.facts['mult_facts:7×8'].box).toBe(0);
      expect(m.facts['mult_facts:6×9'].box).toBe(1);
      expect(m.facts['mult_facts:3×4'].box).toBe(2);
      expect(m.facts['mult_facts:7×8'].dueSession).toBe(1 + BOX_INTERVALS[0]);
      expect(m.facts['mult_facts:3×4'].dueSession).toBe(1 + BOX_INTERVALS[2]);
    });

    it('promotes on fluent, caps slow at box 1, and resets to 0 on a miss (counting lapses)', () => {
      let m = updateFactMemory(createEmptyFactMemory(), [attempt('mult_facts', 3, '×', 4, true, FAST)]);
      m = updateFactMemory(m, [attempt('mult_facts', 3, '×', 4, true, FAST)]);
      expect(m.facts['mult_facts:3×4'].box).toBe(3);
      m = updateFactMemory(m, [attempt('mult_facts', 3, '×', 4, true, SLOW)]);
      expect(m.facts['mult_facts:3×4'].box).toBe(1);
      m = updateFactMemory(m, [attempt('mult_facts', 3, '×', 4, false, FAST)]);
      expect(m.facts['mult_facts:3×4'].box).toBe(0);
      expect(m.facts['mult_facts:3×4'].lapses).toBe(1);
    });

    it('never exceeds the top box', () => {
      let m = createEmptyFactMemory();
      for (let i = 0; i < 12; i++) m = updateFactMemory(m, [attempt('mult_facts', 3, '×', 4, true, FAST)]);
      expect(m.facts['mult_facts:3×4'].box).toBe(5);
    });

    it('schedules from the FIRST attempt only; in-session repeats are counted but do not reschedule', () => {
      const m = updateFactMemory(createEmptyFactMemory(), [
        attempt('mult_facts', 7, '×', 8, false, FAST),
        attempt('mult_facts', 7, '×', 8, true, FAST), // repeat after seeing the hint
      ]);
      expect(m.facts['mult_facts:7×8'].box).toBe(0);
      expect(m.facts['mult_facts:7×8'].attempts).toBe(2);
      expect(m.facts['mult_facts:7×8'].correct).toBe(1);
    });

    it('does not mutate the input memory', () => {
      const m0 = updateFactMemory(createEmptyFactMemory(), [attempt('mult_facts', 3, '×', 4, true, FAST)]);
      const snapshot = JSON.stringify(m0);
      updateFactMemory(m0, [attempt('mult_facts', 3, '×', 4, false, FAST)]);
      expect(JSON.stringify(m0)).toBe(snapshot);
    });
  });

  describe('due queues', () => {
    it('returns missed/slow facts as weak (hardest first) and due fluent facts as review', () => {
      let m = updateFactMemory(createEmptyFactMemory(), [
        attempt('mult_facts', 7, '×', 8, false, FAST),
        attempt('mult_facts', 6, '×', 9, true, SLOW),
        attempt('mult_facts', 3, '×', 4, true, FAST),
      ]);
      expect(getWeakFacts(m).map((r) => r.key)).toEqual(['mult_facts:7×8', 'mult_facts:6×9']);
      // 3×4 is box 2 -> due 2 sessions later, not yet
      expect(getReviewFacts(m)).toHaveLength(0);
      m = { ...m, sessionCount: m.sessionCount + 2 };
      expect(getReviewFacts(m).map((r) => r.key)).toContain('mult_facts:3×4');
    });

    it('filters queues by focus category', () => {
      const m = updateFactMemory(createEmptyFactMemory(), [
        attempt('mult_facts', 7, '×', 8, false, FAST),
        attempt('div_facts', 56, '÷', 7, false, FAST),
      ]);
      expect(getWeakFacts(m, 'div_facts').map((r) => r.key)).toEqual(['div_facts:56÷7']);
    });
  });

  describe('persistence', () => {
    it('round-trips through localStorage', () => {
      const m = updateFactMemory(createEmptyFactMemory(), [attempt('mult_facts', 7, '×', 8, false, FAST)]);
      saveFactMemory(m);
      expect(loadFactMemory()).toEqual(m);
    });

    it('falls back to empty memory on corrupted data and drops malformed records', () => {
      localStorage.setItem(FACT_MEMORY_KEY, '{not json');
      expect(loadFactMemory()).toEqual(createEmptyFactMemory());

      localStorage.setItem(
        FACT_MEMORY_KEY,
        JSON.stringify({
          version: 1,
          sessionCount: 3,
          facts: {
            bad: { box: 'x' },
            evil: { category: 'toString', box: 0, dueSession: 1, operand1: 1, operand2: 1, operator: '+' },
          },
        })
      );
      const loaded = loadFactMemory();
      expect(loaded.sessionCount).toBe(3);
      expect(Object.keys(loaded.facts)).toHaveLength(0);
    });
  });

  describe('computeWeakShare() — keeps the child in the ~85-90% success zone', () => {
    it('defaults to ~28% and adapts to recent accuracy', () => {
      expect(computeWeakShare([])).toBeCloseTo(0.28);
      expect(computeWeakShare([88, 90])).toBeCloseTo(0.28);
      expect(computeWeakShare([97])).toBeCloseTo(0.36);
      expect(computeWeakShare([78, 92])).toBeCloseTo(0.2);
      expect(computeWeakShare([70, 72])).toBeCloseTo(0.16);
    });
  });

  describe('generateAdaptiveDailyWorkout() with fact memory', () => {
    function memoryWithWeakAndMastered(): FactMemory {
      const weak = [
        attempt('mult_facts', 7, '×', 8, false, FAST),
        attempt('mult_facts', 6, '×', 9, false, FAST),
        attempt('div_facts', 72, '÷', 8, false, FAST),
        attempt('sub_2digit', 82, '-', 37, true, SLOW),
        attempt('add_2digit', 47, '+', 38, false, FAST),
        attempt('mult_decomp', 16, '×', 4, true, SLOW),
      ];
      const mastered = [2, 3, 4, 5].map((n) => attempt('mult_facts', n, '×', 10, true, FAST));
      let m = createEmptyFactMemory();
      // Make "mastered" facts reach box 3+ over several sessions
      for (let i = 0; i < 3; i++) m = updateFactMemory(m, mastered);
      return updateFactMemory(m, weak);
    }

    it('serves due weak facts at most once per session with zero duplicate questions', () => {
      const memory = memoryWithWeakAndMastered();
      const workout = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, {
        memory,
        recentAccuracies: [88, 90],
      });
      expect(workout).toHaveLength(25);

      const weakKeys = getWeakFacts(memory).map((r) => r.key);
      const counts: Record<string, number> = {};
      workout.forEach((q) => {
        const k = factKeyOf(q);
        counts[k] = (counts[k] ?? 0) + 1;
      });

      const served = weakKeys.filter((k) => counts[k]);
      expect(served.length).toBeGreaterThanOrEqual(4);
      for (const k of served) {
        expect(counts[k]).toBe(1);
      }
      expect(new Set(workout.map((q) => q.prompt)).size).toBe(25);
    });

    it('caps weak items at about 28% of the session (7 of 25)', () => {
      const memory = memoryWithWeakAndMastered();
      const workout = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, {
        memory,
        recentAccuracies: [88, 90],
      });
      const weakKeys = new Set(getWeakFacts(memory).map((r) => r.key));
      const weakCount = workout.filter((q) => weakKeys.has(factKeyOf(q))).length;
      expect(weakCount).toBeLessThanOrEqual(7);
    });

    it('serves fewer weak items after two low-accuracy sessions', () => {
      const memory = memoryWithWeakAndMastered();
      const weakKeys = new Set(getWeakFacts(memory).map((r) => r.key));
      const workout = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, {
        memory,
        recentAccuracies: [70, 65],
      });
      expect(workout.filter((q) => weakKeys.has(factKeyOf(q))).length).toBeLessThanOrEqual(4);
    });

    it('opens and closes with mastered "easy wins"', () => {
      const memory = memoryWithWeakAndMastered();
      const masteredKeys = new Set(getMasteredFacts(memory).map((r) => r.key));
      expect(masteredKeys.size).toBeGreaterThanOrEqual(4);
      const workout = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, { memory });
      expect(masteredKeys.has(factKeyOf(workout[0]))).toBe(true);
      expect(masteredKeys.has(factKeyOf(workout[1]))).toBe(true);
      expect(masteredKeys.has(factKeyOf(workout[23]))).toBe(true);
      expect(masteredKeys.has(factKeyOf(workout[24]))).toBe(true);
    });

    it('includes due spaced-review facts', () => {
      let m = updateFactMemory(createEmptyFactMemory(), [attempt('round_nums', 60, '×', 8, true, FAST)]);
      m = { ...m, sessionCount: m.sessionCount + 3 }; // box 2 fact is now due
      const workout = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, { memory: m });
      expect(workout.some((q) => factKeyOf(q) === 'round_nums:60×8')).toBe(true);
    });

    it('focus mode (single-skill button) only serves that category without duplicates', () => {
      const memory = memoryWithWeakAndMastered();
      const workout = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, {
        memory,
        focusCategory: 'div_facts',
      });
      expect(workout).toHaveLength(25);
      workout.forEach((q) => expect(q.category).toBe('div_facts'));
      expect(workout.filter((q) => factKeyOf(q) === 'div_facts:72÷8').length).toBe(1);
      expect(new Set(workout.map((q) => q.prompt)).size).toBe(25);
    });

    it('never repeats any fact, prompt, or commutative pair within a session (mixed or focus mode)', () => {
      // Include commutative pairs and cross-category overlaps in memory (e.g. 7×8 & 8×7, 40×5 in two categories)
      const base = memoryWithWeakAndMastered();
      const richMemory = updateFactMemory(base, [
        attempt('mult_facts', 8, '×', 7, false, FAST),
        attempt('round_nums', 40, '×', 5, false, FAST),
        attempt('mult_decomp', 40, '×', 5, false, FAST),
        attempt('frac_pct', 4, '→', 5, false, FAST),
      ]);

      const assertAllUnique = (workout: ReturnType<typeof generateAdaptiveDailyWorkout>) => {
        expect(workout).toHaveLength(25);
        expect(new Set(workout.map((q) => factKeyOf(q))).size).toBe(25);
        expect(new Set(workout.map((q) => q.prompt)).size).toBe(25);
        const commSigs = new Set<string>();
        for (const q of workout) {
          if (q.operator === '×' || q.operator === '+') {
            const sig = `${Math.min(q.operand1, q.operand2)}${q.operator}${Math.max(q.operand1, q.operand2)}`;
            expect(commSigs.has(sig)).toBe(false);
            commSigs.add(sig);
          }
        }
      };

      for (let r = 0; r < 50; r++) {
        assertAllUnique(generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, { memory: richMemory }));
      }

      for (const cat of Object.keys(CATEGORIES) as CategoryId[]) {
        for (let r = 0; r < 10; r++) {
          assertAllUnique(
            generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, {
              memory: richMemory,
              focusCategory: cat,
            })
          );
        }
      }
    });
  });
});
