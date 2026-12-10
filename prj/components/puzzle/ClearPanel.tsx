'use client';

// What follows a clear (requirements §4-6, §4-7): the stage's three-choice quiz "この構成を
// ひとことで言うと？", its explanation once answered, the player's record of the stage, and the
// way to the next stage. Shown by BoardEditor:
//
// - right after a cleared run (`justCleared`): the quiz first, then the way on;
// - otherwise, once the player has a recorded clear of the stage: the record and the way on, so
//   "Next stage" is still there after the board was saved and opened again.
//
// The clear itself is recorded on the server when a clearing board is saved
// (lib/puzzle/progress.ts). On the edit form (`save` given), "Next stage" saves the board first
// (saveDraftAndOpenStage), so moving on never leaves the clear behind.

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import AppAlert from '@/components/ui/AppAlert';
import AppButton from '@/components/ui/AppButton';
import AppStack from '@/components/ui/AppStack';
import AppText from '@/components/ui/AppText';
import { useRouter } from '@/i18n/navigation';
import { getAfterClearInfo, openStage, saveDraftAndOpenStage, type AfterClearInfo } from '@/lib/puzzle/actions';
import { getEntityFormErrorMessage, type EntityFormTranslate, type EntityFormTranslators } from '@/lib/user_draft/use_entity_form';

/** On the edit form: the draft and its layouts, to save the board before moving on. */
export type ClearPanelSave = {
  draftId: string;
  /** The layout the editor was opened with (the stored one). */
  baseLayout: string;
  /** The layout on the board now. */
  layout: string;
};

type Props = {
  stageId: string;
  /** A run of the board on screen has just cleared the stage. */
  justCleared: boolean;
  /** Given on the edit form; absent on the view page (read-only). */
  save?: ClearPanelSave;
};

const yen = (n: number) => n.toLocaleString('ja-JP');

export default function ClearPanel({ stageId, justCleared, save }: Props) {
  const t = useTranslations('PuzzleBoard');
  const terr = useTranslations('Errors');
  const tmsg = useTranslations();
  const router = useRouter();
  const editable = Boolean(save);
  const [info, setInfo] = useState<AfterClearInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAfterClearInfo(stageId)
      .then((i) => { if (!cancelled) setInfo(i); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [stageId]);

  // Without a clear on screen, a failed load only means the record and the way on are not shown.
  if (failed) return justCleared ? <AppAlert severity="error">{t('afterClearLoadFailed')}</AppAlert> : null;
  if (!info) return null;
  const recorded = Boolean(info.progress?.clearedAt);
  if (!justCleared && !recorded) return null;

  // The quiz follows a run that has just cleared; a recorded clear alone shows the way on.
  const quiz = justCleared ? info.quiz : null;
  const picked = quiz?.choices.find((c) => c.id === answer) ?? null;
  const quizDone = !quiz || picked !== null;

  const goNext = async () => {
    if (!info.nextStage) return;
    setOpening(true);
    setSaveError(null);
    try {
      if (save) {
        const result = await saveDraftAndOpenStage(save.draftId, save.baseLayout, save.layout, info.nextStage.id);
        if (!result.ok) {
          setSaveError(getEntityFormErrorMessage(result, {
            terr: terr as unknown as EntityFormTranslate,
            tmsg: tmsg as unknown as EntityFormTranslators['tmsg'],
          }));
          setOpening(false);
          return;
        }
        router.push(`/user_draft/edit/${result.draftId}`);
      } else {
        const { draftId } = await openStage(info.nextStage.id);
        router.push(`/user_draft/edit/${draftId}`);
      }
    } catch {
      setSaveError(terr('unknown'));
      setOpening(false);
    }
  };

  const recordText = recorded && info.progress
    ? t('recorded', { cost: info.progress.bestCost === null ? '-' : yen(info.progress.bestCost) })
    : null;

  return (
    <AppStack spacing={1.5}>
      {justCleared && editable ? (
        <AppText variant="body2">{info.nextStage ? t('saveOrNextToRecord') : t('saveToRecord')}</AppText>
      ) : recordText ? (
        <AppText variant="body2">{recordText}</AppText>
      ) : null}

      {quiz ? (
        <div>
          <AppText variant="subtitle2" fontWeight="bold">{t('quizTitle')}</AppText>
          <AppText variant="body2" mb={1}>{quiz.question}</AppText>
          <AppStack spacing={1}>
            {quiz.choices.map((c) => {
              const color = picked === null ? 'primary' : c.correct ? 'success' : c.id === answer ? 'error' : 'inherit';
              return (
                <AppButton
                  key={c.id}
                  size="small"
                  variant={c.id === answer || (picked !== null && c.correct) ? 'contained' : 'outlined'}
                  color={color}
                  disabled={picked !== null}
                  onClick={() => setAnswer(c.id)}
                >
                  {c.text}
                </AppButton>
              );
            })}
          </AppStack>
          {picked ? (
            <AppAlert severity={picked.correct ? 'success' : 'info'}>
              <AppText variant="body2" fontWeight="bold">{picked.correct ? t('quizCorrect') : t('quizWrong')}</AppText>
              {quiz.explanation ? <AppText variant="body2">{quiz.explanation}</AppText> : null}
            </AppAlert>
          ) : null}
        </div>
      ) : null}

      {quizDone ? (
        info.nextStage ? (
          <div>
            <AppButton onClick={goNext} disabled={opening}>
              {t('nextStage', { code: info.nextStage.code, title: info.nextStage.title })}
            </AppButton>
            {editable ? <AppText variant="caption" component="div">{t('nextStageSaves')}</AppText> : null}
            {saveError ? <AppAlert severity="error">{saveError}</AppAlert> : null}
          </div>
        ) : (
          <AppText variant="body2">{t('lastStage')}</AppText>
        )
      ) : null}
    </AppStack>
  );
}
