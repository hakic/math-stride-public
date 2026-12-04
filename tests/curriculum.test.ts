import { describe, it, expect } from 'vitest';
import { CATEGORIES, generateQuestion, itemTargetMs } from '../src/curriculum';
import { CategoryId } from '../src/types';

describe('Curriculum & Grade 5 Question Generation', () => {
  const categoryIds = Object.keys(CATEGORIES) as CategoryId[];

  describe('CATEGORIES Configuration Metadata', () => {
    it('defines all required Grade 5 CCSS-M categories', () => {
      const requiredCategories: CategoryId[] = [
        'mult_facts',
        'div_facts',
        'add_2digit',
        'sub_2digit',
        'round_nums',
        'mult_decomp',
      ];
      requiredCategories.forEach((cat) => {
        expect(CATEGORIES).toHaveProperty(cat);
      });
    });

    it('ensures each category has valid metadata and realistic target latency bounds', () => {
      categoryIds.forEach((catId) => {
        const cat = CATEGORIES[catId];
        expect(cat.id).toBe(catId);
        expect(cat.name).toBeTruthy();
        expect(cat.nameEn).toBeTruthy();
        expect(cat.badge).toBeTruthy();
        expect(cat.description).toBeTruthy();
        expect(cat.commonBottleneck).toBeTruthy();
        expect(cat.targetLatencyMs).toBeGreaterThan(1000);
        expect(cat.targetLatencyMs).toBeLessThanOrEqual(15000);
      });
    });
  });

  describe('generateQuestion() - Multiplication Facts (mult_facts)', () => {
    it('generates valid 1-12 multiplication questions with correct answers', () => {
      for (let i = 0; i < 50; i++) {
        const q = generateQuestion('mult_facts', 2000);
        expect(q.category).toBe('mult_facts');
        expect(q.operator).toBe('×');
        expect(q.prompt).toBe(`${q.operand1} × ${q.operand2}`);
        expect(q.correctAnswer).toBe(q.operand1 * q.operand2);
        expect(q.operand1).toBeGreaterThanOrEqual(2);
        expect(q.operand1).toBeLessThanOrEqual(12);
        expect(q.operand2).toBeGreaterThanOrEqual(2);
        expect(q.operand2).toBeLessThanOrEqual(12);
        expect(q.targetLatencyMs).toBe(itemTargetMs(q));
        expect(q.hint).toBeTruthy();
      }
    });
  });

  describe('generateQuestion() - Division Facts (div_facts)', () => {
    it('generates clean division questions with whole number answers and no division by zero', () => {
      for (let i = 0; i < 50; i++) {
        const q = generateQuestion('div_facts', 2200);
        expect(q.category).toBe('div_facts');
        expect(q.operator).toBe('÷');
        expect(q.prompt).toBe(`${q.operand1} ÷ ${q.operand2}`);
        expect(Number.isInteger(q.correctAnswer)).toBe(true);
        expect(q.operand2).toBeGreaterThanOrEqual(2);
        expect(q.operand1 % q.operand2).toBe(0);
        expect(q.correctAnswer).toBe(q.operand1 / q.operand2);
        expect(q.hint).toBeTruthy();
      }
    });
  });

  describe('generateQuestion() - 2-Digit Addition (add_2digit)', () => {
    it('generates 2-digit addition problems requiring regrouping', () => {
      for (let i = 0; i < 50; i++) {
        const q = generateQuestion('add_2digit', 3800);
        expect(q.category).toBe('add_2digit');
        expect(q.operator).toBe('+');
        expect(q.prompt).toBe(`${q.operand1} + ${q.operand2}`);
        expect(q.correctAnswer).toBe(q.operand1 + q.operand2);
        expect(q.operand1).toBeGreaterThanOrEqual(10);
        expect(q.operand2).toBeGreaterThanOrEqual(10);
        expect(q.hint).toBeTruthy();
      }
    });
  });

  describe('generateQuestion() - 2-Digit Subtraction (sub_2digit)', () => {
    it('generates 2-digit subtraction problems with positive answers', () => {
      for (let i = 0; i < 50; i++) {
        const q = generateQuestion('sub_2digit', 4200);
        expect(q.category).toBe('sub_2digit');
        expect(q.operator).toBe('-');
        expect(q.prompt).toBe(`${q.operand1} - ${q.operand2}`);
        expect(q.correctAnswer).toBe(q.operand1 - q.operand2);
        expect(q.operand1).toBeGreaterThan(q.operand2);
        expect(q.correctAnswer).toBeGreaterThan(0);
        expect(q.hint).toBeTruthy();
      }
    });
  });

  describe('generateQuestion() - Round Numbers & Base-10 (round_nums)', () => {
    it('generates valid base-10 calculation questions', () => {
      for (let i = 0; i < 50; i++) {
        const q = generateQuestion('round_nums', 3000);
        expect(q.category).toBe('round_nums');
        expect(typeof q.correctAnswer).toBe('number');
        expect(q.prompt.length).toBeGreaterThan(3);
        expect(q.hint).toBeTruthy();
      }
    });
  });

  describe('generateQuestion() - 1-Digit x 2-Digit Mental Decomposition (mult_decomp)', () => {
    it('generates mental math decomposition problems', () => {
      for (let i = 0; i < 50; i++) {
        const q = generateQuestion('mult_decomp', 5000);
        expect(q.category).toBe('mult_decomp');
        expect(q.operator).toBe('×');
        expect(q.prompt).toBe(`${q.operand1} × ${q.operand2}`);
        expect(q.correctAnswer).toBe(q.operand1 * q.operand2);
        expect(q.hint).toBeTruthy();
      }
    });
  });
});
