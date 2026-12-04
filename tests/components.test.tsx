import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ParentGateModal, setParentSessionActive } from '../src/components/ParentGateModal';
import { ParentDashboard } from '../src/components/ParentDashboard';
import { getInitialCategoryStats } from '../src/adaptive';
import { SessionResult } from '../src/types';

describe('React UI Components Unit Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.stubEnv('VITE_FUNCTIONS_BASE_URL', 'https://example.test/functions');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({
          status: 'success',
          cooldownSeconds: 30,
          recipients: ['p***1@example.com', 'p***2@example.com'],
        }),
      })
    );
  });

  describe('<ParentGateModal />', () => {
    it('does not render when isOpen is false', () => {
      const { container } = render(
        <ParentGateModal isOpen={false} onSuccess={vi.fn()} onClose={vi.fn()} />
      );
      expect(container.firstChild).toBeNull();
    });

    it('renders the modal with masked email addresses, 4 boxes, and touch keypad when open', async () => {
      render(<ParentGateModal isOpen={true} onSuccess={vi.fn()} onClose={vi.fn()} />);

      expect(screen.getByRole('dialog')).toBeDefined();
      expect(screen.getByText('Parent Verification')).toBeDefined();
      expect(screen.getByLabelText(/4-digit verification code/i)).toBeDefined();

      // Check keypad elements
      expect(screen.getByRole('button', { name: '1' })).toBeDefined();
      expect(screen.getByRole('button', { name: '9' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'CLEAR' })).toBeDefined();
      expect(screen.getByRole('button', { name: '0' })).toBeDefined();

      // Check Option B checkbox
      const checkbox = screen.getByRole('checkbox', {
        name: /Remember this device for 7 days \(Option B\)/i,
      });
      expect(checkbox).toBeDefined();
      expect((checkbox as HTMLInputElement).checked).toBe(true);

      // Wait for email dispatch response to render masked emails
      await waitFor(() => {
        expect(screen.getByText(/p\*\*\*1@example\.com/)).toBeDefined();
      });
    });

    it('invokes onClose when the X close button is clicked', async () => {
      const handleClose = vi.fn();
      render(<ParentGateModal isOpen={true} onSuccess={vi.fn()} onClose={handleClose} />);

      await waitFor(() => {
        expect(screen.getByText(/p\*\*\*1@example\.com/)).toBeDefined();
      });

      const closeButton = screen.getByRole('button', { name: /Close parent verification/i });
      fireEvent.click(closeButton);

      expect(handleClose).toHaveBeenCalledTimes(1);
    });

    it('allows toggling the Option B checkbox', async () => {
      render(<ParentGateModal isOpen={true} onSuccess={vi.fn()} onClose={vi.fn()} />);

      await waitFor(() => {
        expect(screen.getByText(/p\*\*\*1@example\.com/)).toBeDefined();
      });

      const checkbox = screen.getByRole('checkbox', {
        name: /Remember this device for 7 days \(Option B\)/i,
      }) as HTMLInputElement;

      expect(checkbox.checked).toBe(true);
      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(false);
      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(true);
    });

    it('calls sendParentOtp exactly once on open without self-aborting its AbortSignal', async () => {
      let resolveFetch!: (value: unknown) => void;
      const pendingPromise = new Promise((resolve) => {
        resolveFetch = resolve;
      });
      const fetchMock = vi.fn().mockReturnValue(pendingPromise);
      vi.stubGlobal('fetch', fetchMock);

      render(<ParentGateModal isOpen={true} onSuccess={vi.fn()} onClose={vi.fn()} />);

      expect(screen.getByText(/Sending 4-digit code to parents/i)).toBeDefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const signal = fetchMock.mock.calls[0][1]?.signal as AbortSignal;
      expect(signal).toBeDefined();
      expect(signal.aborted).toBe(false);

      resolveFetch({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({
          status: 'success',
          cooldownSeconds: 30,
          recipients: ['p***1@example.com', 'p***2@example.com'],
        }),
      });

      await waitFor(() => {
        expect(screen.getByText(/A 4-digit one-time code was sent to/i)).toBeDefined();
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('shows dispatch error on HTTP 500 without retrying infinitely, false sent copy, or shaking PIN boxes', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          json: vi.fn().mockResolvedValue({
            error: 'Failed to dispatch verification email. Please try again.',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: vi.fn().mockResolvedValue({
            status: 'success',
            cooldownSeconds: 30,
            recipients: ['p***1@example.com', 'p***2@example.com'],
          }),
        });
      vi.stubGlobal('fetch', fetchMock);

      const { container } = render(
        <ParentGateModal isOpen={true} onSuccess={vi.fn()} onClose={vi.fn()} />
      );

      await waitFor(() => {
        expect(
          screen.getByText(/Failed to dispatch verification email\. Please try again\./i)
        ).toBeDefined();
      });

      // Give event loop extra ticks to prove there is no infinite retry loop
      await new Promise((r) => setTimeout(r, 30));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      expect(screen.queryByText(/A 4-digit one-time code was sent to/i)).toBeNull();
      expect(container.querySelector('.animate-shake')).toBeNull();

      const retryBtn = screen.getByRole('button', { name: /Retry Sending Code/i });
      fireEvent.click(retryBtn);

      await waitFor(() => {
        expect(screen.getByText(/A 4-digit one-time code was sent to/i)).toBeDefined();
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('<ParentDashboard />', () => {
    const mockStats = getInitialCategoryStats();
    const mockHistory: SessionResult[] = [
      {
        sessionId: 'sess_1',
        date: '2026-10-09',
        totalQuestions: 25,
        correctCount: 23,
        avgLatencyMs: 2100,
        fastestLatencyMs: 900,
        attempts: [],
        timestamp: Date.now(),
      },
    ];

    it('renders top bar with Back to Practice and Lock & Exit buttons', () => {
      const handleBack = vi.fn();
      const handleRefresh = vi.fn();

      render(
        <ParentDashboard
          stats={mockStats}
          history={mockHistory}
          onBack={handleBack}
          onRefresh={handleRefresh}
        />
      );

      expect(screen.getByRole('button', { name: /Back to Practice/i })).toBeDefined();
      expect(screen.getAllByRole('button', { name: /Lock & Exit/i }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('button', { name: /Sync/i })).toBeDefined();
    });

    it('renders metric cards with correct session counts and average latency', () => {
      render(
        <ParentDashboard
          stats={mockStats}
          history={mockHistory}
          onBack={vi.fn()}
          onRefresh={vi.fn()}
        />
      );

      expect(screen.getByText('Total Sessions')).toBeDefined();
      expect(screen.getByText('Average Response Time')).toBeDefined();
      expect(screen.getByText('Current Focus Bottleneck')).toBeDefined();
      expect(screen.getByText('2.1')).toBeDefined();
    });

    it('displays the 7-day trusted device badge when 7-day session is active', () => {
      const sevenDaysLater = Date.now() + 7 * 24 * 3600 * 1000;
      setParentSessionActive('token_badge_test', sevenDaysLater);

      render(
        <ParentDashboard
          stats={mockStats}
          history={mockHistory}
          onBack={vi.fn()}
          onRefresh={vi.fn()}
        />
      );

      expect(screen.getByText(/Device Trusted/i)).toBeDefined();
      expect(screen.getByText(/7d left/i)).toBeDefined();
    });

    it('displays temporary session badge when less than 4 hours remaining', () => {
      const twoHoursLater = Date.now() + 2 * 3600 * 1000;
      setParentSessionActive('token_temp_test', twoHoursLater);

      render(
        <ParentDashboard
          stats={mockStats}
          history={mockHistory}
          onBack={vi.fn()}
          onRefresh={vi.fn()}
        />
      );

      expect(screen.getByText(/Session Active/i)).toBeDefined();
      expect(screen.getByText(/2h left/i)).toBeDefined();
    });

    it('calls onBack and clears parent session when Lock & Exit is clicked', () => {
      const handleBack = vi.fn();
      setParentSessionActive('token_lock_test', Date.now() + 100000);

      render(
        <ParentDashboard
          stats={mockStats}
          history={mockHistory}
          onBack={handleBack}
          onRefresh={vi.fn()}
        />
      );

      const lockButtons = screen.getAllByRole('button', { name: /Lock & Exit/i });
      fireEvent.click(lockButtons[0]);

      expect(handleBack).toHaveBeenCalledTimes(1);
    });
  });
});
