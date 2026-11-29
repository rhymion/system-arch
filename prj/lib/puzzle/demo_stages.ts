// Demo content of the architecture puzzle, following spec/requirements.md §5 (parts) and
// §9 (10 stages). Shared by scripts/seed-demo.ts (writes it to the database) and
// lib/puzzle/demo_stages.test.ts (checks that every stage has a configuration that clears and
// an obviously bad one that does not — requirements §14).
//
// Parts are referred to by code here; toStageConfig() builds the StageConfig the rules and the
// simulation use, with the part code standing in for the part_type id.

import type {
  BehaviorKindCode, GoalKindCode, Layout, LayoutEdge, LayoutNode, PartInfo, StageConfig, TrafficPatternCode,
} from './types';

export type DemoPart = {
  code: string;
  name: string;
  roleText: string;
  behaviorKind: BehaviorKindCode;
  params: Record<string, number>;
  monthlyCost: number;
  maxOutgoing: number | null;
  examples: string[];
  connectsTo: string[];
};

// requirements §5. Amounts are fictional; what matters is how they compare.
export const DEMO_PARTS: DemoPart[] = [
  {
    code: 'user', name: 'ユーザー', roleText: 'リクエストを出す',
    behaviorKind: 'source', params: {}, monthlyCost: 0, maxOutgoing: 1,
    examples: [], connectsTo: ['load_balancer', 'webserver', 'queue'],
  },
  {
    code: 'webserver', name: 'Webサーバー', roleText: 'リクエストを処理する',
    behaviorKind: 'processor', params: { capacity: 100 }, monthlyCost: 10000, maxOutgoing: 1,
    examples: ['EC2', 'Cloud Run'], connectsTo: ['database', 'cache'],
  },
  {
    code: 'database', name: 'データベース', roleText: 'データを保存する',
    behaviorKind: 'processor', params: { capacity: 150 }, monthlyCost: 30000, maxOutgoing: 0,
    examples: ['RDS', 'Cloud SQL'], connectsTo: [],
  },
  {
    code: 'load_balancer', name: 'ロードバランサー', roleText: '複数サーバーに振り分ける',
    behaviorKind: 'balancer', params: { capacity: 1000 }, monthlyCost: 10000, maxOutgoing: null,
    examples: ['ALB', 'Cloud Load Balancing'], connectsTo: ['webserver'],
  },
  {
    code: 'cache', name: 'キャッシュ', roleText: 'よく使うデータを手前で返す',
    behaviorKind: 'cache', params: { capacity: 1000, hitRate: 0.8 }, monthlyCost: 10000, maxOutgoing: 1,
    examples: ['ElastiCache', 'Memorystore'], connectsTo: ['database'],
  },
  {
    code: 'queue', name: 'キュー', roleText: '急増したリクエストをためて、あとで順番に流す',
    behaviorKind: 'queue', params: { bufferSize: 1000 }, monthlyCost: 5000, maxOutgoing: 1,
    examples: ['SQS', 'Pub/Sub'], connectsTo: ['load_balancer', 'webserver'],
  },
];

export const DEMO_CHAPTERS = [
  { sortOrder: 1, title: 'つなぐ', description: '部品を置いてつなぎ、リクエストを最後まで通す。身につくこと：部品の名前と役割。' },
  { sortOrder: 2, title: '条件を満たす', description: '「○rpsをさばく」「月○円以内」などの条件をクリアする構成を作る。身につくこと：コスト・速さ・落ちにくさのトレードオフ。' },
  { sortOrder: 3, title: '直す', description: '最初から置いてあるダメな構成の弱点を見つけて直す。身につくこと：ボトルネック、単一障害点、ムダなコストの見抜き方。' },
];

type BoardSpec = { nodes: [key: string, part: string, col: number, row: number, locked?: boolean][]; edges: [string, string][] };

export type DemoStage = {
  chapter: number;
  sortOrder: number;
  code: string;
  title: string;
  story: string;
  traffic: { pattern: TrafficPatternCode; params: Record<string, number> };
  unlock: string | null;
  preplaced: BoardSpec;
  available: Record<string, number>;
  events: { tick: number; node?: string; part?: string; count?: number; recoverAt?: number }[];
  goals: { kind: GoalKindCode; value?: number; part?: string }[];
  card: { title: string; content: string } | null;
  quiz: { question: string; choices: [string, boolean][]; explanation: string };
  /** A configuration that clears the stage, and one that obviously does not. */
  checks: { expected: 'clear' | 'fail'; note: string; board: BoardSpec }[];
};

