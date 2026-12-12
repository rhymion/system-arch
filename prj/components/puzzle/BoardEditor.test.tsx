import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BoardEditor from './BoardEditor';
import { DEMO_STAGES, toStageConfig } from '@/lib/puzzle/demo_stages';
import { parseLayout, serializeLayout } from '@/lib/puzzle/layout';
import type { StageConfig } from '@/lib/puzzle/types';

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, args?: Record<string, unknown>) =>
    `${ns}:${key}${args ? JSON.stringify(args) : ''}`,
}));

const getStageConfig = vi.fn<(id: string) => Promise<StageConfig | null>>();
const getAfterClearInfo = vi.fn();
vi.mock('@/lib/puzzle/actions', () => ({
  getStageConfig: (id: string) => getStageConfig(id),
  getAfterClearInfo: (id: string) => getAfterClearInfo(id),
  openStage: vi.fn(),
  saveDraftAndOpenStage: (...args: unknown[]) => saveDraftAndOpenStage(...args),
}));
const saveDraftAndOpenStage = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

// Stage 1-2: the user is pre-placed at (1,0); one web server and one database may be placed.
const config = toStageConfig(DEMO_STAGES.find((s) => s.code === '1-2')!);
const start = serializeLayout(config.preplaced);

function cell(col: number, row: number) {
  return screen.getByRole('button', { name: `${col + 1}-${row + 1}` });
}
function node(label: RegExp) {
  return screen.getByRole('button', { name: label });
}
function paletteButton(partName: string) {
  return screen.getByRole('button', { name: new RegExp(`^${partName} PuzzleBoard:remaining`) });
}

describe('BoardEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getStageConfig.mockResolvedValue(config);
    getAfterClearInfo.mockResolvedValue({ quiz: null, progress: null, nextStage: null });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks for a stage when the layout has none', () => {
    render(<BoardEditor value="{}" onChange={vi.fn()} />);
    expect(screen.getByText('PuzzleBoard:noStage')).toBeTruthy();
    expect(getStageConfig).not.toHaveBeenCalled();
  });

  it('places a part by tapping it in the palette and then a cell', async () => {
    const onChange = vi.fn();
    render(<BoardEditor value={start} onChange={onChange} />);
    await waitFor(() => expect(paletteButton('Webサーバー')).toBeTruthy());

    fireEvent.click(paletteButton('Webサーバー'));
    fireEvent.click(cell(1, 2));

    const saved = parseLayout(onChange.mock.calls.at(-1)![0])!;
    expect(saved.nodes).toContainEqual({ key: 'webserver-1', partTypeId: 'webserver', col: 1, row: 2 });
    // the only web server is used up
    expect((paletteButton('Webサーバー') as HTMLButtonElement).disabled).toBe(true);
  });

  it('connects two parts by tapping one and then the other', async () => {
    const onChange = vi.fn();
    const withWeb = serializeLayout({ ...config.preplaced, nodes: [...config.preplaced.nodes, { key: 'webserver-1', partTypeId: 'webserver', col: 1, row: 2 }] });
    render(<BoardEditor value={withWeb} onChange={onChange} />);
    await waitFor(() => expect(node(/user-1/)).toBeTruthy());

    fireEvent.click(node(/user-1/));
    fireEvent.click(node(/webserver-1/));

    expect(parseLayout(onChange.mock.calls.at(-1)![0])!.edges).toEqual([{ from: 'user-1', to: 'webserver-1' }]);
  });

  it('refuses a connection the parts do not allow, and says why', async () => {
    const onChange = vi.fn();
    const withDb = serializeLayout({ ...config.preplaced, nodes: [...config.preplaced.nodes, { key: 'database-1', partTypeId: 'database', col: 1, row: 4 }] });
    render(<BoardEditor value={withDb} onChange={onChange} />);
    await waitFor(() => expect(node(/user-1/)).toBeTruthy());

    fireEvent.click(node(/user-1/));
    fireEvent.click(node(/database-1/));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/ValidationMessages:boardRuleEdgeNotAllowed/)).toBeTruthy();
  });

  it('does not delete a locked part', async () => {
    const onChange = vi.fn();
    render(<BoardEditor value={start} onChange={onChange} />);
    await waitFor(() => expect(node(/user-1/)).toBeTruthy());

    fireEvent.click(node(/user-1/));
    fireEvent.click(screen.getByRole('button', { name: 'PuzzleBoard:delete' }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('PuzzleBoard:lockedCannotDelete')).toBeTruthy();
  });

  it('runs the simulation and shows the result after skipping the playback', async () => {
    const solution = DEMO_STAGES.find((s) => s.code === '1-2')!.checks.find((c) => c.expected === 'clear')!;
    const layout = serializeLayout({
      stageId: config.stageId,
      nodes: solution.board.nodes.map(([key, partTypeId, col, row, locked]) => ({ key, partTypeId, col, row, ...(locked ? { locked: true } : {}) })),
      edges: solution.board.edges.map(([from, to]) => ({ from, to })),
    });
    render(<BoardEditor value={layout} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'PuzzleBoard:run' })).toBeTruthy());

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'PuzzleBoard:run' }));
    act(() => { vi.advanceTimersByTime(400); });
    fireEvent.click(screen.getByRole('button', { name: 'PuzzleBoard:skip' }));

    expect(screen.getByText('PuzzleBoard:cleared')).toBeTruthy();
    expect(screen.getByText(/PuzzleBoard:successRate\{"rate":"100"\}/)).toBeTruthy();
    // a clear leads on to the quiz and the next stage
    expect(getAfterClearInfo).toHaveBeenCalledWith(config.stageId);
  });

  it('on the edit form, "Next stage" of a recorded clear saves the board as it is now', async () => {
    getAfterClearInfo.mockResolvedValue({
      quiz: null,
      progress: { clearedAt: '2026-11-29T00:00:00.000Z', bestCost: 40000 },
      nextStage: { id: 'stage-2', code: '1-3', title: '次のお題' },
    });
    saveDraftAndOpenStage.mockResolvedValue({ ok: true, draftId: 'draft-9' });
    render(<BoardEditor value={start} onChange={vi.fn()} draftId="draft-1" />);
    await waitFor(() => expect(paletteButton('Webサーバー')).toBeTruthy());
    fireEvent.click(paletteButton('Webサーバー'));
    fireEvent.click(cell(1, 2));

    await waitFor(() => expect(screen.getByRole('button', { name: /PuzzleBoard:nextStage/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /PuzzleBoard:nextStage/ }));

    await waitFor(() => expect(saveDraftAndOpenStage).toHaveBeenCalled());
    const [draftId, base, now, next] = saveDraftAndOpenStage.mock.calls[0];
    expect([draftId, base, next]).toEqual(['draft-1', start, 'stage-2']);
    expect(parseLayout(now as string)!.nodes.some((n) => n.col === 1 && n.row === 2)).toBe(true);
  });

  it('is read-only without onChange: no palette and no delete button', async () => {
    render(<BoardEditor value={start} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'PuzzleBoard:run' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'PuzzleBoard:delete' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Webサーバー/ })).toBeNull();
  });
});
