'use client';

// x-custom-component of user_draft.layout (json_schema.yaml), on the edit form and the view
// page. The form passes `value` / `onChange` and submits the value as the layout; the view page
// passes `value` only, which makes the board read-only.
//
// On the edit form the draft's id (the route's [id]) goes to the board, so that "Next stage"
// can save the board before moving on (ClearPanel / saveDraftAndOpenStage).
//
// The layout is shown and edited through the board only. The generated UI tests cannot drive
// the board, so user_draft's tests are hand-written (prj/cypress/e2e/user_draft.cy.ts).

import { useParams } from 'next/navigation';
import BoardEditor from '@/components/puzzle/BoardEditor';

type Props = {
  value: string;
  onChange?: (value: string) => void;
  isEdit?: boolean;
};

export default function Layout({ value, onChange, isEdit }: Props) {
  const params = useParams<{ id?: string }>();
  const draftId = onChange && isEdit && typeof params?.id === 'string' ? params.id : undefined;
  return <BoardEditor value={value ?? ''} onChange={onChange} draftId={draftId} />;
}
