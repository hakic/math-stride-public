import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  orderBy,
  limit,
  Timestamp,
} from 'firebase/firestore';
import { SessionResult, CategoryId, CategoryStat } from './types';
import { getInitialCategoryStats } from './adaptive';
import { FactMemory, sanitizeFactMemory } from './factMemory';
import {
  FIREBASE_CONFIG,
  IS_FIREBASE_CONFIGURED,
  STUDENT_ID,
  STUDENT_NAME,
  STUDENT_DISPLAY_NAME,
} from './config';

export { STUDENT_ID };

export const app = IS_FIREBASE_CONFIGURED ? initializeApp(FIREBASE_CONFIG) : null;
export const db = app ? getFirestore(app) : null;

/**
 * 将整场 25 题训练记录上传至 Firestore
 * 字段严格匹配 firestore.rules 验证规则
 */
export async function syncSessionToFirestore(
  session: SessionResult,
  stats: Record<CategoryId, CategoryStat>
): Promise<boolean> {
  if (!db) return false;
  try {
    const sessionCreatedAt = session.timestamp
      ? Timestamp.fromDate(new Date(session.timestamp))
      : Timestamp.now();

    // 1. 保存 session 概览 (Doc ID 必须为 sessionId)
    const sessionRef = doc(db, 'sessions', session.sessionId);
    await setDoc(sessionRef, {
      sessionId: session.sessionId,
      studentId: STUDENT_ID,
      date: session.dateStr,
      totalQuestions: session.totalQuestions,
      correctCount: session.correctCount,
      accuracy: Math.round(session.accuracy),
      avgLatencyMs: Math.round(session.avgLatencyMs),
      fastestLatencyMs: Math.round(session.fastestLatencyMs || session.avgLatencyMs),
      createdAt: sessionCreatedAt,
    });

    // 2. 批量记录每一次具体做题记录到 attempts (Doc ID 必须为 attemptId)
    const attemptsPromises = session.attempts.map((attempt, index) => {
      const attemptId = `${session.sessionId}_${index}`;
      const attemptRef = doc(db, 'attempts', attemptId);
      const attemptTimestamp = attempt.timestamp
        ? Timestamp.fromDate(new Date(attempt.timestamp))
        : sessionCreatedAt;

      return setDoc(attemptRef, {
        attemptId,
        sessionId: session.sessionId,
        studentId: STUDENT_ID,
        category: attempt.category,
        questionText: attempt.prompt,
        ...(typeof attempt.operand1 === 'number' ? { operand1: attempt.operand1 } : {}),
        ...(typeof attempt.operand2 === 'number' ? { operand2: attempt.operand2 } : {}),
        ...(typeof attempt.operator === 'string' && attempt.operator.length >= 1 && attempt.operator.length <= 5
          ? { operator: attempt.operator }
          : {}),
        userAnswer: attempt.userAnswer,
        correctAnswer: attempt.correctAnswer,
        isCorrect: Boolean(attempt.isCorrect),
        latencyMs: Math.round(attempt.latencyMs),
        firstKeyLatencyMs: Math.round(attempt.firstKeyLatencyMs || attempt.latencyMs),
        timestamp: attemptTimestamp,
      });
    });
    await Promise.all(attemptsPromises);

    // 3. 更新学生最新能力画像 (Doc ID 为 STUDENT_ID)
    const studentDoc = doc(db, 'student_stats', STUDENT_ID);
    const catKeys = Object.keys(stats) as CategoryId[];
    const totalQ = catKeys.reduce((sum, c) => sum + (stats[c]?.attemptsCount || 0), 0);
    const totalCorr = catKeys.reduce((sum, c) => sum + (stats[c]?.correctCount || 0), 0);
    const acc = totalQ > 0 ? Math.round((totalCorr / totalQ) * 100) : 100;
    const avgLat =
      catKeys.reduce((sum, c) => sum + (stats[c]?.avgLatencyMs || 0), 0) / (catKeys.length || 1);

    await setDoc(
      studentDoc,
      {
        studentId: STUDENT_ID,
        studentName: STUDENT_NAME,
        displayName: STUDENT_DISPLAY_NAME,
        lastPracticedAt: Timestamp.now(),
        categoryStats: stats,
        totalQuestions: totalQ,
        totalCorrect: totalCorr,
        accuracy: acc,
        avgLatencyMs: Math.round(avgLat),
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );

    console.log('✅ 训练数据已成功同步至 Firebase Firestore');
    return true;
  } catch (err) {
    console.error('⚠️ 同步到 Firestore 失败:', err);
    return false;
  }
}

/**
 * 从 Firestore 获取历史 Session 列表
 */
export async function fetchFirestoreSessions(limitCount: number = 50): Promise<SessionResult[]> {
  if (!db) return [];
  try {
    const q = query(
      collection(db, 'sessions'),
      orderBy('createdAt', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt?.toMillis
        ? d.createdAt.toMillis()
        : d.createdAt instanceof Date
        ? d.createdAt.getTime()
        : Date.now();

      return {
        sessionId: d.sessionId || docSnap.id,
        dateStr: d.date || new Date(ts).toLocaleDateString(),
        timestamp: ts,
        totalQuestions: d.totalQuestions || 25,
        correctCount: d.correctCount || 0,
        accuracy: d.accuracy ?? 100,
        avgLatencyMs: d.avgLatencyMs || 0,
        fastestLatencyMs: d.fastestLatencyMs || 0,
        attempts: [],
        categoryStats: {} as Record<CategoryId, CategoryStat>,
        slowQuestions: [],
      };
    });
  } catch (err) {
    console.warn('无法从 Firestore 获取历史记录:', err);
    return [];
  }
}

/**
 * 从 Firestore 获取学生全局能力统计
 */
export async function fetchFirestoreStats(): Promise<Record<CategoryId, CategoryStat> | null> {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'student_stats', STUDENT_ID));
    if (snap.exists()) {
      const data = snap.data();
      if (data && data.categoryStats) {
        return {
          ...getInitialCategoryStats(),
          ...(data.categoryStats as Partial<Record<CategoryId, CategoryStat>>),
        };
      }
    }
  } catch (err) {
    console.warn('无法从 Firestore 获取能力画像:', err);
  }
  return null;
}


/** Push the (already merged) per-fact memory to Firestore. */
export async function syncFactMemoryToFirestore(memory: FactMemory): Promise<void> {
  if (!db) return;
  await setDoc(doc(db, 'fact_memory', STUDENT_ID), {
    studentId: STUDENT_ID,
    sessionCount: memory.sessionCount,
    facts: memory.facts,
    updatedAt: Timestamp.now(),
  });
}

/** Fetch the cloud per-fact memory (sanitized), or null if none exists. */
export async function fetchFirestoreFactMemory(): Promise<FactMemory | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, 'fact_memory', STUDENT_ID));
  if (!snap.exists()) return null;
  const data = snap.data();
  return sanitizeFactMemory({ version: 1, sessionCount: data.sessionCount, facts: data.facts });
}
