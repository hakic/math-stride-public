import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { PracticeSession } from '../src/components/PracticeSession';
import { getInitialCategoryStats } from '../src/adaptive';
import { Question } from '../src/types';
import { sounds } from '../src/sound';

describe('<PracticeSession /> Interactive Component Unit Tests', () => {
  const mockStats = getInitialCategoryStats();

  const mockQuestions: Question[] = [
    {
      id: 'q1',
      category: 'mult_facts',
      prompt: '7 × 8',
      operand1: 7,
      operand2: 8,
      operator: '×',
      correctAnswer: 56,
      hint: '💡 Strategy: 7 × 8 = (5 × 8) + (2 × 8) = 56',
      targetLatencyMs: 2000,
    },
    {
      id: 'q2',
      category: 'div_facts',
      prompt: '36 ÷ 6',
      operand1: 36,
      operand2: 6,
      operator: '÷',
      correctAnswer: 6,
      hint: '💡 Think inverse: What times 6 equals 36?',
      targetLatencyMs: 2200,
    },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(sounds, 'playKeyClick').mockImplementation(() => {});
    vi.spyOn(sounds, 'playCorrect').mockImplementation(() => {});
    vi.spyOn(sounds, 'playIncorrect').mockImplementation(() => {});
    vi.spyOn(sounds, 'playCombo').mockImplementation(() => {});
    vi.spyOn(sounds, 'playFinish').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders the first question prompt, progress indicator, and category badge', () => {
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={vi.fn()}
      />
    );

    expect(screen.getByText('7 × 8 = ?')).toBeDefined();
    expect(screen.getByText('Multiplication Facts (1-12)')).toBeDefined();
    expect(screen.getByText(/Question 1 of 2/i)).toBeDefined();
  });

  it('allows digit entry via numpad and displays the entered digit', () => {
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={vi.fn()}
      />
    );

    const btn5 = screen.getByRole('button', { name: '5' });
    fireEvent.click(btn5);

    expect(screen.getByTestId('answer-box').textContent).toBe('5');
  });

  it('allows backspace to remove the entered digit', () => {
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={vi.fn()}
      />
    );

    const btn5 = screen.getByRole('button', { name: '5' });
    fireEvent.click(btn5);
    expect(screen.getByTestId('answer-box').textContent).toBe('5');

    const deleteBtn = screen.getByRole('button', { name: /Delete/i });
    fireEvent.click(deleteBtn);

    // After deleting, the placeholder cursor | is shown
    expect(screen.getByTestId('answer-box').textContent).toBe('|');
  });

  it('auto-advances and marks correct when answer reaches expected digit length', async () => {
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={vi.fn()}
      />
    );

    const btn5 = screen.getByRole('button', { name: '5' });
    const btn6 = screen.getByRole('button', { name: '6' });

    fireEvent.click(btn5);
    fireEvent.click(btn6);

    // 56 matches length 2 of correct answer 56!
    expect(screen.getByText('Lightning fast! ⚡️')).toBeDefined();
    expect(sounds.playCorrect).toHaveBeenCalled();

    // Fast-forward past the 350ms transition
    act(() => {
      vi.advanceTimersByTime(400);
    });

    // Now question 2 should be active: 36 ÷ 6 = ?
    expect(screen.getByText('36 ÷ 6 = ?')).toBeDefined();
    expect(screen.getByText(/Question 2 of 2/i)).toBeDefined();
  });

  it('shows strategy hint and resets streak when an incorrect answer is entered', async () => {
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={vi.fn()}
      />
    );

    const btn5 = screen.getByRole('button', { name: '5' });
    const btn0 = screen.getByRole('button', { name: '0' });

    // Enter wrong answer 50 instead of 56
    fireEvent.click(btn5);
    fireEvent.click(btn0);

    expect(sounds.playIncorrect).toHaveBeenCalled();
    expect(screen.getByText(/Correct answer is:/i)).toBeDefined();
    expect(screen.getByText('56')).toBeDefined();
    expect(screen.getByText(/💡 Strategy: 7 × 8/i)).toBeDefined();

    // Advance past the 2400ms hint absorption delay
    act(() => {
      vi.advanceTimersByTime(2500);
    });

    // Advances to question 2
    expect(screen.getByText('36 ÷ 6 = ?')).toBeDefined();
  });

  it('calls onQuit when Quit button is clicked', () => {
    const handleQuit = vi.fn();
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={handleQuit}
      />
    );

    const quitBtn = screen.getByRole('button', { name: /Quit/i });
    fireEvent.click(quitBtn);
    expect(handleQuit).toHaveBeenCalledTimes(1);
  });

  it('completes the session and invokes onFinish with aggregated metrics after final question', () => {
    const handleFinish = vi.fn();
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={handleFinish}
        onQuit={vi.fn()}
      />
    );

    // Q1: 7 × 8 = 56
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '6' }));
    act(() => {
      vi.advanceTimersByTime(400);
    });

    // Q2: 36 ÷ 6 = 6
    fireEvent.click(screen.getByRole('button', { name: '6' }));
    act(() => {
      vi.advanceTimersByTime(400);
    });

    expect(sounds.playFinish).toHaveBeenCalled();
    expect(handleFinish).toHaveBeenCalledTimes(1);

    const result = handleFinish.mock.calls[0][0];
    expect(result.totalQuestions).toBe(2);
    expect(result.correctCount).toBe(2);
    expect(result.accuracy).toBe(100);
    expect(result.categoryStats.mult_facts).toBeDefined();
    expect(result.categoryStats.div_facts).toBeDefined();
  });

  it('handles keyboard typing via global window keydown events', () => {
    render(
      <PracticeSession
        questions={mockQuestions}
        stats={mockStats}
        onFinish={vi.fn()}
        onQuit={vi.fn()}
      />
    );

    fireEvent.keyDown(window, { key: '5' });
    expect(screen.getByTestId('answer-box').textContent).toBe('5');

    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(screen.getByTestId('answer-box').textContent).toBe('|');
  });

  it('cancels the wrong-answer hint delay timer when Quit is clicked so onFinish never fires', () => {
    const handleFinish = vi.fn();
    const handleQuit = vi.fn();
    render(
      <PracticeSession
        questions={[mockQuestions[0]]}
        stats={mockStats}
        onFinish={handleFinish}
        onQuit={handleQuit}
      />
    );

    // Enter wrong answer 50 on single question (triggers 2400ms hint timer)
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    expect(screen.getByText(/Correct answer is:/i)).toBeDefined();

    // Quit before the 2400ms timer expires
    fireEvent.click(screen.getByRole('button', { name: /Quit/i }));
    expect(handleQuit).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(handleFinish).not.toHaveBeenCalled();
  });
});
