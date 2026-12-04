import { AttemptLog, CategoryId } from './types';
import { CATEGORIES, factKeyOf, itemTargetMs, buildQuestion } from './curriculum';

/**
 * Fact-level spaced-repetition memory (Leitner boxes).
 *
 * Every individual fact the child has seen (e.g. "7×8", "82-37") gets a box:
 *   box 0 = answered wrong         -> comes back next session
 *   box 1 = correct but slow       -> comes back next session
 *   box 2..5 = correct & fluent    -> comes back after 2 / 4 / 8 / 16 sessions
 * Mastered facts are never dropped; they are reviewed at growing intervals
 * so they don't decay (IES "cumulative review", spacing effect).
 *
 * Scheduling counts *sessions* instead of calendar days, so skipped days
 * don't make everything "overdue" at once.
 */

export const FACT_MEMORY_KEY = 'math_stride_fact_memory_v1';
export const MAX_BOX = 5;
/** Sessions until the fact is due again, indexed by box. */
export const BOX_INTERVALS = [1, 1, 2, 4, 8, 16];
/** Correct answers within targetLatency × this factor count as fluent. */
export const FLUENT_FACTOR = 1.2;
const MAX_FACTS = 500;

export type AttemptOutcome = 'fluent' | 'slow' | 'wrong';

export interface FactRecord {
  key: string;
  category: CategoryId;
  operand1: number;
  operand2: number;
  operator: string;
  box: number;
  dueSession: number;
  lastSeenSession: number;
  attempts: number;
  correct: number;
  lapses: number;
  lastLatencyMs: number;
  /** Epoch ms of last scheduling update; used to merge across devices. */
  lastSeenAt?: number;
}

export interface FactMemory {
  version: 1;
  sessionCount: number;
  facts: Record<string, FactRecord>;
}

export function createEmptyFactMemory(): FactMemory {
  return { version: 1, sessionCount: 0, facts: {} };
}

/** Validate untrusted data (localStorage / cloud) into a safe FactMemory. */
export function sanitizeFactMemory(parsed: unknown): FactMemory {
  const p = parsed as { version?: unknown; sessionCount?: unknown; facts?: unknown } | null;
  if (
    !p ||
    typeof p !== 'object' ||
    p.version !== 1 ||
    typeof p.sessionCount !== 'number' ||
    !Number.isFinite(p.sessionCount) ||
    typeof p.facts !== 'object' ||
    p.facts === null
  ) {
    return createEmptyFactMemory();
  }
  const facts: Record<string, FactRecord> = {};
  for (const [key, rec] of Object.entries(p.facts as Record<string, FactRecord>)) {
    if (
      rec &&
      typeof rec.box === 'number' &&
      typeof rec.dueSession === 'number' &&
      typeof rec.operand1 === 'number' &&
      typeof rec.operand2 === 'number' &&
      typeof rec.operator === 'string' &&
      Object.prototype.hasOwnProperty.call(CATEGORIES, rec.category)
    ) {
      facts[key] = rec;
    }
  }
  pruneFacts(facts);
  return { version: 1, sessionCount: p.sessionCount, facts };
}

export function loadFactMemory(): FactMemory {
  try {
    const raw = localStorage.getItem(FACT_MEMORY_KEY);
    if (!raw) return createEmptyFactMemory();
    return sanitizeFactMemory(JSON.parse(raw));
  } catch {
    return createEmptyFactMemory();
  }
}

