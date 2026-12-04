import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Numpad } from '../src/components/Numpad';
import { SessionSummary } from '../src/components/SessionSummary';
import { SessionResult, AttemptLog } from '../src/types';
import { getInitialCategoryStats } from '../src/adaptive';
import { buildQuestion } from '../src/curriculum';

describe('Student Practice Experience & Keypad', () => {
  describe('<Numpad />', () => {
    it('calls onDigit with the clicked digit value', () => {
      const handleDigit = vi.fn();
      render(
        <Numpad
          onDigit={handleDigit}
          onBackspace={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const button7 = screen.getByRole('button', { name: '7' });
      fireEvent.click(button7);
      expect(handleDigit).toHaveBeenCalledWith('7');

      const button3 = screen.getByRole('button', { name: '3' });
      fireEvent.click(button3);
      expect(handleDigit).toHaveBeenCalledWith('3');
    });

    it('calls onBackspace when Delete button is clicked', () => {
      const handleBackspace = vi.fn();
      render(
        <Numpad
          onDigit={vi.fn()}
          onBackspace={handleBackspace}
          onSubmit={vi.fn()}
        />
      );

      const clearBtn = screen.getByRole('button', { name: /Delete/i });
      fireEvent.click(clearBtn);
      expect(handleBackspace).toHaveBeenCalledTimes(1);
    });

    it('calls onSubmit when Submit button is clicked', () => {
      const handleSubmit = vi.fn();
      render(
        <Numpad
          onDigit={vi.fn()}
          onBackspace={vi.fn()}
          onSubmit={handleSubmit}
        />
      );

      const okBtn = screen.getByRole('button', { name: /Submit/i });
      fireEvent.click(okBtn);
      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    it('suppresses callbacks when disabled', () => {
      const handleDigit = vi.fn();
      render(
        <Numpad
          onDigit={handleDigit}
          onBackspace={vi.fn()}
          onSubmit={vi.fn()}
          disabled={true}
        />
      );

      const btn5 = screen.getByRole('button', { name: '5' });
      fireEvent.click(btn5);
      expect(handleDigit).not.toHaveBeenCalled();
    });

    it('guarantees exactly single-fire execution even when touch and mouse events occur together on mobile', () => {
      const handleDigit = vi.fn();
      render(
        <Numpad
          onDigit={handleDigit}
          onBackspace={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const button5 = screen.getByRole('button', { name: '5' });
      // Mobile tap sequence: touchstart -> touchend -> mousedown -> mouseup -> click
      fireEvent.touchStart(button5);
      fireEvent.touchEnd(button5);
      fireEvent.mouseDown(button5);
      fireEvent.mouseUp(button5);
      fireEvent.click(button5);

      // Must be called exactly ONCE, never multiple times!
      expect(handleDigit).toHaveBeenCalledTimes(1);
      expect(handleDigit).toHaveBeenCalledWith('5');
    });
  });

  describe('<SessionSummary />', () => {
    const baseResult: SessionResult = {
      sessionId: 'sess_summary_1',
      dateStr: '2026-10-09',
      totalQuestions: 25,
      correctCount: 24,
      accuracy: 96,
      avgLatencyMs: 1900,
      fastestLatencyMs: 750,
      attempts: [],
      slowQuestions: [],
      categoryStats: getInitialCategoryStats(),
      timestamp: Date.now(),
    };

    it('awards Lightning Math Master badge for fast speed and high accuracy', () => {
      render(
        <SessionSummary
          result={baseResult}
          onRestart={vi.fn()}
          onViewDashboard={vi.fn()}
        />
      );

      expect(screen.getByText(/Lightning Math Master/i)).toBeDefined();
      expect(screen.getByText('96%')).toBeDefined();
      expect(screen.getByText('1.9')).toBeDefined();
    });

    it('awards Solid Speedster badge for moderate speed and good accuracy', () => {
      const solidResult: SessionResult = {
        ...baseResult,
        accuracy: 88,
        avgLatencyMs: 3100,
      };

      render(
        <SessionSummary
          result={solidResult}
          onRestart={vi.fn()}
          onViewDashboard={vi.fn()}
        />
      );

      expect(screen.getByText(/Solid Speedster/i)).toBeDefined();
    });

    it('awards Rising Star badge when speed or accuracy needs improvement', () => {
      const risingResult: SessionResult = {
        ...baseResult,
        accuracy: 72,
        avgLatencyMs: 4500,
      };

      render(
        <SessionSummary
          result={risingResult}
          onRestart={vi.fn()}
          onViewDashboard={vi.fn()}
        />
      );

      expect(screen.getByText(/Rising Star/i)).toBeDefined();
    });

    it('calibrates Lightning Math Master threshold dynamically for Grade 5 multi-digit and decimal items', () => {
      const q1 = buildQuestion('dec_addsub', 3.6, 2.7, '+');
      const q2 = buildQuestion('dec_muldiv', 1.2, 0.4, '÷');
      const makeAttempt = (q: ReturnType<typeof buildQuestion>, latencyMs: number): AttemptLog => ({
        questionId: q.id,
        category: q.category,
        prompt: q.prompt,
        operand1: q.operand1,
        operand2: q.operand2,
        operator: q.operator,
        correctAnswer: q.correctAnswer,
        userAnswer: q.correctAnswer,
        isCorrect: true,
        latencyMs,
        firstKeyLatencyMs: latencyMs - 500,
        timestamp: Date.now(),
      });

      const grade5Result: SessionResult = {
        ...baseResult,
        accuracy: 96,
        avgLatencyMs: 5500,
        attempts: [makeAttempt(q1, 5500), makeAttempt(q2, 5500)],
      };

      render(
        <SessionSummary
          result={grade5Result}
          onRestart={vi.fn()}
          onViewDashboard={vi.fn()}
        />
      );

      expect(screen.getByText(/Lightning Math Master/i)).toBeDefined();
    });

    it('calls onRestart when Another Round is clicked', () => {
      const handleRestart = vi.fn();
      render(
        <SessionSummary
          result={baseResult}
          onRestart={handleRestart}
          onViewDashboard={vi.fn()}
        />
      );

      const restartBtn = screen.getByRole('button', { name: /Another Round/i });
      fireEvent.click(restartBtn);
      expect(handleRestart).toHaveBeenCalledTimes(1);
    });

    it('calls onViewDashboard when Parent Analytics is clicked', () => {
      const handleViewDashboard = vi.fn();
      render(
        <SessionSummary
          result={baseResult}
          onRestart={vi.fn()}
          onViewDashboard={handleViewDashboard}
        />
      );

      const reviewBtn = screen.getByRole('button', { name: /Parent Analytics/i });
      fireEvent.click(reviewBtn);
      expect(handleViewDashboard).toHaveBeenCalledTimes(1);
    });
  });
});
