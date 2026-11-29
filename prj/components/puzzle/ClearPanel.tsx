'use client';

// What follows a clear (requirements §4-6, §4-7): the stage's three-choice quiz "この構成を
// ひとことで言うと？", its explanation once answered, the player's record of the stage, and the
// way to the next stage. Shown by BoardEditor under a cleared result.
//
// The clear itself is recorded on the server when a clearing board is saved
// (lib/puzzle/progress.ts); on the edit form this panel says so.

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import AppAlert from '@/components/ui/AppAlert';
import AppButton from '@/components/ui/AppButton';
import AppStack from '@/components/ui/AppStack';
import AppText from '@/components/ui/AppText';
import { useRouter } from '@/i18n/navigation';
import { getAfterClearInfo, openStage, type AfterClearInfo } from '@/lib/puzzle/actions';

type Props = {
  stageId: string;
  /** On the edit form: the board may not be saved yet. */
  editable: boolean;
};

const yen = (n: number) => n.toLocaleString('ja-JP');

export default function ClearPanel({ stageId, editable }: Props) {
  const t = useTranslations('PuzzleBoard');
  const router = useRouter();
  const [info, setInfo] = useState<AfterClearInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAfterClearInfo(stageId)
      .then((i) => { if (!cancelled) setInfo(i); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [stageId]);

  if (failed) return <AppAlert severity="error">{t('afterClearLoadFailed')}</AppAlert>;
  if (!info) return null;

  const quiz = info.quiz;
  const picked = quiz?.choices.find((c) => c.id === answer) ?? null;
  const quizDone = !quiz || picked !== null;

  const goNext = async () => {
    if (!info.nextStage) return;
    setOpening(true);
    try {
      const { draftId } = await openStage(info.nextStage.id);
      router.push(`/user_draft/edit/${draftId}`);
    } catch {
      setFailed(true);
      setOpening(false);
    }
  };

  return (
    <AppStack spacing={1.5}>
      {editable ? (
        <AppText variant="body2">{t('saveToRecord')}</AppText>
      ) : info.progress?.clearedAt ? (
        <AppText variant="body2">
          {t('recorded', { cost: info.progress.bestCost === null ? '-' : yen(info.progress.bestCost) })}
        </AppText>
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
            {editable ? <AppText variant="caption" component="div">{t('nextStageUnsaved')}</AppText> : null}
          </div>
        ) : (
          <AppText variant="body2">{t('lastStage')}</AppText>
        )
      ) : null}
    </AppStack>
  );
}
