'use client';

// x-custom-component of board.layout (json_schema.yaml), on the edit form and the view page: the
// pre-placed board as a board (components/puzzle/LayoutEditor.tsx), never as its JSON text. The
// form passes `value` / `onChange`; the view page passes `value` only, which makes it read-only.
// The board's id (the route's [id]) decides the grid: the largest of the stages that use it.
//
// The generated UI tests cannot drive the board; prj/cypress/e2e/board_layout.cy.ts covers it.

import { useParams } from 'next/navigation';
import LayoutEditor from '@/components/puzzle/LayoutEditor';

type Props = {
  value: string;
  onChange?: (value: string) => void;
  isEdit?: boolean;
};

export default function Layout({ value, onChange }: Props) {
  const params = useParams<{ id?: string }>();
  const boardId = typeof params?.id === 'string' ? params.id : undefined;
  return <LayoutEditor value={value ?? ''} onChange={onChange} boardId={boardId} />;
}
