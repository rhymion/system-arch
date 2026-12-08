// Native counterpart of components/user_draft/layout.tsx (x-custom-component of user_draft.layout),
// kept in prj/. Hand-maintained: the generator created this file once and never overwrites it.
//
// The board of a draft on the mobile app: the stage's task, the grid with its parts and lines,
// tap-only editing on the form (palette → cell to place; part → part to connect; select → delete),
// the placement rules as you go, "実行" with a playback, the result, and after a clear the stage's
// quiz. The rules, the simulation and the layout format are the Web's own modules (lib/puzzle/,
// reached through metro.config.js), so both apps play the same game. The stage comes from
// GET /api/puzzle/stage/:id. Under the board, the layout's saved text (the Web form shows the board only).
//
// Lines are drawn as rotated thin views (the app has no SVG library); they are selected for
// deletion from the list under the board, which is easier to hit with a finger anyway.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import type { FieldComponentProps } from '@/lib/custom-component';
import { apiFetch } from '@/lib/api-base';
import { useLocale } from '@/lib/locale';
import {
  addEdge, addNode, monthlyCost, nextNodeKey, nodeAt, parseLayout, removeEdge, removeNode, serializeLayout,
} from '../../../../../lib/puzzle/layout';
import { edgeProblem, remainingByPart, ruleMessageKey, validateLayout, type RuleIssue } from '../../../../../lib/puzzle/rules';
import { asRatio, simulate, type NodeLoad, type SimulationResult } from '../../../../../lib/puzzle/simulate';
import type { AfterClearInfo, Layout as BoardLayout, LayoutEdge, StageConfig, StageGoalInfo } from '../../../../../lib/puzzle/types';
import jaMessages from '../../../../../messages/ja.json';
import enMessages from '../../../../../messages/en.json';

type Values = Record<string, string | number>;
type Catalog = Record<string, Record<string, unknown>>;
const CATALOGS: Record<string, Catalog> = { ja: jaMessages as Catalog, en: enMessages as Catalog };

function useT() {
  const { locale } = useLocale();
  return useCallback((key: string, values?: Values): string => {
    const [ns, name] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
    const found = (CATALOGS[locale]?.[ns]?.[name] ?? CATALOGS.en?.[ns]?.[name]) as string | undefined;
    if (typeof found !== 'string') return key;
    return values ? found.replace(/\{(\w+)\}/g, (m, v: string) => (v in values ? String(values[v]) : m)) : found;
  }, [locale]);
}

const SPEEDS = { normal: 400, fast: 200 } as const;
type Speed = keyof typeof SPEEDS;
const MAX_CELL = 72;
// Opaque fills (the Web's translucent colours over white), so lines end under the parts.
const STATUS_COLORS: Record<NodeLoad | 'idle', { bg: string; border: string }> = {
  idle: { bg: '#e8f1fb', border: '#1976d2' },
  ok: { bg: '#e0eee1', border: '#2e7d32' },
  busy: { bg: '#fce2cc', border: '#ed6c02' },
  over: { bg: '#f6d4d4', border: '#d32f2f' },
  down: { bg: '#e2e2e2', border: '#757575' },
};

const yen = (n: number) => n.toLocaleString('ja-JP');
const pct = (r: number) => (Math.round(r * 1000) / 10).toString();

type StageResponse = { config: StageConfig; afterClear: AfterClearInfo | null };

