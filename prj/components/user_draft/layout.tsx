'use client';

// x-custom-component of user_draft.layout (json_schema.yaml), on the edit form and the view
// page. The form passes `value` / `onChange` and submits the value as the layout; the view page
// passes `value` only, which makes the board read-only.
//
// Under the board, the layout's saved text is shown in a labelled field ("盤面データ"). The board
// writes it as the player plays; typing in it redraws the board. It is also what the generated
// UI tests fill and read by the field's label.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppFieldInput } from '@/components/ui';
import BoardEditor from '@/components/puzzle/BoardEditor';

type Props = {
  value: string;
  onChange?: (value: string) => void;
  isEdit?: boolean;
};

export default function Layout({ value, onChange }: Props) {
  const tf = useTranslations('Fields');
  const t = useTranslations('PuzzleBoard');
  // The board keeps its own state while it is played; a change typed into the text field
  // remounts it so it starts again from the typed text.
  const [boardKey, setBoardKey] = useState(0);
  const text = value ?? '';

  return (
    <div>
      <BoardEditor key={boardKey} value={text} onChange={onChange} />
      <AppFieldInput
        label={tf('layout')}
        value={text}
        readOnly={!onChange}
        onChange={onChange ? (next) => { onChange(next); setBoardKey((k) => k + 1); } : undefined}
        helperText={t('layoutTextHelp')}
        fullWidth
        size="small"
        margin="normal"
      />
    </div>
  );
}
