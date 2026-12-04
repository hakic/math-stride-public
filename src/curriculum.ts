import { CategoryId, CategoryMeta, Question } from './types';

export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  mult_facts: {
    id: 'mult_facts',
    name: 'Multiplication Facts (1-12)',
    nameEn: 'Multiplication Facts',
    badge: '⚡️ Instant Recall',
    description: 'Instant recall of times tables 1-12, conquering high-friction facts like 7×8, 6×9, and 12×7',
    targetLatencyMs: 3500, // typical total (thinking about 2-3 s + typing)
    commonBottleneck: 'Relying on skip-counting or repeated addition instead of direct retrieval',
  },
  div_facts: {
    id: 'div_facts',
    name: 'Division Facts',
    nameEn: 'Division Facts',
    badge: '🔄 Inverse Facts',
    description: 'Division facts within 144 (e.g., 56÷7, 72÷8, 96÷12) reinforcing inverse multiplication',
    targetLatencyMs: 4000,
    commonBottleneck: 'Delay in converting division problems into multiplication facts',
  },
  add_2digit: {
    id: 'add_2digit',
    name: 'Multi-Digit Addition',
    nameEn: 'Multi-Digit Addition',
    badge: '➕ Mental Regrouping',
    description: 'Mental addition by place value up to 3 digits (e.g., 347+286, 56+79) moving beyond paper algorithms',
    targetLatencyMs: 8000,
    commonBottleneck: 'Trying to picture vertical column carrying in mind, overloading working memory',
  },
  sub_2digit: {
    id: 'sub_2digit',
    name: 'Multi-Digit Subtraction',
    nameEn: 'Multi-Digit Subtraction',
    badge: '➖ Regrouping & Bridging',
    description: 'Mental subtraction up to 3 digits with regrouping (e.g., 612-487, 1000-372, 100-34)',
    targetLatencyMs: 9000,
    commonBottleneck: 'Subtracting smaller from larger digit (e.g., 2-7=5) or forgetting borrowed tens',
  },
  round_nums: {
    id: 'round_nums',
    name: 'Round Numbers & Place Value',
    nameEn: 'Round Numbers',
    badge: '🎯 Base-10 Mastery',
    description: 'Mental math with multiples of 10 and 100 (40×70, 300×40, 4200÷60)',
    targetLatencyMs: 5000,
    commonBottleneck: 'Confusion with trailing zeros or place-value shifts',
  },
  mult_decomp: {
    id: 'mult_decomp',
    name: 'Multi-Digit Multiplication',
    nameEn: 'Multi-Digit Multiplication',
    badge: '🚀 Distributive Property',
    description: '74×6, 25×12, 15×14, 32×30 using mental decomposition and friendly numbers',
    targetLatencyMs: 9000,
    commonBottleneck: 'Attempting full written algorithms mentally instead of splitting into tens and ones',
  },
  dec_addsub: {
    id: 'dec_addsub',
    name: 'Decimal Add & Subtract',
    nameEn: 'Decimal Add & Subtract',
    badge: '🔢 Decimal Point',
    description: 'Add and subtract decimals to hundredths (3.6+2.7, 5.2-2.75, 1-0.37) lining up place value',
    targetLatencyMs: 11000,
    commonBottleneck: 'Misaligning decimal places or treating the digits after the point as a separate whole number',
  },
  dec_muldiv: {
    id: 'dec_muldiv',
    name: 'Decimal Multiply & Divide',
    nameEn: 'Decimal Multiply & Divide',
    badge: '✖️ Decimal Shift',
    description: 'Decimal multiply and divide (0.4×6, 0.3×0.4, 1.2÷0.4) and shifting the point for ×10, ×100, ÷10',
    targetLatencyMs: 14000,
    commonBottleneck: 'Moving the decimal point the wrong way or the wrong number of places',
  },
  frac_pct: {
    id: 'frac_pct',
    name: 'Fractions & Percents',
    nameEn: 'Fractions & Percents',
    badge: '🍕 Benchmark Fractions',
    description: 'Benchmark fractions as decimals (3/4, 1/8) and easy percents (25% of 80, 10% of 350)',
    targetLatencyMs: 5000,
    commonBottleneck: 'Not knowing benchmark fraction-decimal pairs by heart, so dividing slowly each time',
  },
  order_ops: {
    id: 'order_ops',
    name: 'Order of Operations',
    nameEn: 'Order of Operations',
    badge: '🧮 Brackets First',
    description: 'Two-step expressions with brackets (3+4×5, (8-3)×6, 2×(6+4)) following the order of operations',
    targetLatencyMs: 10000,
    commonBottleneck: 'Working strictly left to right instead of doing brackets and multiplication first',
  },
};

