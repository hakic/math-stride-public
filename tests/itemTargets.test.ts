import { describe, it, expect } from 'vitest';
import { itemTargetMs, buildQuestion, generateQuestion, CATEGORIES } from '../src/curriculum';
import { classifyAttempt } from '../src/factMemory';
import { AttemptLog, CategoryId } from '../src/types';

const t = (c: CategoryId, a: number, b: number, op: string) => buildQuestion(c, a, b, op).targetLatencyMs;

describe('per-item latency targets (thinking + typing allowance)', () => {
  it('harder items get more time than easier ones in the same category', () => {
    expect(t('mult_facts', 7, 8, '×')).toBeGreaterThan(t('mult_facts', 3, 4, '×'));
    expect(t('add_2digit', 347, 286, '+')).toBeGreaterThan(t('add_2digit', 47, 38, '+'));
    expect(t('sub_2digit', 612, 487, '-')).toBeGreaterThan(t('sub_2digit', 82, 37, '-'));
    expect(t('dec_addsub', 5.2, 2.75, '-')).toBeGreaterThan(t('dec_addsub', 3.6, 2.7, '+'));
    expect(t('dec_muldiv', 0.3, 0.4, '×')).toBeGreaterThan(t('dec_muldiv', 3.45, 100, '×'));
  });
  it('typing allowance grows with answer length', () => {
    // same thinking class, longer answer
    expect(t('round_nums', 300, 40, '×')).toBeGreaterThan(t('round_nums', 20, 30, '×'));
  });
  it('matches the formula: think + 0.6 s per char + 0.5 s', () => {
    // 7 x 8 = 56 -> 3000 + 2*600 + 500
    expect(t('mult_facts', 7, 8, '×')).toBe(4700);
    // 3 x 4 = 12 -> 2000 + 1200 + 500
    expect(t('mult_facts', 3, 4, '×')).toBe(3700);
  });
  it('is realistic for a typical child: every item between 3 and 20 s', () => {
    const cats = Object.keys(CATEGORIES) as CategoryId[];
    for (const c of cats) {
      for (let i = 0; i < 300; i++) {
        const q = generateQuestion(c);
        expect(q.targetLatencyMs).toBe(itemTargetMs(q));
        expect(q.targetLatencyMs).toBeGreaterThanOrEqual(3000);
        expect(q.targetLatencyMs).toBeLessThanOrEqual(20000);
      }
    }
  });
  it('category benchmarks sit near the average item target', () => {
    const cats = Object.keys(CATEGORIES) as CategoryId[];
    for (const c of cats) {
      let sum = 0;
      const n = 400;
      for (let i = 0; i < n; i++) sum += generateQuestion(c).targetLatencyMs;
      const avg = sum / n;
      const bench = CATEGORIES[c].targetLatencyMs;
      expect(Math.abs(avg - bench) / bench).toBeLessThan(0.45);
    }
  });
  it('fluent classification uses the per-item target', () => {
    const q = buildQuestion('mult_facts', 7, 8, '×');
    const mk = (latencyMs: number): AttemptLog => ({
      questionId: 'x', category: 'mult_facts', prompt: q.prompt, operand1: 7, operand2: 8, operator: '×',
      correctAnswer: 56, userAnswer: 56, isCorrect: true, latencyMs, timestamp: 0,
    });
    expect(classifyAttempt(mk(4700 * 1.2 - 1))).toBe('fluent');
    expect(classifyAttempt(mk(4700 * 1.2 + 500))).toBe('slow');
  });
});
