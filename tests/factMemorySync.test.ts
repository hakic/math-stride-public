import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createEmptyFactMemory,
  mergeFactMemory,
  sanitizeFactMemory,
  updateFactMemory,
  loadFactMemory,
  saveFactMemory,
  FactMemory,
  FactRecord,
} from '../src/factMemory';
import { AttemptLog } from '../src/types';

const fetchMock = vi.fn();
const pushMock = vi.fn();
vi.mock('../src/firebase', () => ({
  fetchFirestoreFactMemory: () => fetchMock(),
  syncFactMemoryToFirestore: (m: FactMemory) => pushMock(m),
}));

import { pullFactMemory, pushFactMemory } from '../src/factMemorySync';

function rec(key: string, over: Partial<FactRecord> = {}): FactRecord {
  return {
    key,
    category: 'mult_facts',
    operand1: 7,
    operand2: 8,
    operator: '×',
    box: 2,
    dueSession: 3,
    lastSeenSession: 1,
    attempts: 1,
    correct: 1,
    lapses: 0,
    lastLatencyMs: 1000,
    lastSeenAt: 100,
    ...over,
  };
}
function mem(sessionCount: number, facts: FactRecord[]): FactMemory {
  return { version: 1, sessionCount, facts: Object.fromEntries(facts.map((f) => [f.key, f])) };
}

describe('mergeFactMemory', () => {
  it('newer lastSeenAt wins per fact', () => {
    const a = mem(3, [rec('k', { box: 1, lastSeenAt: 100 })]);
    const b = mem(2, [rec('k', { box: 4, lastSeenAt: 200 })]);
    expect(mergeFactMemory(a, b).facts.k.box).toBe(4);
    expect(mergeFactMemory(b, a).facts.k.box).toBe(4);
  });
  it('unions disjoint facts and takes max sessionCount', () => {
    const m = mergeFactMemory(mem(5, [rec('a')]), mem(9, [rec('b')]));
    expect(Object.keys(m.facts).sort()).toEqual(['a', 'b']);
    expect(m.sessionCount).toBe(9);
  });
  it('treats missing lastSeenAt as 0', () => {
    const old = rec('k', { box: 0 });
    delete old.lastSeenAt;
    const m = mergeFactMemory(mem(1, [old]), mem(1, [rec('k', { box: 3, lastSeenAt: 1 })]));
    expect(m.facts.k.box).toBe(3);
  });
  it('does not mutate inputs', () => {
    const a = mem(1, [rec('k', { box: 1 })]);
    const b = mem(1, [rec('k', { box: 4, lastSeenAt: 999 })]);
    const snapA = JSON.stringify(a);
    const snapB = JSON.stringify(b);
    mergeFactMemory(a, b);
    expect(JSON.stringify(a)).toBe(snapA);
    expect(JSON.stringify(b)).toBe(snapB);
  });
  it('prunes to 500 facts', () => {
    const many = Array.from({ length: 400 }, (_, i) => rec(`x${i}`));
    const more = Array.from({ length: 400 }, (_, i) => rec(`y${i}`));
    expect(Object.keys(mergeFactMemory(mem(1, many), mem(1, more)).facts).length).toBe(500);
  });
  it('is idempotent', () => {
    const a = mem(2, [rec('a'), rec('b', { lastSeenAt: 5 })]);
    expect(mergeFactMemory(a, a)).toEqual(a);
  });
});

describe('sanitizeFactMemory', () => {
  it('rejects garbage', () => {
    for (const bad of [null, undefined, 5, 'x', {}, { version: 2 }, { version: 1, sessionCount: NaN, facts: {} }, { version: 1, sessionCount: 1, facts: null }]) {
      expect(sanitizeFactMemory(bad)).toEqual(createEmptyFactMemory());
    }
  });
  it('drops malformed and prototype-category records', () => {
    const m = sanitizeFactMemory({
      version: 1,
      sessionCount: 2,
      facts: { ok: rec('ok'), bad: { box: 'x' }, proto: rec('proto', { category: 'constructor' as never }) },
    });
    expect(Object.keys(m.facts)).toEqual(['ok']);
  });
});

describe('updateFactMemory stamps lastSeenAt', () => {
  it('sets a recent timestamp', () => {
    const attempt = {
      category: 'mult_facts', operand1: 7, operand2: 8, operator: '×',
      isCorrect: true, latencyMs: 500, questionText: '7 × 8', correctAnswer: 56, userAnswer: 56,
    } as unknown as AttemptLog;
    const before = Date.now();
    const m = updateFactMemory(createEmptyFactMemory(), [attempt]);
    const r = Object.values(m.facts)[0];
    expect(r.lastSeenAt).toBeGreaterThanOrEqual(before);
  });
});

describe('cloud sync flow', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    pushMock.mockReset();
  });
  it('pull merges remote into local storage', async () => {
    saveFactMemory(mem(1, [rec('a')]));
    fetchMock.mockResolvedValue(mem(4, [rec('b')]));
    const m = await pullFactMemory();
    expect(Object.keys(m.facts).sort()).toEqual(['a', 'b']);
    expect(Object.keys(loadFactMemory().facts).sort()).toEqual(['a', 'b']);
  });
  it('pull keeps local when no remote doc', async () => {
    saveFactMemory(mem(1, [rec('a')]));
    fetchMock.mockResolvedValue(null);
    expect(Object.keys((await pullFactMemory()).facts)).toEqual(['a']);
  });
  it('pull is non-fatal on network failure', async () => {
    saveFactMemory(mem(1, [rec('a')]));
    fetchMock.mockRejectedValue(new Error('offline'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(Object.keys((await pullFactMemory()).facts)).toEqual(['a']);
    warn.mockRestore();
  });
  it('push sends merged memory', async () => {
    saveFactMemory(mem(1, [rec('a')]));
    fetchMock.mockResolvedValue(mem(2, [rec('b')]));
    pushMock.mockResolvedValue(undefined);
    await pushFactMemory();
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(Object.keys(pushMock.mock.calls[0][0].facts).sort()).toEqual(['a', 'b']);
  });
  it('push never throws when cloud write fails', async () => {
    fetchMock.mockResolvedValue(null);
    pushMock.mockRejectedValue(new Error('denied'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(pushFactMemory()).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
