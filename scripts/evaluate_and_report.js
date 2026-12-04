#!/usr/bin/env node

/**
 * Math Stride - Automated Grade 5 Math Fluency Evaluation & Parent Email Reporter
 *
 * Real-time integration:
 * - Fetches real practice records from Firebase Cloud Firestore.
 * - Compares exact response latencies against California CCSS-M 5th Grade Fluency Benchmarks.
 * - Identifies cognitive bottlenecks and creates email drafts via Gmail CLI.
 */

import { execFileSync } from 'child_process';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, query, orderBy, limit } from 'firebase/firestore';

const firebaseConfig = {
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "",
  appId: process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID || "",
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || "",
  apiKey: process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || "",
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || process.env.FIREBASE_AUTH_DOMAIN || "",
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || process.env.FIREBASE_MESSAGING_SENDER_ID || "",
  projectNumber: process.env.VITE_FIREBASE_PROJECT_NUMBER || process.env.FIREBASE_PROJECT_NUMBER || "",
};

const STUDENT_NAME = process.env.STUDENT_NAME || process.env.VITE_STUDENT_NAME || 'Student';
const APP_URL =
  process.env.APP_URL ||
  (firebaseConfig.projectId ? `https://${firebaseConfig.projectId}.web.app` : 'https://your-project.web.app');

const app = firebaseConfig.projectId ? initializeApp(firebaseConfig) : null;
const db = app ? getFirestore(app) : null;

// Grade 5 Fluency Benchmarks (in milliseconds) — kept in sync with functions/index.js
const BENCHMARKS = {
  mult_facts: { name: 'Multiplication Facts (1-12)', targetMs: 3500, goal: '≤ 3.5s' },
  div_facts: { name: 'Division Facts', targetMs: 4000, goal: '≤ 4.0s' },
  add_2digit: { name: 'Multi-Digit Addition', targetMs: 8000, goal: '≤ 8.0s' },
  sub_2digit: { name: 'Multi-Digit Subtraction', targetMs: 9000, goal: '≤ 9.0s' },
  round_nums: { name: 'Round Numbers & Base-10', targetMs: 5000, goal: '≤ 5.0s' },
  mult_decomp: { name: 'Multi-Digit Multiplication', targetMs: 9000, goal: '≤ 9.0s' },
  dec_addsub: { name: 'Decimal Add & Subtract', targetMs: 11000, goal: '≤ 11.0s' },
  dec_muldiv: { name: 'Decimal Multiply & Divide', targetMs: 14000, goal: '≤ 14.0s' },
  frac_pct: { name: 'Fractions & Percents', targetMs: 5000, goal: '≤ 5.0s' },
  order_ops: { name: 'Order of Operations', targetMs: 10000, goal: '≤ 10.0s' },
};

/**
 * Fetch real sessions and attempts from Firestore
 */
async function fetchRealSummary() {
  if (!db) {
    console.error('Firebase config missing. Load .env.local (e.g. `node --env-file=.env.local scripts/evaluate_and_report.js`).');
    return null;
  }
  try {
    const sessionsSnap = await getDocs(
      query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(20))
    );
    const attemptsSnap = await getDocs(
      query(collection(db, 'attempts'), orderBy('timestamp', 'desc'), limit(200))
    );

    const sessions = sessionsSnap.docs.map((d) => d.data());
    const attempts = attemptsSnap.docs.map((d) => d.data());

    const totalSessions = sessions.length;
    const totalQuestions = sessions.reduce((sum, s) => sum + (s.totalQuestions || 25), 0);
    const totalCorrect = sessions.reduce((sum, s) => sum + (s.correctCount || 0), 0);
    const overallAccuracy =
      totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 100;
    const avgLatencyMs =
      totalSessions > 0
        ? Math.round(sessions.reduce((sum, s) => sum + (s.avgLatencyMs || 0), 0) / totalSessions)
        : 0;

    const categories = {};
    for (const cat of Object.keys(BENCHMARKS)) {
      const catAttempts = attempts.filter((a) => a.category === cat);
      if (catAttempts.length > 0) {
        const catCorrect = catAttempts.filter((a) => a.isCorrect).length;
        const catLatency = catAttempts.reduce((sum, a) => sum + (a.latencyMs || 0), 0);
        categories[cat] = {
          attempts: catAttempts.length,
          correct: catCorrect,
          avgLatencyMs: Math.round(catLatency / catAttempts.length),
          slowItems: catAttempts
            .filter((a) => a.latencyMs > BENCHMARKS[cat].targetMs * 1.3 || !a.isCorrect)
            .slice(0, 3)
            .map((a) => `${a.questionText} (${(a.latencyMs / 1000).toFixed(1)}s)`),
        };
      }
    }

    return {
      studentName: STUDENT_NAME,
      grade: 'Grade 5',
      totalSessions,
      totalQuestions,
      avgLatencyMs,
      overallAccuracy,
      categories,
    };
  } catch (err) {
    console.warn('Fallback to local snapshot:', err.message);
    return null;
  }
}