export const GRID_COLS = 4;
export const GRID_ROWS = 6;
export const TICKS = 30;
const QUESTION = 'この構成をひとことで言うと？';

// The user is given on every stage, fixed at the top of the board.
const USER: BoardSpec['nodes'][number] = ['user-1', 'user', 1, 0, true];

export const DEMO_STAGES: DemoStage[] = [
  // ── 1. つなぐ ──────────────────────────────────────────────────────────────
  {
    chapter: 1, sortOrder: 1, code: '1-1', title: 'ユーザーのリクエストをサーバーまで届けよう',
    story: 'お店のサイトを公開した。まずはユーザーのリクエストを受け取って処理する場所が必要だ。',
    traffic: { pattern: 'constant', params: { rps: 50 } },
    unlock: 'webserver',
    preplaced: { nodes: [USER], edges: [] },
    available: { webserver: 1 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }],
    card: {
      title: 'Webサーバー',
      content: 'リクエストを受け取って処理し、結果を返す部品。1台が1秒にさばける量（このゲームでは 100 rps）を超えると、あふれた分は失敗になる。\n実サービス例：EC2 など',
    },
    quiz: {
      question: QUESTION,
      choices: [
        ['ユーザーのリクエストをWebサーバーが受け取って処理する', true],
        ['ユーザーが直接データを保存している', false],
        ['リクエストを複数のサーバーに振り分けている', false],
      ],
      explanation: 'Webサーバーはリクエストの受け口。ここで処理して結果を返す。',
    },
    checks: [
      { expected: 'clear', note: 'ユーザー → Webサーバー', board: { nodes: [USER, ['webserver-1', 'webserver', 1, 2]], edges: [['user-1', 'webserver-1']] } },
      { expected: 'fail', note: 'どこにもつながっていない', board: { nodes: [USER, ['webserver-1', 'webserver', 1, 2]], edges: [] } },
    ],
  },
  {
    chapter: 1, sortOrder: 2, code: '1-2', title: '会員情報を保存したい',
    story: '会員登録を始めたい。登録された情報を、サーバーの後ろでちゃんと保存しておこう。',
    traffic: { pattern: 'constant', params: { rps: 50 } },
    unlock: 'database',
    preplaced: { nodes: [USER], edges: [] },
    available: { webserver: 1, database: 1 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }, { kind: 'require_reach', part: 'database' }],
    card: {
      title: 'データベース',
      content: 'データを保存し、問い合わせに答える部品。Webサーバーの後ろに置き、保存や検索が必要なリクエストを受け取る。このゲームでは 150 rps まで処理できる。\n実サービス例：RDS など',
    },
    quiz: {
      question: QUESTION,
      choices: [
        ['Webサーバーが受けたリクエストを、データベースに保存している', true],
        ['データベースがリクエストを直接受け取っている', false],
        ['Webサーバーを2台にして負荷を分けている', false],
      ],
      explanation: 'ユーザー → Webサーバー → データベース が基本の形。保存はデータベースの仕事。',
    },
    checks: [
      {
        expected: 'clear', note: 'ユーザー → Web → DB',
        board: { nodes: [USER, ['webserver-1', 'webserver', 1, 2], ['database-1', 'database', 1, 4]], edges: [['user-1', 'webserver-1'], ['webserver-1', 'database-1']] },
      },
      { expected: 'fail', note: 'データベースまで届いていない', board: { nodes: [USER, ['webserver-1', 'webserver', 1, 2]], edges: [['user-1', 'webserver-1']] } },
    ],
  },
  {
    chapter: 1, sortOrder: 3, code: '1-3', title: 'アクセスが増えて1台じゃ足りない',
    story: 'テレビで紹介されてアクセスが5倍に。Webサーバー1台ではさばききれない。',
    traffic: { pattern: 'constant', params: { rps: 250 } },
    unlock: 'load_balancer',
    preplaced: { nodes: [USER], edges: [] },
    available: { load_balancer: 1, webserver: 3 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }],
    card: {
      title: 'ロードバランサー',
      content: 'リクエストを後ろの複数のサーバーに均等に振り分ける部品。サーバーを足すだけでさばける量を増やせる（水平スケール）。このゲームでは 1000 rps まで振り分けられる。\n実サービス例：ALB など',
    },
    quiz: {
      question: QUESTION,
      choices: [
        ['ロードバランサーで、複数のWebサーバーに負荷を分けている', true],
        ['1台のWebサーバーを速いものに替えている', false],
        ['リクエストをためておいて、あとで処理している', false],
      ],
      explanation: '同じ役割のサーバーを並べて、ロードバランサーで振り分けるのが水平スケール。',
    },
    checks: [
      {
        expected: 'clear', note: 'LB + Web 3台',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 0, 3], ['webserver-2', 'webserver', 1, 3], ['webserver-3', 'webserver', 2, 3]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3']],
        },
      },
      { expected: 'fail', note: 'Web 1台だけ', board: { nodes: [USER, ['webserver-1', 'webserver', 1, 2]], edges: [['user-1', 'webserver-1']] } },
    ],
  },
  {
    chapter: 1, sortOrder: 4, code: '1-4', title: 'データベースが詰まっている',
    story: '商品ページを見る人が増えて、データベースが追いつかなくなった。毎回データベースまで聞きに行かなくてもいい方法はないか。',
    traffic: { pattern: 'constant', params: { rps: 300 } },
    unlock: 'cache',
    preplaced: { nodes: [USER], edges: [] },
    available: { load_balancer: 1, webserver: 4, cache: 1, database: 1 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }, { kind: 'require_reach', part: 'database' }],
    card: {
      title: 'キャッシュ',
      content: 'よく使うデータを手前で覚えておき、すぐに返す部品。このゲームでは 80% をここで返し、残りの 20% だけデータベースへ流す。\n実サービス例：ElastiCache など',
    },
    quiz: {
      question: QUESTION,
      choices: [
        ['キャッシュで答えを返して、データベースへの負荷を減らしている', true],
        ['データベースを2台にして負荷を分けている', false],
        ['Webサーバーを減らしてコストを下げている', false],
      ],
      explanation: 'よく使う答えをキャッシュが返すので、データベースに届くのは一部だけになる。',
    },
    checks: [
      {
        expected: 'clear', note: 'LB + Web 3台 → キャッシュ → DB',
        board: {
          nodes: [
            USER, ['load_balancer-1', 'load_balancer', 1, 1],
            ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2],
            ['cache-1', 'cache', 1, 3], ['database-1', 'database', 1, 5],
          ],
          edges: [
            ['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'],
            ['webserver-1', 'cache-1'], ['webserver-2', 'cache-1'], ['webserver-3', 'cache-1'], ['cache-1', 'database-1'],
          ],
        },
      },
      {
        expected: 'fail', note: 'キャッシュなしで DB が詰まる',
        board: {
          nodes: [
            USER, ['load_balancer-1', 'load_balancer', 1, 1],
            ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2], ['database-1', 'database', 1, 4],
          ],
          edges: [
            ['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'],
            ['webserver-1', 'database-1'], ['webserver-2', 'database-1'], ['webserver-3', 'database-1'],
          ],
        },
      },
    ],
  },

  // ── 2. 条件を満たす ────────────────────────────────────────────────────────
  {
    chapter: 2, sortOrder: 1, code: '2-1', title: '500 rps を月10万円以内でさばこう',
    story: 'キャンペーンで 500 rps が見込まれる。でも予算は月10万円まで。足りなすぎず、多すぎない構成を考えよう。',
    traffic: { pattern: 'constant', params: { rps: 500 } },
    unlock: null,
    preplaced: { nodes: [USER], edges: [] },
    available: { load_balancer: 1, webserver: 6, cache: 1, database: 1 },
    events: [],
    goals: [
      { kind: 'success_rate', value: 0.95 },
      { kind: 'max_monthly_cost', value: 100000 },
      { kind: 'require_reach', part: 'database' },
    ],
    card: null,
    quiz: {
      question: QUESTION,
      choices: [
        ['必要な分だけサーバーを並べ、キャッシュでDBの負荷を減らして予算内に収めた', true],
        ['サーバーをできるだけたくさん並べて、絶対に落ちないようにした', false],
        ['データベースだけで全部のリクエストを受け止めた', false],
      ],
      explanation: '性能が足りないと失敗が増え、多すぎるとお金がかかる。条件を満たすちょうどいい量を探すのがポイント。',
    },
    checks: [
      {
        expected: 'clear', note: 'LB + Web 5台 + キャッシュ + DB（ちょうど10万円）',
        board: {
          nodes: [
            USER, ['load_balancer-1', 'load_balancer', 1, 1],
            ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2], ['webserver-4', 'webserver', 3, 2], ['webserver-5', 'webserver', 0, 3],
            ['cache-1', 'cache', 2, 4], ['database-1', 'database', 2, 5],
          ],
          edges: [
            ['user-1', 'load_balancer-1'],
            ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'], ['load_balancer-1', 'webserver-4'], ['load_balancer-1', 'webserver-5'],
            ['webserver-1', 'cache-1'], ['webserver-2', 'cache-1'], ['webserver-3', 'cache-1'], ['webserver-4', 'cache-1'], ['webserver-5', 'cache-1'],
            ['cache-1', 'database-1'],
          ],
        },
      },
      {
        expected: 'fail', note: 'Web 6台で予算オーバー',
        board: {
          nodes: [
            USER, ['load_balancer-1', 'load_balancer', 1, 1],
            ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2], ['webserver-4', 'webserver', 3, 2], ['webserver-5', 'webserver', 0, 3], ['webserver-6', 'webserver', 1, 3],
            ['cache-1', 'cache', 2, 4], ['database-1', 'database', 2, 5],
          ],
          edges: [
            ['user-1', 'load_balancer-1'],
            ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'], ['load_balancer-1', 'webserver-4'], ['load_balancer-1', 'webserver-5'], ['load_balancer-1', 'webserver-6'],
            ['webserver-1', 'cache-1'], ['webserver-2', 'cache-1'], ['webserver-3', 'cache-1'], ['webserver-4', 'cache-1'], ['webserver-5', 'cache-1'], ['webserver-6', 'cache-1'],
            ['cache-1', 'database-1'],
          ],
        },
      },
    ],
  },
  {
    chapter: 2, sortOrder: 2, code: '2-2', title: 'サーバーが1台止まっても止まらない構成にしよう',
    story: '深夜にサーバーが1台止まってサービス全体が止まった。もう止めたくない。',
    traffic: { pattern: 'constant', params: { rps: 200 } },
    unlock: null,
    preplaced: { nodes: [USER], edges: [] },
    available: { load_balancer: 1, webserver: 3 },
    events: [{ tick: 10, part: 'webserver', count: 1 }],
    goals: [{ kind: 'success_rate_after_event', value: 0.95 }, { kind: 'max_monthly_cost', value: 100000 }],
    card: null,
    quiz: {
      question: QUESTION,
      choices: [
        ['サーバーを複数台にして、1台止まっても残りで動くようにした', true],
        ['サーバーを速いものに替えて、止まらないようにした', false],
        ['データベースを増やして、サーバーの代わりにした', false],
      ],
      explanation: '1台止まっても全体が止まらないように、同じ役割を複数用意することを冗長化っていう。',
    },
    checks: [
      {
        expected: 'clear', note: 'LB + Web 3台（1台止まっても 200 rps）',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 0, 3], ['webserver-2', 'webserver', 1, 3], ['webserver-3', 'webserver', 2, 3]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3']],
        },
      },
      {
        expected: 'fail', note: 'Web 2台だと1台止まったら足りない',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 0, 3], ['webserver-2', 'webserver', 1, 3]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2']],
        },
      },
    ],
  },
  {
    chapter: 2, sortOrder: 3, code: '2-3', title: 'セールで一瞬だけアクセスが急増する',
    story: 'タイムセールの開始直後だけ、アクセスが4倍に跳ね上がる。そのためだけにサーバーを増やすのはもったいない。',
    traffic: { pattern: 'spike', params: { baseRps: 100, peakRps: 400, startTick: 10, durationTicks: 3 } },
    unlock: 'queue',
    preplaced: { nodes: [USER], edges: [] },
    available: { queue: 1, load_balancer: 1, webserver: 4 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }, { kind: 'max_monthly_cost', value: 40000 }],
    card: {
      title: 'キュー',
      content: '急増したリクエストをいったんためて、後ろの部品がさばける速さで順番に流す部品。ためられる量には上限がある。一瞬の山を、時間をずらしてさばける。\n実サービス例：SQS など',
    },
    quiz: {
      question: QUESTION,
      choices: [
        ['キューで一瞬の急増をため、サーバーが処理できる速さで流した', true],
        ['ピークに合わせてサーバーをたくさん用意した', false],
        ['急増したリクエストはあきらめて捨てた', false],
      ],
      explanation: 'ピークに合わせてサーバーを増やすとふだんはムダになる。キューでならせば、少ないサーバーでさばける。',
    },
    checks: [
      {
        expected: 'clear', note: 'キュー → LB → Web 2台',
        board: {
          nodes: [USER, ['queue-1', 'queue', 1, 1], ['load_balancer-1', 'load_balancer', 1, 2], ['webserver-1', 'webserver', 0, 4], ['webserver-2', 'webserver', 2, 4]],
          edges: [['user-1', 'queue-1'], ['queue-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2']],
        },
      },
      {
        expected: 'fail', note: 'キューなしではピークがこぼれる',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 0, 3], ['webserver-2', 'webserver', 2, 3]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2']],
        },
      },
    ],
  },

  // ── 3. 直す ────────────────────────────────────────────────────────────────
  {
    chapter: 3, sortOrder: 1, code: '3-1', title: 'ロードバランサーはあるのに、なぜか落ちる',
    story: 'ロードバランサーを入れたのに、Webサーバーが1台止まったらサービスが全部止まった。どこが弱いのか見つけて直そう。',
    traffic: { pattern: 'constant', params: { rps: 150 } },
    unlock: null,
    preplaced: {
      nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 1, 3, true]],
      edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1']],
    },
    available: { load_balancer: 1, webserver: 3 },
    events: [{ tick: 10, node: 'webserver-1' }],
    goals: [{ kind: 'success_rate_after_event', value: 0.95 }],
    card: null,
    quiz: {
      question: QUESTION,
      choices: [
        ['ロードバランサーの後ろを複数台にして、単一障害点をなくした', true],
        ['ロードバランサーを2台にした', false],
        ['Webサーバーを速いものに替えた', false],
      ],
      explanation: '1つ止まると全体が止まる場所を単一障害点という。ロードバランサーがあっても、後ろが1台だけなら意味がない。',
    },
    checks: [
      {
        expected: 'clear', note: 'Web を足して 3台に',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 1, 3, true], ['webserver-2', 'webserver', 0, 3], ['webserver-3', 'webserver', 2, 3]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3']],
        },
      },
      {
        expected: 'fail', note: '最初のまま',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 1, 3, true]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1']],
        },
      },
    ],
  },
  {
    chapter: 3, sortOrder: 2, code: '3-2', title: 'サーバーを増やしたのに遅いまま',
    story: 'Webサーバーを3台に増やしたのに、エラーが減らない。本当に詰まっているのはどこだろう。',
    traffic: { pattern: 'constant', params: { rps: 250 } },
    unlock: null,
    preplaced: {
      nodes: [
        USER, ['load_balancer-1', 'load_balancer', 1, 1],
        ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2],
        ['database-1', 'database', 1, 5],
      ],
      edges: [
        ['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'],
        ['webserver-1', 'database-1'], ['webserver-2', 'database-1'], ['webserver-3', 'database-1'],
      ],
    },
    available: { load_balancer: 1, webserver: 4, cache: 1, database: 1 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }, { kind: 'require_reach', part: 'database' }],
    card: null,
    quiz: {
      question: QUESTION,
      choices: [
        ['詰まっていたデータベースの手前にキャッシュを置いた', true],
        ['Webサーバーをさらに増やした', false],
        ['ロードバランサーを外した', false],
      ],
      explanation: '全体の速さは一番遅いところで決まる（ボトルネック）。サーバーではなく、データベースが詰まっていた。',
    },
    checks: [
      {
        expected: 'clear', note: 'Web → キャッシュ → DB につなぎ直す',
        board: {
          nodes: [
            USER, ['load_balancer-1', 'load_balancer', 1, 1],
            ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2],
            ['cache-1', 'cache', 1, 3], ['database-1', 'database', 1, 5],
          ],
          edges: [
            ['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'],
            ['webserver-1', 'cache-1'], ['webserver-2', 'cache-1'], ['webserver-3', 'cache-1'], ['cache-1', 'database-1'],
          ],
        },
      },
      {
        expected: 'fail', note: 'Web を4台に増やしても DB が詰まったまま',
        board: {
          nodes: [
            USER, ['load_balancer-1', 'load_balancer', 1, 1],
            ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2], ['webserver-4', 'webserver', 3, 2],
            ['database-1', 'database', 1, 5],
          ],
          edges: [
            ['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'], ['load_balancer-1', 'webserver-4'],
            ['webserver-1', 'database-1'], ['webserver-2', 'database-1'], ['webserver-3', 'database-1'], ['webserver-4', 'database-1'],
          ],
        },
      },
    ],
  },
  {
    chapter: 3, sortOrder: 3, code: '3-3', title: 'ちゃんと動くけど、お金がかかりすぎ',
    story: '心配でサーバーをたくさん並べたら、毎月の請求が大変なことに。性能を保ったまま、ムダを削ろう。',
    traffic: { pattern: 'constant', params: { rps: 150 } },
    unlock: null,
    preplaced: {
      nodes: [
        USER, ['load_balancer-1', 'load_balancer', 1, 1],
        ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2], ['webserver-3', 'webserver', 2, 2],
        ['webserver-4', 'webserver', 3, 2], ['webserver-5', 'webserver', 0, 3], ['webserver-6', 'webserver', 1, 3],
      ],
      edges: [
        ['user-1', 'load_balancer-1'],
        ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2'], ['load_balancer-1', 'webserver-3'],
        ['load_balancer-1', 'webserver-4'], ['load_balancer-1', 'webserver-5'], ['load_balancer-1', 'webserver-6'],
      ],
    },
    available: { load_balancer: 1, webserver: 6 },
    events: [],
    goals: [{ kind: 'success_rate', value: 0.95 }, { kind: 'max_monthly_cost', value: 40000 }],
    card: null,
    quiz: {
      question: QUESTION,
      choices: [
        ['必要な台数だけ残して、ムダなサーバーを減らした', true],
        ['サーバーをもっと増やして余裕を持たせた', false],
        ['ロードバランサーを外して全部を1台に集めた', false],
      ],
      explanation: '150 rps なら 100 rps のサーバー2台で足りる。余りすぎた分はムダなコスト。',
    },
    checks: [
      {
        expected: 'clear', note: 'LB + Web 2台に減らす（3万円）',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 0, 2], ['webserver-2', 'webserver', 1, 2]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1'], ['load_balancer-1', 'webserver-2']],
        },
      },
      {
        expected: 'fail', note: 'Web 1台まで減らすと足りない',
        board: {
          nodes: [USER, ['load_balancer-1', 'load_balancer', 1, 1], ['webserver-1', 'webserver', 0, 2]],
          edges: [['user-1', 'load_balancer-1'], ['load_balancer-1', 'webserver-1']],
        },
      },
    ],
  },
];

