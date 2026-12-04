import { CategoryId, CategoryStat, Question, SessionResult, AttemptLog } from './types';
import { CATEGORIES, generateQuestion, buildQuestion, factKeyOf, cleanNum } from './curriculum';
import {
  FactMemory,
  FactRecord,
  loadFactMemory,
  getWeakFacts,
  getReviewFacts,
  getMasteredFacts,
} from './factMemory';

const STATS_STORAGE_KEY = 'math_stride_student_stats_v1';
const HISTORY_STORAGE_KEY = 'math_stride_sessions_history_v1';

export function getInitialCategoryStats(): Record<CategoryId, CategoryStat> {
  const categories = Object.keys(CATEGORIES) as CategoryId[];

  const stats: Partial<Record<CategoryId, CategoryStat>> = {};
  for (const cat of categories) {
    stats[cat] = {
      category: cat,
      attemptsCount: 0,
      correctCount: 0,
      totalLatencyMs: 0,
      avgLatencyMs: CATEGORIES[cat].targetLatencyMs * 1.5, // 初始假设为基准值的1.5倍
      recentErrors: 0,
    };
  }
  return stats as Record<CategoryId, CategoryStat>;
}

export function loadStoredStats(): Record<CategoryId, CategoryStat> {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (raw) {
      return { ...getInitialCategoryStats(), ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return getInitialCategoryStats();
}

export function saveStats(stats: Record<CategoryId, CategoryStat>) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore
  }
}

export function loadSessionHistory(): SessionResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveSessionHistory(session: SessionResult) {
  try {
    const history = loadSessionHistory();
    history.unshift(session);
    // 保留最近 50 次会话记录
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 50)));
  } catch {
    // ignore
  }
}

/**
 * 自适应加权选类算法 (Adaptive Sampling Engine)
 * 计算每个维度的抽题权重：
 * 权重 = 基础分 × (实际耗时 / 目标耗时) × (1 + 2.5 * 错误率)
 */
export function calculateCategoryWeights(stats: Record<CategoryId, CategoryStat>): Record<CategoryId, number> {
  const categories = Object.keys(CATEGORIES) as CategoryId[];
  const weights: Partial<Record<CategoryId, number>> = {};

  for (const cat of categories) {
    const stat = stats[cat];
    const target = CATEGORIES[cat].targetLatencyMs;

    // 耗时比率：实际耗时超过目标耗时越多，该类题目权重越高
    const latencyRatio = Math.max(1.0, stat.avgLatencyMs / target);

    // 错误率：错误率越高，权重提升越大
    const errorRate = stat.attemptsCount > 0 ? (stat.attemptsCount - stat.correctCount) / stat.attemptsCount : 0.2;
    const errorMultiplier = 1.0 + errorRate * 2.5;

    // 综合加权
    weights[cat] = Math.max(0.5, latencyRatio * errorMultiplier);
  }

  return weights as Record<CategoryId, number>;
}

function sampleCategory(
  weights: Record<CategoryId, number>,
  exclude?: CategoryId,
  blocked: Set<CategoryId> = new Set()
): CategoryId {
  const categories = (Object.keys(weights) as CategoryId[]).filter((c) => !blocked.has(c));
  const pool = categories.length > 0 ? categories : (Object.keys(weights) as CategoryId[]);
  const candidates = exclude && pool.length > 1 ? pool.filter((c) => c !== exclude) : pool;

  const totalWeight = candidates.reduce((sum, cat) => sum + (weights[cat] || 1), 0);
  let randomVal = Math.random() * totalWeight;

  for (const cat of candidates) {
    randomVal -= weights[cat] || 1;
    if (randomVal <= 0) {
      return cat;
    }
  }

  return candidates[candidates.length - 1];
}

/** Share of the session given to weak items, before rounding. */
export const DEFAULT_WEAK_SHARE = 0.28;
/** Share of the session given to spaced review of previously fluent facts. */
export const REVIEW_SHARE = 0.3;
/** No single category may exceed this share of a mixed session. */
export const MAX_CATEGORY_SHARE = 0.4;

/**
 * Keep the child in the ~85-90% success zone (drill-ratio research, Burns 2004;
 * Gickling: 70-85% known items). `recentAccuracies` is newest-first, in percent.
 */
