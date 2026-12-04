import { describe, it, expect } from 'vitest';
import { generateQuestion, CATEGORIES, itemTargetMs } from '../src/curriculum';
import { CategoryId } from '../src/types';

describe('Curriculum Deep Invariants & Fuzz Testing', () => {
  const NUM_ITERATIONS = 300;

  it('guarantees mult_facts mathematical correctness and within CCSS-M bounds', () => {
    for (let i = 0; i < NUM_ITERATIONS; i++) {
      const q = generateQuestion('mult_facts');
      expect(q.category).toBe('mult_facts');
      expect(q.operator).toBe('×');
      expect(q.correctAnswer).toBe(q.operand1 * q.operand2);
      expect(q.prompt).toBe(`${q.operand1} × ${q.operand2}`);
      expect(q.operand1).toBeGreaterThanOrEqual(3);
      expect(q.operand1).toBeLessThanOrEqual(12);
      expect(q.operand2).toBeGreaterThanOrEqual(3);
      expect(q.operand2).toBeLessThanOrEqual(12);
      expect(q.hint).toContain(q.correctAnswer.toString());
      expect(q.targetLatencyMs).toBe(itemTargetMs(q));
    }
  });

  it('guarantees div_facts exact integer division with zero remainder', () => {
    for (let i = 0; i < NUM_ITERATIONS; i++) {
      const q = generateQuestion('div_facts');
      expect(q.category).toBe('div_facts');
      expect(q.operator).toBe('÷');
      expect(q.operand2).toBeGreaterThan(0);
      expect(q.operand1 % q.operand2).toBe(0);
      expect(q.correctAnswer).toBe(q.operand1 / q.operand2);
      expect(Number.isInteger(q.correctAnswer)).toBe(true);
      expect(q.prompt).toBe(`${q.operand1} ÷ ${q.operand2}`);
      expect(q.hint).toContain(q.operand2.toString());
    }
  });

  it('guarantees add_2digit adds up to 3-digit operands with correct sums', () => {
    for (let i = 0; i < NUM_ITERATIONS; i++) {
      const q = generateQuestion('add_2digit');
      expect(q.category).toBe('add_2digit');
      expect(q.operator).toBe('+');
      expect(q.operand1 + q.operand2).toBe(q.correctAnswer);
      expect(q.operand1).toBeGreaterThanOrEqual(18);
      expect(q.operand1).toBeLessThanOrEqual(690);
      expect(q.operand2).toBeGreaterThanOrEqual(10);
      expect(q.operand2).toBeLessThan(300);
      expect(q.correctAnswer).toBeGreaterThan(20);
      expect(q.correctAnswer).toBeLessThan(1000);
      expect(q.hint).toContain(q.correctAnswer.toString());
    }
  });

  it('guarantees sub_2digit has strictly positive differences (no negative numbers)', () => {
    for (let i = 0; i < NUM_ITERATIONS; i++) {
      const q = generateQuestion('sub_2digit');
      expect(q.category).toBe('sub_2digit');
      expect(q.operator).toBe('-');
      expect(q.operand1).toBeGreaterThan(q.operand2);
      expect(q.correctAnswer).toBeGreaterThan(0);
      expect(q.operand1 - q.operand2).toBe(q.correctAnswer);
      expect(q.hint).toContain(q.correctAnswer.toString());
    }
  });

  it('guarantees round_nums handles 10s and 100s operations accurately', () => {
    for (let i = 0; i < NUM_ITERATIONS; i++) {
      const q = generateQuestion('round_nums');
      expect(q.category).toBe('round_nums');
      if (q.operator === '×') {
        expect(q.operand1 % 10).toBe(0);
        expect(q.correctAnswer).toBe(q.operand1 * q.operand2);
      } else if (q.operator === '÷') {
        expect(q.operand1 % 10).toBe(0);
        expect(q.operand1 % q.operand2).toBe(0);
        expect(q.correctAnswer).toBe(q.operand1 / q.operand2);
      } else if (q.operator === '+') {
        expect(q.operand1 % 100).toBe(0);
        expect(q.operand2 % 100).toBe(0);
        expect(q.correctAnswer).toBe(q.operand1 + q.operand2);
      }
      expect(q.hint.length).toBeGreaterThan(10);
    }
  });

  it('guarantees mult_decomp accurately decomposes by 1-digit and friendly 2-digit numbers', () => {
    for (let i = 0; i < NUM_ITERATIONS; i++) {
      const q = generateQuestion('mult_decomp');
      expect(q.category).toBe('mult_decomp');
      expect(q.operator).toBe('×');
      expect(q.operand1).toBeGreaterThanOrEqual(12);
      expect(q.operand1).toBeLessThanOrEqual(99);
      expect(q.operand2).toBeGreaterThanOrEqual(3);
      expect(q.operand2).toBeLessThanOrEqual(50);
      expect(q.correctAnswer).toBe(q.operand1 * q.operand2);
      expect(q.hint).toContain(q.correctAnswer.toString());
    }
  });

  it('generates distinct unique IDs across rapid sequential generation', () => {
    const ids = new Set<string>();
    const count = 500;
    const categories: CategoryId[] = [
      'mult_facts',
      'div_facts',
      'add_2digit',
      'sub_2digit',
      'round_nums',
      'mult_decomp',
      'dec_addsub',
      'dec_muldiv',
      'frac_pct',
      'order_ops',
    ];

    for (let i = 0; i < count; i++) {
      const cat = categories[i % categories.length];
      const q = generateQuestion(cat);
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
    }

    expect(ids.size).toBe(count);
  });
});