/** Board spec → layout. `partId` maps a part code to the id to store (the code itself in tests). */
export function toLayout(spec: BoardSpec, stageId: string | null, partId: (code: string) => string): Layout {
  const nodes: LayoutNode[] = spec.nodes.map(([key, part, col, row, locked]) => ({
    key, partTypeId: partId(part), col, row, ...(locked ? { locked: true } : {}),
  }));
  const edges: LayoutEdge[] = spec.edges.map(([from, to]) => ({ from, to }));
  return { stageId, nodes, edges };
}

/** The StageConfig of a demo stage, with part codes as ids (for tests; no database). */
export function toStageConfig(stage: DemoStage): StageConfig {
  const id = (code: string) => code;
  const used = new Set<string>([
    ...Object.keys(stage.available),
    ...stage.preplaced.nodes.map((n) => n[1]),
  ]);
  const parts: PartInfo[] = DEMO_PARTS.filter((p) => used.has(p.code)).map((p) => ({
    id: p.code,
    code: p.code,
    name: p.name,
    roleText: p.roleText,
    behaviorKind: p.behaviorKind,
    params: p.params,
    monthlyCost: p.monthlyCost,
    maxOutgoing: p.maxOutgoing,
    connectableTo: p.connectsTo,
    iconUrl: null,
  }));
  return {
    stageId: stage.code,
    code: stage.code,
    title: stage.title,
    story: stage.story,
    gridCols: GRID_COLS,
    gridRows: GRID_ROWS,
    ticks: TICKS,
    trafficPattern: stage.traffic.pattern,
    trafficParams: stage.traffic.params,
    parts,
    available: Object.entries(stage.available).map(([code, maxCount]) => ({ partTypeId: id(code), maxCount })),
    preplaced: toLayout(stage.preplaced, stage.code, id),
    events: stage.events.map((e) => ({
      tick: e.tick,
      nodeKey: e.node ?? null,
      partTypeId: e.part ? id(e.part) : null,
      count: e.node ? null : (e.count ?? 1),
      recoverAtTick: e.recoverAt ?? null,
    })),
    goals: stage.goals.map((g) => ({ kind: g.kind, value: g.value ?? null, partTypeId: g.part ? id(g.part) : null })),
  };
}