export function computeWeakShare(recentAccuracies: number[] = []): number {
  const [last, prev] = recentAccuracies;
  if (last !== undefined && prev !== undefined && last < 75 && prev < 75) return 0.16;
  if (last !== undefined && last < 80) return 0.2;
  if (last !== undefined && last >= 95) return 0.36;
  return DEFAULT_WEAK_SHARE;
}

export interface WorkoutOptions {
  memory?: FactMemory;
  /** Session accuracies in percent, newest first. */
  recentAccuracies?: number[];
  /** Single-skill practice (blocked) instead of the mixed daily sprint. */
  focusCategory?: CategoryId;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Greedy reorder so the same category rarely appears twice in a row. */
function spreadCategories(items: Question[]): Question[] {
  const remaining = shuffle(items);
  const out: Question[] = [];
  while (remaining.length > 0) {
    const prev = out[out.length - 1];
    let idx = remaining.findIndex(
      (q) => !prev || (q.category !== prev.category && factKeyOf(q) !== factKeyOf(prev))
    );
    if (idx === -1) idx = 0;
    out.push(remaining.splice(idx, 1)[0]);
  }
  return out;
}

/**
 * Research-based daily workout (interleaving + cross-session spacing + drill ratio):
 *  - Mixed (interleaved) categories every session, never one topic per day.
 *  - ~28% weak items (missed/slow facts), auto-tuned by recent accuracy; each
 *    question appears at most once per session (spaced across sessions via Leitner).
 *  - ~30% spaced review of facts that were fluent before (Leitner intervals).
 *  - Easy wins at the start and end for momentum and a positive finish.
 *  - Remaining slots: fresh questions weighted toward slow categories, with no
 *    category above 40% of the session and zero duplicate prompts or commutative pairs.
 *  - focusCategory: blocked practice of one skill (for learning a new strategy).
 */
export function generateAdaptiveDailyWorkout(
  stats: Record<CategoryId, CategoryStat>,
  totalQuestions: number = 25,
  options: WorkoutOptions = {}
): Question[] {
  const memory = options.memory ?? loadFactMemory();
  const focus = options.focusCategory;
  const weights = calculateCategoryWeights(stats);
  const usedKeys = new Set<string>();
  const usedPrompts = new Set<string>();
  const usedCommutative = new Set<string>();
  const categoryCount: Partial<Record<CategoryId, number>> = {};
  const maxPerCategory = focus ? totalQuestions : Math.max(2, Math.ceil(totalQuestions * MAX_CATEGORY_SHARE));

  const commutativeSig = (q: Question): string | null => {
    if (q.operator !== '×' && q.operator !== '+') return null;
    const a = cleanNum(q.operand1);
    const b = cleanNum(q.operand2);
    return `${Math.min(a, b)}${q.operator}${Math.max(a, b)}`;
  };

  const isUsed = (q: Question): boolean => {
    if (usedKeys.has(factKeyOf(q)) || usedPrompts.has(q.prompt)) return true;
    const comm = commutativeSig(q);
    return comm !== null && usedCommutative.has(comm);
  };

  const track = (q: Question) => {
    usedKeys.add(factKeyOf(q));
    usedPrompts.add(q.prompt);
    const comm = commutativeSig(q);
    if (comm !== null) usedCommutative.add(comm);
    categoryCount[q.category] = (categoryCount[q.category] ?? 0) + 1;
    return q;
  };
  const fromRecord = (r: FactRecord) => buildQuestion(r.category, r.operand1, r.operand2, r.operator);
  const blockedCats = () =>
    new Set(
      (Object.keys(CATEGORIES) as CategoryId[]).filter((c) => (categoryCount[c] ?? 0) >= maxPerCategory)
    );
  // Due weak/review facts are scheduled deliberately; random fresh questions must not duplicate them.
  const reservedKeys = new Set<string>(
    [...getWeakFacts(memory, focus), ...getReviewFacts(memory, focus)].map((r) => r.key)
  );
  const freshQuestion = (cat?: CategoryId): Question => {
    const pickCategory = () => focus ?? cat ?? sampleCategory(weights, undefined, blockedCats());

    // Phase 1: avoid both already-used questions and due weak/review facts reserved for deliberate slots.
    for (let tries = 0; tries < 40; tries++) {
      const q = generateQuestion(pickCategory());
      if (!isUsed(q) && !reservedKeys.has(factKeyOf(q))) return q;
    }

    // Phase 2: relax reservedKeys, but still strictly reject any in-session duplicate.
    for (let tries = 0; tries < 80; tries++) {
      const q = generateQuestion(pickCategory());
      if (!isUsed(q)) return q;
    }

    // Phase 3 (mixed mode safety net): try any non-blocked category for a unique question.
    if (!focus) {
      const blocked = blockedCats();
      for (const fallbackCat of Object.keys(CATEGORIES) as CategoryId[]) {
        if (blocked.has(fallbackCat)) continue;
        for (let tries = 0; tries < 30; tries++) {
          const q = generateQuestion(fallbackCat);
          if (!isUsed(q)) return q;
        }
      }
    }

    return generateQuestion(pickCategory());
  };

  // Strongest categories (lowest weight) are the source of easy wins when no mastered facts exist yet.
  const strongestCats = (Object.keys(CATEGORIES) as CategoryId[]).sort((a, b) => weights[a] - weights[b]);

  // ---- 1. Easy wins (start + end) ----
  const easyCount = totalQuestions >= 8 ? 4 : totalQuestions >= 4 ? 2 : 0;
  const easy: Question[] = [];
  for (const rec of shuffle(getMasteredFacts(memory, focus).slice(0, 12))) {
    if (easy.length >= easyCount) break;
    const q = fromRecord(rec);
    if (!isUsed(q)) easy.push(track(q));
  }
  let easyCatIdx = 0;
  while (easy.length < easyCount) {
    const cat = focus ?? strongestCats[easyCatIdx % 2];
    easyCatIdx++;
    easy.push(track(freshQuestion(cat)));
  }

  const middleSlots = totalQuestions - easy.length;

  // ---- 2. Weak facts (unique per session; spaced across sessions via Leitner) ----
  const weakSlots = Math.min(middleSlots, Math.round(totalQuestions * computeWeakShare(options.recentAccuracies)));
  const weak: Question[] = [];
  for (const rec of getWeakFacts(memory, focus)) {
    if (weak.length >= weakSlots) break;
    const q = fromRecord(rec);
    if (isUsed(q)) continue;
    if (!focus && (categoryCount[rec.category] ?? 0) >= maxPerCategory) continue;
    weak.push(track(q));
  }
  // Not enough known weak facts yet (e.g. new user): use fresh items from weak categories.
  while (weak.length < weakSlots) {
    weak.push(track(freshQuestion()));
  }

  // ---- 3. Spaced review of previously fluent facts ----
  const reviewSlots = Math.min(
    middleSlots - weak.length,
    Math.round(totalQuestions * REVIEW_SHARE)
  );
  const review: Question[] = [];
  for (const rec of getReviewFacts(memory, focus)) {
    if (review.length >= reviewSlots) break;
    const q = fromRecord(rec);
    if (isUsed(q)) continue;
    if (!focus && (categoryCount[rec.category] ?? 0) >= maxPerCategory) continue;
    review.push(track(q));
  }

  // ---- 4. Fresh adaptive questions fill the rest ----
  const fresh: Question[] = [];
  const freshSlots = middleSlots - weak.length - review.length;
  for (let i = 0; i < freshSlots; i++) {
    fresh.push(track(freshQuestion()));
  }

  // ---- 5. Order: easy openers, interleaved middle, easy closers ----
  const middle = spreadCategories([...weak, ...review, ...fresh]);

  const half = Math.ceil(easy.length / 2);
  return [...easy.slice(0, half), ...middle, ...easy.slice(half)];
}


/**
 * 训练完成后更新学生综合画像
 */
export function updateStatsWithSession(
  prevStats: Record<CategoryId, CategoryStat>,
  attempts: AttemptLog[]
): Record<CategoryId, CategoryStat> {
  const newStats: Record<CategoryId, CategoryStat> = JSON.parse(JSON.stringify(prevStats));

  for (const log of attempts) {
    const current = newStats[log.category];
    if (!current) continue;

    current.attemptsCount += 1;
    if (log.isCorrect) {
      current.correctCount += 1;
    } else {
      current.recentErrors += 1;
    }
    current.totalLatencyMs += log.latencyMs;

    // 滑动指数平均 (EMA) 更新平均延迟，近期表现占 30% 权重
    const currentWeight = 0.3;
    current.avgLatencyMs = Math.round(current.avgLatencyMs * (1 - currentWeight) + log.latencyMs * currentWeight);
  }

  saveStats(newStats);
  return newStats;
}
