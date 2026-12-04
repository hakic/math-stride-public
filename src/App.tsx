import React, { useState, useEffect } from 'react';
import {
  CategoryId,
  CategoryStat,
  Question,
  SessionResult,
} from './types';
import { CATEGORIES } from './curriculum';
import {
  getInitialCategoryStats,
  loadStoredStats,
  saveStats,
  loadSessionHistory,
  saveSessionHistory,
  updateStatsWithSession,
  generateAdaptiveDailyWorkout,
} from './adaptive';
import { loadFactMemory, saveFactMemory, updateFactMemory } from './factMemory';
import { pullFactMemory, pushFactMemory } from './factMemorySync';
import {
  syncSessionToFirestore,
  fetchFirestoreSessions,
  fetchFirestoreStats,
} from './firebase';
import { PracticeSession } from './components/PracticeSession';
import { SessionSummary } from './components/SessionSummary';
import { ParentDashboard } from './components/ParentDashboard';
import { ParentGateModal, isParentSessionActive } from './components/ParentGateModal';
import { KidProgress } from './components/KidProgress';
import {
  Brain,
  Sparkles,
  BarChart2,
  Play,
  ChevronRight,
  Trophy,
  Lock,
} from 'lucide-react';

type Screen = 'home' | 'practice' | 'summary' | 'dashboard' | 'kid_progress';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<Screen>('home');
  const [stats, setStats] = useState<Record<CategoryId, CategoryStat>>(loadStoredStats());
  const [history, setHistory] = useState<SessionResult[]>(loadSessionHistory());
  const [currentQuestions, setCurrentQuestions] = useState<Question[]>([]);
  const [lastResult, setLastResult] = useState<SessionResult | null>(null);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<CategoryId | 'all'>('all');
  const [isParentGateOpen, setIsParentGateOpen] = useState(false);

  const syncWithCloud = async () => {
    try {
      const [remoteHistory, remoteStats] = await Promise.all([
        fetchFirestoreSessions(50),
        fetchFirestoreStats(),
        pullFactMemory(),
      ]);

      if (remoteHistory && remoteHistory.length > 0) {
        setHistory((localHist) => {
          const map = new Map<string, SessionResult>();
          // Put remote sessions first
          for (const s of remoteHistory) {
            map.set(s.sessionId, s);
          }
          // Merge local sessions
          for (const s of localHist) {
            map.set(s.sessionId, s);
          }
          const merged = Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
          return merged;
        });
      }

      if (remoteStats) {
        setStats((prev) => {
          const merged = { ...getInitialCategoryStats(), ...prev, ...remoteStats };
          saveStats(merged);
          return merged;
        });
      }
    } catch (e) {
      console.warn('Sync with cloud failed:', e);
    }
  };

  useEffect(() => {
    setStats(loadStoredStats());
    setHistory(loadSessionHistory());
    syncWithCloud();
  }, []);

  const startDailyWorkout = (catFilter: CategoryId | 'all' = 'all') => {
    setActiveCategoryFilter(catFilter);
    const workout = generateAdaptiveDailyWorkout(stats, 25, {
      memory: loadFactMemory(),
      recentAccuracies: history.slice(0, 2).map((s) => s.accuracy),
      focusCategory: catFilter === 'all' ? undefined : catFilter,
    });
    setCurrentQuestions(workout);
    setScreen('practice');
  };

  const handleFinishSession = async (result: SessionResult) => {
    const updatedStats = updateStatsWithSession(stats, result.attempts);
    setStats(updatedStats);
    saveFactMemory(updateFactMemory(loadFactMemory(), result.attempts));

    saveSessionHistory(result);
    setHistory((prev) => [result, ...prev.filter((s) => s.sessionId !== result.sessionId)]);
    setLastResult(result);
    setScreen('summary');

    // Async sync to Firestore
    try {
      await syncSessionToFirestore(result, updatedStats);
      await pushFactMemory();
    } catch (err) {
      console.error('Failed to sync session to cloud:', err);
    }
  };

  const handleOpenParentDashboard = () => {
    if (isParentSessionActive()) {
      syncWithCloud();
      setScreen('dashboard');
    } else {
      setIsParentGateOpen(true);
    }
  };

  const handleParentGateSuccess = () => {
    setIsParentGateOpen(false);
    syncWithCloud();
    setScreen('dashboard');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans selection:bg-blue-100">
      {screen === 'home' && (
        <div className="min-h-screen bg-gradient-to-b from-sky-50 via-indigo-50/40 to-slate-50 p-4 md:p-8 flex flex-col justify-between max-w-2xl mx-auto">
          {/* Top Bar */}
          <header className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold text-xl shadow-md shadow-blue-500/20">
                ⚡️
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-slate-800">
                  Math Stride
                </h1>
                <p className="text-xs text-slate-500 font-medium">Grade 5 Mental Math & Speed Training</p>
              </div>
            </div>

            {/* Two Action Buttons: Kid's Achievements & Protected Parents */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setScreen('kid_progress')}
                className="flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-3 py-2 rounded-xl transition cursor-pointer shadow-2xs"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                My Trophies
              </button>

              <button
                onClick={handleOpenParentDashboard}
                className="flex items-center gap-1 text-xs font-bold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 px-3 py-2 rounded-xl transition cursor-pointer shadow-2xs"
                title="Parent PIN required"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Parents
              </button>
            </div>
          </header>

          {/* Main Card */}
          <main className="my-6 space-y-6">
            {/* Daily Recommended Task Card */}
            <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200/80 shadow-md shadow-slate-200/50 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-50 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold mb-3 border border-blue-100">
                <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                Adaptive Practice
              </div>

              <h2 className="text-2xl md:text-3xl font-extrabold text-slate-800 tracking-tight mb-2">
                Daily 25-Question Math Sprint
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed mb-6">
                Takes just 5 to 7 minutes a day. The adaptive engine pinpoints calculation bottlenecks and serves targeted practice to turn slow steps into effortless direct recall!
              </p>

              {/* Start Workout Button */}
              <button
                onClick={() => startDailyWorkout('all')}
                className="w-full py-4 md:py-5 px-6 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 active:scale-98 text-white font-extrabold text-lg rounded-2xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer transition duration-150"
              >
                <Play className="w-6 h-6 fill-white" />
                Start Today's Sprint (25 Questions)
              </button>

              <div className="mt-4 flex items-center justify-center gap-4 text-xs text-slate-400 font-medium">
                <span className="flex items-center gap-1">
                  💻 Keyboard typing ready
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  📱 iPad touch keypad ready
                </span>
              </div>
            </div>

            {/* Targeted Skills Modules */}
            <div className="bg-white/70 backdrop-blur-xs rounded-3xl p-5 border border-slate-200/70">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                Grade 5 Core Skills (Individual Focus)
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {Object.values(CATEGORIES).map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => startDailyWorkout(cat.id)}
                    className="p-3 rounded-2xl bg-white hover:bg-blue-50/50 border border-slate-200/80 hover:border-blue-200 text-left transition cursor-pointer flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 group-hover:text-blue-600 transition">
                          {cat.name}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-500 transition" />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                        Goal ≤{(cat.targetLatencyMs / 1000).toFixed(1)}s
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Cognitive Science Note */}
            <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200/60 text-xs text-amber-900 leading-relaxed">
              <span className="font-bold flex items-center gap-1 text-amber-800 mb-1">
                <Brain className="w-4 h-4 text-amber-600" />
                Why does calculation feel slow?
              </span>
              Cognitive research shows that children often calculate slowly because they are stuck in "counting on fingers" or skip-counting for certain times tables (like 7×8 or 8×9) or multi-digit regrouping. Short, daily 5-minute targeted micro-sprints help the brain rewire those facts into effortless instant retrieval!
            </div>
          </main>

          {/* Footer */}
          <footer className="text-center text-xs text-slate-400 py-2">
            Math Stride · Aligned with California Common Core State Standards (CCSS-M Grade 5)
          </footer>
        </div>
      )}

      {screen === 'practice' && (
        <PracticeSession
          questions={currentQuestions}
          stats={stats}
          onFinish={handleFinishSession}
          onQuit={() => setScreen('home')}
        />
      )}

      {screen === 'summary' && lastResult && (
        <SessionSummary
          result={lastResult}
          onRestart={() => startDailyWorkout(activeCategoryFilter)}
          onViewDashboard={handleOpenParentDashboard}
        />
      )}

      {screen === 'dashboard' && (
        <ParentDashboard
          history={history}
          stats={stats}
          onBack={() => setScreen('home')}
          onRefresh={async () => {
            setStats(loadStoredStats());
            setHistory(loadSessionHistory());
            await syncWithCloud();
          }}
        />
      )}

      {screen === 'kid_progress' && (
        <KidProgress
          history={history}
          stats={stats}
          onBack={() => setScreen('home')}
        />
      )}

      {/* Parental Gate Modal */}
      <ParentGateModal
        isOpen={isParentGateOpen}
        onSuccess={handleParentGateSuccess}
        onClose={() => setIsParentGateOpen(false)}
      />
    </div>
  );
};

export default App;
