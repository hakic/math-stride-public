import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Question, AttemptLog, SessionResult, CategoryStat, CategoryId } from '../types';
import { CATEGORIES, categoryUsesDecimals, itemTargetMs } from '../curriculum';
import { Numpad } from './Numpad';
import { sounds } from '../sound';
import { Volume2, VolumeX, Flame, Sparkles, Lightbulb } from 'lucide-react';

interface PracticeSessionProps {
  questions: Question[];
  stats: Record<CategoryId, CategoryStat>;
  onFinish: (result: SessionResult) => void;
  onQuit: () => void;
}

export const PracticeSession: React.FC<PracticeSessionProps> = ({
  questions,
  stats,
  onFinish,
  onQuit,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswer, setUserAnswer] = useState('');
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [attempts, setAttempts] = useState<AttemptLog[]>([]);
  const [isMuted, setIsMuted] = useState(sounds.getMuted());
  
  // Feedback states: 'idle' | 'correct' | 'review_incorrect'
  const [feedbackState, setFeedbackState] = useState<'idle' | 'correct' | 'review_incorrect'>('idle');
  const [feedbackHint, setFeedbackHint] = useState<string>('');

  const currentQ = questions[currentIndex];
  const questionStartTimeRef = useRef<number>(Date.now());
  const firstKeyTimeRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isEvaluatingRef = useRef<boolean>(false);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear pending transition timer on unmount so quitting mid-feedback cannot fire onFinish
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, []);

  const handleQuit = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    onQuit();
  }, [onQuit]);

  // Auto-focus immediately whenever entering a new question
  useEffect(() => {
    questionStartTimeRef.current = Date.now();
    firstKeyTimeRef.current = null;
    isEvaluatingRef.current = false;
    setUserAnswer('');
    setFeedbackState('idle');
    setFeedbackHint('');

    // Force focus so laptop keyboard is instantly active without clicking anything
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 20);

    return () => clearTimeout(timer);
  }, [currentIndex]);

  const toggleSound = () => {
    const next = !isMuted;
    sounds.setMuted(next);
    setIsMuted(next);
  };

  const checkAnswer = useCallback((ansNum: number) => {
    if (isNaN(ansNum)) return;
    isEvaluatingRef.current = true;

    const endTime = Date.now();
    const latencyMs = endTime - questionStartTimeRef.current;
    const firstKeyLatencyMs = firstKeyTimeRef.current
      ? firstKeyTimeRef.current - questionStartTimeRef.current
      : latencyMs;

    const isCorrect = Math.abs(ansNum - currentQ.correctAnswer) < 1e-9;

    const attempt: AttemptLog = {
      questionId: currentQ.id,
      category: currentQ.category,
      prompt: currentQ.prompt,
      operand1: currentQ.operand1,
      operand2: currentQ.operand2,
      operator: currentQ.operator,
      correctAnswer: currentQ.correctAnswer,
      userAnswer: ansNum,
      isCorrect,
      latencyMs,
      firstKeyLatencyMs,
      timestamp: endTime,
    };

    const nextAttempts = [...attempts, attempt];
    setAttempts(nextAttempts);

    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      if (nextStreak > maxStreak) setMaxStreak(nextStreak);

      if (nextStreak % 5 === 0) {
        sounds.playCombo(nextStreak);
      } else {
        sounds.playCorrect();
      }

      setFeedbackState('correct');

      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        advanceNext(nextAttempts);
      }, 350);
    } else {
      setStreak(0);
      sounds.playIncorrect();
      setFeedbackState('review_incorrect');
      setFeedbackHint(currentQ.hint);

      // Display the strategy hint for 2.4 seconds so the child can absorb the derivation
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        advanceNext(nextAttempts);
      }, 2400);
    }
  }, [currentQ, attempts, streak, maxStreak]);

  const handleDigit = useCallback((digit: string) => {
    if (isEvaluatingRef.current || feedbackState !== 'idle') return;
    if (userAnswer.length >= 6) return;
    if (digit === '.') {
      // Only decimal questions accept a point, and only one of them.
      if (!categoryUsesDecimals(currentQ.category) || userAnswer.includes('.')) return;
      digit = userAnswer === '' ? '0.' : '.';
    }

    if (firstKeyTimeRef.current === null) {
      firstKeyTimeRef.current = Date.now();
    }

    const nextAnswer = userAnswer + digit;
    setUserAnswer(nextAnswer);

    // Auto-advance as soon as entered characters match expected answer, but never
    // mid-entry right after a decimal point or after typing '.' for an integer answer
    const expectedStr = currentQ.correctAnswer.toString();
    const canAutoSubmit =
      !nextAnswer.endsWith('.') &&
      (!nextAnswer.includes('.') || expectedStr.includes('.')) &&
      nextAnswer.length === expectedStr.length;
    if (canAutoSubmit) {
      isEvaluatingRef.current = true;
      checkAnswer(parseFloat(nextAnswer));
    }
  }, [userAnswer, feedbackState, currentQ, checkAnswer]);

  const handleBackspace = useCallback(() => {
    if (isEvaluatingRef.current || feedbackState !== 'idle') return;
    setUserAnswer((prev) => prev.slice(0, -1));
  }, [feedbackState]);

  const handleSubmit = useCallback(() => {
    if (isEvaluatingRef.current || feedbackState !== 'idle' || !userAnswer) return;
    isEvaluatingRef.current = true;
    checkAnswer(parseFloat(userAnswer));
  }, [feedbackState, userAnswer, checkAnswer]);

  const advanceNext = (currentAttemptLogs: AttemptLog[]) => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      finishSession(currentAttemptLogs);
    }
  };

  const finishSession = (finalAttempts: AttemptLog[]) => {
    sounds.playFinish();

    const totalQuestions = finalAttempts.length;
    const correctCount = finalAttempts.filter((a) => a.isCorrect).length;
    const accuracy = Math.round((correctCount / totalQuestions) * 100);
    const totalLatency = finalAttempts.reduce((sum, a) => sum + a.latencyMs, 0);
    const avgLatencyMs = Math.round(totalLatency / totalQuestions);
    const fastestLatencyMs = Math.min(...finalAttempts.map((a) => a.latencyMs));

    const categoryStats: Partial<Record<CategoryId, CategoryStat>> = {};
    for (const cat of Object.keys(CATEGORIES) as CategoryId[]) {
      const catAttempts = finalAttempts.filter((a) => a.category === cat);
      if (catAttempts.length > 0) {
        const catCorrect = catAttempts.filter((a) => a.isCorrect).length;
        const catLatency = catAttempts.reduce((s, a) => s + a.latencyMs, 0);
        categoryStats[cat] = {
          category: cat,
          attemptsCount: catAttempts.length,
          correctCount: catCorrect,
          totalLatencyMs: catLatency,
          avgLatencyMs: Math.round(catLatency / catAttempts.length),
          recentErrors: catAttempts.length - catCorrect,
        };
      }
    }

    const slowQuestions = finalAttempts.filter(
      (a) => !a.isCorrect || a.latencyMs > itemTargetMs(a) * 1.5
    );

    const result: SessionResult = {
      sessionId: `sess_${Date.now()}`,
      timestamp: Date.now(),
      dateStr: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      totalQuestions,
      correctCount,
      accuracy,
      avgLatencyMs,
      fastestLatencyMs,
      categoryStats: categoryStats as Record<CategoryId, CategoryStat>,
      slowQuestions,
      attempts: finalAttempts,
    };

    onFinish(result);
  };

  // Global window keydown listener (guarantees instant typing anywhere on screen)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (isEvaluatingRef.current || feedbackState !== 'idle') return;

      if ((e.key >= '0' && e.key <= '9') || e.key === '.') {
        sounds.playKeyClick();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        sounds.playKeyClick();
        handleBackspace();
      } else if (e.key === 'Enter') {
        sounds.playKeyClick();
        handleSubmit();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [feedbackState, handleDigit, handleBackspace, handleSubmit]);

  const progressPercent = Math.round(((currentIndex + 1) / questions.length) * 100);
  const catMeta = CATEGORIES[currentQ.category];

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className="min-h-screen bg-gradient-to-b from-sky-50 via-slate-50 to-indigo-50 flex flex-col justify-between p-4 md:p-6 max-w-2xl mx-auto cursor-default"
    >
      {/* Hidden input to ensure focus and hardware keyboard ready on laptop */}
      <input
        ref={inputRef}
        type="text"
        inputMode="none" // Avoids showing iOS software keyboard on iPad
        value={userAnswer}
        onChange={() => {}}
        onBlur={() => {
          // Keep input focused on desktop unless intentionally leaving
          setTimeout(() => inputRef.current?.focus(), 10);
        }}
        className="opacity-0 absolute -top-100 left-0 w-1 h-1 pointer-events-none"
        aria-hidden="true"
        tabIndex={-1}
        autoFocus
      />

      {/* Top Header */}
      <header className="flex items-center justify-between gap-4">
        <button
          onClick={handleQuit}
          className="text-slate-500 hover:text-slate-800 text-sm font-semibold px-3 py-1.5 rounded-lg hover:bg-slate-200/60 transition cursor-pointer"
        >
          ✕ Quit
        </button>

        {/* Progress Bar */}
        <div className="flex-1 max-w-xs">
          <div className="flex justify-between items-center text-xs font-semibold text-slate-500 mb-1">
            <span>Question {currentIndex + 1} of {questions.length}</span>
            <span>{progressPercent}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Streak & Sound */}
        <div className="flex items-center gap-2">
          {streak >= 2 && (
            <div className="flex items-center gap-1 bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full text-xs font-bold animate-pulse">
              <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
              <span>{streak} Streak!</span>
            </div>
          )}
          <button
            onClick={toggleSound}
            className="p-2 rounded-full text-slate-500 hover:bg-slate-200/60 transition cursor-pointer"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-5 h-5 text-slate-400" /> : <Volume2 className="w-5 h-5 text-blue-600" />}
          </button>
        </div>
      </header>

      {/* Main Question Area (Stealth Latency Measurement) */}
      <main className="flex-1 flex flex-col items-center justify-center my-4">
        {/* Category Badge */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold mb-4">
          <Sparkles className="w-3.5 h-3.5 text-blue-600" />
          <span>{catMeta.name}</span>
        </div>

        {/* Math Problem Display */}
        <div className="text-center">
          <div className="text-5xl md:text-7xl font-bold tracking-tight text-slate-800 font-mono select-none py-2">
            {currentQ.prompt} = ?
          </div>

          {/* Answer Box */}
          <div className="mt-4 flex items-center justify-center">
            <div
              data-testid="answer-box"
              className={`min-w-44 h-16 md:h-20 px-6 rounded-2xl flex items-center justify-center font-mono font-bold text-4xl md:text-5xl border-3 transition-all duration-150 ${
                feedbackState === 'correct'
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-600 scale-105'
                  : feedbackState === 'review_incorrect'
                  ? 'bg-amber-50 border-amber-400 text-amber-800'
                  : userAnswer
                  ? 'bg-white border-blue-500 text-slate-900 shadow-md'
                  : 'bg-white/90 border-blue-400 text-blue-400 shadow-sm animate-pulse'
              }`}
            >
              {userAnswer || (
                <span className="text-slate-300 font-mono text-3xl font-light">|</span>
              )}
            </div>
          </div>
        </div>

        {/* Cognitive Strategy Hint on Incorrect (Baroody Phase 2) */}
        {feedbackState === 'review_incorrect' && (
          <div className="mt-6 max-w-md w-full p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-950 animate-fade-in shadow-sm">
            <div className="flex items-start gap-2.5">
              <Lightbulb className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-base text-amber-900 mb-1">
                  Correct answer is: <span className="font-mono text-xl text-emerald-600">{currentQ.correctAnswer}</span>
                </div>
                <div className="text-sm leading-relaxed text-amber-800">
                  {feedbackHint}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Correct Positive Reinforcement */}
        {feedbackState === 'correct' && (
          <div className="mt-4 text-emerald-600 font-bold text-sm flex items-center gap-1 animate-bounce">
            <span>Lightning fast! ⚡️</span>
          </div>
        )}
      </main>

      {/* Touchpad / Instructions */}
      <footer className="w-full">
        <Numpad
          showDecimal={categoryUsesDecimals(currentQ.category)}
          onDigit={handleDigit}
          onBackspace={handleBackspace}
          onSubmit={handleSubmit}
          disabled={feedbackState !== 'idle'}
        />
        <div className="text-center mt-2 text-xs text-slate-400 font-medium">
          💻 Type numbers directly on keyboard · 📱 Tap buttons on iPad
        </div>
      </footer>
    </div>
  );
};
