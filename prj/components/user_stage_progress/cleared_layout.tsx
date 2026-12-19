'use client';

// x-custom-component of user_stage_progress.cleared_layout (json_schema.yaml): the board of the
// player's best clear, drawn as a board (components/puzzle/LayoutEditor.tsx) on the view page and
// the edit form. Always read-only: the board is written with the clear by the drill save
// (lib/puzzle/progress.ts), so the edit form submits it unchanged.

import { useTranslations } from 'next-intl';
import LayoutEditor from '@/components/puzzle/LayoutEditor';
import AppStack from '@/components/ui/AppStack';
import AppText from '@/components/ui/AppText';

type Props = {
  value: string | null;
  onChange?: (value: string) => void;
  isEdit?: boolean;
};

export default function ClearedLayout({ value }: Props) {
  const t = useTranslations('PuzzleBoard');
  const tf = useTranslations('Fields');
  return (
    <AppStack spacing={1}>
      <AppText variant="subtitle2">{tf('clearedLayout')}</AppText>
      {value ? <LayoutEditor value={value} /> : <AppText variant="body2">{t('noClearedBoard')}</AppText>}
    </AppStack>
  );
}
