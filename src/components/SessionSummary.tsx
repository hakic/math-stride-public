import React from 'react';
import { SessionResult, CategoryStat, CategoryId } from '../types';
import { CATEGORIES, itemTargetMs } from '../curriculum';
import { Trophy, Clock, CheckCircle2, AlertCircle, ArrowRight, BarChart3, RotateCcw } from 'lucide-react';

interface SessionSummaryProps {
  result: SessionResult;
  onRestart: () => void;
  onViewDashboard: () => void;
}

export const SessionSummary: React.FC<SessionSummaryProps> = ({
  result,
  onRestart,
  onViewDashboard,
}) => {
  const formatSeconds = (ms: number) => (ms / 1000).toFixed(1);

  // Calibrate speed badge thresholds to the actual Grade 5 questions answered when available,
  // falling back to 2.2s / 3.5s when attempts are empty.
  const avgTargetMs =
    result.attempts.length > 0
      ? result.attempts.reduce((sum, a) => sum + itemTargetMs(a), 0) / result.attempts.length
      : 0;
  const lightningCutoff = avgTargetMs > 0 ? avgTargetMs * 0.85 : 2200;
  const solidCutoff = avgTargetMs > 0 ? avgTargetMs * 1.15 : 3500;

  // Speed Badge / Titles in English
  let speedTitle = '🌟 Rising Star';
  let speedDesc = 'Keep up the daily practice! Your brain is building lightning-fast math reflexes.';
  if (result.avgLatencyMs <= lightningCutoff && result.accuracy >= 90) {
    speedTitle = '⚡️ Lightning Math Master';
    speedDesc = 'Incredible speed! Direct memory recall is highly fluent.';
  } else if (result.avgLatencyMs <= solidCutoff && result.accuracy >= 85) {
    speedTitle = '🚀 Solid Speedster';
    speedDesc = 'Great balance between speed and precision! Keep going!';
  }

  const categoryEntries = Object.entries(result.categoryStats) as [CategoryId, CategoryStat][];

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-slate-50 to-indigo-50 p-4 md:p-8 flex flex-col justify-center items-center">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-xl border border-slate-100 p-6 md:p-8 text-center animate-scale-up">
        {/* Trophy Icon */}
        <div className="w-20 h-20 bg-amber-100 text-amber-500 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-inner">
          <Trophy className="w-10 h-10" />
        </div>

        <h2 className="text-2xl md:text-3xl font-extrabold text-slate-800 mb-1">
          Daily 25-Sprint Completed!
        </h2>
        <div className="inline-block px-3 py-1 bg-blue-50 text-blue-700 font-bold text-sm rounded-full mb-6">
          {speedTitle}
        </div>

        {/* 3 Core Performance Metrics */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
            <div className="text-xs text-slate-500 font-medium mb-1 flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              Accuracy
            </div>
            <div className="text-2xl font-bold text-slate-800">
              {result.accuracy}%
            </div>
            <div className="text-[11px] text-slate-400">
              {result.correctCount} / {result.totalQuestions} correct
            </div>
          </div>

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
            <div className="text-xs text-slate-500 font-medium mb-1 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-blue-500" />
              Avg Time
            </div>
            <div className="text-2xl font-bold text-slate-800">
              {formatSeconds(result.avgLatencyMs)}<span className="text-sm font-normal text-slate-500">s</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Fastest {formatSeconds(result.fastestLatencyMs)}s
            </div>
          </div>

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
            <div className="text-xs text-slate-500 font-medium mb-1 flex items-center justify-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
              Focus Areas
            </div>
            <div className="text-2xl font-bold text-slate-800">
              {result.slowQuestions.length}
            </div>
            <div className="text-[11px] text-slate-400">
              Saved for practice
            </div>
          </div>
        </div>

        {/* Category Speed Breakdown */}
        <div className="text-left mb-6">
          <h3 className="text-sm font-bold text-slate-700 mb-2 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            Performance by Category
          </h3>
          <div className="space-y-2">
            {categoryEntries.map(([catId, stat]) => {
              const meta = CATEGORIES[catId];
              if (!meta) return null;
              const isFast = stat.avgLatencyMs <= meta.targetLatencyMs * 1.2;
              return (
                <div
                  key={catId}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{meta.name}</span>
                    <span className="text-slate-400 ml-2">({stat.attemptsCount} Qs)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono font-bold px-2 py-0.5 rounded-md ${
                        isFast
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {formatSeconds(stat.avgLatencyMs)}s
                    </span>
                    <span className="text-slate-400 text-[10px]">
                      Target ≤{formatSeconds(meta.targetLatencyMs)}s
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Adaptive Adjustment Notice */}
        {result.slowQuestions.length > 0 && (
          <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-left mb-6 text-xs leading-relaxed text-amber-900">
            <div className="font-bold flex items-center gap-1 text-amber-800 mb-1">
              <AlertCircle className="w-4 h-4 text-amber-600" />
              Smart Adaptive Adjustment:
            </div>
            Detected {result.slowQuestions.length} questions that took longer (e.g.,{' '}
            <span className="font-mono font-bold">
              {result.slowQuestions.slice(0, 3).map((q) => q.prompt).join(', ')}
            </span>
            ). The system has automatically increased their weight so you will get more targeted practice next round!
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={onRestart}
            className="flex-1 py-3.5 px-5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold rounded-2xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition"
          >
            <RotateCcw className="w-5 h-5" />
            Another Round (5 mins)
          </button>
          <button
            onClick={onViewDashboard}
            className="flex-1 py-3.5 px-5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-2xl flex items-center justify-center gap-2 cursor-pointer transition"
          >
            Parent Analytics
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
