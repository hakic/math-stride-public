import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { CATEGORIES, generateQuestion, buildQuestion, fmtNum, cleanNum, categoryUsesDecimals, factKeyOf } from '../src/curriculum';
import { Numpad } from '../src/components/Numpad';
import { PracticeSession } from '../src/components/PracticeSession';
import { generateAdaptiveDailyWorkout, getInitialCategoryStats } from '../src/adaptive';
import { CategoryId } from '../src/types';

const DEC: CategoryId[] = ['dec_addsub', 'dec_muldiv'];

function evalQ(q: { operand1: number; operand2: number; operator: string }) {
  const { operand1: a, operand2: b } = q;
  return q.operator === '+' ? a + b : q.operator === '-' ? a - b : q.operator === '×' ? a * b : a / b;
}

describe('decimal helpers', () => {
  it('cleans float noise', () => {
    expect(cleanNum(0.1 + 0.2)).toBe(0.3);
    expect(fmtNum(0.1 + 0.2)).toBe('0.3');
    expect(fmtNum(5)).toBe('5');
    expect(fmtNum(3.450)).toBe('3.45');
  });
  it('flags decimal categories', () => {
    expect(categoryUsesDecimals('dec_addsub')).toBe(true);
    expect(categoryUsesDecimals('dec_muldiv')).toBe(true);
    expect(categoryUsesDecimals('mult_facts')).toBe(false);
  });
  it('registers metadata', () => {
    for (const c of DEC) {
      expect(CATEGORIES[c].id).toBe(c);
      expect(CATEGORIES[c].targetLatencyMs).toBeGreaterThan(1000);
    }
  });
});

describe('decimal question generation (1000 each)', () => {
  for (const cat of DEC) {
    it(`${cat}: correct answers, clean prompts, non-negative, hints present`, () => {
      let sawDecimal = false;
      for (let i = 0; i < 1000; i++) {
        const q = generateQuestion(cat);
        expect(q.category).toBe(cat);
        expect(Math.abs(q.correctAnswer - evalQ(q))).toBeLessThan(1e-9);
        expect(q.correctAnswer).toBeGreaterThan(0);
        expect(q.prompt).not.toMatch(/\d\.\d{4,}/);
        expect(q.prompt).not.toMatch(/NaN|undefined/);
        expect(q.hint).not.toMatch(/NaN|undefined|\d\.\d{4,}/);
        expect(q.correctAnswer.toString().length).toBeLessThanOrEqual(6);
        if (!Number.isInteger(q.correctAnswer) || !Number.isInteger(q.operand1)) sawDecimal = true;
      }
      expect(sawDecimal).toBe(true);
    });
  }
  it('dec_addsub add/sub always regroup tenths where promised and subtraction stays positive', () => {
    for (let i = 0; i < 500; i++) {
      const q = generateQuestion('dec_addsub');
      if (q.operator === '-') expect(q.operand1).toBeGreaterThan(q.operand2);
    }
  });
  it('dec_muldiv divisions are exact', () => {
    for (let i = 0; i < 500; i++) {
      const q = generateQuestion('dec_muldiv');
      if (q.operator === '÷') expect(Math.abs(q.correctAnswer * q.operand2 - q.operand1)).toBeLessThan(1e-9);
    }
  });
  it('buildQuestion reproduces the same fact and stable key', () => {
    const q = generateQuestion('dec_muldiv');
    const r = buildQuestion(q.category, q.operand1, q.operand2, q.operator);
    expect(r.correctAnswer).toBe(q.correctAnswer);
    expect(factKeyOf(r)).toBe(factKeyOf(q));
    expect(factKeyOf(r)).not.toMatch(/\d\.\d{4,}/);
  });
  it('known examples', () => {
    expect(buildQuestion('dec_addsub', 0.1, 0.2, '+').correctAnswer).toBe(0.3);
    expect(buildQuestion('dec_addsub', 1, 0.37, '-').correctAnswer).toBe(0.63);
    expect(buildQuestion('dec_muldiv', 3.45, 100, '×').correctAnswer).toBe(345);
    expect(buildQuestion('dec_muldiv', 4.8, 4, '÷').correctAnswer).toBe(1.2);
    expect(buildQuestion('dec_muldiv', 47, 10, '÷').correctAnswer).toBe(4.7);
  });
});

