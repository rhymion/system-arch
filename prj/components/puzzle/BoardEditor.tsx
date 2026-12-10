'use client';

// The board of a user_draft: shows the stage's task, lets the player place parts and connect
// them by tapping only (requirements §8), checks the placement rules as they go, and runs the
// simulation with a playback (requirements §4, §7). After a clear, ClearPanel asks the stage's
// quiz and leads to the next stage; once the player has a recorded clear of the stage, it shows
// the record and the way on even before a run. Read-only when `onChange` is not given (the view
// page): the board and the "実行" button only. On the edit form `draftId` is given, and "Next
// stage" saves the board first.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import AppAlert from '@/components/ui/AppAlert';
import AppButton from '@/components/ui/AppButton';
import AppChip from '@/components/ui/AppChip';
import AppStack from '@/components/ui/AppStack';
import AppText from '@/components/ui/AppText';
import BoardSvg from './BoardSvg';
import ClearPanel, { type ClearPanelSave } from './ClearPanel';
import { getStageConfig } from '@/lib/puzzle/actions';
import {
  addEdge, addNode, monthlyCost, nextNodeKey, nodeAt, parseLayout, removeEdge, removeNode, serializeLayout,
} from '@/lib/puzzle/layout';
import { edgeProblem, remainingByPart, ruleMessageKey, validateLayout, type RuleIssue } from '@/lib/puzzle/rules';
import { asRatio, simulate, type SimulationResult } from '@/lib/puzzle/simulate';
import type { Layout, LayoutEdge, StageConfig, StageGoalInfo } from '@/lib/puzzle/types';

const SPEEDS = { normal: 400, fast: 200 } as const;
type Speed = keyof typeof SPEEDS;

export type BoardEditorProps = {
  value: string;
  onChange?: (value: string) => void;
  /** The draft being edited (edit form only): lets "Next stage" save the board first. */
  draftId?: string;
};

const yen = (n: number) => n.toLocaleString('ja-JP');
const pct = (r: number) => (Math.round(r * 1000) / 10).toString();

