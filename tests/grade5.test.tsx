import { describe, it, expect } from 'vitest';
import { CATEGORIES, generateQuestion, buildQuestion, factKeyOf, categoryUsesDecimals } from '../src/curriculum';
import { generateAdaptiveDailyWorkout, getInitialCategoryStats } from '../src/adaptive';
import { CategoryId } from '../src/types';

const N = 800;
const ALL = Object.keys(CATEGORIES) as CategoryId[];

describe('Grade 5 curriculum', () => {
  it('has 10 categories and registers the new ones', () => {
    expect(ALL.length).toBe(10);
    expect(CATEGORIES.frac_pct).toBeDefined();
    expect(CATEGORIES.order_ops).toBeDefined();
    expect(categoryUsesDecimals('frac_pct')).toBe(true);
    expect(categoryUsesDecimals('order_ops')).toBe(false);
  });

  it('every category generates clean, finite, positive questions with hints', () => {
    for (const cat of ALL) {
      for (let i = 0; i < N; i++) {
        const q = generateQuestion(cat);
        expect(Number.isFinite(q.correctAnswer)).toBe(true);
        expect(q.correctAnswer).toBeGreaterThan(0);
        expect(q.correctAnswer.toString().length).toBeLessThanOrEqual(6);
        expect(q.prompt).not.toMatch(/NaN|undefined|\d\.\d{4,}/);
        expect(q.hint).not.toMatch(/NaN|undefined|Infinity|\d\.\d{4,}/);
        expect(q.hint.length).toBeGreaterThan(8);
        // rebuilding from operands yields the identical fact
        const r = buildQuestion(cat, q.operand1, q.operand2, q.operator);
        expect(r.correctAnswer).toBe(q.correctAnswer);
        expect(r.prompt).toBe(q.prompt);
        expect(factKeyOf(r)).toBe(factKeyOf(q));
        expect(q.operator.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('multi-digit add/sub reach 3 digits and stay positive', () => {
    let big = 0;
    for (let i = 0; i < N; i++) {
      const a = generateQuestion('add_2digit');
      if (a.operand1 >= 100) big++;
      expect(a.correctAnswer).toBe(a.operand1 + a.operand2);
      const s = generateQuestion('sub_2digit');
      expect(s.correctAnswer).toBe(s.operand1 - s.operand2);
      expect(s.correctAnswer).toBeGreaterThan(0);
    }
    expect(big).toBeGreaterThan(N / 2);
  });

  it('round_nums multiplies/divides multiples of 10 and 100 correctly', () => {
    for (let i = 0; i < N; i++) {
      const q = generateQuestion('round_nums');
      if (q.operator === '÷') expect(q.operand1 % q.operand2).toBe(0);
      expect(q.hint).toMatch(/zero|Divide/);
    }
    expect(buildQuestion('round_nums', 40, 70, '×').correctAnswer).toBe(2800);
    expect(buildQuestion('round_nums', 4200, 60, '÷').correctAnswer).toBe(70);
  });

  it('mult_decomp includes friendly 2-digit multipliers with matching hints', () => {
    let two = 0;
    for (let i = 0; i < N; i++) {
      const q = generateQuestion('mult_decomp');
      if (q.operand2 >= 10) two++;
    }
    expect(two).toBeGreaterThan(100);
    expect(buildQuestion('mult_decomp', 24, 25, '×').hint).toContain('÷ 4');
    expect(buildQuestion('mult_decomp', 24, 11, '×').hint).toContain('× 11');
    expect(buildQuestion('mult_decomp', 24, 30, '×').correctAnswer).toBe(720);
  });

  it('decimal x decimal and divide-by-decimal are exact', () => {
    expect(buildQuestion('dec_muldiv', 0.3, 0.4, '×').correctAnswer).toBe(0.12);
    expect(buildQuestion('dec_muldiv', 1.2, 0.4, '÷').correctAnswer).toBe(3);
    expect(buildQuestion('dec_addsub', 5.2, 2.75, '-').correctAnswer).toBe(2.45);
    let sawTenthsTimes = false;
    let sawDivDec = false;
    for (let i = 0; i < N; i++) {
      const q = generateQuestion('dec_muldiv');
      if (q.operator === '×' && !Number.isInteger(q.operand2)) sawTenthsTimes = true;
      if (q.operator === '÷' && !Number.isInteger(q.operand2)) sawDivDec = true;
    }
    expect(sawTenthsTimes && sawDivDec).toBe(true);
  });

  it('frac_pct: benchmark fractions and percents', () => {
    expect(buildQuestion('frac_pct', 3, 4, '→').correctAnswer).toBe(0.75);
    expect(buildQuestion('frac_pct', 1, 8, '→').correctAnswer).toBe(0.125);
    expect(buildQuestion('frac_pct', 3, 4, '→').prompt).toBe('3/4 as a decimal');
    expect(buildQuestion('frac_pct', 25, 80, '%').correctAnswer).toBe(20);
    expect(buildQuestion('frac_pct', 75, 80, '%').correctAnswer).toBe(60);
    expect(buildQuestion('frac_pct', 5, 200, '%').correctAnswer).toBe(10);
    for (let i = 0; i < N; i++) {
      const q = generateQuestion('frac_pct');
      if (q.operator === '%') expect(Number.isInteger(q.correctAnswer)).toBe(true);
    }
  });

  it('order_ops follows the order of operations', () => {
    expect(buildQuestion('order_ops', 3, 45, 'o1').correctAnswer).toBe(23); // 3 + 4 × 5
    expect(buildQuestion('order_ops', 3, 45, 'o1').prompt).toBe('3 + 4 × 5');
    expect(buildQuestion('order_ops', 40, 63, 'o2').correctAnswer).toBe(22); // 40 - 6 × 3
    expect(buildQuestion('order_ops', 5, 36, 'o3').correctAnswer).toBe(48); // (5 + 3) × 6
    expect(buildQuestion('order_ops', 9, 36, 'o4').correctAnswer).toBe(36); // (9 - 3) × 6
    expect(buildQuestion('order_ops', 4, 63, 'o5').correctAnswer).toBe(36); // 4 × (6 + 3)
    for (let i = 0; i < N; i++) {
      const q = generateQuestion('order_ops');
      expect(Number.isInteger(q.correctAnswer)).toBe(true);
      expect(q.prompt).toMatch(/[+\-×]/);
    }
  });

  it('old Grade 4 facts in memory still rebuild correctly', () => {
    expect(buildQuestion('add_2digit', 47, 38, '+').correctAnswer).toBe(85);
    expect(buildQuestion('sub_2digit', 82, 37, '-').hint).toContain('= 45');
    expect(buildQuestion('mult_decomp', 16, 4, '×').correctAnswer).toBe(64);
  });

  it('workouts mix new categories and respect focus mode', () => {
    const stats = getInitialCategoryStats();
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) generateAdaptiveDailyWorkout(stats, 25).forEach((q) => seen.add(q.category));
    expect(seen.has('frac_pct') && seen.has('order_ops')).toBe(true);
    const qs = generateAdaptiveDailyWorkout(stats, 25, { focusCategory: 'order_ops' });
    expect(qs.every((q) => q.category === 'order_ops')).toBe(true);
  });
});