export function saveFactMemory(memory: FactMemory) {
  try {
    localStorage.setItem(FACT_MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // ignore quota / private-mode errors
  }
}

export function classifyAttempt(attempt: AttemptLog): AttemptOutcome {
  if (!attempt.isCorrect) return 'wrong';
  const target = itemTargetMs(attempt);
  return attempt.latencyMs <= target * FLUENT_FACTOR ? 'fluent' : 'slow';
}

/**
 * Pure update: returns a new memory with this session applied.
 * Only the FIRST attempt of each fact in a session is used for scheduling
 * (later repeats happen right after seeing the hint, so they over-estimate recall).
 */
export function updateFactMemory(memory: FactMemory, attempts: AttemptLog[]): FactMemory {
  const session = memory.sessionCount + 1;
  const facts: Record<string, FactRecord> = {};
  for (const [k, v] of Object.entries(memory.facts)) facts[k] = { ...v };

  const seenThisSession = new Set<string>();

  for (const attempt of attempts) {
    const key = factKeyOf(attempt);
    const existing = facts[key];

    if (seenThisSession.has(key)) {
      // In-session repeat: count it, but don't reschedule.
      if (existing) {
        existing.attempts += 1;
        if (attempt.isCorrect) existing.correct += 1;
      }
      continue;
    }
    seenThisSession.add(key);

    const outcome = classifyAttempt(attempt);
    let box: number;
    let lapses = existing?.lapses ?? 0;

    if (!existing) {
      // First time ever: fast & correct means it's already known.
      box = outcome === 'fluent' ? 2 : outcome === 'slow' ? 1 : 0;
      if (outcome === 'wrong') lapses += 1;
    } else if (outcome === 'fluent') {
      box = Math.min(MAX_BOX, existing.box + 1);
    } else if (outcome === 'slow') {
      box = Math.min(existing.box, 1);
    } else {
      box = 0;
      lapses += 1;
    }

    facts[key] = {
      key,
      category: attempt.category,
      operand1: attempt.operand1,
      operand2: attempt.operand2,
      operator: attempt.operator,
      box,
      dueSession: session + BOX_INTERVALS[box],
      lastSeenSession: session,
      attempts: (existing?.attempts ?? 0) + 1,
      correct: (existing?.correct ?? 0) + (attempt.isCorrect ? 1 : 0),
      lapses,
      lastLatencyMs: attempt.latencyMs,
      lastSeenAt: Date.now(),
    };
  }

  pruneFacts(facts);

  return { version: 1, sessionCount: session, facts };
}

/** Keep storage bounded: drop the most-mastered, least-recently-seen facts first. */
function pruneFacts(facts: Record<string, FactRecord>) {
  const keys = Object.keys(facts);
  if (keys.length > MAX_FACTS) {
    keys
      .sort((a, b) => {
        const fa = facts[a];
        const fb = facts[b];
        if (fb.box !== fa.box) return fb.box - fa.box;
        return fa.lastSeenSession - fb.lastSeenSession;
      })
      .slice(0, keys.length - MAX_FACTS)
      .forEach((k) => delete facts[k]);
  }
}

/**
 * Merge two memories (e.g. local + cloud). Per fact, the record with the
 * newer lastSeenAt wins; sessionCount takes the max. Pure.
 */
export function mergeFactMemory(a: FactMemory, b: FactMemory): FactMemory {
  const facts: Record<string, FactRecord> = {};
  for (const [k, v] of Object.entries(a.facts)) facts[k] = { ...v };
  for (const [k, v] of Object.entries(b.facts)) {
    const cur = facts[k];
    if (!cur || (v.lastSeenAt ?? 0) > (cur.lastSeenAt ?? 0)) facts[k] = { ...v };
  }
  pruneFacts(facts);
  return { version: 1, sessionCount: Math.max(a.sessionCount, b.sessionCount), facts };
}

function isDue(rec: FactRecord, memory: FactMemory): boolean {
  return rec.dueSession <= memory.sessionCount + 1;
}

function latencyRatio(rec: FactRecord): number {
  return rec.lastLatencyMs / buildQuestion(rec.category, rec.operand1, rec.operand2, rec.operator).targetLatencyMs;
}

function inFocus(rec: FactRecord, focus?: CategoryId): boolean {
  return !focus || rec.category === focus;
}

/** Due facts that were missed or slow last time, hardest first. */
export function getWeakFacts(memory: FactMemory, focus?: CategoryId): FactRecord[] {
  return Object.values(memory.facts)
    .filter((r) => r.box <= 1 && isDue(r, memory) && inFocus(r, focus))
    .sort((a, b) => a.box - b.box || b.lapses - a.lapses || latencyRatio(b) - latencyRatio(a));
}

/** Due facts that were fluent before (spaced review), most overdue first. */
export function getReviewFacts(memory: FactMemory, focus?: CategoryId): FactRecord[] {
  return Object.values(memory.facts)
    .filter((r) => r.box >= 2 && isDue(r, memory) && inFocus(r, focus))
    .sort((a, b) => a.dueSession - b.dueSession || a.box - b.box);
}

/** Well-mastered facts (box >= 3), usable as confidence-building "easy wins". */
export function getMasteredFacts(memory: FactMemory, focus?: CategoryId): FactRecord[] {
  return Object.values(memory.facts)
    .filter((r) => r.box >= 3 && inFocus(r, focus))
    .sort((a, b) => b.box - a.box || latencyRatio(a) - latencyRatio(b));
}
