export type CategoryId =
  | 'mult_facts'   // 基础乘法口诀 1-12
  | 'div_facts'    // 表内除法与逆运算
  | 'add_2digit'   // 两位数心算加法 (进位/不进位)
  | 'sub_2digit'   // 两位数心算减法 (退位/跨十百)
  | 'round_nums'   // 整十整百大数速算
  | 'mult_decomp'  // 一位数乘两位数心算拆分
  | 'dec_addsub'   // 小数加减 (十分位/百分位)
  | 'dec_muldiv'   // 小数乘除 (小数×小数、÷小数、×10/100、÷10/100)
  | 'frac_pct'     // 基准分数转小数、整百整十百分数
  | 'order_ops';   // 运算顺序 (括号、先乘除后加减)

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  nameEn: string;
  badge: string;
  description: string;
  targetLatencyMs: number; // 目标流利度用时 (毫秒)
  commonBottleneck: string;
}

export interface Question {
  id: string;
  category: CategoryId;
  prompt: string;
  operand1: number;
  operand2: number;
  operator: string;
  correctAnswer: number;
  hint: string; // 认知拆解提示 (Phase 2 Derived Fact Strategy)
  targetLatencyMs: number;
}

export interface AttemptLog {
  questionId: string;
  category: CategoryId;
  prompt: string;
  operand1: number;
  operand2: number;
  operator: string;
  correctAnswer: number;
  userAnswer: number;
  isCorrect: boolean;
  latencyMs: number;        // 总答题用时 (毫秒)
  firstKeyLatencyMs?: number; // 首次击键用时 (毫秒，纯认知提取延迟)
  timestamp: number;
}

export interface CategoryStat {
  category: CategoryId;
  attemptsCount: number;
  correctCount: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  recentErrors: number;
}

export interface SessionResult {
  sessionId: string;
  timestamp: number;
  dateStr: string;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  avgLatencyMs: number;
  fastestLatencyMs: number;
  categoryStats: Record<CategoryId, CategoryStat>;
  slowQuestions: AttemptLog[];
  attempts: AttemptLog[];
}