/** Round away floating-point noise (decimals here never exceed 3 places). */
export function cleanNum(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Per-item fluency target = thinking time for that item type and difficulty
 * + typing allowance (0.6 s per character of the answer + 0.5 s to confirm).
 * Thinking times are estimates for a typical Grade 4-5 child (see handoff.md);
 * the category-level targetLatencyMs is the typical total for the whole category.
 */
export function itemTargetMs(q: {
  category: CategoryId;
  operand1: number;
  operand2: number;
  operator: string;
  correctAnswer: number;
}): number {
  const { category, operand1: a, operand2: b, operator } = q;
  let think: number;
  switch (category) {
    case 'mult_facts':
      think = Math.min(a, b) >= 6 && Math.max(a, b) >= 7 ? 3000 : 2000;
      break;
    case 'div_facts':
      think = a >= 42 ? 3500 : 2500;
      break;
    case 'add_2digit':
      think = a >= 100 || b >= 100 ? 10000 : 6000;
      break;
    case 'sub_2digit':
      think = a === 100 || a === 1000 ? 5000 : a >= 100 ? 10000 : 7000;
      break;
    case 'round_nums':
      think = 3000;
      break;
    case 'mult_decomp':
      think = b < 10 ? 7000 : 8000;
      break;
    case 'dec_addsub': {
      const twoPlaces = Math.round(a * 100) % 10 !== 0 || Math.round(b * 100) % 10 !== 0;
      think = a === 1 || a === 10 ? 7000 : twoPlaces ? 11000 : 8000;
      break;
    }
    case 'dec_muldiv': {
      const shift = [10, 100, 1000].includes(b);
      think = shift ? 4000 : Number.isInteger(b) ? 9000 : 14000;
      break;
    }
    case 'frac_pct':
      think = operator === '→' ? 3000 : 5000;
      break;
    case 'order_ops':
      think = operator === 'o1' || operator === 'o2' ? 9000 : 10000;
      break;
    default:
      think = 5000;
  }
  const chars = cleanNum(q.correctAnswer).toString().length;
  return think + 600 * chars + 500;
}

/** Format a number for display: no trailing zeros, no float noise. */
export function fmtNum(n: number): string {
  return cleanNum(n).toString();
}

/** True for categories whose answers may contain a decimal point. */
export function categoryUsesDecimals(category: CategoryId): boolean {
  return category === 'dec_addsub' || category === 'dec_muldiv' || category === 'frac_pct';
}

// High-friction multiplication pairs that 4th graders often hesitate on
const TRICKY_MULT_PAIRS: [number, number][] = [
  [6, 7], [7, 6],
  [6, 8], [8, 6],
  [6, 9], [9, 6],
  [7, 8], [8, 7],
  [7, 9], [9, 7],
  [8, 9], [9, 8],
  [12, 6], [6, 12],
  [12, 7], [7, 12],
  [12, 8], [8, 12],
  [12, 9], [9, 12],
  [11, 11], [12, 12]
];

function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function generateQuestion(category: CategoryId): Question {
  const id = `${category}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  switch (category) {
    case 'mult_facts': {
      let a: number;
      let b: number;
      if (Math.random() < 0.5) {
        [a, b] = randomChoice(TRICKY_MULT_PAIRS);
      } else {
        a = randInt(3, 12);
        b = randInt(3, 12);
      }
      const ans = a * b;

      // Derived-Fact Strategy Hints (English)
      let hint = `${a} × ${b} = ${ans}`;
      if (a === 9 || b === 9) {
        const other = a === 9 ? b : a;
        hint = `💡 Strategy: 9 × ${other} is (10 × ${other}) - ${other} = ${10 * other} - ${other} = ${ans}`;
      } else if (a === 7 || b === 7) {
        const other = a === 7 ? b : a;
        hint = `💡 Strategy: 7 × ${other} = (5 × ${other}) + (2 × ${other}) = ${5 * other} + ${2 * other} = ${ans}`;
      } else if (a === 6 || b === 6) {
        const other = a === 6 ? b : a;
        hint = `💡 Strategy: 6 × ${other} = (5 × ${other}) + ${other} = ${5 * other} + ${other} = ${ans}`;
      } else if (a === 12 || b === 12) {
        const other = a === 12 ? b : a;
        hint = `💡 Strategy: 12 × ${other} = (10 × ${other}) + (2 × ${other}) = ${10 * other} + ${2 * other} = ${ans}`;
      } else if (a === 8 || b === 8) {
        const other = a === 8 ? b : a;
        hint = `💡 Strategy: 8 × ${other} = double (${other} × 4) = double ${other * 4} = ${ans}`;
      }

      return {
        id,
        category,
        prompt: `${a} × ${b}`,
        operand1: a,
        operand2: b,
        operator: '×',
        correctAnswer: ans,
        hint,
        targetLatencyMs: itemTargetMs({ category, operand1: a, operand2: b, operator: '×', correctAnswer: ans }),
      };
    }

    case 'div_facts': {
      let a: number;
      let b: number;
      if (Math.random() < 0.6) {
        [a, b] = randomChoice(TRICKY_MULT_PAIRS);
      } else {
        a = randInt(2, 12);
        b = randInt(2, 12);
      }
      const dividend = a * b;
      const divisor = Math.random() < 0.5 ? a : b;
      const ans = dividend / divisor;

      return {
        id,
        category,
        prompt: `${dividend} ÷ ${divisor}`,
        operand1: dividend,
        operand2: divisor,
        operator: '÷',
        correctAnswer: ans,
        hint: `💡 Think inverse: What times ${divisor} equals ${dividend}? (${divisor} × ${ans} = ${dividend})`,
        targetLatencyMs: itemTargetMs({ category, operand1: dividend, operand2: divisor, operator: '÷', correctAnswer: ans }),
      };
    }

    case 'add_2digit': {
      let a: number;
      let b: number;
      if (Math.random() < 0.25) {
        // 2-digit warm-up with regrouping
        a = randInt(18, 79);
        b = randInt(1, 8) * 10 + randInt(10 - (a % 10), 9);
      } else {
        // 3-digit + 2/3-digit, e.g. 347 + 286
        a = randInt(120, 690);
        b = randInt(25, 299);
        if (b % 10 === 0) b += randInt(1, 9);
      }
      return buildQuestion(category, a, b, '+', id);
    }

    case 'sub_2digit': {
      const r = Math.random();
      if (r < 0.15) {
        return buildQuestion(category, 100, randInt(13, 89), '-', id);
      }
      if (r < 0.35) {
        // Bridging 1000, e.g. 1000 - 372
        return buildQuestion(category, 1000, randInt(111, 899), '-', id);
      }
      // 3-digit minus 2/3-digit, usually with regrouping, e.g. 612 - 487
      const a = randInt(320, 999);
      let b = randInt(25, a - 110);
      if (Math.random() < 0.7 && a % 10 < 9) {
        b = b - (b % 10) + randInt((a % 10) + 1, 9);
      }
      return buildQuestion(category, a, b, '-', id);
    }

    case 'round_nums': {
      const type = randInt(1, 4);
      if (type === 1) {
        return buildQuestion(category, randInt(2, 9) * 10, randInt(2, 9) * 10, '×', id); // 40 × 70
      } else if (type === 2) {
        return buildQuestion(category, randInt(2, 9) * 100, randInt(2, 9) * 10, '×', id); // 300 × 40
      } else if (type === 3) {
        const x = randInt(2, 9);
        const y = randInt(2, 9);
        return buildQuestion(category, x * y * 100, x * 10, '÷', id); // 4200 ÷ 60
      }
      return buildQuestion(category, randInt(2, 9) * 10, randInt(3, 9), '×', id); // 60 × 8
    }

    case 'mult_decomp': {
      if (Math.random() < 0.55) {
        return buildQuestion(category, randInt(23, 99), randInt(3, 9), '×', id); // 74 × 6
      }
      // friendly 2-digit × 2-digit: 11, 12, 15, 25 and multiples of 10
      const b = randomChoice([11, 12, 15, 25, 20, 30, 40, 50]);
      return buildQuestion(category, randInt(12, 40), b, '×', id);
    }

    case 'dec_addsub': {
      const type = randInt(1, 5);
      if (type === 1) {
        // tenths + tenths with regrouping, e.g. 3.6 + 2.7
        const A = randInt(11, 89);
        const B = randInt(Math.max(11, 20 - (A % 10)), 79);
        return buildQuestion(category, A / 10, B / 10, '+', id);
      } else if (type === 2) {
        // tenths - tenths with regrouping, e.g. 8.2 - 3.5
        const aT = randInt(3, 9);
        const aO = randInt(0, 5);
        const bT = randInt(1, aT - 1);
        const bO = randInt(aO + 1, 9);
        return buildQuestion(category, (aT * 10 + aO) / 10, (bT * 10 + bO) / 10, '-', id);
      } else if (type === 3) {
        // complement to a whole, e.g. 1 - 0.37 or 10 - 3.6
        if (Math.random() < 0.5) return buildQuestion(category, 1, randInt(11, 89) / 100, '-', id);
        return buildQuestion(category, 10, randInt(11, 89) / 10, '-', id);
      } else if (type === 4) {
        // hundredths + hundredths, e.g. 1.25 + 0.75
        return buildQuestion(category, randInt(110, 489) / 100, randInt(11, 189) / 100, '+', id);
      }
      // hundredths subtraction, e.g. 5.20 - 2.75
      const A = randInt(300, 899);
      const B = randInt(110, A - 110);
      return buildQuestion(category, A / 100, B / 100, '-', id);
    }

    case 'dec_muldiv': {
      const type = randInt(1, 6);
      if (type === 1) {
        // tenths x whole, e.g. 0.4 x 6, 2.5 x 4
        return buildQuestion(category, randInt(2, 49) / 10, randInt(3, 9), '×', id);
      } else if (type === 2) {
        // shift the point: 3.45 x 100
        return buildQuestion(category, randChoiceDecimal(), randomChoice([10, 100, 1000]), '×', id);
      } else if (type === 3) {
        // exact division: 4.8 / 4
        const divisor = randInt(2, 9);
        const a = cleanNum((randInt(2, 19) * divisor) / 10);
        return buildQuestion(category, a, divisor, '÷', id);
      } else if (type === 4) {
        // 47 / 10, 3.5 / 10
        const a = Math.random() < 0.5 ? randInt(12, 999) : randInt(12, 99) / 10;
        return buildQuestion(category, a, randomChoice([10, 100]), '÷', id);
      } else if (type === 5) {
        // tenths x tenths, e.g. 0.3 x 0.4 = 0.12
        return buildQuestion(category, randInt(2, 9) / 10, randInt(2, 9) / 10, '×', id);
      }
      // divide by a tenth with an exact quotient, e.g. 1.2 / 0.4 = 3
      const d = randInt(2, 9);
      const q = randInt(2, 9);
      return buildQuestion(category, cleanNum((d * q) / 10), d / 10, '÷', id);
    }

    case 'frac_pct': {
      if (Math.random() < 0.5) {
        const pair = randomChoice(FRACTION_BENCHMARKS);
        return buildQuestion(category, pair[0], pair[1], '→', id);
      }
      const p = randomChoice([10, 20, 25, 50, 75, 30, 40, 5]);
      const unit = 100 / gcd(p, 100);
      const whole = randInt(2, Math.floor(400 / unit)) * unit;
      return buildQuestion(category, p, whole, '%', id);
    }

    case 'order_ops': {
      const form = randomChoice(['o1', 'o2', 'o3', 'o4', 'o5']);
      const b = randInt(2, 9);
      const c = randInt(2, 9);
      let a: number;
      if (form === 'o1' || form === 'o3') a = randInt(2, 30);
      else if (form === 'o2') a = randInt(b * c + 1, b * c + 30);
      else if (form === 'o4') a = randInt(b + 1, b + 25);
      else a = randInt(2, 12);
      // Third operand is packed into operand2 as b * 10 + c (b, c are single digits).
      return buildQuestion(category, a, b * 10 + c, form, id);
    }
  }
}

function randChoiceDecimal(): number {
  return Math.random() < 0.5 ? randInt(11, 99) / 10 : randInt(101, 999) / 100;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Benchmark fractions a Grade 5 student should convert instantly. */
const FRACTION_BENCHMARKS: [number, number][] = [
  [1, 2], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 10], [3, 10], [7, 10],
  [1, 8], [3, 8], [5, 8],
];

function trailingZeros(n: number): number {
  let z = 0;
  while (n > 0 && n % 10 === 0) {
    n /= 10;
    z++;
  }
  return z;
}

/** "347" -> [300, 40, 7] (non-zero place-value parts). */
function placeParts(n: number): number[] {
  const parts: number[] = [];
  const h = Math.floor(n / 100) * 100;
  const t = Math.floor((n % 100) / 10) * 10;
  const o = n % 10;
  if (h) parts.push(h);
  if (t) parts.push(t);
  if (o) parts.push(o);
  return parts;
}

/**
 * Stable identity of a specific fact, e.g. "mult_facts:7×8".
 * Used by the fact-level spaced-repetition memory (src/factMemory.ts).
 */
export function factKeyOf(q: { category: CategoryId; operand1: number; operand2: number; operator: string }): string {
  return `${q.category}:${q.operand1}${q.operator}${q.operand2}`;
}

function computeAnswer(operator: string, a: number, b: number): number {
  const bb = Math.floor(b / 10);
  const cc = b % 10;
  switch (operator) {
    case '×': return a * b;
    case '÷': return a / b;
    case '+': return a + b;
    case '→': return a / b;
    case '%': return (a * b) / 100;
    case 'o1': return a + bb * cc;
    case 'o2': return a - bb * cc;
    case 'o3': return (a + bb) * cc;
    case 'o4': return (a - bb) * cc;
    case 'o5': return a * (bb + cc);
    default: return a - b;
  }
}

function promptOf(operator: string, a: number, b: number): string {
  const bb = Math.floor(b / 10);
  const cc = b % 10;
  switch (operator) {
    case '→': return `${a}/${b} as a decimal`;
    case '%': return `${a}% of ${b}`;
    case 'o1': return `${a} + ${bb} × ${cc}`;
    case 'o2': return `${a} - ${bb} × ${cc}`;
    case 'o3': return `(${a} + ${bb}) × ${cc}`;
    case 'o4': return `(${a} - ${bb}) × ${cc}`;
    case 'o5': return `${a} × (${bb} + ${cc})`;
    default: return `${fmtNum(a)} ${operator} ${fmtNum(b)}`;
  }
}

/** Running place-value steps, e.g. "347 + 200 = 547, then 547 + 80 = 627". */
function placeSteps(a: number, b: number, sign: 1 | -1): string {
  let run = a;
  const steps: string[] = [];
  for (const p of placeParts(b)) {
    const next = run + sign * p;
    steps.push(`${run} ${sign === 1 ? '+' : '-'} ${p} = ${next}`);
    run = next;
  }
  return steps.join(', then ');
}

/**
 * Rebuild a full Question (answer + strategy hint) from known operands.
 * Lets the adaptive engine re-serve the exact fact a child struggled with.
 * For order_ops the operator is a form code (o1..o5) and operand2 packs the
 * last two single-digit numbers as b * 10 + c.
 */
export function buildQuestion(
  category: CategoryId,
  operand1: number,
  operand2: number,
  operator: string,
  forcedId?: string
): Question {
  const id = forcedId ?? `${category}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const a = operand1;
  const b = operand2;
  const ans = cleanNum(computeAnswer(operator, a, b));
  let hint: string;

  switch (category) {
    case 'mult_facts': {
      hint = `${a} × ${b} = ${ans}`;
      const pick = (n: number) => (a === n ? b : a);
      if (a === 9 || b === 9) {
        const o = pick(9);
        hint = `💡 Strategy: 9 × ${o} is (10 × ${o}) - ${o} = ${10 * o} - ${o} = ${ans}`;
      } else if (a === 7 || b === 7) {
        const o = pick(7);
        hint = `💡 Strategy: 7 × ${o} = (5 × ${o}) + (2 × ${o}) = ${5 * o} + ${2 * o} = ${ans}`;
      } else if (a === 6 || b === 6) {
        const o = pick(6);
        hint = `💡 Strategy: 6 × ${o} = (5 × ${o}) + ${o} = ${5 * o} + ${o} = ${ans}`;
      } else if (a === 12 || b === 12) {
        const o = pick(12);
        hint = `💡 Strategy: 12 × ${o} = (10 × ${o}) + (2 × ${o}) = ${10 * o} + ${2 * o} = ${ans}`;
      } else if (a === 8 || b === 8) {
        const o = pick(8);
        hint = `💡 Strategy: 8 × ${o} = double (${o} × 4) = double ${o * 4} = ${ans}`;
      }
      break;
    }
    case 'div_facts':
      hint = `💡 Think inverse: What times ${b} equals ${a}? (${b} × ${ans} = ${a})`;
      break;
    case 'add_2digit':
      hint = `💡 Add by place value: ${placeSteps(a, b, 1)}`;
      break;
    case 'sub_2digit': {
      if (a === 100 || a === 1000) {
        hint = `💡 Count up to ${a}: ${b} + ${ans} = ${a}, so ${a} - ${b} = ${ans}`;
      } else {
        hint = `💡 Subtract by place value: ${placeSteps(a, b, -1)}`;
      }
      break;
    }
    case 'round_nums': {
      const za = trailingZeros(a);
      const zb = trailingZeros(b);
      if (operator === '×') {
        const sa = a / 10 ** za;
        const sb = b / 10 ** zb;
        hint = `💡 Multiply the front digits: ${sa} × ${sb} = ${sa * sb}, then add ${za + zb} zero${za + zb === 1 ? '' : 's'}: ${ans}`;
      } else if (operator === '÷') {
        const k = Math.min(za, zb);
        if (k > 0) {
          hint = `💡 Cancel ${k} zero${k === 1 ? '' : 's'} from both: ${a / 10 ** k} ÷ ${b / 10 ** k} = ${ans}`;
        } else {
          hint = `💡 Fast division: Divide ${a / 10} ÷ ${b} = ${ans / 10}, then add zero: ${ans}`;
        }
      } else {
        hint = `💡 Hundreds addition: ${a / 100} hundreds + ${b / 100} hundreds = ${ans / 100} hundreds (${ans})`;
      }
      break;
    }
    case 'mult_decomp': {
      const tens = Math.floor(a / 10) * 10;
      const units = a % 10;
      if (b === 11) {
        hint = `💡 × 11: (${a} × 10) + ${a} = ${a * 10} + ${a} = ${ans}`;
      } else if (b === 12) {
        hint = `💡 × 12: (${a} × 10) + (${a} × 2) = ${a * 10} + ${a * 2} = ${ans}`;
      } else if (b === 15) {
        hint = `💡 × 15: (${a} × 10) + (${a} × 5) = ${a * 10} + ${a * 5} = ${ans}`;
      } else if (b === 25) {
        hint = `💡 × 25 is a quarter of 100: ${a} × 100 ÷ 4 = ${a * 100} ÷ 4 = ${ans}`;
      } else if (b >= 20 && b % 10 === 0) {
        hint = `💡 ${a} × ${b / 10} = ${a * (b / 10)}, then add a zero: ${ans}`;
      } else if (b >= 10) {
        hint = `💡 Split ${b}: (${a} × ${Math.floor(b / 10) * 10}) + (${a} × ${b % 10}) = ${ans}`;
      } else {
        hint = `💡 Distributive property: (${tens} × ${b}) + (${units} × ${b}) = ${tens * b} + ${units * b} = ${ans}`;
      }
      break;
    }
    case 'dec_addsub': {
      if (operator === '+') {
        hint = `💡 Line up the decimal points: add the whole parts ${Math.trunc(a)} + ${Math.trunc(b)}, then the decimal parts ${fmtNum(a - Math.trunc(a))} + ${fmtNum(b - Math.trunc(b))}, so ${fmtNum(a)} + ${fmtNum(b)} = ${fmtNum(ans)}`;
      } else if (a === 1 || a === 10) {
        hint = `💡 Make ${a}: ${fmtNum(b)} needs ${fmtNum(ans)} more to reach ${a}, so ${a} - ${fmtNum(b)} = ${fmtNum(ans)}`;
      } else {
        hint = `💡 Line up the decimal points: subtract the whole parts first (${fmtNum(a)} - ${Math.trunc(b)} = ${fmtNum(a - Math.trunc(b))}), then take away ${fmtNum(b - Math.trunc(b))} to get ${fmtNum(ans)}`;
      }
      break;
    }
    case 'dec_muldiv': {
      const shift = Number.isInteger(b) && [10, 100, 1000].includes(b);
      if (operator === '×' && shift) {
        const places = String(b).length - 1;
        hint = `💡 × ${b}: move the decimal point ${places} place${places > 1 ? 's' : ''} to the right: ${fmtNum(a)} × ${b} = ${fmtNum(ans)}`;
      } else if (operator === '×' && !Number.isInteger(b)) {
        hint = `💡 Ignore the points: ${fmtNum(a * 10)} × ${fmtNum(b * 10)} = ${fmtNum(a * 10 * b * 10)}, then put the point back (2 decimal places): ${fmtNum(ans)}`;
      } else if (operator === '×') {
        hint = `💡 Ignore the point: ${fmtNum(a * 10)} × ${b} = ${fmtNum(a * 10 * b)}, then divide by 10: ${fmtNum(ans)}`;
      } else if (!Number.isInteger(b)) {
        hint = `💡 Multiply both by 10: ${fmtNum(a * 10)} ÷ ${fmtNum(b * 10)} = ${fmtNum(ans)}`;
      } else if (b === 10 || b === 100) {
        const places = String(b).length - 1;
        hint = `💡 ÷ ${b}: move the decimal point ${places} place${places > 1 ? 's' : ''} to the left: ${fmtNum(a)} ÷ ${b} = ${fmtNum(ans)}`;
      } else {
        hint = `💡 Think tenths: ${fmtNum(a * 10)} tenths ÷ ${b} = ${fmtNum(ans * 10)} tenths = ${fmtNum(ans)}`;
      }
      break;
    }
    case 'frac_pct': {
      if (operator === '→') {
        hint = `💡 ${a}/${b}: divide ${a} ÷ ${b} = ${fmtNum(ans)}. Remember 1/2 = 0.5, 1/4 = 0.25, 1/5 = 0.2, 1/8 = 0.125`;
      } else if (a === 10) {
        hint = `💡 10% means ÷ 10: ${b} ÷ 10 = ${fmtNum(ans)}`;
      } else if (a === 50) {
        hint = `💡 50% is half: half of ${b} is ${fmtNum(ans)}`;
      } else if (a === 25) {
        hint = `💡 25% is a quarter: ${b} ÷ 4 = ${fmtNum(ans)}`;
      } else if (a === 75) {
        hint = `💡 75% is 3 quarters: ${b} ÷ 4 = ${fmtNum(b / 4)}, × 3 = ${fmtNum(ans)}`;
      } else if (a % 10 === 0) {
        hint = `💡 ${a}% is ${a / 10} × 10%: 10% of ${b} is ${fmtNum(b / 10)}, × ${a / 10} = ${fmtNum(ans)}`;
      } else {
        hint = `💡 ${a}% is half of 10%: ${fmtNum(b / 10)} ÷ 2 = ${fmtNum(ans)}`;
      }
      break;
    }
    case 'order_ops': {
      const bb = Math.floor(b / 10);
      const cc = b % 10;
      if (operator === 'o1') {
        hint = `💡 Multiply first: ${bb} × ${cc} = ${bb * cc}, then add ${a}: ${a} + ${bb * cc} = ${ans}`;
      } else if (operator === 'o2') {
        hint = `💡 Multiply first: ${bb} × ${cc} = ${bb * cc}, then subtract: ${a} - ${bb * cc} = ${ans}`;
      } else if (operator === 'o3') {
        hint = `💡 Brackets first: ${a} + ${bb} = ${a + bb}, then × ${cc} = ${ans}`;
      } else if (operator === 'o4') {
        hint = `💡 Brackets first: ${a} - ${bb} = ${a - bb}, then × ${cc} = ${ans}`;
      } else {
        hint = `💡 Brackets first: ${bb} + ${cc} = ${bb + cc}, then ${a} × ${bb + cc} = ${ans}`;
      }
      break;
    }
    default:
      hint = `${a} ${operator} ${b} = ${ans}`;
  }

  return {
    id,
    category,
    prompt: promptOf(operator, a, b),
    operand1: a,
    operand2: b,
    operator,
    correctAnswer: ans,
    hint,
    targetLatencyMs: itemTargetMs({ category, operand1: a, operand2: b, operator, correctAnswer: ans }),
  };
}
