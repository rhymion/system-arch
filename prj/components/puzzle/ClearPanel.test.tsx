import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClearPanel from './ClearPanel';
import type { AfterClearInfo } from '@/lib/puzzle/types';

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, args?: Record<string, unknown>) =>
    `${ns}:${key}${args ? JSON.stringify(args) : ''}`,
}));

const getAfterClearInfo = vi.fn<(id: string) => Promise<AfterClearInfo | null>>();
const openStage = vi.fn<(id: string) => Promise<{ draftId: string }>>();
vi.mock('@/lib/puzzle/actions', () => ({
  getAfterClearInfo: (id: string) => getAfterClearInfo(id),
  openStage: (id: string) => openStage(id),
}));
const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push }) }));

const info: AfterClearInfo = {
  quiz: {
    question: 'この構成をひとことで言うと？',
    explanation: 'Webサーバーが1台なので、止まると全部止まる。',
    choices: [
      { id: 'a', text: '一本道', correct: true },
      { id: 'b', text: '二重化', correct: false },
      { id: 'c', text: 'キャッシュ付き', correct: false },
    ],
  },
  progress: { clearedAt: '2026-11-29T00:00:00.000Z', bestCost: 40000 },
  nextStage: { id: 'stage-2', code: '1-3', title: '次のお題' },
};

describe('ClearPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAfterClearInfo.mockResolvedValue(info);
    openStage.mockResolvedValue({ draftId: 'draft-9' });
  });

  it('asks the quiz first and shows the way on only once it is answered', async () => {
    render(<ClearPanel stageId="stage-1" editable={false} />);
    await waitFor(() => expect(screen.getByText('この構成をひとことで言うと？')).toBeTruthy());
    expect(screen.queryByText(/PuzzleBoard:nextStage/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '二重化' }));

    expect(screen.getByText('PuzzleBoard:quizWrong')).toBeTruthy();
    expect(screen.getByText('Webサーバーが1台なので、止まると全部止まる。')).toBeTruthy();
    // answered: the choices are locked
    expect((screen.getByRole('button', { name: '一本道' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /PuzzleBoard:nextStage/ })).toBeTruthy();
  });

  it('says a correct answer is correct', async () => {
    render(<ClearPanel stageId="stage-1" editable={false} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '一本道' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '一本道' }));
    expect(screen.getByText('PuzzleBoard:quizCorrect')).toBeTruthy();
  });

  it('shows the recorded clear on the view page, and the save hint on the form', async () => {
    const { unmount } = render(<ClearPanel stageId="stage-1" editable={false} />);
    await waitFor(() => expect(screen.getByText(/PuzzleBoard:recorded\{"cost":"40,000"\}/)).toBeTruthy());
    unmount();
    render(<ClearPanel stageId="stage-1" editable />);
    await waitFor(() => expect(screen.getByText('PuzzleBoard:saveToRecord')).toBeTruthy());
    expect(screen.queryByText(/PuzzleBoard:recorded/)).toBeNull();
  });

  it('opens the next stage draft', async () => {
    render(<ClearPanel stageId="stage-1" editable={false} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '一本道' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '一本道' }));
    fireEvent.click(screen.getByRole('button', { name: /PuzzleBoard:nextStage/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/user_draft/edit/draft-9'));
    expect(openStage).toHaveBeenCalledWith('stage-2');
  });

  it('goes straight to the next stage when the stage has no quiz, and says when it was the last one', async () => {
    getAfterClearInfo.mockResolvedValue({ quiz: null, progress: null, nextStage: null });
    render(<ClearPanel stageId="stage-1" editable={false} />);
    await waitFor(() => expect(screen.getByText('PuzzleBoard:lastStage')).toBeTruthy());
  });
});
