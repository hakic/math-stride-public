import React from 'react';
import { SessionResult, CategoryStat, CategoryId } from '../types';
import { CATEGORIES } from '../curriculum';
import { ArrowLeft, Trophy, Flame, Zap, Award, Star, CheckCircle, Target } from 'lucide-react';

interface KidProgressProps {
  history: SessionResult[];
  stats: Record<CategoryId, CategoryStat>;
  onBack: () => void;
}

export const KidProgress: React.FC<KidProgressProps> = ({
  history,
  stats,
  onBack,
}) => {
  const totalQuestions = history.reduce((sum, s) => sum + s.totalQuestions, 0);
  const totalCorrect = history.reduce((sum, s) => sum + s.correctCount, 0);
  const validSpeeds = history.map((s) => s.fastestLatencyMs).filter((ms) => ms > 0);
  const bestSpeed = validSpeeds.length > 0 ? Math.min(...validSpeeds) : 0;

  // Count mastered skills (skills where average latency is <= target latency * 1.1)
  const masteredSkills = Object.keys(CATEGORIES).filter(catId => {
    const stat = stats[catId as CategoryId];
    return stat && stat.attemptsCount >= 10 && stat.avgLatencyMs <= CATEGORIES[catId as CategoryId].targetLatencyMs * 1.1;
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50/50 via-slate-50 to-indigo-50/40 p-4 md:p-8 max-w-2xl mx-auto">
      {/* Top Header */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-bold text-sm px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-xs cursor-pointer transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Practice
        </button>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold border border-amber-200">
          <Trophy className="w-4 h-4 text-amber-600" />
          My Achievements
        </div>
      </div>

      {/* Hero Badge Card */}
      <div className="bg-gradient-to-br from-amber-400 via-orange-400 to-amber-500 rounded-3xl p-6 text-white shadow-lg shadow-orange-500/20 mb-6 text-center relative overflow-hidden">
        <div className="w-20 h-20 bg-white/20 rounded-3xl flex items-center justify-center mx-auto mb-3 backdrop-blur-xs shadow-inner">
          <Award className="w-12 h-12 text-white" />
        </div>
        <h2 className="text-2xl font-black tracking-tight mb-1">
          Math Speed Champion! ⚡️
        </h2>
        <p className="text-xs text-amber-100 font-medium">
          Every daily workout makes your brain calculate faster and sharper!
        </p>

        {/* 3 Quick Badges */}
        <div className="grid grid-cols-3 gap-2 mt-5 text-slate-800">
          <div className="bg-white/95 rounded-2xl p-3 shadow-xs">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Problems Crushed</div>
            <div className="text-2xl font-black text-amber-600 mt-0.5">{totalQuestions}</div>
            <div className="text-[10px] text-slate-400">Total answered</div>
          </div>
          <div className="bg-white/95 rounded-2xl p-3 shadow-xs">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Fastest Reflex</div>
            <div className="text-2xl font-black text-blue-600 mt-0.5">
              {bestSpeed > 0 ? (bestSpeed / 1000).toFixed(1) : '-'}s
            </div>
            <div className="text-[10px] text-slate-400">Personal best</div>
          </div>
          <div className="bg-white/95 rounded-2xl p-3 shadow-xs">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Skills Mastered</div>
            <div className="text-2xl font-black text-emerald-600 mt-0.5">{masteredSkills.length} / {Object.keys(CATEGORIES).length}</div>
            <div className="text-[10px] text-slate-400">Speed stars</div>
          </div>
        </div>
      </div>

      {/* Skills Badges Grid */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs mb-6">
        <h3 className="text-sm font-extrabold text-slate-800 mb-4 flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
          Math Skill Badges
        </h3>

        <div className="space-y-3">
          {Object.values(CATEGORIES).map((cat) => {
            const stat = stats[cat.id];
            const isMastered = stat && stat.attemptsCount >= 10 && stat.avgLatencyMs <= cat.targetLatencyMs * 1.1;

            return (
              <div
                key={cat.id}
                className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg ${
                      isMastered
                        ? 'bg-amber-100 text-amber-600 border border-amber-200'
                        : 'bg-slate-200 text-slate-400'
                    }`}
                  >
                    {isMastered ? '⭐' : '⚡️'}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-800">{cat.name}</div>
                    <div className="text-[11px] text-slate-400">{cat.badge}</div>
                  </div>
                </div>

                <div>
                  {isMastered ? (
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1">
                      <CheckCircle className="w-3.5 h-3.5" />
                      Speed Star!
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                      In Training
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Encouragement Card */}
      <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200/60 text-xs text-blue-900 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shrink-0 shadow-sm">
          🚀
        </div>
        <p className="leading-relaxed">
          <strong>Tip for speed:</strong> Try to see the answer in your mind before tapping! The more daily 25-sprints you complete, the faster your reflexes become.
        </p>
      </div>
    </div>
  );
};
