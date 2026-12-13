// Shared types of the architecture puzzle. Pure data: imported by the board
// editor (client), the save hooks (server) and the simulation alike.

export type BehaviorKindCode = 'source' | 'processor' | 'balancer' | 'cache' | 'queue';
export type TrafficPatternCode = 'constant' | 'spike';
export type GoalKindCode = 'success_rate' | 'success_rate_after_event' | 'max_monthly_cost' | 'require_reach';

/** One part placed on the board. `key` is unique inside a layout: the part's name (stage_event.target_node_key names one). */
export type LayoutNode = {
  key: string;
  partTypeId: string;
  col: number;
  row: number;
  /** Pre-placed and fixed by the stage: the player may not move or remove it. */
  locked?: boolean;
};

export type LayoutEdge = { from: string; to: string };

/** A board as JSON text: board.layout (stageId null), drill.layout and user_stage_progress.cleared_layout (the stage played). */
export type Layout = {
  stageId: string | null;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
};

export type PartInfo = {
  id: string;
  code: string;
  name: string;
  roleText: string;
  behaviorKind: BehaviorKindCode;
  /** behavior_params parsed: capacity, hitRate, bufferSize ... */
  params: Record<string, number>;
  monthlyCost: number;
  /** null = no limit */
  maxOutgoing: number | null;
  /** part_type ids this part may connect to (part_connection_rule) */
  connectableTo: string[];
  iconUrl: string | null;
};

export type StageEventInfo = {
  tick: number;
  /** Named pre-placed node (layout key), or null when the event targets a part type. */
  nodeKey: string | null;
  partTypeId: string | null;
  count: number | null;
  /** null = never recovers */
  recoverAtTick: number | null;
};

export type StageGoalInfo = {
  kind: GoalKindCode;
  /** success_rate*: a ratio (0.95) — a value above 1 is read as a percentage. max_monthly_cost: yen. */
  value: number | null;
  /** require_reach: the part type requests must reach */
  partTypeId: string | null;
};

/** Everything the editor, the rules and the simulation need about one stage. */
export type StageConfig = {
  stageId: string;
  code: string;
  title: string;
  story: string | null;
  gridCols: number;
  gridRows: number;
  ticks: number;
  trafficPattern: TrafficPatternCode;
  trafficParams: Record<string, number>;
  /** Every part that may appear on this stage's board (available + pre-placed). */
  parts: PartInfo[];
  /** Placement limits; max_count includes the pre-placed ones. */
  available: { partTypeId: string; maxCount: number }[];
  /** The stage's pre-placed board as a layout (stageId set). */
  preplaced: Layout;
  events: StageEventInfo[];
  goals: StageGoalInfo[];
};

export type QuizInfo = {
  question: string;
  explanation: string | null;
  choices: { id: string; text: string; correct: boolean }[];
};

/** What follows a clear (requirements §4-6, §4-7), for the caller (lib/puzzle/after_clear.ts). */
export type AfterClearInfo = {
  /** null: the stage has no quiz, or the caller may not read quizzes. */
  quiz: QuizInfo | null;
  /** The caller's own record of the stage; null when there is none (or it may not be read). */
  progress: { clearedAt: string | null; bestCost: number | null } | null;
  /** The next published stage in (chapter.sort_order, stage.sort_order) order, or null. */
  nextStage: { id: string; code: string; title: string } | null;
};
