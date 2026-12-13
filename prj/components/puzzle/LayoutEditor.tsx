'use client';

// A board on its own, without a stage to play: a pre-placed board on its edit form and view page
// (components/board/layout.tsx), and the board of a player's best clear
// (components/user_stage_progress/cleared_layout.tsx, read-only).
//
// Editing works like the drill's board (BoardEditor): tap a part in the palette and then a cell
// to place it, tap two parts to connect them, select a part or a line to delete it. Any part may
// be placed, as often as needed; a selected part can be locked, so that players can neither move
// nor remove it. The board's own rules (one part per cell, connections as the parts allow) are
// checked as you go, and the grid is the largest grid of the stages that use the board. Whether
// it fits each of those stages is checked on save (lib/board/service_validation_custom.ts).
//
// Read-only when `onChange` is not given.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import AppAlert from '@/components/ui/AppAlert';
import AppButton from '@/components/ui/AppButton';
import AppStack from '@/components/ui/AppStack';
import AppText from '@/components/ui/AppText';
import BoardSvg from './BoardSvg';
import { getLayoutEditorConfig, type LayoutEditorConfig } from '@/lib/puzzle/actions';
import {
  addEdge, addNode, EMPTY_LAYOUT, nextNodeKey, nodeAt, parseLayout, removeEdge, removeNode, serializeLayout,
} from '@/lib/puzzle/layout';
import { edgeProblem, ruleMessageKey, validateLayout, type RuleIssue } from '@/lib/puzzle/rules';
import type { Layout, LayoutEdge } from '@/lib/puzzle/types';

export type LayoutEditorProps = {
  value: string;
  onChange?: (value: string) => void;
  /** The pre-placed board being shown (its stages decide the grid). */
  boardId?: string;
};

/** No limit on how many of a part a board holds: the stages' limits are checked on save. */
const UNBOUNDED = Number.MAX_SAFE_INTEGER;

export default function LayoutEditor({ value, onChange, boardId }: LayoutEditorProps) {
  const t = useTranslations('PuzzleBoard');
  const tv = useTranslations('ValidationMessages');
  const editable = Boolean(onChange);

  const [layout, setLayout] = useState<Layout | null>(() => parseLayout(value));
  const [config, setConfig] = useState<LayoutEditorConfig | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [placing, setPlacing] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<LayoutEdge | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stageId = layout?.stageId ?? null;
  useEffect(() => {
    let cancelled = false;
    getLayoutEditorConfig({ boardId: boardId ?? null, stageId })
      .then((c) => { if (!cancelled) setConfig(c); })
      .catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, [boardId, stageId]);

  const commit = useCallback((next: Layout) => {
    setLayout(next);
    onChange?.(serializeLayout(next));
  }, [onChange]);

  // The rules of the board on its own: the grid of its stages, any part, no limit.
  const ctx = useMemo(() => {
    if (!config || !layout) return null;
    const cols = Math.max(config.gridCols, ...layout.nodes.map((n) => n.col + 1));
    const rows = Math.max(config.gridRows, ...layout.nodes.map((n) => n.row + 1));
    return {
      gridCols: cols,
      gridRows: rows,
      parts: config.parts,
      available: config.parts.map((p) => ({ partTypeId: p.id, maxCount: UNBOUNDED })),
      preplaced: layout,
    };
  }, [config, layout]);
  const issues = useMemo(() => (layout && ctx ? validateLayout(layout, ctx) : []), [layout, ctx]);
  const partById = useMemo(() => new Map((config?.parts ?? []).map((p) => [p.id, p])), [config]);
  const issueText = useCallback((issue: RuleIssue) => tv(ruleMessageKey(issue.code), issue.args), [tv]);

  if (layout === null) {
    return (
      <AppStack spacing={1}>
        <AppAlert severity="warning">{tv('preplacedLayoutMalformed')}</AppAlert>
        {editable ? (
          <AppButton size="small" variant="outlined" onClick={() => commit({ ...EMPTY_LAYOUT })}>{t('startEmpty')}</AppButton>
        ) : null}
      </AppStack>
    );
  }
  if (loadError) return <AppAlert severity="error">{t('loadFailed')}</AppAlert>;
  if (!config || !ctx) return <AppText variant="body2">{t('loading')}</AppText>;

  const clearSelection = () => {
    setPlacing(null);
    setSelectedNode(null);
    setSelectedEdge(null);
  };

  const onCellClick = (col: number, row: number) => {
    setNotice(null);
    if (!placing) {
      clearSelection();
      return;
    }
    const part = partById.get(placing);
    if (!part || nodeAt(layout, col, row)) return;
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
      const problem = edgeProblem(layout, ctx, selectedNode, key);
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
    if (selectedNode) commit(removeNode(layout, selectedNode));
    else if (selectedEdge) commit(removeEdge(layout, selectedEdge));
    clearSelection();
  };

  const selected = selectedNode ? layout.nodes.find((n) => n.key === selectedNode) : undefined;
  const toggleLock = () => {
    if (!selected) return;
    commit({
      ...layout,
      nodes: layout.nodes.map((n) => (n.key === selected.key
        ? { key: n.key, partTypeId: n.partTypeId, col: n.col, row: n.row, ...(n.locked ? {} : { locked: true }) }
        : n)),
    });
  };

  const hint = placing
    ? t('hintPlacing', { part: partById.get(placing)?.name ?? '' })
    : selectedNode ? t('hintPreplacedNodeSelected')
      : selectedEdge ? t('hintEdgeSelected')
        : t('hintPreplacedIdle');

  return (
    <AppStack spacing={2}>
      {config.stages.length ? (
        <AppText variant="body2">
          {t('usedByStages', { stages: config.stages.map((s) => `${s.code} ${s.title}`).join(' / ') })}
        </AppText>
      ) : null}

      <BoardSvg
        layout={layout}
        parts={config.parts}
        cols={ctx.gridCols}
        rows={ctx.gridRows}
        selectedNode={selectedNode}
        selectedEdge={selectedEdge}
        placing={Boolean(placing)}
        onCellClick={editable ? onCellClick : undefined}
        onNodeClick={editable ? onNodeClick : undefined}
        onEdgeClick={editable ? onEdgeClick : undefined}
        ariaLabel={t('boardLabel')}
      />

      {editable ? (
        <>
          <AppText variant="body2">{hint}</AppText>
          {notice ? <AppAlert severity="warning">{notice}</AppAlert> : null}

          <AppStack direction="row" spacing={1} flexWrap="wrap" alignItems="center">
            {config.parts.map((part) => (
              <AppButton
                key={part.id}
                size="small"
                variant={placing === part.id ? 'contained' : 'outlined'}
                onClick={() => {
                  setNotice(null);
                  setSelectedNode(null);
                  setSelectedEdge(null);
                  setPlacing(placing === part.id ? null : part.id);
                }}
              >
                {part.name}
              </AppButton>
            ))}
          </AppStack>

          <AppStack direction="row" spacing={1} flexWrap="wrap">
            <AppButton size="small" variant="outlined" disabled={!selected} onClick={toggleLock}>
              {selected?.locked ? t('unlock') : t('lock')}
            </AppButton>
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
    </AppStack>
  );
}
