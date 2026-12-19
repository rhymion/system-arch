'use client';

// x-custom-component of stage.events (json_schema.yaml) on the edit form: the generated grid of
// failure events, with the target part (target_node_key) picked from the parts of the stage's
// pre-placed board instead of typed. Everything else is the generated grid (FieldsDataGrid, the
// generated columns, the getFields() contract the form reads on submit).
//
// The parts are those of the board saved with the stage: a board chosen on this form, before the
// stage is saved, is not known here. A name that is not on that board stays selectable, marked,
// and the stage's save checks every name against the board actually chosen
// (lib/stage/service_validation_custom.ts).

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import FieldsDataGrid from '@/components/_standard/FieldsDataGrid';
import type { GridColDef, GridRowsProp } from '@/components/ui/data';
import { getPreplacedNodeKeys } from '@/lib/puzzle/actions';

type Props = {
  initialFields?: GridRowsProp;
  createNewRow: () => Record<string, unknown>;
  columns?: GridColDef[];
  title?: string;
};

export type EventsHandle = { getFields: () => GridRowsProp };

const Events = forwardRef<EventsHandle, Props>(function Events({ initialFields, createNewRow, columns = [], title }, ref) {
  const t = useTranslations('PuzzleBoard');
  const grid = useRef<EventsHandle>(null);
  const [keys, setKeys] = useState<string[]>([]);

  // The stage's id: the parent FK of a new row (empty on the create form).
  const stageId = useMemo(() => {
    const id = createNewRow().stage_id;
    return typeof id === 'string' ? id : '';
  }, [createNewRow]);

  useEffect(() => {
    if (!stageId) return;
    let cancelled = false;
    getPreplacedNodeKeys(stageId)
      .then((k) => { if (!cancelled) setKeys(k); })
      .catch(() => { if (!cancelled) setKeys([]); });
    return () => { cancelled = true; };
  }, [stageId]);

  const nodeColumns = useMemo(() => {
    const stored = (initialFields ?? [])
      .map((r) => (r as { target_node_key?: unknown }).target_node_key)
      .filter((k): k is string => typeof k === 'string' && k !== '' && !keys.includes(k));
    const valueOptions = [
      { value: '', label: t('eventNoNode') },
      ...keys.map((k) => ({ value: k, label: k })),
      ...[...new Set(stored)].map((k) => ({ value: k, label: t('eventUnknownNode', { node: k }) })),
    ];
    return columns.map((c) => (c.field === 'target_node_key'
      ? { ...c, type: 'singleSelect' as const, valueOptions }
      : c));
  }, [columns, keys, initialFields, t]);

  useImperativeHandle(ref, () => ({ getFields: () => grid.current?.getFields() ?? [] }), []);

  return (
    <FieldsDataGrid
      ref={grid}
      initialFields={initialFields}
      columns={nodeColumns}
      createNewRow={createNewRow}
      showTitle={true}
      title={title}
    />
  );
});

export default Events;
