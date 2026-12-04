import React, { useState } from 'react';
import { SessionResult, CategoryStat, CategoryId } from '../types';
import { CATEGORIES } from '../curriculum';
import { calculateCategoryWeights, getInitialCategoryStats } from '../adaptive';
import { getFunctionsBaseUrl, getParentEmails, STUDENT_NAME } from '../config';
import { clearParentSession, getParentSessionExpiresAt } from './ParentGateModal';
import {
  ArrowLeft,
  Mail,
  TrendingUp,
  Zap,
  AlertTriangle,
  CheckCircle,
  Brain,
  RefreshCw,
  Check,
  ShieldCheck,
  Lock,
} from 'lucide-react';

interface ParentDashboardProps {
  history: SessionResult[];
  stats: Record<CategoryId, CategoryStat>;
  onBack: () => void;
  onRefresh: () => Promise<void> | void;
}

export const ParentDashboard: React.FC<ParentDashboardProps> = ({
  history,
  stats,
  onBack,
  onRefresh,
}) => {
  const [emailStatus, setEmailStatus] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  const expiresAt = getParentSessionExpiresAt();
  const msRemaining = expiresAt ? expiresAt - Date.now() : 0;
  const isTemporarySession = msRemaining > 0 && msRemaining <= 4 * 3600 * 1000;
  const hoursRemaining = Math.max(1, Math.ceil(msRemaining / (3600 * 1000)));
  const daysRemaining = Math.max(1, Math.ceil(msRemaining / (24 * 3600 * 1000)));

  // Auto-sync from Cloud Firestore whenever parent opens dashboard
  React.useEffect(() => {
    handleSync();
  }, []);

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsSyncing(false), 500);
    }
  };

  const fallbackStats = getInitialCategoryStats();
  const safeStats: Record<CategoryId, CategoryStat> = { ...fallbackStats, ...stats };
  const weights = calculateCategoryWeights(safeStats);

  const formatSeconds = (ms: number) => (ms / 1000).toFixed(1);

  const totalSessions = history.length;
  const totalQuestions = history.reduce((sum, s) => sum + s.totalQuestions, 0);
  const avgOverallLatency = totalSessions > 0
    ? Math.round(history.reduce((sum, s) => sum + s.avgLatencyMs, 0) / totalSessions)
    : 0;

  const sortedCategories = (Object.keys(CATEGORIES) as CategoryId[]).sort((a, b) => {
    const statA = safeStats[a];
    const statB = safeStats[b];
    const ratioA = statA.avgLatencyMs / CATEGORIES[a].targetLatencyMs;
    const ratioB = statB.avgLatencyMs / CATEGORIES[b].targetLatencyMs;
    return ratioB - ratioA;
  });

  const slowestCategory = sortedCategories[0];

  const parentEmails = getParentEmails();

  const handleSendReportEmail = async () => {
    if (isSendingEmail) return;
    const functionsBaseUrl = getFunctionsBaseUrl();
    if (!functionsBaseUrl) {
      setEmailStatus('Cloud reporting is not configured. Set VITE_FIREBASE_PROJECT_ID in .env.local.');
      return;
    }
    setIsSendingEmail(true);
    setEmailStatus('Triggering cloud analytics summary...');
    try {
      const r = await fetch(`${functionsBaseUrl}/sendWeeklyReportNow`);
      let res: {
        error?: string;
        data?: { totalSessions?: number };
        result?: { emailDelivered?: boolean; recipients?: string[] };
      } = {};
      try {
        res = await r.json();
      } catch {
        res = {};
      }
      if (!r.ok) {
        setEmailStatus(`⚠️ Failed to generate report (${res?.error || r.status}).`);
        return;
      }
      if (res.result?.emailDelivered) {
        setEmailStatus(`✅ Email report delivered to ${(res.result.recipients || []).join(', ')}!`);
      } else {
        setEmailStatus(
          `📄 Report generated & saved to Firestore (${res.data?.totalSessions || 0} rounds). To send actual outbound emails from the cloud, configure SMTP/Gmail App Password.`
        );
      }
    } catch {
      setEmailStatus('Automated scheduled email runs every Sunday at 7:00 PM Pacific Time.');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleLockAndExit = () => {
    clearParentSession();
    onBack();
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8 max-w-4xl mx-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-semibold text-sm px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-xs cursor-pointer transition hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Practice
          </button>
          <button
            onClick={handleLockAndExit}
            className="flex items-center gap-1.5 text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 font-bold text-xs px-3 py-2 rounded-xl border border-rose-200 shadow-2xs cursor-pointer transition"
            title="Immediately revoke device access and require 4-digit code next time"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock & Exit
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {expiresAt && msRemaining > 0 && (
            <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold px-2.5 py-1.5 rounded-xl flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              {isTemporarySession
                ? `Session Active (${hoursRemaining}h left)`
                : `Device Trusted (${daysRemaining}d left)`}
            </span>
          )}
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="flex items-center gap-1.5 px-3 py-1.5 text-slate-600 hover:text-slate-900 rounded-xl bg-white border border-slate-200 cursor-pointer shadow-2xs hover:bg-slate-50 transition"
            title="Sync latest practice records from Cloud Firestore"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-indigo-600' : 'text-slate-500'}`} />
            <span className="text-xs font-semibold">{isSyncing ? 'Syncing...' : 'Sync Cloud'}</span>
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 mb-1 flex items-center gap-1">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Total Sessions
            </div>
            <div className="text-3xl font-extrabold text-slate-800">
              {totalSessions} <span className="text-sm font-medium text-slate-400">rounds ({totalQuestions} Qs)</span>
            </div>
            <div className="text-xs text-slate-400 mt-1">Recommended: 5-8 mins daily</div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 mb-1 flex items-center gap-1">
              <Zap className="w-4 h-4 text-amber-500" />
              Average Response Time
            </div>
            <div className="text-3xl font-extrabold text-slate-800">
              {formatSeconds(avgOverallLatency)} <span className="text-sm font-medium text-slate-400">sec / question</span>
            </div>
            <div className="text-xs text-emerald-600 font-semibold mt-1">Target: Facts ≤ 3.5s</div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 mb-1 flex items-center gap-1">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              Current Focus Bottleneck
            </div>
            <div className="text-lg font-bold text-slate-800 truncate">
              {CATEGORIES[slowestCategory]?.name || 'None'}
            </div>
            <div className="text-xs text-rose-600 font-semibold mt-1">
              Auto-weighted to {(weights[slowestCategory] || 1).toFixed(1)}x frequency
            </div>
          </div>
        </div>

        {/* Parent Verified Session Status Card */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  Parent Access Authorized
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                    Active Session
                  </span>
                </h4>
                <div className="text-xs text-slate-500 mt-0.5">
                  Verified via one-time email security code
                  {parentEmails.length > 0 ? ` (${parentEmails.join(' & ')})` : ''}.
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLockAndExit}
              className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:text-rose-600 hover:bg-rose-50 active:bg-rose-100 rounded-xl border border-slate-200 transition cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock & Exit Parents
            </button>
          </div>
        </div>

        {/* Adaptive Weights & Diagnostic Categories */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Brain className="w-5 h-5 text-indigo-600" />
                Adaptive Sampling Weights & Diagnostic Profile
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Based on Baroody's 3-Phase Cognitive Framework & Adaptive Response-Time Sequencing (ARTS)
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {sortedCategories.map((catId) => {
              const meta = CATEGORIES[catId];
              const stat = safeStats[catId];
              const currentWeight = weights[catId] || 1;
              const ratio = stat.avgLatencyMs / meta.targetLatencyMs;
              const isSlow = ratio > 1.3;

              return (
                <div
                  key={catId}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 hover:border-slate-300 transition"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 text-sm">{meta.name}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-medium">
                        {meta.badge}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <div className="text-slate-500">
                        Current Avg: <span className="font-mono font-bold text-slate-800">{formatSeconds(stat.avgLatencyMs)}s</span>
                        <span className="text-slate-400 ml-1">(Goal ≤{formatSeconds(meta.targetLatencyMs)}s)</span>
                      </div>
                      <div className="px-2.5 py-1 rounded-lg bg-blue-100/70 text-blue-800 font-bold font-mono">
                        Weight: {currentWeight.toFixed(1)}x
                      </div>
                    </div>
                  </div>

                  {/* Latency Bar */}
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-2">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isSlow ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.round((meta.targetLatencyMs / Math.max(1, stat.avgLatencyMs)) * 100))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>💡 Root cause: {meta.commonBottleneck}</span>
                    <span>{stat.attemptsCount} practiced · {stat.attemptsCount > 0 ? Math.round((stat.correctCount / stat.attemptsCount) * 100) : 100}% accuracy</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Email Notification Card */}
        <div className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-6 rounded-3xl shadow-md">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-white/20 rounded-2xl shrink-0 backdrop-blur-xs">
              <Mail className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <h4 className="text-lg font-bold">Automated Weekly Parent Reports (Cloud Scheduler)</h4>
              <p className="text-xs text-blue-100 mt-1 leading-relaxed">
                Cloud Function runs every Sunday at 7:00 PM Pacific Time. It aggregates {STUDENT_NAME}&apos;s daily response times,
                identifies friction facts (e.g. 7×8 or subtraction borrowing), and delivers a comprehensive summary to:{' '}
                {parentEmails.length > 0 ? (
                  <>
                    <br />
                    {parentEmails.map((email, idx) => (
                      <React.Fragment key={email}>
                        {idx > 0 && ' and '}
                        <strong className="text-white">{email}</strong>
                      </React.Fragment>
                    ))}
                    .
                  </>
                ) : (
                  <strong className="text-white">configured parent email(s)</strong>
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  onClick={handleSendReportEmail}
                  className="px-4 py-2 bg-white text-blue-700 hover:bg-blue-50 active:bg-blue-100 font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
                >
                  Trigger On-Demand Test Email Now
                </button>
                {emailStatus && (
                  <span className="text-xs bg-white/20 px-3 py-1.5 rounded-lg font-medium animate-fade-in">
                    {emailStatus}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Session History */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs">
          <h3 className="text-base font-bold text-slate-800 mb-4">Recent Sessions</h3>
          {history.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">
              No practice records yet. Start today's 25-question workout!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.slice(0, 5).map((sess) => (
                <div key={sess.sessionId} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{sess.dateStr}</div>
                    <div className="text-slate-400 mt-0.5">
                      {sess.totalQuestions} questions · {sess.accuracy}% accuracy
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-blue-600 text-sm">
                      {formatSeconds(sess.avgLatencyMs)}s / question
                    </div>
                    <div className="text-slate-400 text-[10px]">
                      Fastest {formatSeconds(sess.fastestLatencyMs)}s
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
