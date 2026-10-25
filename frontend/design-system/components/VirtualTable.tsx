import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useRef, type ReactNode } from 'react';
import styles from './VirtualTable.module.css';

export interface VirtualTableColumn<Row> {
  key: string;
  header: string;
  /** Largeur de colonne CSS Grid, ex. `minmax(200px, 1fr)` ou `120px`. */
  width: string;
  render: (row: Row) => ReactNode;
  align?: 'start' | 'end';
  /** Chiffres tabulaires (tailles, vitesses, durées). */
  numeric?: boolean;
}

export interface VirtualTableProps<Row> {
  /** Nom accessible du tableau. */
  label: string;
  columns: readonly VirtualTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
  rowHeight?: number;
  /** Texte affiché quand il n'y a aucune ligne. */
  emptyLabel: string;
}

const cellClass = (column: {
  align?: 'start' | 'end' | undefined;
  numeric?: boolean | undefined;
}) =>
  [styles.cell, column.align === 'end' && styles.end, column.numeric && styles.numeric]
    .filter(Boolean)
    .join(' ');

interface RowProps<Row> {
  row: Row;
  index: number;
  start: number;
  size: number;
  template: string;
  columns: readonly VirtualTableColumn<Row>[];
}

function TableRow<Row>({ row, index, start, size, template, columns }: RowProps<Row>) {
  return (
    <div
      role="row"
      aria-rowindex={index + 2}
      className={styles.row}
      style={{ height: size, transform: `translateY(${start}px)`, gridTemplateColumns: template }}
    >
      {columns.map((column) => (
        <div key={column.key} role="cell" className={cellClass(column)}>
          {column.render(row)}
        </div>
      ))}
    </div>
  );
}

/**
 * Ligne mémorisée : redessinée seulement si sa donnée, sa position ou les colonnes changent.
 * Avec 1 000 tâches qui évoluent en continu, seules les lignes concernées sont recalculées (§14).
 */
const MemoRow = memo(TableRow) as typeof TableRow;

/**
 * Tableau virtualisé : seules les lignes visibles sont dans le DOM (1 000+ lignes fluides, §14).
 * Les colonnes doivent être mémorisées par l'appelant (`useMemo`) pour profiter de la
 * mémorisation des lignes.
 */
export function VirtualTable<Row>({
  label,
  columns,
  rows,
  getRowKey,
  rowHeight = 44,
  emptyLabel,
}: VirtualTableProps<Row>) {
  const viewportRef = useRef<HTMLDivElement>(null);
  // Avertissement propre au React Compiler, qui n'est pas utilisé dans ce projet.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => rowHeight,
    overscan: 4,
  });
  const template = columns.map((column) => column.width).join(' ');

  return (
    <div role="table" aria-label={label} aria-rowcount={rows.length + 1} className={styles.table}>
      <div role="rowgroup">
        <div
          role="row"
          aria-rowindex={1}
          className={styles.head}
          style={{ gridTemplateColumns: template }}
        >
          {columns.map((column) => (
            <div
              key={column.key}
              role="columnheader"
              className={`${styles.headerCell} ${column.align === 'end' ? styles.end : ''}`}
            >
              {column.header}
            </div>
          ))}
        </div>
      </div>
      <div ref={viewportRef} className={styles.viewport} tabIndex={0}>
        {rows.length === 0 ? (
          <p className={styles.empty}>{emptyLabel}</p>
        ) : (
          <div
            role="rowgroup"
            className={styles.rows}
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index];
              if (row === undefined) return null;
              return (
                <MemoRow
                  key={getRowKey(row)}
                  row={row}
                  index={item.index}
                  start={item.start}
                  size={item.size}
                  template={template}
                  columns={columns}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