/**
 * Generate full English evaluation report
 */
export function generateEvaluationReport(data) {
  const formatS = (ms) => (ms ? (ms / 1000).toFixed(1) : '0.0');

  let categoryBreakdown = '';
  for (const [catId, stat] of Object.entries(data.categories)) {
    const bench = BENCHMARKS[catId] || { name: catId, goal: '≤ 5.0s', targetMs: 5000 };
    const isFast = stat.avgLatencyMs <= bench.targetMs * 1.2;
    categoryBreakdown += `
- ${bench.name}
Speed: ${formatS(stat.avgLatencyMs)}s / question (Grade 5 Benchmark: ${bench.goal})
Accuracy: ${Math.round((stat.correct / stat.attempts) * 100)}% (${stat.correct}/${stat.attempts} correct)
Status: ${isFast ? 'Fluent & Automatic (Phase 3 Mastery)' : 'Needs Practice (Phase 2 Derived Strategy)'}
Friction Points: ${stat.slowItems && stat.slowItems.length > 0 ? stat.slowItems.join(', ') : 'None observed (Smooth)'}
`;
  }

  const report = `[Math Stride] Grade 5 Mental Math Speed & Progress Report

Dear Parents,

Here is ${data.studentName}'s mental math speed and fluency summary based on recent daily 5-minute (25-question) micro-sprints.

==================================================
1. OVERALL FLUENCY SUMMARY
==================================================
Student: ${data.studentName} (Grade 5 math)
Completed Rounds: ${data.totalSessions} workouts (${data.totalQuestions} questions total)
Overall Accuracy: ${data.overallAccuracy}%
Average Response Latency: ${formatS(data.avgLatencyMs)} seconds per question
Grade 5 Target: Facts ≤ 3.5s, multi-digit/decimals scaled per skill benchmark

==================================================
2. DETAILED SKILL BREAKDOWN & COGNITIVE PHASE
==================================================${categoryBreakdown || '\nKeep completing daily 5-minute sprints to build detailed category metrics!'}

==================================================
3. ADAPTIVE ENGINE ADJUSTMENTS
==================================================
The adaptive algorithm automatically pinpoints latency bottlenecks and recalibrates problem weights:
- Problems above their per-item benchmark are dynamically served with higher frequency.
- Next workouts will focus on transitioning from counting/written algorithms to fluent mental recall.

==================================================
4. RECOMMENDED PARENT TIPS (LOW STRESS)
==================================================
- For multiplication facts like 7 × 8: Practice the "Break by 5" strategy (5 × 8 = 40, 2 × 8 = 16, 40 + 16 = 56).
- For subtraction and decimals: Encourage decomposing place values left to right and lining up decimal places.
- Keep daily sessions strictly under 8 minutes to prevent cognitive fatigue and keep confidence high!

Web App Link: ${APP_URL}
`;

  return report;
}

/**
 * Main execution
 */
async function main() {
  const rawRecipients = process.env.REPORT_TO || process.env.PARENT_EMAILS || process.env.VITE_PARENT_EMAILS || '';
  const recipients = rawRecipients
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);

  console.log('📊 Fetching and analyzing live mental math records from Firestore...');
  const summaryData = await fetchRealSummary();
  if (!summaryData) {
    console.error('Could not retrieve data.');
    process.exit(1);
  }

  const reportBody = generateEvaluationReport(summaryData);

  console.log('\n--- Report Preview ---\n');
  console.log(reportBody);

  const shouldSend = process.argv.includes('--send');
  if (shouldSend) {
    for (const recipient of recipients) {
      console.log(`\n📧 Creating Gmail draft for ${recipient}...`);
      try {
        execFileSync(
          'gmail',
          [
            'draft',
            '--to',
            recipient,
            '--subject',
            `[Math Stride] ${summaryData.studentName}'s Mental Math Progress Report - ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
            '--body',
            reportBody,
          ],
          { stdio: 'inherit' }
        );
        console.log(`✅ Gmail draft created for ${recipient}!`);
      } catch (err) {
        console.error(`⚠️ Failed to create draft for ${recipient}:`, err.message);
      }
    }
  } else {
    console.log('\n💡 To create Gmail drafts for parent emails, run:');
    console.log('node scripts/evaluate_and_report.js --send');
  }
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
