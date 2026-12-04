import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getOrCreateDeviceId,
  isParentSessionActive,
  setParentSessionActive,
  clearParentSession,
  getParentSessionExpiresAt,
  DEVICE_ID_KEY,
  PARENT_DEVICE_AUTH_KEY,
} from '../src/components/ParentGateModal';

describe('Parent Gate & Option B Device Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  describe('getOrCreateDeviceId()', () => {
    it('creates a new deviceId starting with dev_ when none exists', () => {
      const id = getOrCreateDeviceId();
      expect(id).toMatch(/^dev_[a-z0-9]+_[a-z0-9]+$/);
      expect(localStorage.getItem(DEVICE_ID_KEY)).toBe(id);
    });

    it('returns the same existing deviceId on subsequent calls', () => {
      const firstId = getOrCreateDeviceId();
      const secondId = getOrCreateDeviceId();
      expect(secondId).toBe(firstId);
    });
  });

  describe('isParentSessionActive()', () => {
    it('returns false when no session is stored', () => {
      expect(isParentSessionActive()).toBe(false);
    });

    it('returns true when a valid session token within expiry exists for current device', () => {
      const now = Date.now();
      const sevenDaysLater = now + 7 * 24 * 3600 * 1000;
      setParentSessionActive('parent_sess_valid_token_123', sevenDaysLater);

      expect(isParentSessionActive()).toBe(true);
    });

    it('returns false and removes the session when the token has expired', () => {
      const pastTime = Date.now() - 1000; // 1 second in the past
      setParentSessionActive('parent_sess_expired_token', pastTime);

      expect(isParentSessionActive()).toBe(false);
      // Confirms expired token was wiped
      expect(localStorage.getItem(PARENT_DEVICE_AUTH_KEY)).toBeNull();
    });

    it('returns false and cleans up when storage is corrupted with invalid JSON', () => {
      localStorage.setItem(PARENT_DEVICE_AUTH_KEY, '{"invalid_json": broken');
      expect(isParentSessionActive()).toBe(false);
      expect(localStorage.getItem(PARENT_DEVICE_AUTH_KEY)).toBeNull();
    });

    it('returns false if the deviceId in storage does not match current device (device spoofing guard)', () => {
      const sevenDaysLater = Date.now() + 7 * 24 * 3600 * 1000;
      localStorage.setItem(
        PARENT_DEVICE_AUTH_KEY,
        JSON.stringify({
          token: 'parent_sess_impostor',
          expiresAt: sevenDaysLater,
          deviceId: 'dev_different_stolen_id',
        })
      );

      expect(isParentSessionActive()).toBe(false);
      expect(localStorage.getItem(PARENT_DEVICE_AUTH_KEY)).toBeNull();
    });
  });

  describe('setParentSessionActive()', () => {
    it('stores token, expiresAt, and current deviceId in localStorage', () => {
      const expiresAt = Date.now() + 3600 * 1000;
      setParentSessionActive('parent_sess_abc', expiresAt);

      const raw = localStorage.getItem(PARENT_DEVICE_AUTH_KEY);
      expect(raw).not.toBeNull();
      const data = JSON.parse(raw!);
      expect(data.token).toBe('parent_sess_abc');
      expect(data.expiresAt).toBe(expiresAt);
      expect(data.deviceId).toBe(getOrCreateDeviceId());
    });
  });

  describe('clearParentSession()', () => {
    it('immediately and completely removes the parent session from storage', () => {
      setParentSessionActive('parent_sess_to_clear', Date.now() + 100000);
      sessionStorage.setItem('math_stride_parent_session_active_v1', 'legacy');

      clearParentSession();

      expect(localStorage.getItem(PARENT_DEVICE_AUTH_KEY)).toBeNull();
      expect(sessionStorage.getItem('math_stride_parent_session_active_v1')).toBeNull();
      expect(isParentSessionActive()).toBe(false);
    });
  });

  describe('getParentSessionExpiresAt()', () => {
    it('returns the expiresAt number if valid session exists', () => {
      const expiresAt = 1800000000000;
      setParentSessionActive('token_xyz', expiresAt);

      expect(getParentSessionExpiresAt()).toBe(expiresAt);
    });

    it('returns null if no session exists or data is corrupt', () => {
      expect(getParentSessionExpiresAt()).toBeNull();

      localStorage.setItem(PARENT_DEVICE_AUTH_KEY, 'not_json');
      expect(getParentSessionExpiresAt()).toBeNull();
    });
  });
});