export default function Layout({ value, onChange }: FieldComponentProps): ReactElement | null {
  const t = useT();
  const editable = Boolean(onChange);
  const text = typeof value === 'string' ? value : '';
  const [layout, setLayout] = useState<BoardLayout | null>(() => parseLayout(text));
  const [stage, setStage] = useState<StageResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [width, setWidth] = useState(0);
  const [placing, setPlacing] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<LayoutEdge | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [tickIndex, setTickIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [answer, setAnswer] = useState<string | null>(null);
  const lastEmitted = useRef(text);

  // A value that did not come from this board (the form loaded the record, the text was typed)
  // replaces what the board shows.
  useEffect(() => {
    if (text === lastEmitted.current) return;
    lastEmitted.current = text;
    setLayout(parseLayout(text));
    setResult(null);
    setPlaying(false);
  }, [text]);

  const stageId = layout?.stageId ?? null;
  useEffect(() => {
    if (!stageId) return;
    let cancelled = false;
    setLoadError(false);
    apiFetch<StageResponse>(`/api/puzzle/stage/${encodeURIComponent(stageId)}`)
      .then((s) => { if (!cancelled) setStage(s); })
      .catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, [stageId]);

  useEffect(() => {
    if (!playing || !result) return;
    const timer = setInterval(() => {
      setTickIndex((i) => {
        if (i + 1 >= result.ticks.length) {
          setPlaying(false);
          return result.ticks.length - 1;
        }
        return i + 1;
      });
    }, SPEEDS[speed]);
    return () => clearInterval(timer);
  }, [playing, result, speed]);

  const config = stage?.config ?? null;
  const commit = useCallback((next: BoardLayout) => {
    setLayout(next);
    setResult(null);
    setPlaying(false);
    setAnswer(null);
    const serialized = serializeLayout(next);
    lastEmitted.current = serialized;
    onChange?.(serialized);
  }, [onChange]);

  const issues = useMemo(() => (layout && config ? validateLayout(layout, config) : []), [layout, config]);
  const remaining = useMemo(() => (layout && config ? remainingByPart(layout, config) : new Map<string, number>()), [layout, config]);
  const partById = useMemo(() => new Map((config?.parts ?? []).map((p) => [p.id, p])), [config]);
  const issueText = (issue: RuleIssue) => t(`ValidationMessages.${ruleMessageKey(issue.code)}`, issue.args);

  const rawField = (
    <View style={styles.rawField}>
      <Text style={styles.label}>{t('Fields.layout')}</Text>
      <TextInput
        style={styles.rawInput}
        value={text}
        editable={editable}
        onChangeText={editable ? (next) => onChange?.(next) : undefined}
        autoCapitalize="none"
        autoCorrect={false}
        testID="field-layout-text"
      />
      <Text style={styles.caption}>{t('PuzzleBoard.layoutTextHelp')}</Text>
    </View>
  );

  const shell = (body: ReactElement) => (
    <View style={styles.container} testID="field-layout">
      {body}
      {rawField}
    </View>
  );

  if (layout === null) return shell(<Text style={styles.warning}>{t('ValidationMessages.boardLayoutMalformed')}</Text>);
  if (!stageId) return shell(<Text style={styles.info}>{t('PuzzleBoard.noStage')}</Text>);
  if (loadError) return shell(<Text style={styles.error}>{t('PuzzleBoard.loadFailed')}</Text>);
  if (!config || !stage) return shell(<Text>{t('PuzzleBoard.loading')}</Text>);

  const cell = width > 0 ? Math.min(MAX_CELL, Math.floor(width / config.gridCols)) : 0;
  const center = (col: number, row: number) => ({ x: col * cell + cell / 2, y: row * cell + cell / 2 });
  const currentTick = result ? result.ticks[tickIndex] : null;
  const finished = result !== null && !playing && tickIndex === result.ticks.length - 1;
  const clearSelection = () => { setPlacing(null); setSelectedNode(null); setSelectedEdge(null); };

  const onCell = (col: number, row: number) => {
    setNotice(null);
    if (!editable || !placing) { clearSelection(); return; }
    const part = partById.get(placing);
    if (!part || (remaining.get(placing) ?? 0) <= 0 || nodeAt(layout, col, row)) return;
    commit(addNode(layout, { key: nextNodeKey(layout, part), partTypeId: part.id, col, row }));
    setPlacing(null);
  };
  const onNode = (key: string) => {
    if (!editable) return;
    setNotice(null);
    setSelectedEdge(null);
    if (placing) { setPlacing(null); setSelectedNode(key); return; }
    if (selectedNode && selectedNode !== key) {
      const problem = edgeProblem(layout, config, selectedNode, key);
      if (problem) setNotice(issueText(problem));
      else commit(addEdge(layout, { from: selectedNode, to: key }));
      setSelectedNode(null);
      return;
    }
    setSelectedNode(selectedNode === key ? null : key);
  };
  const onDelete = () => {
    if (selectedNode) {
      if (layout.nodes.find((n) => n.key === selectedNode)?.locked) { setNotice(t('PuzzleBoard.lockedCannotDelete')); return; }
      commit(removeNode(layout, selectedNode));
    } else if (selectedEdge) {
      commit(removeEdge(layout, selectedEdge));
    }
    clearSelection();
  };
  const run = () => {
    clearSelection();
    setNotice(null);
    setAnswer(null);
    setResult(simulate(layout, config));
    setTickIndex(0);
    setPlaying(true);
  };

  const p = config.trafficParams;
  const trafficText = config.trafficPattern === 'spike'
    ? t('PuzzleBoard.trafficSpike', { base: p.baseRps ?? 0, peak: p.peakRps ?? 0, start: (p.startTick ?? 0) + 1, duration: p.durationTicks ?? 1 })
    : t('PuzzleBoard.trafficConstant', { rps: p.rps ?? 0 });
  const partName = (id: string | null) => (id && partById.get(id)?.name) || '?';
  const goalText = (g: StageGoalInfo) => {
    switch (g.kind) {
      case 'success_rate': return t('PuzzleBoard.goalSuccessRate', { value: pct(asRatio(g.value ?? 1)) });
      case 'success_rate_after_event': return t('PuzzleBoard.goalSuccessRateAfterEvent', { value: pct(asRatio(g.value ?? 1)) });
      case 'max_monthly_cost': return t('PuzzleBoard.goalMaxMonthlyCost', { value: yen(g.value ?? 0) });
      case 'require_reach': return t('PuzzleBoard.goalRequireReach', { part: partName(g.partTypeId) });
    }
  };
  const nodeLabel = (key: string) => {
    const n = layout.nodes.find((x) => x.key === key);
    return n ? `${partName(n.partTypeId)} (${key})` : key;
  };
  const quiz = stage.afterClear?.quiz ?? null;
  const picked = quiz?.choices.find((c) => c.id === answer) ?? null;

  return shell(
    <View>
      {/* The task */}
      <Text style={styles.title}>{config.code} {config.title}</Text>
      {config.story ? <Text style={styles.body}>{config.story}</Text> : null}
      <Text style={styles.body}>{t('PuzzleBoard.traffic')}: {trafficText}</Text>
      {config.events.map((e, i) => (
        <Text key={i} style={styles.body}>
          {t('PuzzleBoard.event', { tick: e.tick + 1, target: e.nodeKey ?? t('PuzzleBoard.eventPartCount', { part: partName(e.partTypeId), count: e.count ?? 1 }) })}
          {e.recoverAtTick !== null ? t('PuzzleBoard.eventRecover', { tick: e.recoverAtTick + 1 }) : ''}
        </Text>
      ))}
      <Text style={[styles.body, styles.bold]}>{t('PuzzleBoard.goals')}</Text>
      {config.goals.map((g, i) => {
        const r = result && finished ? result.goals[i] : null;
        return <Text key={i} style={styles.body}>{r ? (r.ok ? '✅ ' : '❌ ') : '・'}{goalText(g)}</Text>;
      })}
      <Text style={styles.chip}>
        {t('PuzzleBoard.cost', { cost: yen(monthlyCost(layout, config.parts)) })}
        {result ? `   ${t('PuzzleBoard.tickOf', { tick: tickIndex + 1, ticks: result.ticks.length })}` : ''}
      </Text>

      {/* The board */}
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={styles.boardFrame}>
        {cell > 0 ? (
          <View style={{ width: cell * config.gridCols, height: cell * config.gridRows }} accessibilityLabel={t('PuzzleBoard.boardLabel')} testID="puzzle-board">
            {Array.from({ length: config.gridRows }, (_, row) => Array.from({ length: config.gridCols }, (_, col) => (
              <Pressable
                key={`c${col}-${row}`}
                onPress={() => onCell(col, row)}
                accessibilityLabel={`${col + 1}-${row + 1}`}
                style={[styles.cell, { left: col * cell, top: row * cell, width: cell, height: cell },
                  placing && !nodeAt(layout, col, row) ? styles.cellTarget : null]}
              />
            )))}
            {layout.edges.map((e) => {
              const from = layout.nodes.find((n) => n.key === e.from);
              const to = layout.nodes.find((n) => n.key === e.to);
              if (!from || !to) return null;
              const a = center(from.col, from.row);
              const b = center(to.col, to.row);
              const length = Math.hypot(b.x - a.x, b.y - a.y);
              const angle = Math.atan2(b.y - a.y, b.x - a.x);
              const flow = currentTick?.edgeFlow[`${e.from}>${e.to}`] ?? 0;
              const selected = selectedEdge?.from === e.from && selectedEdge.to === e.to;
              const color = selected ? '#1976d2' : flow > 0 ? '#2e7d32' : '#555';
              // The arrow head sits where the line meets the target part.
              const tip = Math.max(0, length - cell * 0.38);
              return (
                <View key={`${e.from}>${e.to}`} pointerEvents="none">
                  <View style={[styles.line, {
                    left: (a.x + b.x) / 2 - length / 2, top: (a.y + b.y) / 2 - 1, width: length,
                    backgroundColor: color, height: selected || flow > 0 ? 3 : 2,
                    transform: [{ rotate: `${angle}rad` }],
                  }]} />
                  <View style={[styles.arrow, {
                    left: a.x + Math.cos(angle) * tip - 5, top: a.y + Math.sin(angle) * tip - 5,
                    borderLeftColor: color, transform: [{ rotate: `${angle}rad` }],
                  }]} />
                  {flow > 0 ? (
                    <Text style={[styles.flow, { left: (a.x + b.x) / 2 - 16, top: (a.y + b.y) / 2 - 16 }]}>{Math.round(flow)}</Text>
                  ) : null}
                </View>
              );
            })}
            {layout.nodes.map((n) => {
              const tick = currentTick?.nodes[n.key];
              const colors = STATUS_COLORS[tick?.status ?? 'idle'];
              const size = cell * 0.76;
              const selected = selectedNode === n.key;
              return (
                <Pressable
                  key={n.key}
                  onPress={() => onNode(n.key)}
                  accessibilityLabel={nodeLabel(n.key)}
                  style={[styles.node, {
                    left: n.col * cell + (cell - size) / 2, top: n.row * cell + (cell - size) / 2, width: size, height: size,
                    backgroundColor: colors.bg, borderColor: selected ? '#1976d2' : colors.border, borderWidth: selected ? 3 : 1.5,
                  }]}
                >
                  <Text style={styles.nodeName} numberOfLines={2}>{n.locked ? '🔒' : ''}{partName(n.partTypeId)}</Text>
                  <Text style={styles.nodeKey} numberOfLines={1}>{n.key}</Text>
                  {tick && tick.dropped > 0 ? <Text style={styles.dropped}>−{Math.round(tick.dropped)}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
      {result ? <Text style={styles.caption}>{t('PuzzleBoard.legend')}</Text> : null}

      {editable ? (
        <View>
          <Text style={styles.body}>
            {placing ? t('PuzzleBoard.hintPlacing', { part: partName(placing) })
              : selectedNode ? t('PuzzleBoard.hintNodeSelected')
                : selectedEdge ? t('PuzzleBoard.hintEdgeSelected') : t('PuzzleBoard.hintIdle')}
          </Text>
          {notice ? <Text style={styles.warning}>{notice}</Text> : null}
          <View style={styles.row}>
            {config.available.map((a) => {
              const part = partById.get(a.partTypeId);
              if (!part) return null;
              const left = remaining.get(part.id) ?? 0;
              const active = placing === part.id;
              return (
                <Pressable
                  key={part.id}
                  disabled={left <= 0}
                  onPress={() => { setNotice(null); setSelectedNode(null); setSelectedEdge(null); setPlacing(active ? null : part.id); }}
                  accessibilityLabel={`${part.name} ${t('PuzzleBoard.remaining', { count: left })}`}
                  style={[styles.button, active ? styles.buttonActive : null, left <= 0 ? styles.buttonDisabled : null]}
                >
                  <Text style={active ? styles.buttonActiveText : styles.buttonText}>{part.name}（{t('PuzzleBoard.remaining', { count: left })}）</Text>
                </Pressable>
              );
            })}
          </View>
          {layout.edges.length ? (
            <View style={styles.row}>
              {layout.edges.map((e) => {
                const active = selectedEdge?.from === e.from && selectedEdge.to === e.to;
                return (
                  <Pressable
                    key={`${e.from}>${e.to}`}
                    onPress={() => { setNotice(null); setPlacing(null); setSelectedNode(null); setSelectedEdge(active ? null : e); }}
                    style={[styles.edgeChip, active ? styles.buttonActive : null]}
                  >
                    <Text style={active ? styles.buttonActiveText : styles.buttonText}>{e.from} → {e.to}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <View style={styles.row}>
            <Pressable disabled={!selectedNode && !selectedEdge} onPress={onDelete} style={[styles.button, styles.danger, !selectedNode && !selectedEdge ? styles.buttonDisabled : null]}>
              <Text style={styles.dangerText}>{t('PuzzleBoard.delete')}</Text>
            </Pressable>
            <Pressable onPress={() => { clearSelection(); setNotice(null); }} style={styles.button}>
              <Text style={styles.buttonText}>{t('PuzzleBoard.cancel')}</Text>
            </Pressable>
          </View>
          {issues.length ? (
            <View style={styles.issueBox}>
              <Text style={styles.bold}>{t('PuzzleBoard.issues')}</Text>
              {issues.map((i, n) => <Text key={n} style={styles.body}>・{issueText(i)}</Text>)}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Run */}
      <View style={styles.row}>
        <Pressable disabled={issues.length > 0} onPress={run} style={[styles.button, styles.buttonActive, issues.length > 0 ? styles.buttonDisabled : null]} testID="puzzle-run">
          <Text style={styles.buttonActiveText}>{t('PuzzleBoard.run')}</Text>
        </Pressable>
        {(['normal', 'fast'] as const).map((s) => (
          <Pressable key={s} onPress={() => setSpeed(s)} style={[styles.button, speed === s ? styles.buttonActive : null]}>
            <Text style={speed === s ? styles.buttonActiveText : styles.buttonText}>{t(s === 'normal' ? 'PuzzleBoard.speedNormal' : 'PuzzleBoard.speedFast')}</Text>
          </Pressable>
        ))}
        <Pressable disabled={!result || finished} onPress={() => { if (result) { setPlaying(false); setTickIndex(result.ticks.length - 1); } }} style={[styles.button, !result || finished ? styles.buttonDisabled : null]} testID="puzzle-skip">
          <Text style={styles.buttonText}>{t('PuzzleBoard.skip')}</Text>
        </Pressable>
      </View>
      {issues.length > 0 ? <Text style={styles.caption}>{t('PuzzleBoard.fixIssuesFirst')}</Text> : null}

      {result && finished ? (
        <View style={[styles.resultBox, result.cleared ? styles.success : styles.issueBox]} testID="puzzle-result">
          <Text style={styles.bold}>{result.cleared ? t('PuzzleBoard.cleared') : t('PuzzleBoard.notCleared')}</Text>
          <Text style={styles.body}>{t('PuzzleBoard.successRate', { rate: pct(result.successRate) })}</Text>
          {result.successRateAfterEvent !== null ? (
            <Text style={styles.body}>{t('PuzzleBoard.successRateAfterEvent', { rate: pct(result.successRateAfterEvent) })}</Text>
          ) : null}
          {!result.cleared ? result.goals.map((g, i) => (g.ok ? null : (
            <Text key={i} style={styles.body}>・{t('PuzzleBoard.goalMissed', { goal: goalText(config.goals[i]) })}</Text>
          ))) : null}
        </View>
      ) : null}

      {/* After a clear: the record, the quiz and the next stage */}
      {result && finished && result.cleared ? (
        <View style={styles.after}>
          {editable ? <Text style={styles.body}>{t('PuzzleBoard.saveToRecord')}</Text> : stage.afterClear?.progress?.clearedAt ? (
            <Text style={styles.body}>{t('PuzzleBoard.recorded', { cost: stage.afterClear.progress.bestCost === null ? '-' : yen(stage.afterClear.progress.bestCost) })}</Text>
          ) : null}
          {quiz ? (
            <View>
              <Text style={styles.bold}>{t('PuzzleBoard.quizTitle')}</Text>
              <Text style={styles.body}>{quiz.question}</Text>
              {quiz.choices.map((c) => {
                const shown = picked !== null && (c.correct || c.id === answer);
                return (
                  <Pressable
                    key={c.id}
                    disabled={picked !== null}
                    onPress={() => setAnswer(c.id)}
                    style={[styles.choice, shown ? (c.correct ? styles.success : styles.issueBox) : null]}
                  >
                    <Text style={styles.body}>{c.text}</Text>
                  </Pressable>
                );
              })}
              {picked ? (
                <View style={styles.resultBox}>
                  <Text style={styles.bold}>{picked.correct ? t('PuzzleBoard.quizCorrect') : t('PuzzleBoard.quizWrong')}</Text>
                  {quiz.explanation ? <Text style={styles.body}>{quiz.explanation}</Text> : null}
                </View>
              ) : null}
            </View>
          ) : null}
          {!quiz || picked ? (
            <Text style={styles.body}>
              {stage.afterClear?.nextStage
                ? t('PuzzleBoard.nextStageNative', { code: stage.afterClear.nextStage.code, title: stage.afterClear.nextStage.title })
                : t('PuzzleBoard.lastStage')}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>,
  );
}

const styles = StyleSheet.create({
  container: { marginVertical: 8 },
  title: { fontSize: 16, fontWeight: 'bold', marginBottom: 4 },
  body: { fontSize: 14, marginVertical: 2 },
  bold: { fontSize: 14, fontWeight: 'bold', marginVertical: 2 },
  caption: { fontSize: 12, color: '#666', marginVertical: 2 },
  label: { fontSize: 12, color: '#666' },
  info: { fontSize: 14, color: '#0277bd' },
  warning: { fontSize: 14, color: '#e65100', marginVertical: 4 },
  error: { fontSize: 14, color: '#c62828' },
  chip: { fontSize: 13, marginVertical: 6, color: '#333' },
  boardFrame: { width: '100%', alignItems: 'center', marginVertical: 8 },
  cell: { position: 'absolute', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ccc', backgroundColor: 'rgba(127,127,127,0.05)' },
  cellTarget: { backgroundColor: 'rgba(25,118,210,0.12)' },
  line: { position: 'absolute' },
  arrow: {
    position: 'absolute', width: 0, height: 0,
    borderTopWidth: 5, borderBottomWidth: 5, borderLeftWidth: 10,
    borderTopColor: 'transparent', borderBottomColor: 'transparent',
  },
  flow: { position: 'absolute', width: 32, textAlign: 'center', fontSize: 10, color: '#2e7d32' },
  node: { position: 'absolute', borderRadius: 8, alignItems: 'center', justifyContent: 'center', padding: 2 },
  nodeName: { fontSize: 10, fontWeight: 'bold', textAlign: 'center' },
  nodeKey: { fontSize: 8, color: '#666' },
  dropped: { position: 'absolute', top: -2, right: 2, fontSize: 10, fontWeight: 'bold', color: '#d32f2f' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 },
  button: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: '#1976d2' },
  buttonActive: { backgroundColor: '#1976d2' },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { color: '#1976d2', fontSize: 13 },
  buttonActiveText: { color: '#fff', fontSize: 13 },
  danger: { borderColor: '#d32f2f' },
  dangerText: { color: '#d32f2f', fontSize: 13 },
  edgeChip: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: '#999' },
  issueBox: { backgroundColor: 'rgba(237,108,2,0.12)', padding: 8, borderRadius: 6, marginVertical: 4 },
  success: { backgroundColor: 'rgba(46,125,50,0.14)' },
  resultBox: { padding: 8, borderRadius: 6, marginVertical: 4 },
  after: { marginVertical: 6 },
  choice: { borderWidth: 1, borderColor: '#999', borderRadius: 6, padding: 10, marginVertical: 3 },
  rawField: { marginTop: 8 },
  rawInput: { borderWidth: 1, borderColor: '#bbb', borderRadius: 4, padding: 8, fontSize: 12, fontFamily: 'monospace' },
});
