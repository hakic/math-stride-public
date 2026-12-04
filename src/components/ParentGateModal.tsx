import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Lock, X, ShieldCheck, RefreshCw, Smartphone, Delete } from 'lucide-react';
import { sounds } from '../sound';
import { getFunctionsBaseUrl } from '../config';

export const DEVICE_ID_KEY = 'math_stride_device_id_v1';
export const PARENT_DEVICE_AUTH_KEY = 'math_stride_parent_auth_device_v1';

export function getOrCreateDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = 'dev_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now().toString(36);
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'default_device';
  }
}

export function isParentSessionActive(): boolean {
  try {
    const raw = localStorage.getItem(PARENT_DEVICE_AUTH_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    const deviceId = getOrCreateDeviceId();

    if (
      data &&
      typeof data.token === 'string' &&
      typeof data.expiresAt === 'number' &&
      data.deviceId === deviceId &&
      Date.now() < data.expiresAt
    ) {
      return true;
    }
    // Expired or invalid device
    localStorage.removeItem(PARENT_DEVICE_AUTH_KEY);
    return false;
  } catch {
    try {
      localStorage.removeItem(PARENT_DEVICE_AUTH_KEY);
    } catch {
      // ignore
    }
    return false;
  }
}

export function setParentSessionActive(token: string, expiresAt: number) {
  try {
    const deviceId = getOrCreateDeviceId();
    localStorage.setItem(
      PARENT_DEVICE_AUTH_KEY,
      JSON.stringify({ token, expiresAt, deviceId })
    );
  } catch (e) {
    console.error('Failed to store parent session:', e);
  }
}

export function clearParentSession() {
  try {
    localStorage.removeItem(PARENT_DEVICE_AUTH_KEY);
    sessionStorage.removeItem('math_stride_parent_session_active_v1');
  } catch {
    // ignore
  }
}

export function getParentSessionExpiresAt(): number | null {
  try {
    const raw = localStorage.getItem(PARENT_DEVICE_AUTH_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return typeof data?.expiresAt === 'number' ? data.expiresAt : null;
  } catch {
    return null;
  }
}

interface ParentGateModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onClose: () => void;
}

export const ParentGateModal: React.FC<ParentGateModalProps> = ({
  isOpen,
  onSuccess,
  onClose,
}) => {
  const [code, setCode] = useState('');
  const [sendError, setSendError] = useState('');
  const [pinError, setPinError] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [maskedRecipients, setMaskedRecipients] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [rememberDevice, setRememberDevice] = useState(true);

  const cooldownExpiresAtRef = useRef<number>(0);
  const isSendingRef = useRef(false);
  const isVerifyingRef = useRef(false);
  const isMountedRef = useRef(false);
  const sendAbortControllerRef = useRef<AbortController | null>(null);
  const verifyAbortControllerRef = useRef<AbortController | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Check if current client has a fine pointer (physical mouse/trackpad, desktop)
  const isDesktopKeyboard =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: fine)').matches &&
    !('ontouchstart' in window);

  // Request OTP function with synchronous ref guard so identity stays stable across renders
  const requestOtp = useCallback(async (force = false) => {
    if (isSendingRef.current) return;
    const now = Date.now();
    if (!force && now < cooldownExpiresAtRef.current) {
      setCooldown(Math.ceil((cooldownExpiresAtRef.current - now) / 1000));
      setOtpSent(true);
      return;
    }

    const functionsBaseUrl = getFunctionsBaseUrl();
    if (!functionsBaseUrl) {
      setSendError('Cloud OTP is not configured. Set VITE_FIREBASE_PROJECT_ID in .env.local.');
      return;
    }

    isSendingRef.current = true;
    setIsSending(true);
    setSendError('');
    const deviceId = getOrCreateDeviceId();

    try {
      sendAbortControllerRef.current?.abort();
      sendAbortControllerRef.current = new AbortController();

      const res = await fetch(
        `${functionsBaseUrl}/sendParentOtp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId }),
          signal: sendAbortControllerRef.current.signal,
        }
      );

      let data: {
        status?: string;
        message?: string;
        error?: string;
        cooldownSeconds?: number;
        recipients?: string[];
      } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!isMountedRef.current) return;

      const isHttpOk =
        res.ok !== false && (typeof res.status !== 'number' || res.status < 400);

      if (isHttpOk && (data.status === 'success' || data.status === 'cooldown')) {
        const secs = data.cooldownSeconds || 30;
        cooldownExpiresAtRef.current = Date.now() + secs * 1000;
        setCooldown(secs);
        if (Array.isArray(data.recipients) && data.recipients.length > 0) {
          setMaskedRecipients(data.recipients);
        }
        setOtpSent(true);
        setSendError('');
      } else {
        setSendError(
          data.message || data.error || 'Failed to dispatch verification email. Please try again.'
        );
      }
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name !== 'AbortError' && isMountedRef.current) {
        setSendError('Network error while requesting code. Please try again.');
      }
    } finally {
      isSendingRef.current = false;
      if (isMountedRef.current) setIsSending(false);
    }
  }, []);

  // Modal open/close lifecycle (auto-dispatch runs at most once per open)
  useEffect(() => {
    isMountedRef.current = isOpen;

    if (isOpen) {
      setCode('');
      setSendError('');
      setPinError('');
      setIsVerifying(false);
      isVerifyingRef.current = false;

      const remainingCooldown = Math.max(
        0,
        Math.ceil((cooldownExpiresAtRef.current - Date.now()) / 1000)
      );
      if (remainingCooldown > 0) {
        setCooldown(remainingCooldown);
        setOtpSent(true);
      } else {
        setOtpSent(false);
        void requestOtp(false);
      }

      // Zero-click focus on desktop without triggering virtual keyboard on iPad
      if (isDesktopKeyboard) {
        if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
        focusTimerRef.current = setTimeout(() => inputRef.current?.focus(), 80);
      }
    } else {
      sendAbortControllerRef.current?.abort();
      verifyAbortControllerRef.current?.abort();
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      isSendingRef.current = false;
      isVerifyingRef.current = false;
    }

    return () => {
      isMountedRef.current = false;
      sendAbortControllerRef.current?.abort();
      verifyAbortControllerRef.current?.abort();
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      isSendingRef.current = false;
      isVerifyingRef.current = false;
    };
  }, [isOpen, requestOtp]);

  // Timestamp-based Cooldown Countdown Timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((cooldownExpiresAtRef.current - Date.now()) / 1000)
      );
      setCooldown(remaining);
      if (remaining <= 0) clearInterval(interval);
    }, 500);

    return () => clearInterval(interval);
  }, [cooldown]);

  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const verifyOtp = async (inputCode: string) => {
    if (isVerifyingRef.current || inputCode.length !== 4) return;
    const functionsBaseUrl = getFunctionsBaseUrl();
    if (!functionsBaseUrl) {
      setPinError('Cloud verification is not configured. Set VITE_FIREBASE_PROJECT_ID in .env.local.');
      return;
    }
    isVerifyingRef.current = true;
    setIsVerifying(true);
    setPinError('');
    const deviceId = getOrCreateDeviceId();

    try {
      verifyAbortControllerRef.current?.abort();
      verifyAbortControllerRef.current = new AbortController();

      const res = await fetch(
        `${functionsBaseUrl}/verifyParentOtp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: inputCode, deviceId }),
          signal: verifyAbortControllerRef.current.signal,
        }
      );

      let data: {
        status?: string;
        message?: string;
        error?: string;
        token?: string;
        expiresAt?: number;
      } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!isMountedRef.current) return;

      const isHttpOk =
        res.ok !== false && (typeof res.status !== 'number' || res.status < 400);

      if (isHttpOk && data.status === 'success' && data.token) {
        sounds.playCorrect();
        const expiresAt = rememberDevice
          ? (data.expiresAt ?? Date.now() + 7 * 24 * 60 * 60 * 1000)
          : Date.now() + 2 * 60 * 60 * 1000;
        setParentSessionActive(data.token, expiresAt);
        onSuccess();
      } else {
        sounds.playIncorrect();
        setPinError(
          data.message || data.error || 'Incorrect verification code. Please check your inbox.'
        );
        if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
        clearTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setCode('');
            if (isDesktopKeyboard) inputRef.current?.focus();
          }
        }, 800);
      }
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name !== 'AbortError' && isMountedRef.current) {
        sounds.playIncorrect();
        setPinError('Verification failed. Please check network connection.');
        if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
        clearTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setCode('');
            if (isDesktopKeyboard) inputRef.current?.focus();
          }
        }, 800);
      }
    } finally {
      isVerifyingRef.current = false;
      if (isMountedRef.current) {
        setIsVerifying(false);
      }
    }
  };

  const handleDigit = (digit: string) => {
    if (code.length >= 4 || isVerifyingRef.current) return;
    sounds.playKeyClick();
    const nextCode = code + digit;
    setCode(nextCode);
    setPinError('');
    if (nextCode.length === 4) {
      void verifyOtp(nextCode);
    }
  };

  const handleBackspace = () => {
    if (code.length === 0 || isVerifyingRef.current) return;
    sounds.playKeyClick();
    setCode((prev) => prev.slice(0, -1));
    setPinError('');
  };

  const handlePaste = (pastedText: string) => {
    const cleaned = pastedText.replace(/\D/g, '').slice(0, 4);
    if (!cleaned) return;
    sounds.playKeyClick();
    setCode(cleaned);
    setPinError('');
    if (cleaned.length === 4) {
      void verifyOtp(cleaned);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
      onClick={() => {
        if (isDesktopKeyboard) inputRef.current?.focus();
      }}
    >
      <div
        className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 text-center animate-scale-up relative"
        onClick={(e) => e.stopPropagation()}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text');
          handlePaste(text);
        }}
      >
        {/* Hidden proxy input for desktop keyboard typing & iPad Mail OTP autofill */}
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          autoComplete="one-time-code"
          disabled={isVerifying}
          value={code}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, '').slice(0, 4);
            setCode(val);
            setPinError('');
            if (val.length > code.length) sounds.playKeyClick();
            if (val.length === 4 && !isVerifyingRef.current) void verifyOtp(val);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && code.length > 0) sounds.playKeyClick();
          }}
          className="sr-only"
          aria-label="4-digit verification code"
        />

        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close parent verification"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-3">
          <ShieldCheck className="w-7 h-7" />
        </div>

        <h3 id="parent-gate-title" className="text-xl font-bold text-slate-800">
          Parent Verification
        </h3>

        <div className="text-xs text-slate-500 mt-1 mb-4 leading-relaxed min-h-[60px] flex flex-col items-center justify-center">
          {isSending ? (
            <span className="flex items-center justify-center gap-1.5 text-blue-600 font-semibold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Sending 4-digit code to parents...
            </span>
          ) : sendError && !otpSent ? (
            <div role="alert" className="text-rose-600 font-semibold px-2">
              {sendError}
            </div>
          ) : (
            <div>
              A 4-digit one-time code was sent to:
              <div className="font-semibold text-slate-700 mt-0.5">
                {maskedRecipients.length > 0
                  ? maskedRecipients.join(' & ')
                  : 'your configured parent email(s)'}
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">Valid for 10 minutes</span>
            </div>
          )}
        </div>

        {/* 4 PIN Boxes */}
        <div
          className="flex justify-center gap-2.5 mb-2 cursor-pointer select-none"
          onClick={() => {
            if (isDesktopKeyboard) inputRef.current?.focus();
          }}
        >
          {[0, 1, 2, 3].map((index) => {
            const digit = code[index] || '';
            const isFilled = digit.length > 0;
            const isCurrent = code.length === index;
            return (
              <div
                key={index}
                className={`w-12 h-14 rounded-2xl flex items-center justify-center font-mono text-2xl font-bold border-2 transition-all duration-150 ${
                  pinError
                    ? 'border-rose-400 bg-rose-50 text-rose-600 animate-shake'
                    : isCurrent
                    ? 'border-blue-600 bg-blue-50/70 text-blue-700 ring-2 ring-blue-300'
                    : isFilled
                    ? 'border-blue-600 bg-blue-50/50 text-blue-700'
                    : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                {digit}
              </div>
            );
          })}
        </div>

        {/* Fixed-height feedback line to prevent vertical modal jitter */}
        <div className="min-h-[24px] mb-2 flex items-center justify-center">
          {isVerifying ? (
            <div className="text-xs font-semibold text-blue-600 flex items-center justify-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Verifying code...
            </div>
          ) : pinError ? (
            <div role="alert" className="text-xs font-semibold text-rose-500">
              {pinError}
            </div>
          ) : sendError && otpSent ? (
            <div role="alert" className="text-xs font-semibold text-rose-500">
              {sendError}
            </div>
          ) : (
            <div className="text-[11px] text-slate-400">
              Enter the 4-digit code from email
            </div>
          )}
        </div>

        {/* Option B: Remember this device for 7 days */}
        <label className="flex items-center justify-center gap-2 mb-3.5 text-xs text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(e) => setRememberDevice(e.target.checked)}
            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
          />
          <span className="font-medium text-slate-700 flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5 text-blue-500" />
            Remember this device for 7 days (Option B)
          </span>
        </label>

        {/* Touch Keypad: iPad touch targets with software keyboard popup suppression */}
        <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto mb-3 select-none touch-manipulation">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((btn) => {
            const isClear = btn === 'C';
            const isBackspace = btn === '⌫';

            return (
              <button
                key={btn}
                type="button"
                disabled={isVerifying}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (isClear) {
                    sounds.playKeyClick();
                    setCode('');
                    setPinError('');
                  } else if (isBackspace) {
                    handleBackspace();
                  } else {
                    handleDigit(btn);
                  }
                }}
                className={`h-12 md:h-13 rounded-2xl font-bold text-xl flex items-center justify-center border transition-all duration-75 active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isClear
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200 text-xs font-semibold'
                    : isBackspace
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                    : 'bg-white hover:bg-slate-50 active:bg-blue-50 text-slate-800 border-slate-200 shadow-2xs'
                }`}
              >
                {isBackspace ? (
                  <Delete className="w-5 h-5 text-slate-600" />
                ) : isClear ? (
                  'CLEAR'
                ) : (
                  btn
                )}
              </button>
            );
          })}
        </div>

        {/* Resend Link with Cooldown */}
        <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
          <span>Didn't receive email?</span>
          <button
            type="button"
            disabled={cooldown > 0 || isSending || isVerifying}
            onClick={() => void requestOtp(true)}
            className={`font-semibold cursor-pointer transition ${
              cooldown > 0 || isSending || isVerifying
                ? 'text-slate-400 cursor-not-allowed'
                : 'text-blue-600 hover:text-blue-800'
            }`}
          >
            {cooldown > 0
              ? `Resend in ${cooldown}s`
              : isSending
              ? 'Sending...'
              : sendError && !otpSent
              ? 'Retry Sending Code'
              : 'Resend Code'}
          </button>
        </div>
      </div>
    </div>
  );
};