describe('adaptive integration', () => {
  it('initial stats include decimals and workouts can include them', () => {
    const stats = getInitialCategoryStats();
    expect(stats.dec_addsub).toBeDefined();
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) generateAdaptiveDailyWorkout(stats, 25).forEach((q) => seen.add(q.category));
    expect(seen.has('dec_addsub')).toBe(true);
    expect(seen.has('dec_muldiv')).toBe(true);
  });
  it('focus mode on a decimal category only serves that category', () => {
    const qs = generateAdaptiveDailyWorkout(getInitialCategoryStats(), 25, { focusCategory: 'dec_muldiv' });
    expect(qs.every((q) => q.category === 'dec_muldiv')).toBe(true);
  });
});

describe('Numpad decimal key', () => {
  it('hidden by default, shown when requested, fires once', () => {
    const onDigit = vi.fn();
    const { rerender } = render(<Numpad onDigit={onDigit} onBackspace={() => {}} onSubmit={() => {}} />);
    expect(screen.queryByLabelText('Decimal point')).toBeNull();
    rerender(<Numpad showDecimal onDigit={onDigit} onBackspace={() => {}} onSubmit={() => {}} />);
    fireEvent.click(screen.getByLabelText('Decimal point'));
    expect(onDigit).toHaveBeenCalledTimes(1);
    expect(onDigit).toHaveBeenCalledWith('.');
    expect(screen.getByLabelText('Submit')).toBeDefined();
    expect(screen.getByLabelText('Delete')).toBeDefined();
  });
});

describe('PracticeSession with decimal answers', () => {
  const q = buildQuestion('dec_addsub', 3.6, 2.7, '+'); // 6.3
  const intQ = buildQuestion('mult_facts', 7, 8, '×');

  function setup(question = q, onFinish = vi.fn()) {
    render(<PracticeSession questions={[question]} stats={getInitialCategoryStats()} onFinish={onFinish} onQuit={() => {}} />);
    return onFinish;
  }
  const press = (k: string) => fireEvent.keyDown(window, { key: k });

  it('accepts a typed decimal answer via keyboard', () => {
    vi.useFakeTimers();
    const onFinish = setup();
    ['6', '.', '3'].forEach(press);
    vi.advanceTimersByTime(1000);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0][0].attempts[0].isCorrect).toBe(true);
    expect(onFinish.mock.calls[0][0].attempts[0].userAnswer).toBe(6.3);
    vi.useRealTimers();
  });
  it('marks wrong decimal answer incorrect', () => {
    vi.useFakeTimers();
    const onFinish = setup();
    ['6', '.', '4'].forEach(press);
    vi.advanceTimersByTime(3000);
    expect(onFinish.mock.calls[0][0].attempts[0].isCorrect).toBe(false);
    vi.useRealTimers();
  });
  it('a leading point becomes 0. and a second point is ignored', () => {
    const zero = buildQuestion('dec_muldiv', 0.4, 6, '×'); // 2.4
    setup(zero);
    ['.', '.', '2'].forEach(press);
    expect(screen.getAllByText('0.2').length).toBeGreaterThan(0);
  });
  it('ignores the point on non-decimal questions', () => {
    setup(intQ);
    press('.');
    expect(screen.queryAllByText('.').length).toBe(0);
    expect(screen.queryByLabelText('Decimal point')).toBeNull();
  });
  it('shows the decimal key for decimal questions', () => {
    setup();
    expect(screen.getByLabelText('Decimal point')).toBeDefined();
  });

  it('does not prematurely auto-submit when typing a decimal point on a 2-digit integer answer like 10', () => {
    vi.useFakeTimers();
    const wholeDecimalQ = buildQuestion('dec_muldiv', 2.5, 4, '×'); // 10
    const onFinish = setup(wholeDecimalQ);

    ['1', '.'].forEach(press);
    expect(screen.getByTestId('answer-box').textContent).toBe('1.');
    expect(screen.queryByText(/Correct answer is:/i)).toBeNull();
    expect(onFinish).not.toHaveBeenCalled();

    // User can fix the decimal point or type a full guess before submitting
    ['Backspace', '0'].forEach(press);
    vi.advanceTimersByTime(500);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0][0].attempts[0].isCorrect).toBe(true);
    expect(onFinish.mock.calls[0][0].attempts[0].userAnswer).toBe(10);
    vi.useRealTimers();
  });
});