export default function BoardEditor({ value, onChange, draftId }: BoardEditorProps) {
  const t = useTranslations('PuzzleBoard');
  const tv = useTranslations('ValidationMessages');
  const editable = Boolean(onChange);

  const [layout, setLayout] = useState<Layout | null>(() => parseLayout(value));
  // The layout as stored when the editor opened: "Next stage" saves only over this one.
  const [baseLayout] = useState(value);
  const [config, setConfig] = useState<StageConfig | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [placing, setPlacing] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<LayoutEdge | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [tickIndex, setTickIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>('normal');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stageId = layout?.stageId ?? null;

  useEffect(() => {
    if (!stageId) return;
    let cancelled = false;
    getStageConfig(stageId)
      .then((c) => {
        if (cancelled) return;
        setConfig(c);
        setLoadError(c === null);
      })
      .catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, [stageId]);

  // Playback: advance one tick per interval until the end.
  useEffect(() => {
    if (!playing || !result) return;
    timer.current = setInterval(() => {
      setTickIndex((i) => {
        if (i + 1 >= result.ticks.length) {
          setPlaying(false);
          return result.ticks.length - 1;
        }
        return i + 1;
      });
    }, SPEEDS[speed]);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, result, speed]);

  const commit = useCallback((next: Layout) => {
    setLayout(next);
    setResult(null);
    setPlaying(false);
    onChange?.(serializeLayout(next));
  }, [onChange]);

  const clearSelection = () => {
    setPlacing(null);
    setSelectedNode(null);
    setSelectedEdge(null);
  };

  const issueText = useCallback((issue: RuleIssue) => tv(ruleMessageKey(issue.code), issue.args), [tv]);
  const issues = useMemo(() => (layout && config ? validateLayout(layout, config) : []), [layout, config]);
  const remaining = useMemo(() => (layout && config ? remainingByPart(layout, config) : new Map<string, number>()), [layout, config]);
  const partById = useMemo(() => new Map((config?.parts ?? []).map((p) => [p.id, p])), [config]);

  if (layout === null) return <AppAlert severity="warning">{tv('boardLayoutMalformed')}</AppAlert>;
  if (!stageId) return <AppAlert severity="info">{t('noStage')}</AppAlert>;
  if (loadError) return <AppAlert severity="error">{t('loadFailed')}</AppAlert>;
  if (!config) return <AppText variant="body2">{t('loading')}</AppText>;

  // ── Tap handling (requirements §8) ─────────────────────────────────────────
  const onCellClick = (col: number, row: number) => {
    setNotice(null);
    if (!placing) {
      clearSelection();
      return;
    }
    const part = partById.get(placing);
    if (!part || (remaining.get(placing) ?? 0) <= 0 || nodeAt(layout, col, row)) return;
    commit(addNode(layout, { key: nextNodeKey(layout, part), partTypeId: part.id, col, row }));
    setPlacing(null);
  };

  const onNodeClick = (key: string) => {
    setNotice(null);
    setSelectedEdge(null);
    if (placing) {
      setPlacing(null);
      setSelectedNode(key);
      return;
    }
    if (selectedNode && selectedNode !== key) {
      const problem = edgeProblem(layout, config, selectedNode, key);
      if (problem) setNotice(issueText(problem));
      else commit(addEdge(layout, { from: selectedNode, to: key }));
      setSelectedNode(null);
      return;
    }
    setSelectedNode(selectedNode === key ? null : key);
  };

  const onEdgeClick = (edge: LayoutEdge) => {
    setNotice(null);
    setPlacing(null);
    setSelectedNode(null);
    setSelectedEdge(edge);
  };

  const onDelete = () => {
    if (selectedNode) {
      const node = layout.nodes.find((n) => n.key === selectedNode);
      if (node?.locked) {
        setNotice(t('lockedCannotDelete'));
        return;
      }
      commit(removeNode(layout, selectedNode));
    } else if (selectedEdge) {
      commit(removeEdge(layout, selectedEdge));
    }
    clearSelection();
  };

  const run = () => {
    clearSelection();
    setNotice(null);
    const r = simulate(layout, config);
    setResult(r);
    setTickIndex(0);
    setPlaying(true);
  };

  const skip = () => {
    if (!result) return;
    setPlaying(false);
    setTickIndex(result.ticks.length - 1);
  };

  // ── Texts ───────────────────────────────────────────────────────────────────
  const p = config.trafficParams;
  const trafficText = config.trafficPattern === 'spike'
    ? t('trafficSpike', { base: p.baseRps ?? 0, peak: p.peakRps ?? 0, start: (p.startTick ?? 0) + 1, duration: p.durationTicks ?? 1 })
    : t('trafficConstant', { rps: p.rps ?? 0 });
  const goalText = (g: StageGoalInfo) => {
    switch (g.kind) {
      case 'success_rate': return t('goalSuccessRate', { value: pct(asRatio(g.value ?? 1)) });
      case 'success_rate_after_event': return t('goalSuccessRateAfterEvent', { value: pct(asRatio(g.value ?? 1)) });
      case 'max_monthly_cost': return t('goalMaxMonthlyCost', { value: yen(g.value ?? 0) });
      case 'require_reach': return t('goalRequireReach', { part: (g.partTypeId && partById.get(g.partTypeId)?.name) || '?' });
    }
  };
  const eventTarget = (e: StageConfig['events'][number]) => (e.nodeKey
    ? e.nodeKey
    : t('eventPartCount', { part: (e.partTypeId && partById.get(e.partTypeId)?.name) || '?', count: e.count ?? 1 }));

  const hint = placing
    ? t('hintPlacing', { part: partById.get(placing)?.name ?? '' })
    : selectedNode ? t('hintNodeSelected')
      : selectedEdge ? t('hintEdgeSelected')
        : t('hintIdle');

  const currentTick = result ? result.ticks[tickIndex] : null;
  const finished = result !== null && !playing && tickIndex === result.ticks.length - 1;
  const save: ClearPanelSave | undefined = editable && draftId
    ? { draftId, baseLayout, layout: serializeLayout(layout) }
    : undefined;

  return (
    <AppStack spacing={2}>
      {/* The task (requirements §4-1) */}
      <div>
        <AppText variant="subtitle1" fontWeight="bold">{config.code} {config.title}</AppText>
        {config.story ? <AppText variant="body2">{config.story}</AppText> : null}
        <AppText variant="body2" mt={1}>{t('traffic')}: {trafficText}</AppText>
        {config.events.map((e, i) => (
          <AppText key={i} variant="body2">
            {t('event', { tick: e.tick + 1, target: eventTarget(e) })}
            {e.recoverAtTick !== null ? t('eventRecover', { tick: e.recoverAtTick + 1 }) : ''}
          </AppText>
        ))}
        <AppText variant="body2" mt={1} fontWeight="bold">{t('goals')}</AppText>
        <ul style={{ margin: 0, paddingLeft: '1.2em' }}>
          {config.goals.map((g, i) => {
            const r = result && finished ? result.goals[i] : null;
            return (
              <li key={i}>
                <AppText variant="body2" component="span">
                  {r ? (r.ok ? '✅ ' : '❌ ') : ''}{goalText(g)}
                </AppText>
              </li>
            );
          })}
        </ul>
      </div>

      <AppStack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
        <AppChip label={t('cost', { cost: yen(monthlyCost(layout, config.parts)) })} size="small" />
        {result ? <AppChip label={t('tickOf', { tick: tickIndex + 1, ticks: result.ticks.length })} size="small" /> : null}
      </AppStack>

      <BoardSvg
        layout={layout}
        parts={config.parts}
        cols={config.gridCols}
        rows={config.gridRows}
        selectedNode={selectedNode}
        selectedEdge={selectedEdge}
        placing={Boolean(placing)}
        tick={currentTick}
        tickKey={tickIndex}
        tickMs={SPEEDS[speed]}
        onCellClick={editable ? onCellClick : undefined}
        onNodeClick={editable ? onNodeClick : undefined}
        onEdgeClick={editable ? onEdgeClick : undefined}
        ariaLabel={t('boardLabel')}
      />
      {result ? <AppText variant="caption">{t('legend')}</AppText> : null}

      {editable ? (
        <>
          <AppText variant="body2">{hint}</AppText>
          {notice ? <AppAlert severity="warning">{notice}</AppAlert> : null}

          {/* Palette */}
          <AppStack direction="row" spacing={1} flexWrap="wrap" alignItems="center">
            {config.available.map((a) => {
              const part = partById.get(a.partTypeId);
              if (!part) return null;
              const left = remaining.get(part.id) ?? 0;
              return (
                <AppButton
                  key={part.id}
                  size="small"
                  variant={placing === part.id ? 'contained' : 'outlined'}
                  disabled={left <= 0}
                  onClick={() => {
                    setNotice(null);
                    setSelectedNode(null);
                    setSelectedEdge(null);
                    setPlacing(placing === part.id ? null : part.id);
                  }}
                  aria-label={`${part.name} ${t('remaining', { count: left })}`}
                >
                  {part.name}（{t('remaining', { count: left })}）
                </AppButton>
              );
            })}
          </AppStack>

          <AppStack direction="row" spacing={1} flexWrap="wrap">
            <AppButton size="small" color="error" variant="outlined" disabled={!selectedNode && !selectedEdge} onClick={onDelete}>
              {t('delete')}
            </AppButton>
            <AppButton size="small" variant="text" disabled={!placing && !selectedNode && !selectedEdge} onClick={() => { clearSelection(); setNotice(null); }}>
              {t('cancel')}
            </AppButton>
          </AppStack>

          {issues.length ? (
            <AppAlert severity="warning">
              <AppText variant="body2" fontWeight="bold">{t('issues')}</AppText>
              <ul style={{ margin: 0, paddingLeft: '1.2em' }}>
                {issues.map((i, n) => <li key={n}>{issueText(i)}</li>)}
              </ul>
            </AppAlert>
          ) : null}
        </>
      ) : null}

      {/* Run (requirements §4-3 … §4-5, §7) */}
      <AppStack direction="row" spacing={1} flexWrap="wrap" alignItems="center">
        <AppButton size="small" onClick={run} disabled={issues.length > 0}>{t('run')}</AppButton>
        <AppButton size="small" variant={speed === 'normal' ? 'contained' : 'outlined'} color="secondary" onClick={() => setSpeed('normal')}>
          {t('speedNormal')}
        </AppButton>
        <AppButton size="small" variant={speed === 'fast' ? 'contained' : 'outlined'} color="secondary" onClick={() => setSpeed('fast')}>
          {t('speedFast')}
        </AppButton>
        <AppButton size="small" variant="text" disabled={!result || finished} onClick={skip}>{t('skip')}</AppButton>
      </AppStack>
      {issues.length > 0 ? <AppText variant="caption">{t('fixIssuesFirst')}</AppText> : null}

      {result && finished ? (
        <AppAlert severity={result.cleared ? 'success' : 'warning'}>
          <AppText variant="body2" fontWeight="bold">{result.cleared ? t('cleared') : t('notCleared')}</AppText>
          <AppText variant="body2">{t('successRate', { rate: pct(result.successRate) })}</AppText>
          {result.successRateAfterEvent !== null ? (
            <AppText variant="body2">{t('successRateAfterEvent', { rate: pct(result.successRateAfterEvent) })}</AppText>
          ) : null}
          {!result.cleared ? (
            <ul style={{ margin: 0, paddingLeft: '1.2em' }}>
              {result.goals.map((g, i) => (g.ok ? null : <li key={i}>{t('goalMissed', { goal: goalText(config.goals[i]) })}</li>))}
            </ul>
          ) : null}
        </AppAlert>
      ) : null}
      <ClearPanel stageId={config.stageId} justCleared={Boolean(result && finished && result.cleared)} save={save} />
    </AppStack>
  );
}
