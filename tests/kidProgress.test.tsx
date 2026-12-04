import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { KidProgress } from '../src/components/KidProgress';
import { getInitialCategoryStats } from '../src/adaptive';
import { SessionResult, CategoryStat } from '../src/types';
import { CATEGORIES } from '../src/curriculum';

describe('<KidProgress /> Unit Tests', () => {
  const defaultStats = getInitialCategoryStats();

  const sampleHistory: SessionResult[] = [
    {
      sessionId: 'sess_1',
      date: 'Oct 8',
      totalQuestions: 25,
      correctCount: 24,
      avgLatencyMs: 1950,
      fastestLatencyMs: 820,
      attempts: [],
      timestamp: Date.now(),
    },
    {
      sessionId: 'sess_2',
      date: 'Oct 9',
      totalQuestions: 25,
      correctCount: 25,
      avgLatencyMs: 1800,
      fastestLatencyMs: 740,
      attempts: [],
      timestamp: Date.now(),
    },
  ];

  it('renders the header and achievement title', () => {
    render(<KidProgress history={sampleHistory} stats={defaultStats} onBack={vi.fn()} />);

    expect(screen.getByText('Back to Practice')).toBeDefined();
    expect(screen.getByText('My Achievements')).toBeDefined();
    expect(screen.getByText('Math Speed Champion! ⚡️')).toBeDefined();
  });

  it('calculates total questions crushed and personal best reflex correctly', () => {
    render(<KidProgress history={sampleHistory} stats={defaultStats} onBack={vi.fn()} />);

    // 25 + 25 = 50 total questions
    expect(screen.getByText('50')).toBeDefined();
    expect(screen.getByText('Problems Crushed')).toBeDefined();

    // Fastest reflex is min(820, 740) = 740ms => 0.7s
    expect(screen.getByText('0.7s')).toBeDefined();
    expect(screen.getByText('Fastest Reflex')).toBeDefined();
  });

  it('handles empty session history gracefully without NaN or errors', () => {
    render(<KidProgress history={[]} stats={defaultStats} onBack={vi.fn()} />);

    expect(screen.getByText('0')).toBeDefined();
    expect(screen.getByText('-s')).toBeDefined();
    expect(screen.getByText('0 / 10')).toBeDefined();
  });

  it('ignores 0ms fastestLatencyMs placeholders from synced sessions when computing personal best', () => {
    const mixedHistory: SessionResult[] = [
      { ...sampleHistory[0], sessionId: 'sess_zero', fastestLatencyMs: 0 },
      { ...sampleHistory[0], sessionId: 'sess_valid', fastestLatencyMs: 820 },
    ];
    render(<KidProgress history={mixedHistory} stats={defaultStats} onBack={vi.fn()} />);

    expect(screen.getByText('0.8s')).toBeDefined();
  });

  it('identifies mastered skills when attemptsCount >= 10 and avgLatencyMs <= targetLatency * 1.1', () => {
    const masteredStats: Record<string, CategoryStat> = {
      ...defaultStats,
      mult_facts: {
        category: 'mult_facts',
        attemptsCount: 15,
        correctCount: 15,
        totalLatencyMs: 15 * 1800,
        avgLatencyMs: 1800, // target is 2200ms -> 1800 <= 2200 * 1.1 (2420) => Mastered!
        recentErrors: 0,
      },
      add_2digit: {
        category: 'add_2digit',
        attemptsCount: 5, // Not enough attempts (< 10)
        avgLatencyMs: 2000,
        correctCount: 5,
        totalLatencyMs: 10000,
        recentErrors: 0,
      },
    };

    render(<KidProgress history={sampleHistory} stats={masteredStats as any} onBack={vi.fn()} />);

    expect(screen.getByText('1 / 10')).toBeDefined();
    expect(screen.getByText('Speed Star!')).toBeDefined();
    expect(screen.getAllByText('In Training').length).toBe(9);
  });

  it('renders all 10 CCSS-M math skill categories in the badge grid', () => {
    render(<KidProgress history={sampleHistory} stats={defaultStats} onBack={vi.fn()} />);

    for (const cat of Object.values(CATEGORIES)) {
      expect(screen.getByText(cat.name)).toBeDefined();
      expect(screen.getByText(cat.badge)).toBeDefined();
    }
  });

  it('triggers onBack callback when Back to Practice button is clicked', () => {
    const handleBack = vi.fn();
    render(<KidProgress history={sampleHistory} stats={defaultStats} onBack={handleBack} />);

    const backButton = screen.getByRole('button', { name: /Back to Practice/i });
    fireEvent.click(backButton);

    expect(handleBack).toHaveBeenCalledTimes(1);
  });
});
